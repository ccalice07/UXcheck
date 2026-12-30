// 把看過遊歷紀錄後寫下的感想，做成一份優缺點報告。每個說法都必須指到真的看過的畫面。
import fs from 'node:fs';
import path from 'node:path';
import { CSS, esc, img } from './report.mjs';

const LEVELS = { high: '高', medium: '中', low: '低' };

export function parseReview(data, tour) {
  const bad = (msg) => { throw new Error('感想檔有誤：' + msg); };
  const ids = new Set(tour.screens.map((s) => s.id));
  const text = (v, where) => (typeof v === 'string' && v.trim() ? v : bad(`${where} 必須是文字`));
  const list = (v, where) => (Array.isArray(v) ? v : bad(`${where} 必須是清單`));
  const cited = (v, where) => {
    if (!list(v, `${where} 的 screens`).length) bad(`${where} 沒有寫是在哪個畫面看到的`);
    for (const id of v) if (!ids.has(id)) bad(`${where} 指到不存在的畫面 ${id}`);
    return v;
  };
  const points = (key) => list(data[key], key).map((p, i) => {
    const where = `${key} 第 ${i + 1} 項`;
    if (key === 'cons' && !(p.priority in LEVELS)) bad(`${where} 的 priority 必須是 high、medium 或 low`);
    return { ...p, title: text(p.title, `${where} 的 title`), why: text(p.why, `${where} 的 why`), fix: key === 'cons' ? text(p.fix, `${where} 的 fix`) : undefined, screens: cited(p.screens, where) };
  });
  const review = {
    by: text(data.by, 'by'), persona: text(data.persona, 'persona'), summary: text(data.summary, 'summary'), pros: points('pros'), cons: points('cons'),
    screens: list(data.screens, 'screens').map((s, i) => {
      const where = `screens 第 ${i + 1} 項`;
      return { name: text(s.name, `${where} 的 name`), screens: cited(s.screens, where), feeling: text(s.feeling, `${where} 的 feeling`), pros: list(s.pros, `${where} 的 pros`), cons: list(s.cons, `${where} 的 cons`) };
    }),
    limits: list(data.limits ?? [], 'limits'),
  };
  const covered = new Set(review.screens.flatMap((s) => s.screens));
  const missing = [...ids].filter((id) => !covered.has(id));
  if (missing.length) bad(`還有畫面沒寫感想：${missing.join('、')}`);
  review.cons.sort((a, b) => Object.keys(LEVELS).indexOf(a.priority) - Object.keys(LEVELS).indexOf(b.priority));
  return review;
}

export async function reviewCommand(opts, [file]) {
  if (!file) throw new Error('請指定感想檔，例如 uxcheck review uxcheck-tour/review.json');
  const tour = JSON.parse(fs.readFileSync(path.join(opts.tour, 'tour.json'), 'utf8'));
  const review = parseReview(JSON.parse(fs.readFileSync(file, 'utf8')), tour);
  const out = path.join(opts.tour, 'review.html');
  fs.writeFileSync(out, renderReview(tour, review, (f) => fs.readFileSync(path.join(opts.tour, f), 'base64')));
  console.log(`優點 ${review.pros.length} 個，缺點 ${review.cons.length} 個\n報告：${path.resolve(out)}`);
  return 0;
}

const MORE_CSS = `.points{list-style:none;padding:0;margin:0}.points>li{padding:14px 0;border-top:1px solid var(--line)}.pri{font-size:.8125rem;border:1px solid;border-radius:4px;padding:1px 6px;margin-right:8px}.high{color:var(--bad)}.medium{color:var(--warn)}.low{color:var(--mute)}
.visit{display:flex;gap:20px;padding:20px 0;border-top:1px solid var(--line)}.pics{flex:0 0 200px;display:grid;gap:12px;align-content:start}.pics figure{margin:0 0 12px}.pics summary{padding:10px 0}.pics img{width:100%;display:block;border:1px solid var(--line);border-radius:8px}.words{flex:1;min-width:0}.words ul{margin:4px 0 12px;padding-left:1.3em}.words h4{font-size:.9375rem;margin:12px 0 0}
@media(max-width:600px){.visit{flex-direction:column}
.pics{flex:none;width:min(260px,100%)}}`;

export function renderReview(tour, review, load) {
  const byId = new Map(tour.screens.map((s) => [s.id, s]));
  const visitOf = (id) => review.screens.findIndex((v) => v.screens.includes(id));
  const where = (ids) => `<p class="meta">看到的地方：${[...new Set(ids.map(visitOf))].map((i) => `<a href="#v${i}">${esc(review.screens[i].name)}</a>`).join('、')}</p>`;
  const bullets = (title, items) => (items.length ? `<h4>${title}</h4><ul>${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '');
  // 圖片要立刻載入，否則點連結跳過去時，上面的圖片才長出來，位置會跑掉。
  const figure = (id) => {
    const s = byId.get(id);
    return `<figure>${s.shots.map((f) => img(load(f), s.title).replace(' loading="lazy"', '')).join('')}<figcaption class="meta">${esc(s.route.length ? `${s.route.at(-1)}之後` : `打開 ${s.start}`)}</figcaption></figure>`;
  };
  const visit = (v, i) => {
    const [first, ...more] = v.screens.map(figure);
    return `<article class="visit" id="v${i}"><div class="pics">${first}${more.length ? `<details><summary>其他 ${more.length} 個狀態</summary>${more.join('')}</details>` : ''}</div>
<div class="words"><h3>${esc(v.name)}</h3><p>${esc(v.feeling)}</p>${bullets('優點', v.pros)}${bullets('缺點', v.cons)}</div></article>`;
  };
  const tasks = tour.tasks.length ? `<section><h2>實際完成的任務</h2><ul>${tour.tasks.map((t) => `<li>${t.ok ? '完成' : '卡住'}：${esc(t.name)}（操作 ${t.actions} 次）</li>`).join('')}</ul></section>` : '';
  const limits = [...review.limits, ...(tour.skipped.length ? [`為了安全沒有點：${[...new Set(tour.skipped.map((s) => s.name))].join('、')}`] : []), ...(tour.untried.length ? [`沒試到的按鈕：${[...new Set(tour.untried.map((s) => s.name))].join('、')}`] : [])];
  return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(tour.name)} 使用感想</title><style>${CSS}${MORE_CSS}</style></head><body><main>
<p class="meta">${esc(tour.name)} · ${esc(tour.at.slice(0, 10))} · 看過 ${tour.screens.length} 個畫面，操作 ${tour.steps.length} 次</p><h1>使用感想與優缺點</h1>
<p>${esc(review.summary)}</p><p class="meta">撰寫：${esc(review.by)}。設定的角色：${esc(review.persona)}</p>
<section><h2>優點<span class="n">${review.pros.length}</span></h2><ul class="points">${review.pros.map((p) => `<li><h3>${esc(p.title)}</h3><p>${esc(p.why)}</p>${where(p.screens)}</li>`).join('')}</ul></section>
<section><h2>缺點<span class="n">${review.cons.length}</span></h2><ul class="points">${review.cons.map((p) => `<li><h3><span class="pri ${p.priority}">${LEVELS[p.priority]}</span>${esc(p.title)}</h3><p>${esc(p.why)}</p><p><b>怎麼改</b>　${esc(p.fix)}</p>${where(p.screens)}</li>`).join('')}</ul></section>
${tasks}<section><h2>逐一使用的感想</h2>${review.screens.map(visit).join('')}</section>
${limits.length ? `<section><h2>這次沒看到的</h2><ul>${limits.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></section>` : ''}
</main></body></html>`;
}
