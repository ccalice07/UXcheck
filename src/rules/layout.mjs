// 排版規則：在幾種寬度下，畫面會不會左右滑動、文字會不會被切掉。
import { finding } from '../findings.mjs';
import { settle, shot } from '../browser.mjs';

export async function runLayout(page, label, config) {
  const out = [];
  for (const width of config.widths) {
    await page.setViewportSize({ width, height: config.viewport.height });
    await settle(page);
    const { overflow, cut } = await page.evaluate(measure);
    const contexts = [`${width}px`];
    if (overflow) {
      const main = width === config.viewport.width;
      out.push(finding({
        // 主要寬度和其他寬度分開記，窄螢幕的舊問題才不會掩蓋主要寬度的新問題。
        rule: main ? 'overflow-main' : 'overflow-other', page: label, selector: overflow.culprits[0] ?? '', category: 'layout', severity: main ? 'serious' : 'moderate',
        level: main ? 'fail' : 'warn', contexts, message: '內容比螢幕寬，整個畫面會左右晃動',
        fix: '檢查固定寬度的元素，改用 max-width: 100% 或讓它換行',
        evidence: { detail: `在 ${width}px 寬時超出 ${overflow.by}px，可能的元素：${overflow.culprits.join('、') || '不明'}`, image: await shot(page) },
      }));
    }
    for (const c of cut) {
      out.push(finding({
        rule: 'text-cut', page: label, selector: c.selector, category: 'layout', severity: 'minor', contexts,
        message: '文字被切掉，看不到完整內容', fix: '讓文字換行，或提供看完整內容的方式', evidence: { texts: [c.text] },
      }));
    }
  }
  await page.setViewportSize(config.viewport);
  return out;
}

// 在頁面裡執行，不能引用外部變數。
function measure() {
  const selectorOf = (el) => {
    const parts = [];
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      if (n.id) { parts.unshift('#' + CSS.escape(n.id)); break; }
      const same = n.parentElement ? [...n.parentElement.children].filter((c) => c.tagName === n.tagName) : [n];
      parts.unshift(n.tagName.toLowerCase() + (same.length > 1 ? `:nth-of-type(${same.indexOf(n) + 1})` : ''));
    }
    return parts.join(' > ') || 'body';
  };
  const visible = (el, r) => r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== 'hidden';
  const vw = document.documentElement.clientWidth;
  const by = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - vw;
  const all = [...document.body.querySelectorAll('*')];
  let overflow = null;
  if (by > 1) {
    const clipped = (el) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).overflowX !== 'visible') return true;
      return false;
    };
    const wide = all.filter((el) => { const r = el.getBoundingClientRect(); return visible(el, r) && r.right > vw + 1 && !clipped(el); });
    // 只列最內層的元素，外層多半是被它撐開的。
    overflow = { by, culprits: wide.filter((el) => !wide.some((o) => o !== el && el.contains(o))).slice(0, 3).map(selectorOf) };
  }
  // 離文字最近、會把它切掉的外框。遇到可以捲動的外框就不算，因為使用者捲得到。
  const frameOf = (el) => {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const { overflowX: x, overflowY: y } = getComputedStyle(n);
      if ([x, y].some((v) => v === 'auto' || v === 'scroll')) return null;
      if ([x, y].some((v) => v === 'hidden' || v === 'clip')) return { n, r: n.getBoundingClientRect(), x: x !== 'visible', y: y !== 'visible' };
    }
    return null;
  };
  const isCut = (el) => {
    if (['INPUT', 'TEXTAREA', 'SELECT', 'OPTION', 'SCRIPT', 'STYLE'].includes(el.tagName) || !visible(el, el.getBoundingClientRect())) return false;
    const texts = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
    const frame = texts.length ? frameOf(el) : null;
    if (!frame || frame.r.width <= 1 || frame.r.height <= 1) return false; // 1px 的外框是刻意只給報讀器的文字
    if (frame.n === el && frame.x && el.scrollWidth > el.clientWidth + 1) return true;
    const lines = texts.flatMap((n) => { const range = document.createRange(); range.selectNodeContents(n); return [...range.getClientRects()]; }).filter((r) => r.width > 0);
    const { r: box } = frame;
    // 完全在外框外的文字是刻意藏起來的（例如輪播的其他頁），只看露出一部分的。
    const shown = lines.map((l) => ({
      x: Math.min(l.right, box.right) - Math.max(l.left, box.left), y: (Math.min(l.bottom, box.bottom) - Math.max(l.top, box.top)) / l.height, w: l.width,
    }));
    if (!shown.some((s) => s.x > 1 && s.y > 0.1)) return false;
    return (frame.x && shown.some((s) => s.x > 1 && s.x < s.w - 2)) || (frame.y && shown.some((s) => s.y < 0.6)); // 行高較小時文字本來就會超出一點，所以留餘裕
  };
  const cut = all.filter(isCut).slice(0, 20).map((el) => ({ selector: selectorOf(el), text: el.textContent.trim().slice(0, 30) }));
  return { overflow, cut };
}
