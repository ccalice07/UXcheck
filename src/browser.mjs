// 開一個乾淨的使用者環境：固定語言、時區、時間，並記下頁面發生的錯誤。
import { finding } from './findings.mjs';

export async function openVisitor(browser, config, server, { colorScheme = config.colorSchemes[0], label } = {}) {
  const context = await browser.newContext({
    viewport: config.viewport, locale: config.locale, timezoneId: config.timezone,
    colorScheme, reducedMotion: 'reduce', serviceWorkers: 'block', storageState: config.storageState ?? undefined,
  });
  context.setDefaultTimeout(5000);
  if (config.clock) await context.clock.setFixedTime(new Date(config.clock));
  if (config.blockExternal) {
    await context.route((url) => /^https?:$/.test(url.protocol) && url.origin !== new URL(server.origin).origin, (r) => r.abort());
  }
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(finding({
    rule: 'uncaught-error', page: label, selector: clean(e.message), category: 'error', severity: 'critical', level: 'fail', alwaysFail: true,
    message: `程式錯誤沒有被處理：${clean(e.message)}`, evidence: { detail: (e.stack ?? '').split('\n').slice(0, 4).join('\n').replaceAll(server.origin, '') },
  })));
  const own = new URL(server.origin).origin;
  const watched = (url) => url.origin !== own && config.watchHosts.includes(url.host);
  /** 其他來源要寫出是哪個主機；網址參數可能有金鑰或個人資料，一律不寫進報告。 */
  const failed = (url, why) => {
    const where = (url.origin === own ? '' : url.host) + url.pathname;
    problems.push(finding({
      rule: 'http-error', page: label, selector: where, category: 'error', severity: 'serious', level: 'warn',
      message: `載入失敗（${why}）：${where}`,
    }));
  };
  page.on('response', (r) => {
    const url = new URL(r.url());
    if (r.status() < 400 || (url.origin !== own && !watched(url)) || url.pathname === '/favicon.ico') return;
    failed(url, `HTTP ${r.status()}`);
  });
  page.on('requestfailed', (r) => {
    const url = new URL(r.url()), why = r.failure()?.errorText ?? '';
    if (watched(url) && !why.includes('ERR_ABORTED')) failed(url, '連不上'); // ERR_ABORTED 是換頁或主動取消，不算失敗
  });
  /** 有些產品會自己接住錯誤並寫進 localStorage；畫面看似正常，其實功能已經壞了。 */
  const collect = async () => {
    if (!config.errorStorageKey) return problems;
    const logged = await page.evaluate((key) => {
      try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v : [v]; } catch { return []; }
    }, config.errorStorageKey).catch(() => []);
    return problems.concat(logged.map((e) => {
      const text = typeof e === 'string' ? e : [e.where, e.error ?? e.message].filter(Boolean).join('：');
      return finding({
        rule: 'logged-error', page: label, selector: text, category: 'error', severity: 'serious', level: 'fail', alwaysFail: true,
        message: `產品自己記錄了一個錯誤：${text}`,
      });
    }));
  };
  return { context, page, collect };
}

export const clean = (s) => String(s).replace(/\u001b\[[0-9;]*m/g, '').split('\n')[0].trim();

/** 打開網址。伺服器回 404 或 500 時 goto 不會丟錯，不檢查的話會把錯誤頁當成產品來掃描。 */
export async function open(page, url) {
  const res = await page.goto(url, { waitUntil: 'load', timeout: 20000 });
  if (res && res.status() >= 400) throw new Error(`伺服器回應 HTTP ${res.status()}：${new URL(url).pathname}`);
  await settle(page);
}

/** 等畫面停止變動（最多 maxMs），比固定等待快也比較穩。 */
export const settle = (page, quietMs = 250, maxMs = 4000) => page.evaluate(([quiet, max]) => new Promise((done) => {
  let timer;
  const finish = () => { observer.disconnect(); clearTimeout(timer); clearTimeout(limit); done(); };
  const observer = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(finish, quiet); });
  const limit = setTimeout(finish, max);
  observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  timer = setTimeout(finish, quiet);
}), [quietMs, maxMs]).catch(() => {}); // 換頁會中斷 evaluate，下一步會自己等

// 在頁面裡執行：替元素找一個選得到它的寫法。
function selectorOf(el) {
  const parts = [];
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.id) { parts.unshift('#' + CSS.escape(n.id)); break; }
    const same = n.parentElement ? [...n.parentElement.children].filter((c) => c.tagName === n.tagName) : [n];
    parts.unshift(n.tagName.toLowerCase() + (same.length > 1 ? `:nth-of-type(${same.indexOf(n) + 1})` : ''));
  }
  return parts.join(' > ') || 'body';
}

/** 在頁面裡執行 run(selectorOf, arg)。函式會轉成文字送進頁面，所以不能引用外部變數。 */
export const inPage = (page, run, arg) => page.evaluate(`(${run})(${selectorOf}, ${JSON.stringify(arg)})`);

export const shot = async (page, options = {}) => (await page.screenshot({ type: 'jpeg', quality: 60, ...options })).toString('base64');
