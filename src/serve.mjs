// 讓瀏覽器打得開產品：靜態資料夾、自訂啟動指令，或已經在線上的網址。
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn, spawnSync } from 'node:child_process';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};
const COMPRESS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg']);

// 有些頁面（例如 claude.ai artifact）只有內容，doctype、viewport、lang 由平台補上。
// 直接檢查會得到一堆不存在的問題，所以先補同樣的外殼。
export function wrapHtml(html, { lang = 'zh-Hant' } = {}) {
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">`
    + `<meta name="viewport" content="width=device-width,initial-scale=1"></head><body>${html}</body></html>`;
}

export async function startServer(config) {
  const { serve, root } = config;
  if (serve.command) return startCommand(serve, root);
  if (serve.url) return { origin: serve.url.replace(/\/$/, ''), close: async () => {} };
  return serveStatic(path.resolve(root, serve.dir), serve);
}

async function serveStatic(dir, { entry, wrap }) {
  const entryFile = path.join(dir, entry);
  if (!fs.existsSync(entryFile)) throw new Error(`找不到首頁檔案 ${entryFile}`);
  const server = http.createServer((req, res) => {
    let name;
    try { name = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
    let file = name === '/' ? entryFile : path.join(dir, name);
    if (file !== dir && !file.startsWith(dir + path.sep)) { res.writeHead(403).end(); return; }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(404).end(); return; }
    const ext = path.extname(file).toLowerCase();
    let body = fs.readFileSync(file);
    if (wrap && file === entryFile) body = Buffer.from(wrapHtml(body.toString('utf8'), wrap === true ? {} : wrap));
    const headers = { 'Content-Type': TYPES[ext] ?? 'application/octet-stream' };
    // 正式主機幾乎都會壓縮，這裡不壓會讓速度分數偏低。
    if (COMPRESS.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')) {
      body = zlib.gzipSync(body);
      headers['Content-Encoding'] = 'gzip';
    }
    res.writeHead(200, headers).end(body);
  });
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok));
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((ok) => { server.closeAllConnections(); server.close(ok); }),
  };
}

/** 只看連不連得上，不管回應內容：連得上就代表已經有程式占用這個位址。 */
const listening = (url) => new Promise((done) => {
  const { hostname, port, protocol } = new URL(url);
  const socket = net.connect({ host: hostname.replace(/^\[|\]$/g, ''), port: Number(port) || (protocol === 'https:' ? 443 : 80) });
  const end = (answer) => { socket.destroy(); done(answer); };
  socket.setTimeout(2000, () => end(false)).once('connect', () => end(true)).once('error', () => end(false));
});

async function startCommand({ command, url, timeoutMs = 60000 }, cwd) {
  // 不先檢查的話，會連到上次沒關掉的舊程式，檢查結果就不是現在這份產品。
  if (await listening(url)) throw new Error(`${url} 已經有程式在執行，無法確定檢查的是不是這份產品。請先關掉它；如果就是要檢查它，請拿掉 serve.command`);
  const child = spawn(command, { cwd, shell: true, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '', exited = false;
  for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { log = (log + d).slice(-2000); });
  child.on('exit', () => { exited = true; });
  const gone = new Promise((done) => child.once('close', done)); // close 要等子孫程序也放開輸出，埠才真的空出來
  // 子程序在自己的程序群組，按 Ctrl+C 傳不到它，所以要代為關閉，否則會一直占著埠。
  const onSignal = (signal) => {
    killTree(child, 'SIGTERM');
    if (!process.listenerCount(signal)) process.exit(128 + os.constants.signals[signal]); // 瀏覽器開著時由它的處理函式收尾
  };
  for (const s of SIGNALS) process.once(s, onSignal);
  const close = async () => {
    for (const s of SIGNALS) process.off(s, onSignal);
    killTree(child, 'SIGTERM');
    const force = setTimeout(() => killTree(child, 'SIGKILL'), 3000);
    await Promise.race([gone, new Promise((r) => setTimeout(r, 5000).unref())]);
    clearTimeout(force);
  };
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (exited) { await close(); throw new Error(`啟動指令「${command}」提前結束：\n${log}`); }
    // 期限用剩下的時間，不用固定秒數：開發伺服器第一次編譯常要好幾秒才回應。
    if (await fetch(url, { signal: AbortSignal.timeout(Math.max(1, until - Date.now())) }).then((r) => r.status < 500, () => false)) return { origin: url.replace(/\/$/, ''), close };
    await new Promise((r) => setTimeout(r, 300));
  }
  await close();
  throw new Error(`等了 ${timeoutMs / 1000} 秒，${url} 仍打不開：\n${log}`);
}

const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];

function killTree({ pid }, signal) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(pid), '/T', '/F']); // Windows 沒有程序群組
  else try { process.kill(-pid, signal); } catch { /* 已經結束 */ }
}
