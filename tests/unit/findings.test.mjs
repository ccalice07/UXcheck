import test from 'node:test';
import assert from 'node:assert/strict';
import { detailOf, finding, groupIssues, mergeFindings, parseImport } from '../../src/findings.mjs';

const f = (o = {}) => finding({ rule: 'r', page: '首頁', selector: '#a', category: 'accessibility', message: 'm', ...o });

test('清單位移不會改變指紋，換規則、頁面或元素才會', () => {
  assert.equal(f({ selector: 'li:nth-child(2) > b' }).fingerprint, f({ selector: 'li:nth-child(9) > b' }).fingerprint);
  assert.equal(f({ selector: 'button[title="牛肉麵"] > small' }).fingerprint, f({ selector: 'button[title="便當"] > small' }).fingerprint);
  for (const o of [{ rule: 'x' }, { page: '飲食' }, { selector: '#b' }]) assert.notEqual(f(o).fingerprint, f().fingerprint);
});

test('深淺色各看到同樣 3 處，合併後是 3 處而不是 6 處', () => {
  const nodes = ['淺色', '深色'].flatMap((c) => [1, 2, 3].map((i) => f({ selector: `li:nth-child(${i})`, contexts: [c] })));
  const [m, ...rest] = mergeFindings(nodes);
  assert.equal(rest.length, 0);
  assert.equal(m.count, 3);
  assert.deepEqual(m.contexts, ['淺色', '深色']);
});

test('合併時保留較嚴重的等級', () => {
  const [m] = mergeFindings([f({ severity: 'minor' }), f({ severity: 'critical', level: 'fail' })]);
  assert.equal(m.severity, 'critical');
  assert.equal(m.level, 'fail');
});

test('真人和規則都發現的元素排在前面，但不改變是否擋提交', () => {
  const human = parseImport([{ source: 'human', page: '首頁', selector: '#b', category: 'accessibility', message: '看不清楚' }], 'x.json');
  const list = mergeFindings([f({ selector: '#a' }), f({ selector: '#b' }), ...human]);
  assert.equal(list[0].selector, '#b');
  assert.deepEqual([...list[0].sources].sort(), ['human', 'rule']);
  assert.ok(list.every((x) => x.level === 'warn'));
});

test('共用選單在兩頁出現，報告合成一項', () => {
  const [g, ...rest] = groupIssues(mergeFindings([f(), f({ page: '飲食' })]));
  assert.equal(rest.length, 0);
  assert.equal(g.pages.length, 2);
});

test('匯入資料格式錯誤時指出第幾筆', () => {
  const ok = { source: 'ai', page: '首頁', category: 'flow', message: 'm' };
  assert.equal(parseImport([ok], 'x')[0].level, 'warn');
  assert.throws(() => parseImport({}, 'x'), /陣列/);
  assert.throws(() => parseImport([ok, { ...ok, source: 'rule' }], 'x'), /第 2 筆/);
  assert.throws(() => parseImport([{ ...ok, category: '?' }], 'x'), /category/);
  assert.throws(() => parseImport([{ ...ok, count: 0 }], 'x'), /count/);
});

test('同一組顏色造成的對比問題，報告合成一項', () => {
  const c = (selector, cause) => f({ rule: 'color-contrast', selector, evidence: { cause } });
  const groups = groupIssues(mergeFindings([c('#a', 'x/y'), c('#b', 'x/y'), c('#c', 'x/z')]));
  assert.deepEqual(groups.map((g) => g.selectors.length).sort(), [1, 2]);
});

test('同一排按鈕都有問題時，每一處的元素和文字都留著', () => {
  const cut = (n, text) => f({ rule: 'text-cut', category: 'layout', selector: `#nav > button:nth-of-type(${n})`, evidence: { texts: [text] } });
  const [g, ...rest] = groupIssues(mergeFindings([cut(1, '週報'), cut(2, '目標與設定')]));
  assert.equal(rest.length, 0);
  assert.equal(g.selectors.length, 2);
  assert.equal(detailOf(g), '「週報」、「目標與設定」');
});
