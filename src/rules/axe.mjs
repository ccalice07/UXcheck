// 無障礙規則：axe-core 的 WCAG 2.2 A／AA，用官方繁中翻譯，再補上「使用者會遇到什麼」。
import { createRequire } from 'node:module';
import { AxeBuilder } from '@axe-core/playwright';
import { finding } from '../findings.mjs';

const zh = createRequire(import.meta.url)('axe-core/locales/zh_TW.json');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const IMPACT = {
  'color-contrast': ['文字和背景太接近，在戶外或視力不佳時看不清楚', '加深文字或調整背景，一般文字對比至少 4.5:1'],
  'target-size': ['按鈕太小或太擠，手指容易點錯', '點擊範圍至少 24×24 px，手機上建議 44×44 px'],
  label: ['使用螢幕報讀器的人不知道這個欄位要填什麼', '加上 <label> 或 aria-label'],
  'select-name': ['使用螢幕報讀器的人不知道這個選單在選什麼', '加上 <label> 或 aria-label'],
  'button-name': ['使用螢幕報讀器的人只會聽到「按鈕」，不知道用途', '加上文字或 aria-label'],
  'link-name': ['使用螢幕報讀器的人不知道連結通往哪裡', '加上連結文字或 aria-label'],
  'image-alt': ['看不到圖片的人不知道圖片內容', '加上 alt；純裝飾用 alt=""'],
  'meta-viewport': ['使用者無法放大畫面', '移除 user-scalable=no 與過小的 maximum-scale'],
  'html-has-lang': ['螢幕報讀器可能用錯語言朗讀', '在 <html> 加上 lang'],
  'document-title': ['切換分頁時分不出這是哪個頁面', '加上 <title>'],
  'scrollable-region-focusable': ['只用鍵盤的人捲不動這個區塊', '加上 tabindex="0"'],
  'nested-interactive': ['可點的元素包在另一個裡面，點下去的結果難以預期', '把兩個互動元素拆開'],
};

export async function runAxe(page, label, colorScheme) {
  const { violations } = await new AxeBuilder({ page }).options({
    runOnly: { type: 'tag', values: TAGS },
    rules: { 'target-size': { enabled: true } }, // axe 預設關閉
    resultTypes: ['violations'],
  }).analyze();
  return violations.flatMap((v) => v.nodes.map((node) => {
    const severity = node.impact ?? v.impact ?? 'moderate';
    const [impact, fix] = IMPACT[v.id] ?? [];
    return finding({
      rule: v.id, page: label, selector: node.target.flat().join(' '), category: 'accessibility', severity,
      level: ['critical', 'serious'].includes(severity) ? 'fail' : 'warn', contexts: [colorScheme === 'dark' ? '深色' : '淺色'],
      message: impact ?? zh.rules[v.id]?.help ?? v.help, fix, evidence: { html: node.html.slice(0, 300), url: v.helpUrl, ...contrast(node) },
    });
  }));
}

function contrast(node) {
  const d = [...node.any, ...node.all].find((c) => c.data?.contrastRatio)?.data;
  return d && {
    detail: `目前對比 ${d.contrastRatio}:1，需要 ${d.expectedContrastRatio}（文字 ${d.fgColor}，背景 ${d.bgColor}）`,
    cause: `${d.fgColor}/${d.bgColor}`, // 同一組顏色改一次就全部修好，報告會合成一項
  };
}
