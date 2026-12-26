import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import http from 'node:http';
import { normalizeConfig } from '../../src/config.mjs';
import { startServer } from '../../src/serve.mjs';

const root = path.resolve(import.meta.dirname, '../../fixtures/good');

test('外殼只包首頁，且讀不到資料夾以外的檔案', async (t) => {
  const s = await startServer(normalizeConfig({ serve: { wrap: { lang: 'en' } } }, root));
  t.after(() => s.close());
  assert.match(await (await fetch(s.origin + '/')).text(), /^<!doctype html><html lang="en">/);
  assert.equal((await fetch(s.origin + '/nope.html')).status, 404);
  const status = await new Promise((ok) => http.get(s.origin + '/..%2f..%2fpackage.json', (r) => { r.resume(); ok(r.statusCode); }));
  assert.equal(status, 403);
});

test('啟動指令自己結束時，回報原因而不是一直等', async () => {
  await assert.rejects(startServer(normalizeConfig({ serve: { command: 'echo boom; exit 3', url: 'http://127.0.0.1:9' } }, root)), /提前結束[\s\S]*boom/);
});

test('啟動指令正常時等到網址打得開，關閉後就連不上', async () => {
  const url = `http://127.0.0.1:${await freePort()}`;
  const command = `node -e "require('http').createServer((q, r) => r.end('ok')).listen(${new URL(url).port}, '127.0.0.1')"`;
  const s = await startServer(normalizeConfig({ serve: { command, url } }, root));
  assert.equal(await (await fetch(s.origin)).text(), 'ok');
  await s.close();
  await assert.rejects(fetch(url));
});

test('網址已被其他程式占用時直接報錯，不會檢查到別的產品', async (t) => {
  const other = http.createServer((q, r) => r.end('old'));
  await new Promise((ok) => other.listen(0, '127.0.0.1', ok));
  t.after(() => { other.closeAllConnections(); other.close(); });
  const url = `http://127.0.0.1:${other.address().port}`;
  await assert.rejects(startServer(normalizeConfig({ serve: { command: 'sleep 5', url } }, root)), /已經有程式在執行/);
});

test('伺服器接了連線卻不回應時，時間到就放棄', async () => {
  const url = `http://127.0.0.1:${await freePort()}`, began = Date.now();
  const command = `node -e "require('http').createServer(() => {}).listen(${new URL(url).port}, '127.0.0.1')"`;
  await assert.rejects(startServer(normalizeConfig({ serve: { command, url, timeoutMs: 1500 } }, root)), /仍打不開/);
  assert.ok(Date.now() - began < 6000);
  await assert.rejects(fetch(url));
});

function freePort() {
  return new Promise((ok) => { const s = http.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
}
