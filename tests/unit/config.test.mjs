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

test('內層欄位打錯字或型別不對也會說清楚，不會默默改用預設值', () => {
  const wrong = [
    [{ serve: { dri: 'dist' } }, /serve\.dri/], [{ lighthouse: { minPerfomance: 95 } }, /lighthouse\.minPerfomance/],
    [{ pages: [{ name: 'a', path: '/', waitfor: '#x' }] }, /第 1 項\.waitfor/], [{ pages: [{ name: 'a', path: '/', click: '#x' }] }, /click.*清單/],
    [{ pages: [{ name: 'a', path: 'about' }] }, /以 \/ 開頭/], [{ widths: 320 }, /widths.*清單/], [{ colorSchemes: [] }, /colorSchemes.*至少 1 項/],
    [{ lighthouse: { runs: 0 } }, /runs.*大於 0/], [{ serve: { url: 'localhost:3000' } }, /serve\.url.*http/], [{ clock: '昨天' }, /clock/], [[], /最外層/],
  ];
  for (const [raw, message] of wrong) assert.throws(() => normalizeConfig(raw, '/x'), message, JSON.stringify(raw));
});

test('只寫 viewport 的寬度時，高度用預設；留空的欄位視為沒寫', () => {
  assert.deepEqual(normalizeConfig({ viewport: { width: 412 } }, '/x').viewport, { width: 412, height: 844 });
  const c = normalizeConfig({ serve: null, lighthouse: null, widths: null }, '/x');
  assert.deepEqual([c.serve.dir, c.lighthouse.runs, c.widths], ['.', 3, [320, 390, 768]]);
});

test('watchHosts 和 storageState 寫錯會當場說清楚', () => {
  assert.throws(() => normalizeConfig({ watchHosts: ['https://api.example.com'] }, '/x'), /watchHosts.*主機名稱/);
  assert.throws(() => normalizeConfig({ watchHosts: ['api.example.com'], blockExternal: true }, '/x'), /不能和 watchHosts 一起用/);
  assert.throws(() => normalizeConfig({ storageState: 'none.json' }, '/x'), /找不到 storageState.*none\.json/);
  assert.deepEqual(normalizeConfig({ watchHosts: ['API.example.com:8080'] }, '/x').watchHosts, ['api.example.com:8080']);
  assert.equal(normalizeConfig({ storageState: 'package.json' }, process.cwd()).storageState, `${process.cwd()}/package.json`);
});
