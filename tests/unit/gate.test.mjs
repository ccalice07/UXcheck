import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { finding, mergeFindings } from '../../src/findings.mjs';
import { judge, readBaseline, writeBaseline } from '../../src/gate.mjs';

const f = (o = {}) => finding({ rule: 'r', page: 'p', selector: '#a', category: 'accessibility', level: 'fail', message: 'm', ...o });
const none = new Set();

test('結束代碼：0 通過、1 產品問題、2 工具錯誤，產品問題優先', () => {
  assert.equal(judge([], none, []).exitCode, 0);
  assert.equal(judge([f({ level: 'warn' })], none, []).exitCode, 0);
  assert.equal(judge([f()], none, []).exitCode, 1);
  assert.equal(judge([], none, [{}]).exitCode, 2);
  assert.equal(judge([f()], none, [{}]).exitCode, 1);
});

test('基準線只放過舊問題，流程中斷永遠會擋', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uxcheck-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const file = path.join(dir, 'b.json');
  const old = f(), broken = f({ rule: 'flow-broken', alwaysFail: true });
  const human = f({ rule: 'h', source: 'human', level: 'warn' });
  assert.equal(readBaseline(file).size, 0);
  assert.equal(writeBaseline(file, mergeFindings([old, broken, human])), 1);
  const base = readBaseline(file);
  assert.equal(judge([old], base, []).exitCode, 0);
  assert.equal(judge([old], base, []).known.length, 1);
  assert.deepEqual(judge([old, f({ selector: '#new' })], base, []).failures.map((x) => x.selector), ['#new']);
  assert.equal(judge([broken], base, []).exitCode, 1);
});
