import test from 'node:test';
import assert from 'node:assert/strict';
import { finding, mergeFindings } from '../../src/findings.mjs';
import { judge } from '../../src/gate.mjs';
import { renderHtml, renderSummary } from '../../src/report.mjs';
import { judgeSpeed, median } from '../../src/rules/lighthouse.mjs';

test('頁面內容不會變成報告裡的 HTML 或打亂表格', () => {
  const list = mergeFindings([finding({ rule: 'r', page: 'p', selector: '<img src=x>', category: 'layout', level: 'fail', message: '<script>a|b' })]);
  const r = { name: 'n', at: '2026-12-25T00:00:00Z', flows: [], pages: [], speed: null, toolErrors: [], ...judge(list, new Set(), []) };
  const html = renderHtml(r);
  assert.ok(!html.includes('<script>') && !html.includes('<img src=x>'));
  const row = renderSummary(r).split('\n').find((l) => l.includes('script'));
  assert.ok(row.includes('a\\|b') && !row.includes('<script>'));
});

test('速度取中位數，低於門檻只提醒', () => {
  const s = median([{ score: 95, lcpMs: 1 }, { score: 60, lcpMs: 4000, tbtMs: 0, cls: 0.2 }, { score: 40, lcpMs: 9 }]);
  assert.equal(s.score, 60);
  const out = judgeSpeed(s, { minPerformance: 80, maxLcpMs: 2500, maxCls: 0.1 });
  assert.deepEqual(out.map((f) => f.rule), ['performance-score', 'lcp', 'cls']);
  assert.ok(out.every((f) => f.level === 'warn'));
});
