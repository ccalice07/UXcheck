import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';
import { cli, fixture, tempDir } from './helpers.mjs';
import { explore } from '../../src/explore.mjs';
import { normalizeConfig } from '../../src/config.mjs';

const page = fs.readFileSync(path.join(fixture('tour'), 'index.html'));

/** 自己開伺服器，才知道瀏覽器真的送出了哪些請求。 */
async function shop(t) {
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push(`${req.method} ${req.url}`);
    if (req.url === '/') res.writeHead(200, { 'Content-Type': 'text/html' }).end(page);
    else res.writeHead(req.url === '/favicon.ico' ? 404 : 200).end();
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { origin: `http://127.0.0.1:${server.address().port}`, requests };
}

test('自己走遍每個畫面，抓到沒反應的按鈕，不碰危險的按鈕', async (t) => {
  const { origin, requests } = await shop(t), out = tempDir(t);
  const { code, output } = await cli('explore', origin, '--tour', out);
  assert.equal(code, 0, output);
  const tour = JSON.parse(fs.readFileSync(path.join(out, 'tour.json'), 'utf8'));

  const titles = tour.screens.map((s) => s.title);
  for (const name of ['首頁', '訂單', '會員', '客服', '謝謝']) assert.ok(titles.some((x) => x.startsWith(name)), `沒走到 ${name}：${titles}`);
  assert.deepEqual(tour.steps.filter((s) => s.problem).map((s) => [s.action, s.problem]), [['點「優惠券」', '點了沒有反應']]);
  assert.deepEqual(tour.untried, []);

  assert.ok(requests.includes('GET /log/inner.txt'), '收合區塊展開後，裡面的按鈕也要試');
  assert.ok(requests.includes('POST /save'), '本機的產品要真的填表送出');
  assert.ok(!requests.includes('GET /log/wipe.txt'), '不能按刪除');
  assert.deepEqual(new Set(tour.skipped.map((s) => s.name)), new Set(['刪除全部資料', '清除紀錄', '外部網站']));

  const md = fs.readFileSync(path.join(out, 'tour.md'), 'utf8');
  for (const s of tour.screens) for (const f of s.shots) { assert.ok(fs.statSync(path.join(out, f)).size > 0); assert.ok(md.includes(f)); }
});

test('線上網站不填欄位，也不送出資料', async (t) => {
  const { origin, requests } = await shop(t);
  // 用一個不是本機的網域指到測試伺服器，走的就是線上網站的規則。
  const url = origin.replace('127.0.0.1', 'shop.test');
  const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP shop.test 127.0.0.1', '--no-proxy-server'] });
  t.after(() => browser.close());
  const tour = await explore({ browser, config: normalizeConfig({ serve: { url } }, process.cwd()), server: { origin: url }, starts: ['/'], limit: 60 });

  assert.ok(tour.screens.some((s) => s.title.startsWith('訂單')), '還是要能到處看');
  assert.ok(!tour.steps.some((s) => s.action.startsWith('填寫')));
  assert.ok(tour.skipped.some((s) => s.name === '送出名字'));
  assert.deepEqual(requests.filter((r) => !r.startsWith('GET') || /form|wipe/.test(r)), []);
});

test('目標沒有網頁可以打開時，說明要怎麼做', async (t) => {
  const dir = tempDir(t);
  const { code, output } = await cli('explore', dir, '--tour', path.join(dir, 'out'));
  assert.equal(code, 2);
  assert.match(output, /請先啟動或打包/);
});
