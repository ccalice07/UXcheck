// 執行 action.yml 裡真正的留言指令，只把 gh 換成假的。
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse } from 'yaml';

const action = parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../action.yml'), 'utf8'));
const { run } = action.runs.steps.find((s) => s.name === '在 PR 留言');
const MARK = '<!-- uxcheck-report -->';
const bot = 'github-actions[bot]';

// 假的 gh：列出留言時照真的一樣逐頁套用 --jq，寫入時記下呼叫內容。
const FAKE_GH = `#!/bin/bash
for a in "$@"; do case "$a" in *per_page=100)
  [ -z "$FAIL_LIST" ] || exit 1
  pages=("$DIR"/page1.json); [[ " $* " != *" --paginate "* ]] || pages=("$DIR"/page*.json)
  for p in "\${pages[@]}"; do jq -r "\${@: -1}" "$p"; done; exit;; esac; done
echo "$*" >> "$DIR/writes"`;

function comment(t, pages, env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uxcheck-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  fs.writeFileSync(path.join(dir, 'gh'), FAKE_GH, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'summary.md'), '結果\n');
  pages.forEach((p, i) => fs.writeFileSync(path.join(dir, `page${i + 1}.json`), JSON.stringify(p.map(([id, login, body]) => ({ id, body, user: { login } })))));
  const r = spawnSync('bash', ['-eo', 'pipefail', '-c', run], {
    encoding: 'utf8', env: { PATH: `${dir}:${process.env.PATH}`, DIR: dir, GITHUB_REPOSITORY: 'o/r', PR: '7', SUMMARY: path.join(dir, 'summary.md'), MARK, ...env },
  });
  assert.equal(r.status, 0, r.stderr);
  const file = path.join(dir, 'writes');
  return { output: r.stdout, writes: fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n') : [] };
}

test('PR 留言：第一次新增，之後更新自己的那一則', (t) => {
  const [first] = comment(t, [[[1, 'alice', '看起來不錯']]]).writes;
  assert.match(first, /^api repos\/o\/r\/issues\/7\/comments /);
  const { writes } = comment(t, [[[1, 'alice', 'hi'], [2, bot, `舊結果\n${MARK}`], [3, bot, `重複的\n${MARK}`]]]);
  assert.equal(writes.length, 1);
  assert.match(writes[0], /^api -X PATCH repos\/o\/r\/issues\/comments\/2 /);
});

test('PR 留言：別人引用了標記也不會被覆寫', (t) => {
  const { writes } = comment(t, [[[1, 'alice', `> 結果\n> ${MARK}`], [2, bot, `舊結果\n${MARK}`]]]);
  assert.match(writes[0], /comments\/2 /);
});

test('PR 留言：自己的留言在 100 則之後也找得到', (t) => {
  const { writes } = comment(t, [[[1, 'alice', 'a']], [[205, bot, MARK]]]);
  assert.match(writes[0], /comments\/205 /);
});

test('PR 留言：讀取失敗時只警告，不重複張貼', (t) => {
  const { output, writes } = comment(t, [[]], { FAIL_LIST: '1' });
  assert.match(output, /::warning::/);
  assert.deepEqual(writes, []);
});
