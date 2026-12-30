// 把判定結果變成一份 HTML（單檔、可離線開）和一份 CI 摘要（Markdown）。
import { CATEGORIES, detailOf, groupIssues } from './findings.mjs';

const SOURCE = { flow: '流程', rule: '規則', ai: 'AI 使用者', human: '真人實測' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const img = (data, alt) => (data ? `<img src="data:image/jpeg;base64,${data}" alt="${esc(alt)}" loading="lazy">` : '');
const seconds = (ms) => `${(ms / 1000).toFixed(1)} 秒`;

export const headline = ({ exitCode, failures }) => ({
  0: '通過，沒有新的阻擋問題',
  1: `有 ${groupIssues(failures).length} 個問題要先處理`,
  2: '檢查沒有跑完，結果不完整',
})[exitCode];

// 流程與錯誤的 selector 是步驟名稱或錯誤文字，標題已經寫了，不必重複。
const places = (f) => (f.category === 'error' || f.rule === 'flow-broken' ? '' : f.selectors.slice(0, 5).map((s) => `<p><code>${esc(s)}</code></p>`).join('')
  + (f.selectors.length > 5 ? `<p class="meta">另有 ${f.selectors.length - 5} 個元素，列在 results.json</p>` : ''));

const GREW = '數量比基準線多';

function issue(f) {
  const meta = [CATEGORIES[f.category], f.pages.join('、'), f.contexts.join('、'), f.selectors.length > 1 ? `${f.selectors.length} 個元素` : f.count > 1 && `同頁 ${f.count} 處`, f.grew && GREW,
    f.sources.some((s) => s !== 'rule' && s !== 'flow') && `來源：${f.sources.map((s) => SOURCE[s]).join('＋')}`].filter(Boolean);
  const e = f.evidence, detail = detailOf(f);
  return `<li class="issue"><div class="text"><h3>${esc(f.message)}</h3>
<p class="meta">${meta.map(esc).join('<span aria-hidden="true"> · </span>')}</p>
${f.fix ? `<p><b>怎麼修</b>　${esc(f.fix)}</p>` : ''}${detail ? `<p class="detail">${esc(detail)}</p>` : ''}
${places(f)}${e.url ? `<p class="meta"><a href="${esc(e.url)}">規則 ${esc(f.rule)} 的說明</a></p>` : ''}</div>
${e.image ? `<div class="crop">${img(e.image, '問題所在的畫面')}</div>` : ''}</li>`;
}

export const section = (title, list, empty) => `<section><h2>${title}<span class="n">${list.length}</span></h2>${list.length ? `<ul class="issues">${list.map(issue).join('')}</ul>` : `<p class="empty">${empty}</p>`}</section>`;

export const flowBlock = (f) => `<article class="flow"><h3><span class="tag ${f.ok ? 'ok' : 'bad'}">${f.ok ? '完成' : '卡住'}</span>${esc(f.name)}</h3>
<p class="meta">共操作 ${f.actions} 次${f.maxActions ? `，預期 ${f.maxActions} 次以內` : ''}</p>
<ol class="steps" tabindex="0" aria-label="${esc(f.name)}的步驟截圖">${f.steps.map((s) => `<li class="${s.ok ? '' : 'stuck'}">${img(s.image, `${s.name}之後的畫面`)}<b>${s.ok ? '' : '卡住：'}${esc(s.name)}</b><span class="meta">操作 ${s.actions} 次，${seconds(s.ms)}</span></li>`).join('')}</ol></article>`;

function speedBlock(s) {
  const stat = (v, k) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
  return `<section><h2>速度</h2><dl class="stats">${stat(`${s.score} 分`, '整體')}${stat(seconds(s.lcpMs), '主要內容出現')}${stat(`${s.tbtMs} 毫秒`, '操作被卡住')}${stat(s.cls, '畫面跳動')}</dl>
<p class="meta">模擬中階手機與慢速網路，${s.scores.length} 次分數為 ${s.scores.join('、')}，取中位數。</p></section>`;
}

export const CSS = `:root{color-scheme:light dark;--bg:#f7f6f3;--card:#fff;--ink:#1f2328;--mute:#5b6169;--line:#dcd9d2;--bad:#b3261e;--ok:#1b6e3c;--warn:#7a5200}
@media(prefers-color-scheme:dark){:root{--bg:#16181b;--card:#1f2226;--ink:#e8e6e1;--mute:#a5abb3;--line:#363a40;--bad:#ff9a90;--ok:#7fd8a0;--warn:#f0c060}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.65 system-ui,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif}
main{max-width:920px;margin:auto;padding:32px 20px 80px}h1{font-size:1.75rem;line-height:1.3;margin:4px 0 8px}h2{font-size:1.2rem;margin:44px 0 12px}h3{font-size:1rem;margin:0 0 4px}p{margin:4px 0}
.meta,.empty{color:var(--mute);font-size:.875rem}.v0{color:var(--ok)}.v1{color:var(--bad)}.v2{color:var(--warn)}.n{color:var(--mute);font-weight:400;margin-left:8px}
.issues{list-style:none;padding:0;margin:0;border-top:1px solid var(--line)}.issue{display:flex;gap:20px;padding:16px 0;border-bottom:1px solid var(--line)}.text{flex:1;min-width:0}
.crop{flex:0 0 220px}.crop img{max-width:100%;max-height:220px;border:1px solid var(--line);border-radius:6px}
code{font:.8125rem ui-monospace,Consolas,monospace;overflow-wrap:anywhere;color:var(--mute)}.detail{white-space:pre-wrap;overflow-wrap:anywhere;font-size:.875rem}a{color:inherit}
.flow{margin:0 0 28px}.tag{font-size:.8125rem;border:1px solid;border-radius:4px;padding:1px 6px;margin-right:8px}.ok{color:var(--ok)}.bad{color:var(--bad)}
.steps{display:flex;gap:16px;overflow-x:auto;padding:8px 0;margin:0;list-style:none}.steps li{flex:0 0 170px;font-size:.875rem}.steps img{width:100%;display:block;border:1px solid var(--line);border-radius:8px;margin-bottom:6px}.steps b,.steps span{display:block}.stuck img{border:3px solid var(--bad)}
.stats{display:flex;flex-wrap:wrap;gap:12px 40px;margin:0 0 8px}.stats dt{color:var(--mute);font-size:.875rem}.stats dd{margin:0;font-size:1.25rem;font-variant-numeric:tabular-nums}
summary{cursor:pointer;padding:6px 0}.shots{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:16px}.shots figure{margin:0}.shots img{width:100%;border:1px solid var(--line);border-radius:8px}
@media(max-width:600px){.issue{flex-direction:column;gap:8px}.crop{flex:none}}`;

const UPDATE = '這次檢查沒再看到。更新基準線後，同樣的問題再出現就會擋下來。';
const fixedName = (k) => k.message ?? k.rule ?? k.fingerprint; // 舊版基準線沒有記錄說明文字

function fixedBlock(list) {
  if (!list.length) return '';
  return `<section><h2>沒再出現的舊問題<span class="n">${list.length}</span></h2><p>${UPDATE}</p><ul>${list.map((k) => `<li>${esc(fixedName(k))} <span class="meta">${esc(k.page)}</span> <code>${esc(k.selector)}</code></li>`).join('')}</ul></section>`;
}

export function renderHtml(r) {
  const [failures, warnings, known] = [r.failures, r.warnings, r.known].map(groupIssues);
  const shots = r.pages.flatMap((p) => Object.entries(p.images).filter(([, d]) => d).map(([scheme, d]) => {
    const title = `${p.name}（${scheme === 'dark' ? '深色' : '淺色'}）`;
    return `<figure>${img(d, title)}<figcaption class="meta">${esc(title)}</figcaption></figure>`;
  }));
  return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(r.name)} 體驗檢查報告</title><style>${CSS}</style></head><body><main>
<p class="meta">${esc(r.name)} · ${esc(r.at.slice(0, 16).replace('T', ' '))} UTC</p><h1 class="v${r.exitCode}">${headline(r)}</h1>
<p>提醒 ${warnings.length} 個，已知問題 ${known.length} 個。${r.flows.length ? `使用者任務完成 ${r.flows.filter((f) => f.ok).length}／${r.flows.length}。` : ''}</p>
${r.toolErrors.length ? `<section><h2>沒跑完的檢查</h2><p>這是檢查工具的問題，不代表產品壞掉。</p><ul>${r.toolErrors.map((e) => `<li>${esc(e.what)}：${esc(e.message)}</li>`).join('')}</ul></section>` : ''}
${section('需要處理', failures, '沒有新的阻擋問題。')}
${r.flows.length ? `<section><h2>使用者任務</h2>${r.flows.map(flowBlock).join('')}</section>` : ''}
${section('提醒', warnings, '沒有提醒。')}
${r.speed ? speedBlock(r.speed) : ''}
${known.length ? `<section><h2>已知問題</h2><details><summary>基準線裡的 ${known.length} 個舊問題，不會擋提交</summary><ul class="issues">${known.map(issue).join('')}</ul></details></section>` : ''}
${fixedBlock(r.fixed)}
${shots.length ? `<section><h2>各頁畫面</h2><details><summary>展開 ${shots.length} 張截圖</summary><div class="shots">${shots.join('')}</div></details></section>` : ''}
</main></body></html>`;
}

const cell = (s) => esc(s).replace(/[|\\`*_[\]]/g, '\\$&').replace(/\s+/g, ' ');

