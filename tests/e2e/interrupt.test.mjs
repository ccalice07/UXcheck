import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { ROOT, tempDir } from './helpers.mjs';

const up = (url) => fetch(url).then(() => true, () => false);
const until = async (ok) => { for (let i = 0; i < 100; i++) { if (await ok()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };

// 啟動中：伺服器回 503，工具還在等。檢查中：伺服器正常，瀏覽器已經打開。
for (const [when, status] of [['產品還在啟動', 503], ['檢查進行中', 200]]) {
  test(`${when}時按 Ctrl+C，不會留下產品的伺服器`, async (t) => {
    const dir = tempDir(t), config = path.join(dir, 'uxcheck.yml');
    const port = await new Promise((ok) => { const s = http.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
    const url = `http://127.0.0.1:${port}`;
    fs.writeFileSync(path.join(dir, 'srv.mjs'), `import http from 'node:http'; http.createServer((q, r) => { r.writeHead(${status}, { 'content-type': 'text/html' }).end('<h1>x</h1><script>setInterval(() => document.body.append("."), 100)</script>'); }).listen(${port}, '127.0.0.1');`);
    fs.writeFileSync(config, `serve: { command: node srv.mjs, url: "${url}" }\nlighthouse: false\n`);
    const p = spawn(process.execPath, [path.join(ROOT, 'bin/uxcheck.mjs'), 'run', '-c', config, '-o', path.join(dir, 'out')], { stdio: 'ignore' });
    const ended = new Promise((ok) => p.on('exit', ok));
    assert.ok(await until(() => up(url)));
    await new Promise((r) => setTimeout(r, 1500));
    p.kill('SIGINT');
    assert.notEqual(await ended, 0);
    assert.ok(await until(async () => !(await up(url))));
  });
}
