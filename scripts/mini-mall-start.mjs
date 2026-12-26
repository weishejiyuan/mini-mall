#!/usr/bin/env node
/**
 * Mini Mall 一键启动器（由 start-buyer.bat / start-admin.bat 调用）。
 * - 若 3000 端口已有开发服务器：直接打开对应地址后退出；
 * - 否则在后台隐藏启动 next dev（带 MINI_MALL_AUTOSTOP=1，所有网页关闭后自动停止），
 *   等待就绪后打开浏览器，然后立即退出（不常驻窗口）。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mode = process.argv[2] === 'admin' ? 'admin' : 'buyer';
const noOpen = process.argv.includes('--no-open') || process.env.MINI_MALL_NO_OPEN === '1';

const TARGETS = {
  buyer: { label: '买家端', url: 'http://localhost:3000/' },
  admin: { label: '后台端', url: 'http://127.0.0.1:3000/admin' },
};
const target = TARGETS[mode];
const PORT = 3000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isPortOpen() {
  return new Promise((resolve) => {
    const socket = net.connect({ port: PORT, host: '127.0.0.1' });
    const done = (open) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(800);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

function openBrowser(url) {
  if (noOpen) {
    console.log(`[--no-open] 跳过打开浏览器：${url}`);
    return;
  }
  // 用 cmd start 交给系统默认浏览器打开（最稳定）；失败时退回 explorer
  const child = spawn('cmd.exe', ['/c', 'start', '', url], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.on('error', () => {
    spawn('explorer.exe', [url], { detached: true, stdio: 'ignore' }).unref();
  });
  child.unref();
}

async function waitReady(timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isPortOpen()) {
      try {
        const res = await fetch(`http://127.0.0.1:${PORT}/login`, {
          signal: AbortSignal.timeout(3000),
          redirect: 'manual',
        });
        if (res.status < 500) return true;
      } catch {
        // 端口刚监听但 HTTP 尚未就绪，继续等
      }
    }
    await sleep(500);
  }
  return false;
}

function psQuote(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

async function main() {
  const nextBin = path.join(root, 'node_modules', 'next', 'dist', 'bin', 'next');
  if (!fs.existsSync(nextBin)) {
    console.error('未找到 Next.js 依赖，请先在项目根目录运行 npm install。');
    process.exit(1);
  }

  if (await isPortOpen()) {
    console.log(`开发服务器已在运行，正在打开${target.label}：${target.url}`);
    openBrowser(target.url);
    return;
  }

  const logDir = path.join(root, '.scratch');
  fs.mkdirSync(logDir, { recursive: true });
  const logPath = path.join(logDir, 'dev-server.log');
  const errPath = path.join(logDir, 'dev-server.err.log');
  const pidPath = path.join(logDir, 'dev-server.pid');

  // 通过 PowerShell Start-Process -WindowStyle Hidden 在后台隐藏启动 next dev。
  // 直接 spawn 即使带 detached + windowsHide，Next 的服务进程仍会弹出一个可见的
  // "next-server (v16.5.3)" 黑框；改用 Start-Process 隐藏窗口后不会残留黑框。
  const psCommand = [
    `$env:MINI_MALL_AUTOSTOP = '1'`,
    `$p = Start-Process -FilePath ${psQuote(process.execPath)} -ArgumentList ${psQuote(`"${nextBin}" dev`)} -WorkingDirectory ${psQuote(root)} -WindowStyle Hidden -RedirectStandardOutput ${psQuote(logPath)} -RedirectStandardError ${psQuote(errPath)} -PassThru`,
    `$p.Id | Set-Content -Path ${psQuote(pidPath)} -Encoding ascii`,
  ].join('; ');

  const starter = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', psCommand],
    {
      cwd: root,
      stdio: 'ignore',
      windowsHide: true,
      env: { ...process.env, MINI_MALL_AUTOSTOP: '1' },
    },
  );
  const starterCode = await new Promise((resolve) => {
    starter.once('exit', (code) => resolve(code ?? 0));
    starter.once('error', () => resolve(-1));
  });
  if (starterCode !== 0) {
    console.error(`启动失败：无法在后台启动开发服务器（PowerShell 退出码 ${starterCode}）。`);
    process.exit(1);
  }

  console.log('正在后台启动 Mini Mall 开发服务器，请稍候 ...');
  const ready = await waitReady(90_000);
  if (!ready) {
    console.error(`启动失败：开发服务器未就绪（90 秒超时），日志见 ${logPath}`);
    process.exit(1);
  }

  console.log(`服务已就绪，正在打开${target.label}：${target.url}`);
  openBrowser(target.url);
  console.log('已在后台运行；关闭所有 Mini Mall 网页后约 15 秒，服务会自动停止。本窗口即将关闭。');
}

main().catch((err) => {
  console.error('启动器出错：', err?.message ?? err);
  process.exit(1);
});
