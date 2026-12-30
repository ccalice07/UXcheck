// 沒有 AI 時的「卡關」檢查：點了沒反應、完成任務要操作太多次。
import { finding } from '../findings.mjs';
import { clean } from '../browser.mjs';

const REACT_MS = 1000;
const NOISE_MS = 200; // 點擊前先看這麼久，記下本來就在動的元素
const TICK_MS = 1200; // 數字變了要再看這麼久，才分得出是反應還是每秒跳一次的時鐘

/** 流程檔用這個物件操作產品，每個動作都計次，點擊還會檢查畫面有沒有回應。 */
export function createUser(page, label, findings) {
  const stats = { actions: 0 };
  const at = (target) => (typeof target === 'string' ? page.locator(target) : target);
  const name = (target) => (typeof target === 'string' ? target : String(target));
  const attempt = async (what, run) => {
    try { return await run(); } catch (e) {
      if (e.name === 'TimeoutError') {
        const covered = /intercepts pointer events/.test(e.message);
        throw new Error(`${what}：等了 5 秒仍做不到${covered ? '（被其他元素擋住）' : ''}`, { cause: e });
      }
      throw new Error(`${what}：${clean(e.message)}`, { cause: e });
    }
  };

  const user = {
    /** called 是給人看的名稱，沒給就用選擇器。 */
    async click(target, called = name(target)) {
      stats.actions++;
      await attempt(`點擊 ${called}`, async () => {
        const el = at(target);
        await el.waitFor({ state: 'visible' });
        const field = await el.evaluate((n) => {
          const f = n.closest('input,select,textarea,label');
          return !!f && !(f.tagName === 'INPUT' && ['button', 'submit', 'reset', 'image'].includes(f.type));
        });
        if (field) return el.click(); // 勾選框等欄位的變化不一定反映在 DOM 上
        const reacted = await watchReaction(page);
        await el.click();
        if (!(await reacted())) {
          findings.push(finding({
            rule: 'dead-click', page: label, selector: name(target), category: 'flow', severity: 'serious',
            message: `點了「${called}」之後，${REACT_MS / 1000} 秒內畫面完全沒有變化`,
          }));
        }
      });
    },
    fill: (target, value) => { stats.actions++; return attempt(`填寫 ${name(target)}`, () => at(target).fill(String(value))); },
    select: (target, value) => { stats.actions++; return attempt(`選擇 ${name(target)}`, () => at(target).selectOption(value)); },
    press: (key) => { stats.actions++; return attempt(`按下 ${key}`, () => page.keyboard.press(key)); },
    /** 使用者應該看得到的東西；看不到就代表流程斷了。 */
    see: (target, text) => attempt(`應該看到 ${name(target)}${text ? `（${text}）` : ''}`,
      () => (text ? at(target).filter({ hasText: text }) : at(target)).first().waitFor({ state: 'visible' })),
  };
  return { user, stats };
}

/**
 * 開始觀察，回傳的函式會等到有反應或時間到。DOM 變化、換頁、連線、對話框、選檔案或捲動都算反應，
 * 但點擊前就一直在變的東西（動畫、時鐘、倒數）不算，否則有時鐘的頁面永遠抓不到壞掉的按鈕。
 */
async function watchReaction(page) {
  await page.evaluate(watchInPage, NOISE_MS);
  let reacted = false;
  const mark = () => { reacted = true; };
  const events = ['request', 'framenavigated', 'dialog', 'popup', 'download', 'filechooser'];
  // 對話框一旦有監聽就必須自己關掉，否則頁面會卡住。
  const onDialog = (d) => { mark(); d.dismiss().catch(() => {}); };
  for (const e of events) page.on(e, e === 'dialog' ? onDialog : mark);
  return async () => {
    const began = Date.now();
    while (!reacted) {
      // 換頁後 __uxcheck 會消失，或 evaluate 會中斷，兩者都代表有反應。
      const state = await page.evaluate(() => (window.__uxcheck ? window.__uxcheck.state() : 'hit')).catch(() => 'hit');
      const waited = Date.now() - began;
      if (state === 'hit') reacted = true;
      else if ((state === 'none' || state === 'ticking') && waited >= REACT_MS) break;
      else if (waited >= REACT_MS + TICK_MS) reacted = true; // 數字只變過一次，是點擊造成的
      else await new Promise((r) => setTimeout(r, 50));
    }
    for (const e of events) page.off(e, e === 'dialog' ? onDialog : mark);
    await page.evaluate(() => window.__uxcheck?.stop()).catch(() => {});
    return reacted;
  };
}

// 在頁面裡執行，不能引用外部變數。state()：hit 有反應、none 沒反應、once 數字變過一次、ticking 數字一直自己在變。
function watchInPage(noiseMs) {
  window.__uxcheck?.stop();
  const before = new Map(), ticks = new Map(), start = { x: scrollX, y: scrollY };
  let clicked = false, hit = false;
  const elementOf = (n) => (n.nodeType === 3 ? n.parentElement : n);
  const words = (nodes) => [...nodes].map((n) => (n.nodeType === 3 ? n.data : '<>')).join('');
  const onlyDigits = (a, b) => a !== b && /\d/.test(b) && a.replace(/\d+/g, '0') === b.replace(/\d+/g, '0');
  const isTick = (r) => (r.type === 'characterData' ? onlyDigits(r.oldValue, r.target.data) : r.type === 'childList' && onlyDigits(words(r.removedNodes), words(r.addedNodes)));
  const observer = new MutationObserver((records) => {
    for (const el of new Set(records.map((r) => elementOf(r.target)))) if (!clicked) before.set(el, (before.get(el) ?? 0) + 1);
    if (!clicked) return;
    for (const r of records) {
      const el = elementOf(r.target);
      if (before.get(el) >= 3) continue; // 點擊前就在連續變動，例如動畫
      if (!isTick(r)) hit = true;
      else ticks.set(el, [...(ticks.get(el) ?? []), performance.now()]);
    }
  });
  observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true, characterDataOldValue: true });
  const onInvalid = () => { hit = true; }; // 瀏覽器內建的「請填寫這個欄位」提示不會改變 DOM
  document.addEventListener('invalid', onInvalid, true);
  window.__uxcheck = {
    state() {
      if (hit || scrollX !== start.x || scrollY !== start.y) return 'hit';
      if (!ticks.size) return 'none';
      return [...ticks.values()].some((t) => t.at(-1) - t[0] < 100) ? 'once' : 'ticking';
    },
    stop() { observer.disconnect(); document.removeEventListener('invalid', onInvalid, true); delete window.__uxcheck; },
  };
  return new Promise((done) => setTimeout(() => { observer.takeRecords(); clicked = true; start.x = scrollX; start.y = scrollY; done(); }, noiseMs));
}

export const tooManyActions = (flow, label, actions) => (flow.maxActions && actions > flow.maxActions ? [finding({
  rule: 'too-many-actions', page: label, category: 'flow', severity: 'moderate',
  message: `完成這個任務要操作 ${actions} 次，超過預期的 ${flow.maxActions} 次`,
})] : []);
