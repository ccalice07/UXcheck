// 通過或失敗的判定，以及「只擋新增問題」的基準線。
import fs from 'node:fs';

export function readBaseline(file) {
  if (!fs.existsSync(file)) return new Set();
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(data.known)) throw new Error(`基準線檔案格式不對：${file}`);
  return new Set(data.known.map((k) => k.fingerprint));
}

export function writeBaseline(file, findings) {
  const known = findings.filter((f) => !f.alwaysFail && !['ai', 'human'].includes(f.source))
    .map(({ fingerprint, rule, page, selector }) => ({ fingerprint, rule, page, selector }))
    .sort((a, b) => a.fingerprint.localeCompare(b.fingerprint));
  fs.writeFileSync(file, JSON.stringify({ known }, null, 2) + '\n');
  return known.length;
}

/** 產品問題優先於工具錯誤：有確定的產品問題時，就算某項檢查沒跑完也回報 1。 */
export function judge(findings, baseline, toolErrors) {
  const items = findings.map((f) => ({ ...f, known: !f.alwaysFail && baseline.has(f.fingerprint) }));
  const failures = items.filter((f) => f.level === 'fail' && !f.known);
  const warnings = items.filter((f) => f.level === 'warn' && !f.known);
  const known = items.filter((f) => f.known);
  const exitCode = failures.length ? 1 : toolErrors.length ? 2 : 0;
  return { failures, warnings, known, exitCode };
}
