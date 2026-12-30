// 登入後才看得到的畫面，以及產品呼叫其他來源 API 時的錯誤。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { cli, results, tempDir } from './helpers.mjs';

const page = (body, script) => `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>測試</title><link rel="icon" href="data:,"></head><body><main><h1>測試</h1>${body}</main><script>${script}</script></body></html>`;

async function listen(t, handler) {
  const server = http.createServer(handler);
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return `127.0.0.1:${server.address().port}`;
}

test('只回報 watchHosts 列出的主機，報告不寫出網址參數', async (t) => {
  const api = await listen(t, (q, r) => { r.writeHead(q.url.startsWith('/ok') ? 200 : 500, { 'access-control-allow-origin': '*' }); r.end('{}'); });
  const closed = await new Promise((ok) => { const s = http.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(`127.0.0.1:${port}`)); }); });
  const dir = tempDir(t), out = path.join(dir, 'out'), config = path.join(dir, 'uxcheck.yml');
  fs.writeFileSync(path.join(dir, 'index.html'), page('', `
    for (const u of ['http://${api}/orders?token=secret', 'http://${api}/ok', 'http://${closed}/down']) fetch(u).catch(() => {});
    const stop = new AbortController(); fetch('http://${api}/ok-cancelled', { signal: stop.signal }).catch(() => {}); stop.abort();`));
  const errors = async (yml) => {
    fs.writeFileSync(config, yml);
    const r = await cli('run', '-c', config, '-o', out, '--only', 'layout');
    assert.equal(r.code, 0, r.output);
    assert.ok(!fs.readFileSync(path.join(out, 'index.html'), 'utf8').includes('secret'));
    return results(out).findings.filter((f) => f.rule === 'http-error').map((f) => f.message).sort();
  };
  assert.deepEqual(await errors('name: x\n'), []);
  assert.deepEqual(await errors(`watchHosts: ["${api}", "${closed}"]\n`), [`載入失敗（HTTP 500）：${api}/orders`, `載入失敗（連不上）：${closed}/down`]);
});

test('storageState 讓檢查和自動體驗看得到登入後的畫面', async (t) => {
  const host = await listen(t, (q, r) => {
    const ok = /session=abc/.test(q.headers.cookie ?? '');
    r.writeHead(200, { 'content-type': 'text/html' });
    r.end(ok ? page('<p id="hello"></p><button id="more">看我的訂單</button><p id="orders"></p>', `
      document.querySelector('#hello').textContent = '嗨，' + localStorage.getItem('name');
      document.querySelector('#more').onclick = () => { document.querySelector('#orders').textContent = '訂單一'; };`) : page('<p>請先登入</p>', ''));
  });
  const dir = tempDir(t), out = path.join(dir, 'out'), config = path.join(dir, 'uxcheck.yml');
  const yml = `serve: { url: "http://${host}" }\npages:\n  - { name: 我的帳號, path: /, waitFor: "#hello" }\n`;
  fs.writeFileSync(config, yml);
  assert.equal((await cli('run', '-c', config, '-o', out, '--only', 'layout')).code, 1, '沒登入時走不到');

  fs.writeFileSync(path.join(dir, 'login.json'), JSON.stringify({
    cookies: [{ name: 'session', value: 'abc', domain: '127.0.0.1', path: '/', expires: -1, httpOnly: true, secure: false, sameSite: 'Lax' }],
    origins: [{ origin: `http://${host}`, localStorage: [{ name: 'name', value: '小明' }] }],
  }));
  fs.writeFileSync(config, yml + 'storageState: login.json\n');
  const run = await cli('run', '-c', config, '-o', out, '--only', 'layout');
  assert.equal(run.code, 0, run.output);

  const tour = path.join(dir, 'tour');
  const walk = await cli('explore', config, '--tour', tour, '--steps', '5');
  assert.equal(walk.code, 0, walk.output);
  const notes = fs.readFileSync(path.join(tour, 'tour.md'), 'utf8');
  assert.match(notes, /看我的訂單/);
  assert.ok(!notes.includes('請先登入'));
});
