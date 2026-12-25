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
  blockExternal: false,
  errorStorageKey: null,
  flows: [],
  pages: [{ name: '首頁', path: '/' }],
  lighthouse: { path: '/', runs: 3, minPerformance: 80, maxLcpMs: 2500, maxCls: 0.1 },
  baseline: 'uxcheck.baseline.json',
};

const known = new Set([...Object.keys(DEFAULTS), 'name', 'serve']);

export function loadConfig(file) {
  const abs = path.resolve(file);
  if (!fs.existsSync(abs)) throw new Error(`找不到設定檔 ${abs}`);
  return normalizeConfig(parse(fs.readFileSync(abs, 'utf8')) ?? {}, path.dirname(abs));
}

export function normalizeConfig(raw, root) {
  const bad = (msg) => { throw new Error('設定檔有誤：' + msg); };
  for (const key of Object.keys(raw)) if (!known.has(key)) bad(`不認得的欄位「${key}」`);
  const c = { ...DEFAULTS, ...raw, root };
  c.name ||= path.basename(root);
  c.lighthouse = raw.lighthouse === false ? null : { ...DEFAULTS.lighthouse, ...raw.lighthouse };

  const s = raw.serve ?? {};
  if (s.command && !s.url) bad('serve.command 需要同時設定 serve.url');
  if (s.url && s.dir) bad('serve.url 和 serve.dir 只能擇一');
  c.serve = { dir: '.', entry: 'index.html', wrap: null, command: null, url: null, ...s };

  if (!Array.isArray(c.pages) || !Array.isArray(c.flows)) bad('pages 和 flows 必須是清單');
  c.pages = c.pages.map((p) => {
    if (!p?.name || !p?.path) bad('每個 page 都要有 name 和 path');
    return { click: [], waitFor: null, ...p };
  });
  const names = c.pages.map((p) => p.name);
  const dup = names.find((n, i) => names.indexOf(n) !== i);
  if (dup) bad(`page 名稱重複：「${dup}」`);
  if (!c.widths.includes(c.viewport.width)) c.widths = [...c.widths, c.viewport.width].sort((a, b) => a - b);
  return c;
}
