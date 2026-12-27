import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');

test('程式用到的套件都寫在 package.json，不靠別的套件順便裝進來', () => {
  const { dependencies } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const files = ['bin', 'src'].flatMap((d) => fs.readdirSync(path.join(root, d), { recursive: true }).filter((f) => f.endsWith('.mjs')).map((f) => path.join(root, d, f)));
  const used = files.flatMap((f) => [...fs.readFileSync(f, 'utf8').matchAll(/(?:from |import\(|\(import\.meta\.url\)\()'([^'.][^']*)'/g)].map((m) => m[1]))
    .filter((n) => !n.startsWith('node:') && !builtinModules.includes(n))
    .map((n) => n.split('/').slice(0, n.startsWith('@') ? 2 : 1).join('/'));
  assert.ok(used.includes('axe-core') && used.includes('playwright'));
  assert.deepEqual([...new Set(used)].filter((n) => !(n in dependencies)), []);
});
