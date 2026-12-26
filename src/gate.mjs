// 通過或失敗的判定，以及「只擋新增問題」的基準線。
import fs from 'node:fs';

// 這兩類的指紋不含元素位置，同一排按鈕會共用一個指紋，所以還要比數量，才看得出多壞了一個。
const COUNTED = new Set(['accessibility', 'layout']);

export function readBaseline(file) {
  if (!fs.existsSync(file)) return new Map();
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(data.known)) throw new Error(`基準線檔案格式不對：${file}`);
  return new Map(data.known.map((k) => [k.fingerprint, k.count ?? Infinity])); // 舊版基準線沒有數量，維持原本的判定
}

export function writeBaseline(file, findings) {
  const known = findings.filter((f) => !f.alwaysFail && !['ai', 'human'].includes(f.source))
    .map(({ fingerprint, rule, page, selector, count }) => ({ fingerprint, rule, page, selector, count }))
    .sort((a, b) => a.fingerprint.localeCompare(b.fingerprint));
  fs.writeFileSync(file, JSON.stringify({ known }, null, 2) + '\n');
  return known.length;
}

/** 產品問題優先於工具錯誤：有確定的產品問題時，就算某項檢查沒跑完也回報 1。 */
export function judge(findings, baseline, toolErrors) {
  const items = findings.map((f) => {
    const listed = !f.alwaysFail && baseline.has(f.fingerprint);
    const grew = listed && COUNTED.has(f.category) && f.count > baseline.get(f.fingerprint);
    return { ...f, known: listed && !grew, grew };
  });
  const failures = items.filter((f) => f.level === 'fail' && !f.known);
  const warnings = items.filter((f) => f.level === 'warn' && !f.known);
  const known = items.filter((f) => f.known);
  const exitCode = failures.length ? 1 : toolErrors.length ? 2 : 0;
  return { failures, warnings, known, exitCode };
}
