import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const ROOT = path.resolve(import.meta.dirname, '../..');
export const fixture = (name) => path.join(ROOT, 'fixtures', name);

export function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uxcheck-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** 用真正的指令執行，連結束代碼一起驗證。 */
export function cli(...args) {
  return new Promise((ok) => {
    const p = spawn(process.execPath, [path.join(ROOT, 'bin/uxcheck.mjs'), ...args]);
    let output = '';
    for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { output += d; });
    p.on('close', (code) => ok({ code, output }));
  });
}

export const results = (out) => JSON.parse(fs.readFileSync(path.join(out, 'results.json'), 'utf8'));
export const copyFixture = (name, to) => { fs.cpSync(fixture(name), to, { recursive: true }); return path.join(to, 'uxcheck.yml'); };
