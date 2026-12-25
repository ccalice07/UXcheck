import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import { cli, fixture, results, tempDir } from './helpers.mjs';

test('正常網頁跑完整檢查，沒有失敗，也有速度分數', async (t) => {
  const out = tempDir(t);
  const { code, output } = await cli('run', '-c', path.join(fixture('good'), 'uxcheck.yml'), '-o', out);
  assert.equal(code, 0, output);
  const r = results(out);
  assert.deepEqual(r.findings.filter((f) => f.category !== 'speed'), []);
  assert.ok(r.speed.score > 0);
});

test('報告自己也沒有無障礙問題，手機上不會左右晃動', async (t) => {
  const out = tempDir(t);
  await cli('run', '-c', path.join(fixture('broken'), 'uxcheck.yml'), '-o', out, '--only', 'flows,axe,layout');
  const browser = await chromium.launch();
  t.after(() => browser.close());
  for (const colorScheme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme });
    const page = await context.newPage();
    await page.goto(pathToFileURL(path.join(out, 'index.html')).href);
    const { violations } = await new AxeBuilder({ page }).analyze();
    assert.deepEqual(violations.map((v) => `${v.id} ${v.nodes[0].target}`), []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});
