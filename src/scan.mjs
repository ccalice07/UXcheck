// 逐頁掃描：先用點擊走到那一頁，再跑無障礙與排版規則。
import { openVisitor, settle, shot, clean } from './browser.mjs';
import { runAxe } from './rules/axe.mjs';
import { runLayout } from './rules/layout.mjs';
import { finding } from './findings.mjs';

export async function scanPage(browser, config, server, target, checks) {
  const findings = [], images = {};
  const schemes = checks.includes('axe') ? config.colorSchemes : config.colorSchemes.slice(0, 1);
  for (const colorScheme of schemes) {
    const { context, page, collect } = await openVisitor(browser, config, server, { colorScheme, label: target.name });
    try {
      let reached = true;
      try {
        await page.goto(server.origin + target.path, { waitUntil: 'load', timeout: 20000 });
        await settle(page);
        for (const selector of target.click) { await page.click(selector); await settle(page); }
        if (target.waitFor) await page.waitForSelector(target.waitFor);
      } catch (e) {
        reached = false;
        findings.push(finding({
          rule: 'page-unreachable', page: target.name, category: 'flow', severity: 'critical', level: 'fail', alwaysFail: true,
          message: `走不到「${target.name}」這一頁`, evidence: { detail: clean(e.message) },
        }));
      }
      images[colorScheme] = await shot(page).catch(() => null);
      if (reached) {
        const found = [];
        if (checks.includes('axe')) found.push(...await runAxe(page, target.name, colorScheme));
        await addCrops(page, found);
        if (checks.includes('layout') && colorScheme === schemes[0]) found.push(...await runLayout(page, target.name, config));
        findings.push(...found);
      }
      findings.push(...await collect());
    } finally { await context.close(); }
  }
  return { findings, page: { name: target.name, images } };
}

/** 替每種問題各截一張局部圖，讓人不必開發者工具也知道在說哪裡。 */
async function addCrops(page, findings) {
  const done = new Set();
  for (const f of findings) {
    if (done.has(f.fingerprint) || done.size >= 12) continue;
    done.add(f.fingerprint);
    // 先捲到畫面中央，否則會截到固定在上下緣的工具列，而不是元素本身。
    const box = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      el?.scrollIntoView({ block: 'center', behavior: 'instant' });
      const r = el?.getBoundingClientRect();
      return r && r.width && r.height ? { x: r.x, y: r.y, w: r.width, h: r.height, vw: innerWidth, vh: innerHeight } : null;
    }, f.selector).catch(() => null);
    if (!box) continue;
    const x = Math.max(0, box.x - 24), y = Math.max(0, box.y - 24);
    const clip = { x, y, width: Math.min(box.vw, box.x + box.w + 24) - x, height: Math.min(box.vh, box.y + box.h + 24) - y };
    if (clip.width > 0 && clip.height > 0) f.evidence.image = await shot(page, { clip }).catch(() => undefined);
  }
  await page.evaluate(() => scrollTo(0, 0));
}
