// 依照流程檔扮演使用者走完任務，每一步都截圖。
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { openVisitor, settle, shot, clean } from './browser.mjs';
import { createUser, tooManyActions } from './rules/friction.mjs';
import { finding } from './findings.mjs';

export async function loadFlows(config) {
  const flows = [];
  for (const rel of config.flows) {
    const file = path.resolve(config.root, rel);
    if (!fs.existsSync(file)) throw new Error(`找不到流程檔 ${file}`);
    const flow = (await import(pathToFileURL(file))).default;
    if (!flow?.name || typeof flow.run !== 'function') throw new Error(`${rel} 必須 export default { name, run }`);
    if (flows.some((f) => f.name === flow.name)) throw new Error(`流程名稱重複：「${flow.name}」`);
    flows.push(flow);
  }
  return flows;
}

export async function runFlow(browser, config, server, flow) {
  const label = `流程：${flow.name}`;
  const findings = [], steps = [];
  const { context, page, collect } = await openVisitor(browser, config, server, { label });
  const { user, stats } = createUser(page, label, findings);
  let current = '打開頁面', stepOpen = false;
  const step = async (name, run) => {
    if (stepOpen) throw new Error('step 不能包在另一個 step 裡');
    current = name; stepOpen = true;
    const began = Date.now(), before = stats.actions;
    let ok = false;
    try { await run(); await settle(page); ok = true; } finally {
      stepOpen = false;
      steps.push({ name, ok, ms: Date.now() - began, actions: stats.actions - before, image: await shot(page).catch(() => null) });
    }
  };
  let ok = true;
  try {
    await page.goto(server.origin + (flow.start ?? '/'), { waitUntil: 'load', timeout: 20000 });
    await settle(page);
    await flow.run({ page, user, step });
    if (!steps.length) throw new Error('流程沒有任何 step，等於什麼都沒檢查');
    findings.push(...tooManyActions(flow, label, stats.actions));
  } catch (e) {
    ok = false;
    findings.push(finding({
      source: 'flow', rule: 'flow-broken', page: label, selector: current, category: 'flow', severity: 'critical', level: 'fail', alwaysFail: true,
      message: `使用者卡在「${current}」這一步，無法完成任務`, evidence: { detail: clean(e.message) },
    }));
  }
  findings.push(...await collect());
  await context.close();
  return { findings, flow: { name: flow.name, ok, actions: stats.actions, maxActions: flow.maxActions ?? null, steps } };
}
