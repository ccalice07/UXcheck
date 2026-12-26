import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cli, copyFixture, results, tempDir } from './helpers.mjs';

test('記成基準線後會通過，再改壞一處只擋新的那個', async (t) => {
  const dir = tempDir(t), out = path.join(dir, 'out'), config = copyFixture('broken', path.join(dir, 'site'));
  fs.writeFileSync(config, 'lighthouse: false\n'); // 只看頁面；流程中斷不能列入基準線
  assert.equal((await cli('run', '-c', config, '-o', out)).code, 1);
  assert.equal((await cli('baseline', '-c', config, '--from', path.join(out, 'results.json'))).code, 0);
  const again = await cli('run', '-c', config, '-o', out);
  assert.equal(again.code, 0, again.output);

  const html = path.join(dir, 'site/index.html');
  fs.writeFileSync(html, fs.readFileSync(html, 'utf8').replace('<ul id="list">', '<p id="new" style="color:#ccc">新的低對比文字</p><ul id="list">'));
  const { code, output } = await cli('run', '-c', config, '-o', out);
  assert.equal(code, 1, output);
  assert.match(output, /需要處理 1　/);
  assert.ok(results(out).findings.some((f) => f.selector === '#new'));
});

test('工具或設定出錯時回傳 2，不會假裝通過', async (t) => {
  const dir = tempDir(t);
  assert.equal((await cli('run', '-c', path.join(dir, 'none.yml'))).code, 2);
  assert.equal((await cli('run', '--only', 'typo')).code, 2);
  const config = copyFixture('good', path.join(dir, 'site'));
  fs.appendFileSync(config, 'typo: 1\n');
  const r = await cli('run', '-c', config, '-o', path.join(dir, 'out'));
  assert.equal(r.code, 2);
  assert.match(r.output, /typo/);
});

test('走不到的頁面和產品自己記下的錯誤都會擋', async (t) => {
  const dir = tempDir(t), site = path.join(dir, 'site'), out = path.join(dir, 'out');
  const config = copyFixture('good', site);
  fs.writeFileSync(config, 'errorStorageKey: errs\npages:\n  - { name: 首頁, path: / }\n  - { name: 不存在, path: /, click: ["#nope"] }\n');
  const html = path.join(site, 'index.html');
  fs.writeFileSync(html, fs.readFileSync(html, 'utf8').replace('<script>', `<script>localStorage.setItem('errs', '[{"where":"save","error":"quota"}]');`));
  const { code, output } = await cli('run', '-c', config, '-o', out, '--only', 'layout');
  assert.equal(code, 1, output);
  assert.match(output, /走不到「不存在」/);
  assert.match(output, /save：quota/);
});

test('只跑部分檢查的結果不能寫成基準線，原本的紀錄要留著', async (t) => {
  const dir = tempDir(t), out = path.join(dir, 'out'), config = copyFixture('good', path.join(dir, 'site'));
  const file = path.join(dir, 'site/uxcheck.baseline.json'), before = '{"known":[{"fingerprint":"x"}]}';
  fs.writeFileSync(file, before);
  assert.equal((await cli('run', '-c', config, '-o', out, '--only', 'layout')).code, 0);
  const r = await cli('baseline', '-c', config, '--from', path.join(out, 'results.json'));
  assert.equal(r.code, 2);
  assert.match(r.output, /缺少 flows、axe、lighthouse/);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
});
