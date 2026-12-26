// 逐頁掃描：先用點擊走到那一頁，再跑無障礙與排版規則。
import { openVisitor, open, settle, shot, clean } from './browser.mjs';
import { runAxe } from './rules/axe.mjs';
import { runLayout } from './rules/layout.mjs';
import { finding } from './findings.mjs';

/** 中途出錯時，已找到的問題仍會回傳，錯誤放在 error。 */
export async function scanPage(browser, config, server, target, checks) {
  const findings = [], images = {};
  const schemes = checks.includes('axe') ? config.colorSchemes : config.colorSchemes.slice(0, 1);
  let visitor, error;
  const leave = async () => {
    if (!visitor) return;
    findings.push(...await visitor.collect());
    await visitor.context.close();
    visitor = null;
  };
  try {
    for (const colorScheme of schemes) {
      if (config.reloadPerScheme) await leave();
      if (visitor) await switchScheme(visitor.page, colorScheme);
      else {
        visitor = await openVisitor(browser, config, server, { colorScheme, label: target.name });
        if (!await reach(visitor.page, server, target, findings)) {
          images[colorScheme] = await shot(visitor.page).catch(() => null);
          break;
        }
      }
      const { page } = visitor;
      images[colorScheme] = await shot(page).catch(() => null);
      if (checks.includes('axe')) {
        const found = await runAxe(page, target.name, colorScheme);
        findings.push(...found);
        await addCrops(page, found);
      }
      // 排版和顏色無關，只看一次；它會改變視窗大小，所以留到最後。
      if (checks.includes('layout') && colorScheme === schemes.at(-1)) findings.push(...await runLayout(page, target.name, config));
    }
  } catch (e) { error = e; }
  await leave().catch((e) => { error ??= e; });
  return { findings, page: { name: target.name, images }, error };
}

async function reach(page, server, target, findings) {
  try {
    await open(page, server.origin + target.path);
    for (const selector of target.click) { await page.click(selector); await settle(page); }
    if (target.waitFor) await page.waitForSelector(target.waitFor);
    return true;
  } catch (e) {
    findings.push(finding({
      rule: 'page-unreachable', page: target.name, category: 'flow', severity: 'critical', level: 'fail', alwaysFail: true,
      message: `走不到「${target.name}」這一頁`, evidence: { detail: clean(e.message) },
    }));
    return false;
  }
}

/** 在同一頁切換深淺色，不必重新走一次。要等顏色漸變結束，否則會量到變到一半的顏色。 */
async function switchScheme(page, colorScheme) {
  await page.emulateMedia({ colorScheme });
  await settle(page);
  await page.evaluate(() => Promise.race([
    Promise.allSettled(document.getAnimations().map((a) => a.finished)), new Promise((r) => setTimeout(r, 1000)),
  ]).then(() => {}));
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