export function renderSummary(r) {
  const [failures, warnings, known] = [r.failures, r.warnings, r.known].map(groupIssues);
  const table = (list, max) => ['| 問題 | 頁面 | 類型 |', '|---|---|---|',
    ...list.slice(0, max).map((f) => `| ${cell(f.message)}${f.grew ? `（${GREW}）` : ''}${detailOf(f) ? `<br>${cell(detailOf(f).split('\n')[0])}` : ''} | ${cell(f.pages.join('、'))} | ${CATEGORIES[f.category]} |`),
    ...(list.length > max ? [`\n另有 ${list.length - max} 個，請看完整報告。`] : [])].join('\n');
  return [
    `## ${['✅', '❌', '⚠️'][r.exitCode]} ${cell(r.name)}：${headline(r)}`,
    r.flows.length && `使用者任務：${r.flows.map((f) => `${f.ok ? '✅' : '❌'} ${cell(f.name)}`).join('　')}`,
    r.speed && `速度：${r.speed.score} 分，主要內容 ${seconds(r.speed.lcpMs)}出現`,
    r.toolErrors.length && `**沒跑完的檢查**\n\n${r.toolErrors.map((e) => `- ${cell(e.what)}：${cell(e.message)}`).join('\n')}`,
    failures.length && `### 需要處理（${failures.length}）\n\n${table(failures, 20)}`,
    warnings.length && `<details><summary>提醒（${warnings.length}）</summary>\n\n${table(warnings, 20)}\n\n</details>`,
    known.length && `已知問題 ${known.length} 個，不影響判定。`,
    r.fixed.length && `<details><summary>沒再出現的舊問題（${r.fixed.length}）</summary>\n\n${UPDATE}\n\n${r.fixed.slice(0, 20).map((k) => `- ${cell(fixedName(k))}（${cell(k.page)}）`).join('\n')}${r.fixed.length > 20 ? `\n- 另有 ${r.fixed.length - 20} 個，請看完整報告` : ''}\n\n</details>`,
  ].filter(Boolean).join('\n\n') + '\n';
}
