// 沒有 AI 時的「卡關」檢查：點了沒反應、完成任務要操作太多次。
import { finding } from '../findings.mjs';
import { clean } from '../browser.mjs';

const REACT_MS = 1000;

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
    async click(target) {
      stats.actions++;
      await attempt(`點擊 ${name(target)}`, async () => {
        const el = at(target);
        await el.waitFor({ state: 'visible' });
        const field = await el.evaluate((n) => !!n.closest('input,select,textarea,label'));
        if (field) return el.click(); // 勾選框等欄位的變化不一定反映在 DOM 上
        const reacted = await watchReaction(page);
        await el.click();
        if (!(await reacted())) {
          findings.push(finding({
            rule: 'dead-click', page: label, selector: name(target), category: 'flow', severity: 'serious',
            message: `點了「${name(target)}」之後，${REACT_MS / 1000} 秒內畫面完全沒有變化`,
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

/** 開始觀察，回傳的函式會等到有反應或時間到。任何 DOM 變化、換頁、連線、對話框或捲動都算反應。 */
async function watchReaction(page) {
  let reacted = false;
  const mark = () => { reacted = true; };
  const events = ['request', 'framenavigated', 'dialog', 'popup', 'download'];
  // 對話框一旦有監聽就必須自己關掉，否則頁面會卡住。
  const onDialog = (d) => { mark(); d.dismiss().catch(() => {}); };
  for (const e of events) page.on(e, e === 'dialog' ? onDialog : mark);
  await page.evaluate(() => {
    const w = window.__uxcheck = { hit: false, x: scrollX, y: scrollY };
    w.observer = new MutationObserver(() => { w.hit = true; });
    w.observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  });
  return async () => {
    const until = Date.now() + REACT_MS;
    while (!reacted && Date.now() < until) {
      reacted ||= await page.evaluate(() => {
        const w = window.__uxcheck;
        return !w || w.hit || w.x !== scrollX || w.y !== scrollY;
      }).catch(() => true);
      if (!reacted) await new Promise((r) => setTimeout(r, 50));
    }
    for (const e of events) page.off(e, e === 'dialog' ? onDialog : mark);
    await page.evaluate(() => window.__uxcheck?.observer.disconnect()).catch(() => {});
    return reacted;
  };
}

export const tooManyActions = (flow, label, actions) => (flow.maxActions && actions > flow.maxActions ? [finding({
  rule: 'too-many-actions', page: label, category: 'flow', severity: 'moderate',
  message: `完成這個任務要操作 ${actions} 次，超過預期的 ${flow.maxActions} 次`,
})] : []);
