// 直接對小網頁跑單一規則：該抓的要抓到，正常的不能誤報。
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { chromium } from 'playwright';
import { normalizeConfig } from '../../src/config.mjs';
import { openVisitor, open } from '../../src/browser.mjs';
import { createUser } from '../../src/rules/friction.mjs';
import { runLayout } from '../../src/rules/layout.mjs';
import { scanPage } from '../../src/scan.mjs';

const pages = {}, visits = {};
let browser, server, site;
before(async () => {
  browser = await chromium.launch();
  server = http.createServer((q, r) => {
    visits[q.url] = (visits[q.url] ?? 0) + 1;
    r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>測試</title></head><body><main><h1>測試</h1>${pages[q.url] ?? ''}</main></body></html>`);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  site = { origin: `http://127.0.0.1:${server.address().port}` };
});
after(async () => { await browser.close(); server.closeAllConnections(); server.close(); });

const config = (o = {}) => normalizeConfig({ widths: [390], ...o }, '/x');
async function visit(url, html, run) {
  pages[url] = html;
  const { context, page } = await openVisitor(browser, config(), site, { label: 'x' });
  try { await open(page, site.origin + url); return await run(page); } finally { await context.close(); }
}

const MOVING = {
  安靜的頁面: '',
  每秒跳一次的時鐘: '<p id="t">00:00</p><script>let n = 0; setInterval(() => { t.textContent = `00:${++n}`; }, 1000)</script>',
  很快的計時器: '<p id="t">0</p><script>setInterval(() => { t.textContent = Date.now(); }, 200)</script>',
  不停的動畫: '<p id="t">x</p><script>let n = 0; setInterval(() => { t.style.left = `${++n}px`; }, 16)</script>',
};
const BUTTONS = {
  dead: '<button id="dead">沒作用</button>', deadInput: '<input type="button" id="deadInput" value="沒作用">',
  count: '<button id="count" onclick="c.textContent = Number(c.textContent) + 1">加一</button><b id="c">0</b>',
  save: '<button id="save" onclick="m.textContent = \'儲存中\'; setTimeout(() => { m.textContent = \'已儲存\'; }, 400)">儲存</button><b id="m"></b>',
  submit: '<form><input aria-label="名稱" required><input type="submit" id="submit" value="送出"></form>',
};
for (const [name, moving] of Object.entries(MOVING)) {
  test(`點了沒反應：${name}`, () => visit('/click', moving + Object.values(BUTTONS).join(''), async (page) => {
    const findings = [], { user } = createUser(page, 'x', findings);
    for (const id of Object.keys(BUTTONS)) await user.click('#' + id);
    assert.deepEqual(findings.map((f) => f.selector), ['#dead', '#deadInput']);
  }));
}

test('文字被切掉：高度不夠、文字在子元素裡都要抓到，刻意隱藏或可以捲動的不算', async () => {
  const long = '這是一段很長很長的文字，在窄的框框裡一定放不下，所以會換行';
  const box = (id, style, inner = long) => `<div id="${id}" style="${style}">${inner}</div>`;
  const html = [
    box('one-line', 'width:80px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis'),
    box('too-low', 'width:120px;height:30px;overflow:hidden'),
    box('in-child', 'width:80px;overflow:hidden;white-space:nowrap', `<b>${long}</b>`),
    box('clamp', 'width:120px;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2'),
    box('fits', 'overflow:hidden;border-radius:8px', '<p>放得下</p>'),
    box('tight', 'overflow:hidden;line-height:1;width:120px', '行高很小但放得下'),
    box('scrolls', 'width:80px;height:40px;overflow:auto', `<p>${long}</p>`),
    box('reader-only', 'position:absolute;width:1px;height:1px;overflow:hidden', `<span>${long}</span>`),
    box('closed', 'height:0;overflow:hidden', `<p>${long}</p>`),
    box('slides', 'width:300px;overflow:hidden;display:flex', '<p style="flex:0 0 300px">第一頁</p><p style="flex:0 0 300px">第二頁</p>'),
  ].join('');
  const found = await visit('/cut', html, (page) => runLayout(page, 'x', config()));
  assert.deepEqual(found.filter((f) => f.rule === 'text-cut').map((f) => f.selector), ['#one-line', '#too-low', '#in-child > b', '#clamp']);
});

const target = (path) => ({ name: 'x', path, click: [], waitFor: null });

test('深色模式在同一頁切換：不重新打開，也不會量到漸變到一半的顏色', async () => {
  pages['/dark'] = '<style>p { color: #111; background: #fff; transition: color .5s, background-color .5s } @media (prefers-color-scheme: dark) { p { color: #eee; background: #111 } #faint { color: #333 } }</style><p>清楚</p><p id="faint">深色時看不清楚</p>';
  const { findings, page, error } = await scanPage(browser, config(), site, target('/dark'), ['axe', 'layout']);
  assert.equal(error, undefined);
  assert.deepEqual(findings.map((f) => [f.rule, f.selector, f.contexts.join()]), [['color-contrast', '#faint', '深色']]);
  assert.equal(visits['/dark'], 1);
  assert.deepEqual(Object.keys(page.images), ['light', 'dark']);
});

test('只在載入時判斷深淺色的產品，用 reloadPerScheme 重新打開', async () => {
  pages['/onload'] = '<p id="p">這段文字</p><script>if (matchMedia("(prefers-color-scheme: dark)").matches) p.style.cssText = "color:#333;background:#111"</script>';
  const scan = async (o) => (await scanPage(browser, config(o), site, target('/onload'), ['axe'])).findings.length;
  assert.equal(await scan({}), 0);
  assert.equal(await scan({ reloadPerScheme: true }), 1);
});

test('檢查中途出錯時，已經找到的問題不會消失', async () => {
  pages['/boom'] = '<p style="color:#ccc">看不清楚</p><script>throw new Error("boom")</script>';
  const { findings, error } = await scanPage(browser, { ...config(), widths: ['壞的寬度'] }, site, target('/boom'), ['axe', 'layout']);
  assert.ok(error);
  assert.deepEqual([...new Set(findings.map((f) => f.rule))].sort(), ['color-contrast', 'uncaught-error']);
});
