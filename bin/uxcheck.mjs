#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { runCommand, baselineCommand } from '../src/cli.mjs';

const HELP = `uxcheck — 從使用者角度檢查網頁

用法：
  uxcheck run       [選項]   執行檢查並產出報告
  uxcheck baseline  [選項]   把目前的問題記成基準線，之後只擋新增的

選項：
  -c, --config <檔案>   設定檔（預設 uxcheck.yml）
  -o, --out <資料夾>    報告位置（預設 uxcheck-report）
      --only <清單>     只跑部分檢查：flows,axe,layout,lighthouse
      --import <檔案>   匯入 AI 或真人實測結果（JSON，可重複）
      --from <檔案>     baseline 專用：直接用既有的 results.json，不重跑
  -h, --help

結束代碼：0 通過，1 產品有需要處理的問題，2 工具本身出錯`;

let args;
try {
  args = parseArgs({
    allowPositionals: true,
    options: {
      config: { type: 'string', short: 'c', default: 'uxcheck.yml' },
      out: { type: 'string', short: 'o', default: 'uxcheck-report' },
      only: { type: 'string' },
      import: { type: 'string', multiple: true, default: [] },
      from: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
} catch (e) {
  console.error(e.message + '\n\n' + HELP);
  process.exit(2);
}

const command = args.positionals[0];
const commands = { run: runCommand, baseline: baselineCommand };
if (args.values.help || !commands[command]) {
  console.log(HELP);
  process.exit(args.values.help ? 0 : 2);
}
try {
  process.exit(await commands[command](args.values));
} catch (e) {
  console.error('uxcheck 無法執行：' + e.message);
  if (process.env.DEBUG) console.error(e.stack);
  process.exit(2);
}
