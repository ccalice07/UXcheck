// 串起所有檢查：啟動產品 → 流程、規則、匯入 → 合併 → 判定 → 報告。
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { loadConfig, CHECKS } from './config.mjs';
import { startServer } from './serve.mjs';
import { loadFlows, runFlow } from './flows.mjs';
import { scanPage } from './scan.mjs';
import { runLighthouse } from './rules/lighthouse.mjs';
import { detailOf, groupIssues, mergeFindings, parseImport } from './findings.mjs';
import { judge, readBaseline, writeBaseline } from './gate.mjs';
import { renderHtml, renderSummary } from './report.mjs';

const say = (s) => console.log(s);

async function inspect(config, checks, imports) {
  // 設定、流程檔和匯入檔先全部讀完，有錯就早點停，不必等瀏覽器跑完。
  const flows = checks.includes('flows') ? await loadFlows(config) : [];
  const scans = checks.includes('axe') || checks.includes('layout');
  const speed = checks.includes('lighthouse') && config.lighthouse;
  if (!flows.length && !(scans && config.pages.length) && !speed) throw new Error('沒有任何檢查可以執行，請確認 flows、pages 和 --only');
  const findings = imports.flatMap((f) => parseImport(JSON.parse(fs.readFileSync(f, 'utf8')), f));
  const out = { flows: [], pages: [], speed: null, toolErrors: [] };
  const guard = async (what, run) => {
    try { await run(); } catch (e) { out.toolErrors.push({ what, message: e.message }); say(`  ⚠ ${what}：${e.message}`); }
  };
  const server = await startServer(config);
  try {
    const browser = await chromium.launch();
    try {
      await pool(flows, async (flow, i) => {
        await guard(`流程「${flow.name}」`, async () => {
          const r = await runFlow(browser, config, server, flow);
          findings.push(...r.findings); out.flows[i] = r.flow;
          say(`  ${r.flow.ok ? '✓' : '✗'} 流程：${flow.name}（${r.flow.actions} 次操作）`);
        });
      });
      if (scans) {
        await pool(config.pages, async (target, i) => {
          await guard(`頁面「${target.name}」`, async () => {
            const r = await scanPage(browser, config, server, target, checks);
            findings.push(...r.findings); out.pages[i] = r.page;
            if (r.error) throw r.error;
            say(`  · 頁面：${target.name}`);
          });
        });
      }
    } finally { await browser.close(); }
    if (speed) {
      await guard('Lighthouse', async () => {
        const r = await runLighthouse(config, server);
        findings.push(...r.findings); out.speed = r.speed;
        say(`  · 速度：${r.speed.score} 分`);
      });
    }
  } finally { await server.close(); }
  return { ...out, flows: out.flows.filter(Boolean), pages: out.pages.filter(Boolean), findings: mergeFindings(findings) };
}

/** 同時處理幾項就好：每項多半在等畫面穩定，但開太多會互搶 CPU、讓計時失準。 */
async function pool(items, run, size = 3) {
  const queue = items.map((item, i) => [item, i]);
  await Promise.all(Array.from({ length: size }, async () => {
    for (let next; (next = queue.shift());) await run(...next);
  }));
}

function pickChecks(only) {
  if (!only) return CHECKS;
  const list = only.split(',').map((s) => s.trim()).filter(Boolean);
  const wrong = list.filter((c) => !CHECKS.includes(c));
  if (wrong.length || !list.length) throw new Error(`--only 只能是 ${CHECKS.join('、')}`);
  return list;
}

export async function runCommand(opts) {
  const config = loadConfig(opts.config);
  const baseline = readBaseline(path.resolve(config.root, config.baseline));
  say(`檢查 ${config.name}`);
  const checks = pickChecks(opts.only);
  const result = await inspect(config, checks, opts.import);
  const verdict = judge(result.findings, baseline, result.toolErrors, checks.length === CHECKS.length);
  const report = { name: config.name, at: new Date().toISOString(), ...result, ...verdict };

  fs.mkdirSync(opts.out, { recursive: true });
  const write = (f, s) => fs.writeFileSync(path.join(opts.out, f), s);
  write('index.html', renderHtml(report));
  write('summary.md', renderSummary(report));
  write('results.json', JSON.stringify({ name: report.name, at: report.at, checks, exitCode: report.exitCode, speed: report.speed, toolErrors: report.toolErrors, fixed: report.fixed, findings: withoutImages(result.findings) }, null, 2));

  const [failures, warnings, known] = [verdict.failures, verdict.warnings, verdict.known].map(groupIssues);
  say(`\n需要處理 ${failures.length}　提醒 ${warnings.length}　已知 ${known.length}　工具錯誤 ${result.toolErrors.length}`);
  for (const f of failures) say(`  ✗ [${f.pages.join('、')}] ${f.message}${f.grew ? '（數量比基準線多）' : ''}　${detailOf(f).split('\n')[0] || f.selector}`.trimEnd());
  if (verdict.fixed.length) say(`基準線裡有 ${verdict.fixed.length} 個舊問題沒再出現，可以更新基準線`);
  say(`報告：${path.resolve(opts.out, 'index.html')}`);
  return verdict.exitCode;
}

const withoutImages = (list) => list.map(({ evidence: { image, ...evidence }, ...f }) => ({ ...f, evidence }));

export async function baselineCommand(opts) {
  const config = loadConfig(opts.config);
  const file = path.resolve(config.root, config.baseline);
  let result;
  if (opts.from) {
    result = JSON.parse(fs.readFileSync(opts.from, 'utf8'));
    const missing = CHECKS.filter((c) => !result.checks?.includes(c));
    if (missing.length) throw new Error(`${opts.from} 不是完整檢查的結果（缺少 ${missing.join('、')}），寫入會漏掉原本記住的問題。請不加 --only 重跑一次`);
  }
  else {
    if (opts.only) throw new Error('baseline 必須跑完整檢查，否則會漏記其他問題');
    result = await inspect(config, CHECKS, []);
  }
  if (result.toolErrors.length) throw new Error('有檢查沒跑完，基準線不完整，因此沒有寫入：' + result.toolErrors.map((e) => e.what).join('、'));
  say(`已把 ${writeBaseline(file, result.findings)} 個問題記到 ${file}`);
  const always = result.findings.filter((f) => f.alwaysFail);
  if (always.length) say(`另有 ${always.length} 個流程中斷或程式錯誤不能列為已知，必須修好：\n` + always.map((f) => `  ✗ [${f.page}] ${f.message}`).join('\n'));
  return 0;
}
