// 速度：Lighthouse 跑多次取中位數。每次數值都會浮動，所以只提醒、不擋提交。
import lighthouse from 'lighthouse';
import { launch } from 'chrome-launcher';
import { chromium } from 'playwright';
import { finding } from '../findings.mjs';

export async function runLighthouse(config, server) {
  const { path, runs, minPerformance, maxLcpMs, maxCls } = config.lighthouse;
  const results = [];
  for (let i = 0; i < runs; i++) {
    const chrome = await launch({ chromePath: chromium.executablePath(), chromeFlags: ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage'] });
    try {
      const out = await lighthouse(server.origin + path, { port: chrome.port, output: 'json', logLevel: 'silent', onlyCategories: ['performance'] });
      const { lhr } = out;
      if (lhr.runtimeError?.code || lhr.categories.performance.score === null) throw new Error(lhr.runtimeError?.message ?? '沒有算出分數');
      results.push(summarize(lhr));
    } finally { chrome.kill(); }
  }
  const speed = median(results);
  return { speed: { ...speed, scores: results.map((r) => r.score) }, findings: judgeSpeed(speed, { minPerformance, maxLcpMs, maxCls }) };
}

const summarize = (lhr) => ({
  score: Math.round(lhr.categories.performance.score * 100),
  lcpMs: Math.round(lhr.audits['largest-contentful-paint'].numericValue),
  tbtMs: Math.round(lhr.audits['total-blocking-time'].numericValue),
  cls: Number(lhr.audits['cumulative-layout-shift'].numericValue.toFixed(3)),
});

export const median = (results) => [...results].sort((a, b) => a.score - b.score || b.lcpMs - a.lcpMs)[Math.floor((results.length - 1) / 2)];

export function judgeSpeed(s, { minPerformance, maxLcpMs, maxCls }) {
  const base = { page: '速度', category: 'speed' };
  const out = [];
  if (s.score < minPerformance) out.push(finding({ ...base, rule: 'performance-score', message: `整體速度 ${s.score} 分，低於目標 ${minPerformance} 分`, evidence: { detail: `主執行緒被卡住 ${s.tbtMs} 毫秒` } }));
  if (s.lcpMs > maxLcpMs) out.push(finding({ ...base, rule: 'lcp', severity: 'serious', message: `主要內容要 ${(s.lcpMs / 1000).toFixed(1)} 秒才出現，目標是 ${maxLcpMs / 1000} 秒內`, fix: '先載入首屏需要的內容，壓縮圖片，延後其他程式' }));
  if (s.cls > maxCls) out.push(finding({ ...base, rule: 'cls', message: `載入時畫面會跳動（CLS ${s.cls}），容易點錯`, fix: '替圖片和動態區塊預留高度' }));
  return out;
}
