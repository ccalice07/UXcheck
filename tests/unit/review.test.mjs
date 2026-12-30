import assert from 'node:assert/strict';
import test from 'node:test';
import { parseReview, renderReview } from '../../src/review.mjs';
import { closest } from '../../src/explore.mjs';

const screen = (id, title, route = []) => ({ id, title, start: '/', route, shots: [] });
const tour = { name: '小店', at: '2026-01-15T00:00:00Z', screens: [screen(1, '首頁'), screen(2, '訂單', ['點「訂單」'])], steps: [], tasks: [], skipped: [], untried: [] };
const good = () => ({
  by: 'AI 模擬', persona: '第一次來的客人', summary: '整體順手',
  pros: [{ title: '一眼看到重點', why: '數字很大', screens: [1] }],
  cons: [
    { priority: 'low', title: '小問題', why: '有點擠', fix: '加大間距', screens: [2] },
    { priority: 'high', title: '<b>大問題</b>', why: '找不到按鈕', fix: '放到上面', screens: [1, 2] },
  ],
  screens: [{ name: '逛一圈', screens: [1, 2], feeling: '看得懂', pros: [], cons: [] }],
});

test('報告先列嚴重的缺點，文字不會被當成 HTML', () => {
  const html = renderReview(tour, parseReview(good(), tour), () => '');
  assert.ok(html.indexOf('大問題') < html.indexOf('小問題'));
  assert.ok(html.includes('&lt;b&gt;大問題') && !html.includes('<b>大問題'));
  assert.match(html, /AI 模擬/);
  for (const [, id] of html.matchAll(/href="#(\w+)"/g)) assert.ok(html.includes(`id="${id}"`), `連結 #${id} 沒有目的地`);
});

test('沒有根據或漏寫的感想不能做成報告', () => {
  const broken = (change) => { const r = good(); change(r); return () => parseReview(r, tour); };
  assert.throws(broken((r) => { r.screens[0].screens = [1]; }), /還有畫面沒寫感想：2/);
  assert.throws(broken((r) => { r.cons[0].screens = [9]; }), /不存在的畫面 9/);
  assert.throws(broken((r) => { r.pros[0].screens = []; }), /沒有寫是在哪個畫面/);
  assert.throws(broken((r) => { delete r.cons[0].fix; }), /cons 第 1 項 的 fix/);
  assert.throws(broken((r) => { r.cons[0].priority = '高'; }), /priority/);
});

test('多一筆資料仍是同一個畫面，選單打開了就不是', () => {
  const marks = ['首頁', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
  const home = { path: '/', modal: false, marks };
  assert.equal(closest([home], { path: '/', modal: false, marks: [...marks, '新的一筆'] }), home);
  assert.equal(closest([home], { path: '/', modal: false, marks: [...marks, '選單 1', '選單 2', '選單 3'] }), null);
  assert.equal(closest([home], { path: '/', modal: true, marks }), null);
});
