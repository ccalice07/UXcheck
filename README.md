# UXcheck

從使用者角度自動檢查網頁體驗，每次提交都能跑，結果合成一份報告。

| 檢查 | 抓什麼 | 會擋提交嗎 |
|---|---|---|
| 使用者任務 | 流程走不完、未處理的程式錯誤 | 會 |
| 無障礙（axe，WCAG 2.2 AA） | 對比不足、按鈕太小、欄位沒標籤，深淺色都查 | critical／serious 會 |
| 排版 | 畫面左右晃動、文字被切掉 | 主要寬度左右晃動會 |
| 卡關跡象 | 點了沒反應、操作次數超過預期 | 只提醒 |
| 速度（Lighthouse，3 次取中位數） | 分數、主要內容出現時間、畫面跳動 | 只提醒 |

## 在本機使用

需要 Node 22.19 以上。

```sh
npm install && npx playwright install chromium     # 第一次
node bin/uxcheck.mjs run -c ../dailyRecord/uxcheck.yml
```

打開 `uxcheck-report/index.html` 看報告。結束代碼：`0` 通過、`1` 產品有問題、`2` 檢查工具或設定出錯。

## 接到一個專案

1. 在專案根目錄新增 `uxcheck.yml`，可參考 [`examples/dailyrecord/uxcheck.yml`](examples/dailyrecord/uxcheck.yml)。

   ```yaml
   name: 我的網站
   serve: { dir: dist }                 # 靜態網站
   # serve: { command: npm run dev, url: "http://localhost:3000" }   # 需要啟動指令的專案
   flows: [uxcheck/sign-up.mjs]
   pages:
     - { name: 首頁, path: / }
     - { name: 設定, path: /, click: ["#menu", "#settings"] }        # 要點擊才到得了的頁面
   ```

2. 為最重要的 2 到 3 個任務各寫一個流程檔。寫「使用者要完成什麼、應該看到什麼」，不要測內部函式。

   ```js
   export default {
     name: '新增一件待辦',
     maxActions: 3,               // 你認為合理的操作次數
     async run({ user, step }) {
       await step('寫下待辦', () => user.fill('#what', '買牛奶'));
       await step('按新增並看到它', async () => {
         await user.click('#add');
         await user.see('#list li', '買牛奶');
       });
     },
   };
   ```

   `user` 有 `click`、`fill`、`select`、`press`、`see`；特殊情況可以用 Playwright 的 `page`。

3. 複製 [workflow](examples/dailyrecord/.github/workflows/uxcheck.yml) 到專案的 `.github/workflows/`，推上去就會執行。範本用 `@v1` 固定版本，UXcheck 的 `main` 改動不會直接影響你的專案。

## 只擋新增的問題

舊專案第一次跑通常會有一堆問題。下載 CI 產出的 `results.json`，記成基準線並提交，之後只有新問題會失敗：

```sh
node bin/uxcheck.mjs baseline -c ../dailyRecord/uxcheck.yml --from results.json
```

要用完整檢查的結果，加了 `--only` 的不能寫入。建議用 CI 的結果，不要用本機的：兩邊字型不同，排版結果可能不一樣。流程中斷和程式錯誤不能列入基準線。

無障礙和排版問題也會比數量：同一排按鈕原本壞 1 個、現在壞 2 個，就算新問題。清單筆數會隨日期或資料變動的頁面，請用 `clock` 和固定的示範資料。

## 匯入真人實測或 AI 的觀察

用 `--import notes.json` 合併進同一份報告。這些觀察只會提醒，不會擋提交；如果和規則檢查指到同一個元素，就會排到前面。

```json
[{ "source": "human", "page": "飲食", "selector": "#m-add", "category": "flow",
   "message": "找不到加入按鈕", "count": 3 }]
```

`source` 是 `human` 或 `ai`；`category` 是 `flow`、`accessibility`、`layout`、`speed`、`error`。`count` 是遇到的人數。

## 所有設定

| 欄位 | 預設 | 說明 |
|---|---|---|
| `serve.timeoutMs` | 60000 | 等 `serve.command` 啟動的時間 |
| `serve.dir`、`serve.entry` | `.`、`index.html` | 靜態檔案位置 |
| `serve.wrap` | 無 | 首頁缺少 doctype、viewport、lang 時補上外殼，例如 `{ lang: zh-Hant }` |
| `serve.command`、`serve.url` | 無 | 用指令啟動，或直接檢查已經開著的網址。有 `command` 時，網址必須還沒被占用 |
| `viewport`、`widths` | 390×844、`[320, 390, 768]` | 主要尺寸與額外檢查的寬度 |
| `colorSchemes` | `[light, dark]` | 無障礙要檢查的外觀 |
| `locale`、`timezone`、`clock` | `zh-TW`、`Asia/Taipei`、無 | `clock` 可固定時間，讓結果不隨日期改變 |
| `reloadPerScheme` | `false` | 深淺色預設在同一頁切換；產品只在載入時判斷深淺色的話，設 `true` |
| `blockExternal` | `false` | 擋掉所有對外連線 |
| `errorStorageKey` | 無 | 產品把錯誤記在 localStorage 的哪個 key |
| `lighthouse` | 80 分、2500 ms、0.1 | `minPerformance`、`maxLcpMs`、`maxCls`、`runs`、`path`；設 `false` 關閉 |

## 限制

- 「不直覺」目前只能間接判斷，仍然需要找人實測。
- 自動規則只抓得到一部分無障礙問題，請另外試鍵盤和螢幕報讀器。
- 尚未支援 Android 和 iOS App。
- push 後的紅燈不會阻止合併；要真的擋下，需開 PR 並設定分支保護。

## 開發

```sh
npm test        # 單元測試，加上用真的瀏覽器檢查 fixtures/
```

`fixtures/broken` 故意埋了 6 個問題，`fixtures/good` 是正常的對照組。
