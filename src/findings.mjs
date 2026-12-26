// Finding 是所有檢查共用的格式；三種來源（規則、流程、匯入）都先轉成它再合併。
import crypto from 'node:crypto';

export const SOURCES = ['flow', 'rule', 'ai', 'human'];
export const CATEGORIES = { flow: '操作流程', accessibility: '無障礙', layout: '畫面排版', speed: '速度', error: '錯誤' };
const SEVERITIES = ['critical', 'serious', 'moderate', 'minor'];

// 清單多一筆時 nth-child 會位移，title 則常是資料內容；指紋若包含它們，舊問題會被誤認成新問題。
export const normalizeSelector = (s) => (s ?? '').replace(/:nth-(child|of-type)\(\d+\)|\[title="(?:[^"\\]|\\.)*"\]/g, '').replace(/\s+/g, ' ').trim();

export const fingerprint = (f) => crypto.createHash('sha256')
  .update([f.rule, f.page, normalizeSelector(f.selector)].join('\u0000')).digest('hex').slice(0, 16);

/** level: 'fail' 會擋提交，'warn' 只提醒。alwaysFail 的問題不能被基準線蓋掉。 */
export function finding(f) {
  const full = {
    source: 'rule', selector: '', severity: 'moderate', level: 'warn', alwaysFail: false,
    evidence: {}, contexts: [], count: 1, ...f,
  };
  full.fingerprint = fingerprint(full);
  return full;
}

/** 同一條規則、同頁、同元素只留一筆，並記下在哪些情境（深色、寬度）出現。 */
export function mergeFindings(list) {
  const map = new Map(), tallies = new Map();
  for (const f of list) {
    const old = map.get(f.fingerprint);
    const where = f.contexts.join();
    if (!old) {
      map.set(f.fingerprint, { ...f, sources: [f.source], contexts: [...f.contexts], selectors: f.selector ? [f.selector] : [] });
      tallies.set(f.fingerprint, { [where]: f.count });
      continue;
    }
    // 同一情境重複代表多個同類元素；不同情境（深色、其他寬度）則是同一批元素再看一次，所以取最大值。
    const tally = tallies.get(f.fingerprint);
    tally[where] = (tally[where] ?? 0) + f.count;
    old.count = Math.max(...Object.values(tally));
    old.contexts.push(...f.contexts.filter((c) => !old.contexts.includes(c)));
    if (!old.sources.includes(f.source)) old.sources.push(f.source);
    if (rank(f) < rank(old)) old.severity = f.severity;
    if (f.level === 'fail') old.level = 'fail';
    old.alwaysFail ||= f.alwaysFail;
    if (f.selector) old.selectors = union(old.selectors, [f.selector]);
    old.evidence = { ...f.evidence, ...old.evidence, ...unionTexts(old, f) };
  }
  return corroborate([...map.values()]);
}

const union = (a, b) => [...new Set([...a, ...b])];
const unionTexts = (a, b) => (a.evidence.texts || b.evidence.texts ? { texts: union(a.evidence.texts ?? [], b.evidence.texts ?? []) } : {});

/** 給人看的補充說明；同一個問題出現在多處時，列出每一處的文字。 */
export function detailOf({ evidence: { detail, texts } }, max = 5) {
  if (detail || !texts?.length) return detail ?? '';
  return texts.slice(0, max).map((t) => `「${t}」`).join('、') + (texts.length > max ? `等 ${texts.length} 處` : '');
}

const rank = (f) => SEVERITIES.indexOf(f.severity);
const spot = (f) => [f.page, normalizeSelector(f.selector), f.category].join('\u0000');

/** 同頁、同元素、同類別被多種來源發現時，互相標記，排序時往前。 */
function corroborate(list) {
  const seen = new Map();
  for (const f of list) {
    if (!f.selector) continue;
    seen.set(spot(f), new Set([...(seen.get(spot(f)) ?? []), ...f.sources]));
  }
  for (const f of list) if (f.selector) f.sources = [...seen.get(spot(f))];
  return list.sort((a, b) => (a.level === 'fail' ? 0 : 1) - (b.level === 'fail' ? 0 : 1)
    || b.sources.length - a.sources.length || rank(a) - rank(b)
    || a.page.localeCompare(b.page) || a.rule.localeCompare(b.rule) || a.selector.localeCompare(b.selector));
}

/** 報告用：同一個原因只列一項。共用元素（選單）或同一組顏色會在很多地方重複出現，但只要改一次。 */
export function groupIssues(list) {
  const map = new Map();
  for (const f of list) {
    const shared = f.category === 'accessibility' || f.category === 'layout';
    const key = shared ? [f.rule, f.evidence.cause ?? normalizeSelector(f.selector)].join('\u0000') : f.fingerprint;
    const g = map.get(key) ?? { ...f, pages: [], contexts: [], sources: [], selectors: [] };
    map.set(key, g);
    for (const [to, from] of [['pages', [f.page]], ['contexts', f.contexts], ['sources', f.sources], ['selectors', f.selectors]]) g[to] = union(g[to], from);
    g.evidence = { ...g.evidence, ...unionTexts(g, f) };
    g.grew ||= f.grew;
  }
  return [...map.values()];
}

/** 匯入的資料只能是 AI 或真人，而且一律只提醒：這些觀察不夠穩定，不該擋提交。 */
export function parseImport(data, name) {
  if (!Array.isArray(data)) throw new Error(`${name} 必須是 JSON 陣列`);
  return data.map((d, i) => {
    const bad = (msg) => { throw new Error(`${name} 第 ${i + 1} 筆：${msg}`); };
    if (!['ai', 'human'].includes(d?.source)) bad('source 必須是 ai 或 human');
    if (!d.page || !d.message) bad('缺少 page 或 message');
    if (!(d.category in CATEGORIES)) bad(`category 必須是 ${Object.keys(CATEGORIES).join('、')}`);
    if (d.severity && !SEVERITIES.includes(d.severity)) bad(`severity 必須是 ${SEVERITIES.join('、')}`);
    if (d.count !== undefined && !(Number.isInteger(d.count) && d.count > 0)) bad('count 必須是正整數');
    return finding({
      source: d.source, rule: d.rule ?? `${d.source}:${d.message}`, page: d.page, selector: d.selector ?? '',
      category: d.category, severity: d.severity ?? 'moderate', level: 'warn', message: d.message,
      fix: d.fix, count: d.count ?? 1,
    });
  });
}
