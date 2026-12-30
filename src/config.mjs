// 讀取並檢查 uxcheck.yml。所有相對路徑都以設定檔所在的資料夾為準。
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';

export const CHECKS = ['flows', 'axe', 'layout', 'lighthouse'];

const DEFAULTS = {
  viewport: { width: 390, height: 844 },
  widths: [320, 390, 768],
  colorSchemes: ['light', 'dark'],
  locale: 'zh-TW',
  timezone: 'Asia/Taipei',
  clock: null,
  reloadPerScheme: false,
  blockExternal: false,
  errorStorageKey: null,
  watchHosts: [],
  storageState: null,
  flows: [],
  pages: [{ name: '首頁', path: '/' }],
  lighthouse: { path: '/', runs: 3, minPerformance: 80, maxLcpMs: 2500, maxCls: 0.1 },
  baseline: 'uxcheck.baseline.json',
};

// 每個欄位的規則：[說明, 檢查函式]。打錯字或型別不對時要當場說清楚，不能默默改用預設值。
const text = ['文字', (v) => typeof v === 'string' && v !== ''];
const flag = ['true 或 false', (v) => typeof v === 'boolean'];
const size = ['大於 0 的整數', (v) => Number.isInteger(v) && v > 0];
const urlPath = ['以 / 開頭的路徑', (v) => typeof v === 'string' && v.startsWith('/')];
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const listOf = ([what, ok], min = 0) => [`清單${min ? `（至少 ${min} 項）` : ''}，每項是${what}`, (v) => Array.isArray(v) && v.length >= min && v.every(ok)];
const number = (min, max = Infinity) => [max === Infinity ? `不小於 ${min} 的數字` : `${min} 到 ${max} 的數字`, (v) => Number.isFinite(v) && v >= min && v <= max];

const FIELDS = {
  name: text, locale: text, timezone: text, baseline: text, errorStorageKey: text, storageState: text, blockExternal: flag, reloadPerScheme: flag,
  clock: ['看得懂的日期時間', (v) => !Number.isNaN(new Date(v).getTime())],
  widths: listOf(size, 1), colorSchemes: listOf(['light 或 dark', (v) => ['light', 'dark'].includes(v)], 1), flows: listOf(text),
  watchHosts: listOf(['主機名稱，例如 api.example.com（不含 https:// 和路徑）', (v) => typeof v === 'string' && /^[\w.-]+(:\d+)?$/.test(v)]),
  pages: listOf(['含有 name 和 path 的物件', isObject]),
  viewport: { width: size, height: size },
  serve: {
    dir: text, entry: text, command: text, timeoutMs: size,
    url: ['http 或 https 網址', (v) => typeof v === 'string' && /^https?:$/.test(URL.parse(v)?.protocol)],
    wrap: ['true、false 或 { lang }', (v) => typeof v === 'boolean' || (isObject(v) && Object.keys(v).every((k) => k === 'lang'))],
  },
  lighthouse: { path: urlPath, runs: size, minPerformance: number(0, 100), maxLcpMs: number(0), maxCls: number(0) },
};
const PAGE_FIELDS = { name: text, path: urlPath, click: listOf(text), waitFor: text };

const bad = (msg) => { throw new Error('設定檔有誤：' + msg); };

/** 對照規則檢查一層欄位；規則本身是物件時往內再查一層。留空（null）視為沒寫。 */
function check(raw, fields, where = '') {
  if (!isObject(raw)) bad(`「${where.slice(0, -1)}」必須是「欄位: 值」的形式`);
  for (const [key, value] of Object.entries(raw)) {
    const rule = Object.hasOwn(fields, key) ? fields[key] : bad(`不認得的欄位「${where}${key}」，可用的有 ${Object.keys(fields).join('、')}`);
    if (value === null || (key === 'lighthouse' && value === false)) continue; // lighthouse: false 代表關閉
    if (!Array.isArray(rule)) check(value, rule, `${where}${key}.`);
    else if (!rule[1](value)) bad(`「${where}${key}」必須是${rule[0]}`);
  }
  return withoutNull(raw);
}

export function loadConfig(file) {
  const abs = path.resolve(file);
  if (!fs.existsSync(abs)) throw new Error(`找不到設定檔 ${abs}`);
  return normalizeConfig(parse(fs.readFileSync(abs, 'utf8')) ?? {}, path.dirname(abs));
}

export function normalizeConfig(raw, root) {
  if (!isObject(raw)) bad('最外層必須是「欄位: 值」的形式');
  const c = { ...DEFAULTS, ...check(raw, FIELDS), root };
  c.name ||= path.basename(root);
  c.viewport = { ...DEFAULTS.viewport, ...withoutNull(raw.viewport) };
  c.lighthouse = raw.lighthouse === false ? null : { ...DEFAULTS.lighthouse, ...withoutNull(raw.lighthouse) };

  c.watchHosts = c.watchHosts.map((h) => h.toLowerCase());
  if (c.blockExternal && c.watchHosts.length) bad('blockExternal 會擋掉所有對外連線，不能和 watchHosts 一起用');
  if (c.storageState) {
    c.storageState = path.resolve(root, c.storageState);
    if (!fs.existsSync(c.storageState)) bad(`找不到 storageState 指定的登入狀態檔 ${c.storageState}`);
  }

  const s = withoutNull(raw.serve);
  if (s.command && !s.url) bad('serve.command 需要同時設定 serve.url');
  if (s.url && s.dir) bad('serve.url 和 serve.dir 只能擇一');
  c.serve = { dir: '.', entry: 'index.html', wrap: null, command: null, url: null, ...s };

  c.pages = c.pages.map((p, i) => {
    const page = check(p, PAGE_FIELDS, `pages 第 ${i + 1} 項.`);
    if (!page.name || !page.path) bad('每個 page 都要有 name 和 path');
    return { click: [], waitFor: null, ...page };
  });
  const names = c.pages.map((p) => p.name);
  const dup = names.find((n, i) => names.indexOf(n) !== i);
  if (dup) bad(`page 名稱重複：「${dup}」`);
  if (!c.widths.includes(c.viewport.width)) c.widths = [...c.widths, c.viewport.width].sort((a, b) => a - b);
  return c;
}

const withoutNull = (o) => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v !== null));
