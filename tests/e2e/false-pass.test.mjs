// 最糟的錯誤是「其實沒檢查到，卻顯示通過」。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { cli, copyFixture, results, tempDir } from './helpers.mjs';

const html = (title) => `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title></head><body><main><h1>${title}</h1></main></body></html>`;

test('404 和 500 的錯誤頁就算長得正常，頁面和流程都要擋下', async (t) => {
  const server = http.createServer((q, r) => { r.writeHead(q.url === '/500' ? 500 : 404, { 'content-type': 'text/html' }); r.end(html('出了點問題')); });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const dir = tempDir(t), out = path.join(dir, 'out'), config = path.join(dir, 'uxcheck.yml');
  fs.writeFileSync(path.join(dir, 'flow.mjs'), "export default { name: '打開', run: ({ step }) => step('看', async () => {}) };");
  fs.writeFileSync(config, `serve: { url: "http://127.0.0.1:${server.address().port}" }\nflows: [flow.mjs]\npages:\n  - { name: 不見了, path: /404 }\n  - { name: 壞了, path: /500 }\n`);
  const { code, output } = await cli('run', '-c', config, '-o', out, '--only', 'flows,axe,layout');
  assert.equal(code, 1, output);
  const { findings } = results(out);
  assert.deepEqual(findings.filter((f) => f.rule === 'page-unreachable').map((f) => f.page).sort(), ['不見了', '壞了'].sort());
  assert.ok(findings.some((f) => f.rule === 'flow-broken'));
  assert.match(output, /HTTP 404/);
});

test('沒有任何檢查可跑時回傳 2', async (t) => {
  const dir = tempDir(t), config = copyFixture('good', path.join(dir, 'site')), out = path.join(dir, 'out');
  fs.writeFileSync(config, 'pages: []\nlighthouse: false\n');
  for (const args of [[], ['--only', 'flows']]) {
    const r = await cli('run', '-c', config, '-o', out, ...args);
    assert.equal(r.code, 2, r.output);
    assert.match(r.output, /沒有任何檢查/);
  }
});
