# UXcheck

從使用者角度自動檢查網頁體驗，每次提交都能跑，結果合成一份報告。

| 檢查 | 抓什麼 | 會擋提交嗎 |
|---|---|---|
| 使用者任務 | 流程走不完、未處理的程式錯誤 | 會 |
| 無障礙（axe，WCAG 2.2 AA） | 對比不足、按鈕太小、欄位沒標籤，深淺色都查 | critical／serious 會 |
| 排版 | 畫面左右晃動、文字被切掉 | 主要寬度左右晃動會 |
| 卡關跡象 | 點了沒反應、操作次數超過預期 | 只提醒 |
| 速度（Lighthouse，3 次取中位數） | 分數、主要內容出現時間、畫面跳動 | 只提醒 |

## 操作流程

專案已經接好 UXcheck 的話，照這裡做就好。還沒接的話，先看[第一次接到專案](#第一次接到專案)。

### 1. 平常怎麼用

1. 改好程式，推到新分支，在 GitHub 開 PR。
2. 等 1 到 2 分鐘，UXcheck 會自動檢查，並在 PR 留言寫出結果。
3. 有問題就修正，再推一次。它會自動重跑，並更新同一則留言。
4. 通過後再合併。

### 2. 看到結果怎麼辦

| 留言開頭 | 意思 | 你要做的事 |
|---|---|---|
| ✅ 通過 | 沒有新的阻擋問題 | 可以合併。有「提醒」的話，有空再看 |
| ❌ 有問題要先處理 | 使用者會遇到的問題 | 打開完整報告，照「怎麼修」修正後再推一次 |
| ⚠️ 檢查沒有跑完 | 檢查工具或設定出錯，不代表產品壞掉 | 看「沒跑完的檢查」寫的原因，先不用改產品 |

如果連留言都沒有，通常是設定檔寫錯。到 PR 的 **Checks** 點 **uxcheck**，錯誤訊息會指出是哪個欄位。

### 3. 看完整報告（有截圖）

1. 在 PR 的 **Checks** 點 **uxcheck**，再點 **Summary**。
2. 捲到最下方的 **Artifacts**，下載 `uxcheck-report`。
3. 解壓縮，用瀏覽器打開 `index.html`。

報告會列出每個問題的位置、截圖和修法，也有每個使用者任務的逐步畫面。GitHub 只保留 14 天。

### 4. 不改程式，也想檢查一次

到專案的 **Actions** → 左邊的 **uxcheck** → **Run workflow**。workflow 檔要在預設分支上，才看得到這個按鈕。

### 5. 在自己的電腦檢查

需要 Node 22.19 以上。把 UXcheck 下載到專案旁邊，第一次先安裝：

```sh
git clone https://github.com/ccalice07/UXcheck.git
cd UXcheck
npm install
npx playwright install chromium
```

之後每次只要執行這一行，把路徑換成你的專案：

```sh
node bin/uxcheck.mjs run -c ../dailyRecord/uxcheck.yml
```

跑完後打開 `uxcheck-report/index.html`。結束代碼：`0` 通過、`1` 產品有問題、`2` 檢查工具或設定出錯。

只想快速看其中幾項，可以加 `--only`，可用的有 `flows`、`axe`、`layout`、`lighthouse`：

```sh
node bin/uxcheck.mjs run -c ../dailyRecord/uxcheck.yml --only flows,layout
```

### 6. 產品改版時

畫面或操作步驟變了，檢查也要跟著改，否則會誤報「使用者卡住」：

- 操作步驟變了：改專案裡的流程檔，例如 `uxcheck/add-meal.mjs`。
- 新增或移除頁面：改 `uxcheck.yml` 的 `pages`。

和產品的修改放在同一個 PR，比較不會忘記。

### 7. 自動體驗一遍，寫出感想和優缺點

上面的檢查只會走你寫好的流程。想知道「用起來感覺怎麼樣」，就讓它自己用過一遍，專案不用先接 UXcheck。

在 UXcheck 的 [Claude Code](https://claude.ai/code) 工作階段說：

> 幫我體驗 https://你的網站

也可以給 GitHub 專案或資料夾。Claude 會：

1. 像第一次使用的人一樣，自己點按鈕、填欄位，走過每個畫面並截圖。
2. 逐張看截圖，寫出感想。
3. 交給你一份報告：整體感想、優點、缺點（分高中低，附改法）、每個畫面的感想。

不需要另外付 API 費用，但會用到你的 Claude 使用額度。

只想要截圖和操作紀錄、不用感想的話，自己執行就好，完全不用 AI：

```sh
node bin/uxcheck.mjs explore ../dailyRecord     # 也可以換成網址
```

結果在 `uxcheck-tour/tour.md`。

| 安全規則 | 說明 |
|---|---|
| 刪除、清除、付款、登出 | 看名稱判斷，不會點，只列在紀錄裡 |
| 線上網站 | 不填欄位，也會擋下送出資料的請求 |
| 本機的產品（`localhost`） | 會真的填表送出，請不要連到正式的資料庫 |

感想是 AI 模擬的，適合先找出明顯的問題，不能取代真人試用。需要登入的畫面要先[提供登入狀態](#檢查登入後的畫面)；原生 App 目前看不到。

## 第一次接到專案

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

4. 開一個 PR 確認。看到 UXcheck 的留言就完成了。沒有留言的話，請確認 workflow 有 `pull-requests: write` 權限。

## 只擋新增的問題

舊專案第一次跑通常會有一堆問題。下載 CI 產出的 `results.json`，記成基準線並提交，之後只有新問題會失敗：

```sh
node bin/uxcheck.mjs baseline -c ../dailyRecord/uxcheck.yml --from results.json
```

要用完整檢查的結果，加了 `--only` 的不能寫入。建議用 CI 的結果，不要用本機的：兩邊字型不同，排版結果可能不一樣。流程中斷和程式錯誤不能列入基準線。

無障礙和排版問題也會比數量：同一排按鈕原本壞 1 個、現在壞 2 個，就算新問題。清單筆數會隨日期或資料變動的頁面，請用 `clock` 和固定的示範資料。

舊問題沒再出現時，報告會列在「沒再出現的舊問題」。確認是真的修好後，用同一個 `baseline` 指令更新，同樣的問題再出現就會擋下來。只有完整跑完、沒有頁面走不到時才會列。

## 檢查登入後的畫面

1. 打開瀏覽器登入一次，登入完關掉視窗，登入狀態就會存下來：

   ```sh
   npx playwright codegen --save-storage=login.json https://你的網站/login
   ```

2. 在 `uxcheck.yml` 加上 `storageState: login.json`，`run` 和 `explore` 都會用這個狀態打開產品。

- **`login.json` 等同密碼**：加進 `.gitignore`，不要提交或傳給別人。請用測試帳號，不要用自己的帳號。
- 在 CI 使用時，把內容存成 GitHub Secret，在檢查前寫成檔案。
- 登入過期後要重新存一次。畫面變成登入頁時，先檢查是不是過期。
- 登入資料存在 IndexedDB 的產品（例如 Firebase），上面的指令存不到，要自己寫 Playwright 腳本，用 `context.storageState({ path: 'login.json', indexedDB: true })` 存。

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
| `watchHosts` | 無 | 也要回報哪些外部主機的錯誤，例如 `[api.example.com]`。沒列的不看；不能和 `blockExternal` 一起用 |
| `storageState` | 無 | 登入狀態檔的位置，見[檢查登入後的畫面](#檢查登入後的畫面) |
| `lighthouse` | 80 分、2500 ms、0.1 | `minPerformance`、`maxLcpMs`、`maxCls`、`runs`、`path`；設 `false` 關閉 |

## 常見問題

| 狀況 | 原因和作法 |
|---|---|
| 「已經有程式在執行」 | `serve.url` 被其他程式占用，可能是之前沒關的開發伺服器。先關掉它；如果就是要檢查它，拿掉 `serve.command` |
| 「Unable to resolve action」 | GitHub 讀不到 UXcheck。確認名稱和版本（`ccalice07/UXcheck@v1`）沒寫錯，而且 UXcheck 是公開的 |
| 「不是完整檢查的結果」 | 基準線不接受用 `--only` 或舊版跑出來的 `results.json`，重跑一次完整檢查 |
| 深色模式有問題卻沒抓到 | 產品可能只在打開時判斷深淺色，在設定加上 `reloadPerScheme: true` |

## 限制

- 「不直覺」只能靠規則間接判斷，或由 AI 模擬感想，仍然需要找人實測。
- 自動規則只抓得到一部分無障礙問題，請另外試鍵盤和螢幕報讀器。
- 速度檢查不會帶登入狀態，量到的是沒登入時的畫面。
- 尚未支援 Android 和 iOS App。
- push 後的紅燈不會阻止合併；要真的擋下，需開 PR 並設定分支保護。

## 開發

```sh
npm test        # 單元測試，加上用真的瀏覽器檢查 fixtures/
```

`fixtures/broken` 故意埋了 6 個問題，`fixtures/good` 是正常的對照組，`fixtures/tour` 用來測試自動體驗。
