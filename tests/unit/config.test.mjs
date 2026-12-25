import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig } from '../../src/config.mjs';

test('空設定也能用，名稱取資料夾', () => {
  const c = normalizeConfig({}, '/x/my-app');
  assert.equal(c.name, 'my-app');
  assert.equal(c.lighthouse.runs, 3);
  assert.equal(c.pages[0].path, '/');
});

test('只改一個 Lighthouse 門檻，其他保留預設；設 false 可關閉', () => {
  assert.deepEqual(normalizeConfig({ lighthouse: { minPerformance: 50 } }, '/x').lighthouse, { path: '/', runs: 3, minPerformance: 50, maxLcpMs: 2500, maxCls: 0.1 });
  assert.equal(normalizeConfig({ lighthouse: false }, '/x').lighthouse, null);
});

test('主要寬度一定會檢查', () => {
  assert.deepEqual(normalizeConfig({ viewport: { width: 412, height: 900 } }, '/x').widths, [320, 390, 412, 768]);
});

test('打錯字或缺欄位會說清楚', () => {
  assert.throws(() => normalizeConfig({ page: [] }, '/x'), /不認得.*page/);
  assert.throws(() => normalizeConfig({ pages: [{ name: 'a' }] }, '/x'), /path/);
  assert.throws(() => normalizeConfig({ pages: [{ name: 'a', path: '/' }, { name: 'a', path: '/b' }] }, '/x'), /重複/);
  assert.throws(() => normalizeConfig({ serve: { command: 'x' } }, '/x'), /serve\.url/);
});
