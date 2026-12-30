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

test('同一排按鈕多壞一個，指紋相同也要擋；變少或舊版基準線則不擋', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uxcheck-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const file = path.join(dir, 'b.json');
  const row = (...n) => mergeFindings(n.map((i) => f({ selector: `#nav > button:nth-of-type(${i})` })));
  writeBaseline(file, row(1, 2));
  const base = readBaseline(file);
  assert.equal(judge(row(1, 2), base, []).exitCode, 0);
  assert.equal(judge(row(1), base, []).exitCode, 0);
  const more = judge(row(1, 2, 3), base, []);
  assert.equal(more.exitCode, 1);
  assert.equal(more.failures[0].grew, true);

  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const k of data.known) delete k.count;
  fs.writeFileSync(file, JSON.stringify(data));
  assert.equal(judge(row(1, 2, 3), readBaseline(file), []).exitCode, 0);
});

test('沒再出現的舊問題只在完整跑完時才列出，沒看到不等於修好', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uxcheck-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const file = path.join(dir, 'b.json'), a = f(), b = f({ selector: '#b', message: '對比不足' });
  writeBaseline(file, mergeFindings([a, b]));
  const base = readBaseline(file);
  assert.deepEqual(judge([a], base, [], true).fixed.map((k) => [k.selector, k.message]), [['#b', '對比不足']]);
  assert.deepEqual(judge([a, b], base, [], true).fixed, []);
  assert.deepEqual(judge([a], base, []).fixed, [], '用 --only 只跑一部分');
  assert.deepEqual(judge([a], base, [{}], true).fixed, [], '有檢查沒跑完');
  assert.deepEqual(judge([a, f({ rule: 'page-unreachable', alwaysFail: true })], base, [], true).fixed, [], '有頁面走不到');
});
