import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { cli, fixture, results, tempDir } from './helpers.mjs';

test('埋在 fixtures/broken 的 6 個問題全部抓到', async (t) => {
  const out = tempDir(t);
  const { code, output } = await cli('run', '-c', path.join(fixture('broken'), 'uxcheck.yml'), '-o', out, '--only', 'flows,axe,layout');
  assert.equal(code, 1, output);
  const { findings } = results(out);
  const has = (rule, level, selector) => assert.ok(findings.some((f) => f.rule === rule && f.level === level && (!selector || f.selector.includes(selector))), `沒抓到 ${rule}\n${output}`);
  has('color-contrast', 'fail', '.faint'); // 1
  has('label', 'fail', '#what');           // 2
  has('overflow-main', 'fail', 'div');     // 3
  has('dead-click', 'warn', '#share');     // 4
  has('uncaught-error', 'fail');           // 5
  has('flow-broken', 'fail', '按新增並看到它'); // 6
});
