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
