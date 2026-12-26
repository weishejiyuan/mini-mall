import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import nodeAssert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = process.platform === 'win32' ? 'agent-browser.exe' : 'agent-browser';
export const CORE_SESSIONS = ['ab-buyer', 'ab-admin', 'ab-guest'];

export function parseArgs(argv = process.argv.slice(2)) {
  const out = {
    url: 'http://localhost:3000',
    port: null,
    manageDev: false,
    resetDb: false,
    namespace: 'acceptance',
    out: path.resolve(process.cwd(), '.scratch/acceptance-screenshots'),
    leaveDev: false,
    modules: null,
  };
  for (const arg of argv) {
    if (arg.startsWith('--url=')) out.url = arg.slice('--url='.length).replace(/\/+$/, '');
    else if (arg.startsWith('--port=')) out.port = Number(arg.slice('--port='.length));
    else if (arg === '--manage-dev') out.manageDev = true;
    else if (arg === '--reset-db') out.resetDb = true;
    else if (arg.startsWith('--namespace=')) out.namespace = arg.slice('--namespace='.length);
    else if (arg.startsWith('--out=')) out.out = path.resolve(arg.slice('--out='.length).replace(/^"|"$/g, ''));
    else if (arg === '--leave-dev') out.leaveDev = true;
    else if (arg.startsWith('--modules=')) out.modules = arg.slice('--modules='.length).split(',').map((s) => Number(s.trim())).filter(Boolean);
  }
  if (!out.port || !Number.isInteger(out.port)) {
    try {
      const u = new URL(out.url);
      out.port = u.port ? Number(u.port) : out.url.startsWith('https') ? 443 : 80;
    } catch {
      out.port = 3000;
    }
  }
  return out;
}

export function createHarness(options) {
  const root = ROOT_DIR;
  process.chdir(root);
  if (existsSync(path.join(root, '.env'))) process.loadEnvFile(path.join(root, '.env'));

  const env = { ...process.env, AGENT_BROWSER_NAMESPACE: options.namespace };
  process.env.AGENT_BROWSER_NAMESPACE = options.namespace;
  const outDir = path.resolve(options.out);
  mkdirSync(outDir, { recursive: true });

  const readme = readFileSync(path.join(root, 'README.md'), 'utf8');
  const passwordFor = (username) => {
    const row = readme.split(/\r?\n/).find((line) => line.includes(`| \`${username}\` |`));
    const m = row?.match(/\| `[^`]+` \| `([^`]+)` \|/);
    if (!m) throw new Error(`README 中未找到账号 ${username} 的密码`);
    return m[1];
  };

  const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  const usedSessions = new Set();
  let lastSession = 'ab-buyer';
  const checks = [];
  const screenshotRegistry = [];
  let currentCheck = null;
  let devChild = null;
  let devLog = '';
  let failureSeq = 0;

  function assertSessionSafe(session) {
    if (!CORE_SESSIONS.includes(session)) {
      throw new Error(`安全限制：只允许操作 ${CORE_SESSIONS.join(', ')}，拒绝操作 ${session}`);
    }
    usedSessions.add(session);
  }

  function abRaw(session, commandArgs, opts = {}) {
    assertSessionSafe(session);
    if (commandArgs[0] !== 'close') lastSession = session;
    const result = spawnSync(BIN, ['--session', session, ...commandArgs], {
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
      timeout: opts.timeout ?? 45000,
      env,
    });
    if (!opts.allowFail && result.status !== 0) {
      throw new Error(
        `agent-browser(${session}) ${commandArgs.join(' ')} 失败 (exit ${result.status}):\n${(result.stderr || '').slice(0, 1200)}\n${(result.stdout || '').slice(0, 1200)}`,
      );
    }
    return result;
  }

  function ab(session, args) {
    return (abRaw(session, args).stdout || '').trim();
  }

  function evalJs(session, script) {
    const raw = ab(session, ['--json', 'eval', script]);
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      const idx = raw.indexOf('{');
      parsed = JSON.parse(raw.slice(idx));
    }
    if (!parsed.success) throw new Error(`eval 失败 (${session}): ${JSON.stringify(parsed).slice(0, 500)}`);
    return parsed.data?.result;
  }

  function waitFor(session, description, script, timeoutMs = 25000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      try {
        if (evalJs(session, script)) return;
      } catch {
        // 页面导航/刷新期间执行上下文短暂不可用
      }
      sleep(150);
    }
    throw new Error(`等待超时 [${session}]：${description}（条件：${script.slice(0, 160)}）`);
  }

  function clickSafe(session, selector) {
    const start = Date.now();
    let lastError = null;
    while (Date.now() - start < 12000) {
      try {
        ab(session, ['click', selector]);
        return;
      } catch (err) {
        lastError = err;
        sleep(200);
      }
    }
    throw lastError || new Error(`click 失败: ${selector}`);
  }

  function clickAndWait(session, selector, readyScript, description, timeoutMs = 20000) {
    const start = Date.now();
    let lastErr = null;
    while (Date.now() - start < timeoutMs) {
      try {
        clickSafe(session, selector);
        const innerStart = Date.now();
        while (Date.now() - innerStart < 3500) {
          try {
            if (evalJs(session, readyScript)) return;
          } catch {}
          sleep(150);
        }
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error(`点击并等待超时 [${description}] selector=${selector} 条件=${readyScript}`);
  }

  function fill(session, selector, value) {
    const start = Date.now();
    let lastError = null;
    while (Date.now() - start < 15000) {
      try {
        evalJs(session, `(() => {
          const el = document.querySelector(${JSON.stringify(selector)});
          if (!el) throw new Error('not found: ' + ${JSON.stringify(selector)});
          const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
          Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(String(value))});
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          return true;
        })()`);
        return;
      } catch (err) {
        lastError = err;
        sleep(200);
      }
    }
    throw lastError || new Error(`fill 失败 ${selector}`);
  }

  function selectOption(session, selector, value) {
    ab(session, ['select', selector, String(value)]);
  }

  function open(session, pathOrUrl, readyScript, opts = {}) {
    const target = pathOrUrl.startsWith('http') ? pathOrUrl : `${options.url}${pathOrUrl}`;
    const openArgs = opts.restore ? ['--restore', 'open', target] : ['open', target];
    ab(session, openArgs, { timeout: opts.timeout ?? 45000 });
    if (readyScript) {
      waitFor(session, `打开 ${pathOrUrl} 就绪`, readyScript, opts.waitMs ?? 30000);
    } else {
      waitFor(
        session,
        `打开 ${pathOrUrl} 渲染完成`,
        "Boolean(document.readyState !== 'loading' && document.body && document.body.innerText.trim().length > 20)",
        opts.waitMs ?? 30000,
      );
    }
  }

  function setViewport(session, label) {
    const [w, h] = label === '375' ? [375, 812] : [1280, 800];
    ab(session, ['set', 'viewport', String(w), String(h)]);
    sleep(120);
  }

  function closeSession(session) {
    abRaw(session, ['close'], { allowFail: true, timeout: 20000 });
  }

  function closeAllSessions() {
    for (const s of CORE_SESSIONS) closeSession(s);
  }

  function ensureGuest(session) {
    closeSession(session);
    open(session, '/', `Boolean(document.querySelector('[data-testid="product-card"]'))`);
    ab(session, ['cookies', 'clear']);
    open(session, '/', `Boolean(document.querySelector('[data-testid="product-card"]')) && !document.body.innerText.includes('你好，')`);
  }

  function loginAs(session, username, opts = {}) {
    closeSession(session);
    const password = passwordFor(username);
    const loginPath = opts.next ? `/login?next=${encodeURIComponent(opts.next)}` : '/login';
    open(session, loginPath, "location.pathname === '/login' && Boolean(document.querySelector('input[name=\"username\"]'))", { restore: Boolean(opts.restore) });
    ab(session, ['cookies', 'clear']);
    open(session, loginPath, "location.pathname === '/login' && Boolean(document.querySelector('input[name=\"username\"]'))", { restore: Boolean(opts.restore) });
    fill(session, 'input[name="username"]', username);
    fill(session, 'input[name="password"]', password);
    const expectPath = opts.next || '/';
    clickAndWait(
      session,
      '[data-testid="auth-submit"]',
      `location.pathname === ${JSON.stringify(expectPath)} && document.body.innerText.includes(${JSON.stringify(`你好，${username}`)})`,
      `${username} 登录并进入 ${expectPath}`,
      25000,
    );
  }

  function confirmClick(session, selector, action) {
    // 点击带原生 window.confirm 的按钮，期间严禁在页面 JS 主线程执行 eval
    ab(session, ['click', selector]);
    const start = Date.now();
    let statusText = '';
    while (Date.now() - start < 5000) {
      try {
        statusText = ab(session, ['dialog', 'status']);
        if (statusText && !statusText.includes('has no dialog') && !statusText.includes('No dialog') && !statusText.includes('"hasDialog":false')) {
          if (statusText.toLowerCase().includes('confirm') || statusText.includes('确定')) break;
        }
      } catch {}
      sleep(200);
    }
    const isConfirm = statusText.toLowerCase().includes('confirm') || statusText.includes('确定');
    if (!isConfirm) {
      throw new Error(`点击 ${selector} 后未检测到原生 confirm 弹窗，dialog status=${statusText}`);
    }
    ab(session, ['dialog', action]);
    const closeStart = Date.now();
    while (Date.now() - closeStart < 5000) {
      try {
        const st = ab(session, ['dialog', 'status']);
        if (st.toLowerCase().includes('no dialog') || st.includes('"hasDialog":false') || (!st.toLowerCase().includes('confirm') && !st.includes('确定'))) break;
      } catch {}
      sleep(100);
    }
    sleep(200);
    return statusText;
  }

  function apiFetch(session, method, urlPath, body) {
    const hasBody = body !== undefined;
    return evalJs(session, `(async () => {
      const res = await fetch(${JSON.stringify(urlPath)}, {
        method: ${JSON.stringify(method)},
        headers: ${hasBody ? "{'Content-Type': 'application/json'}" : '{}'},
        ${hasBody ? `body: JSON.stringify(${JSON.stringify(body)}),` : ''}
        credentials: 'same-origin',
      });
      let json = null;
      try { json = await res.json(); } catch {}
      return { status: res.status, json };
    })()`);
  }

  function dbQuery(expressionBody) {
    const script = `
      import { PrismaClient } from '@prisma/client';
      const prisma = new PrismaClient();
      try {
        const result = await (async (prisma) => { ${expressionBody} })(prisma);
        process.stdout.write(JSON.stringify(result ?? null));
      } finally {
        await prisma.$disconnect();
      }
    `;
    const res = spawnSync(
      process.execPath,
      ['--input-type=module', '--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', '-e', script],
      { cwd: root, encoding: 'utf8', env, maxBuffer: 16 * 1024 * 1024, timeout: 60000 },
    );
    if (res.status !== 0) throw new Error(`DB 辅助操作失败: ${res.stderr}`);
    return JSON.parse(res.stdout.trim() || 'null');
  }

  function assertNoOverflow(session) {
    const m = evalJs(session, '({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth })');
    nodeAssert.ok(m.scrollWidth <= m.innerWidth, `横向溢出 scrollWidth=${m.scrollWidth} > innerWidth=${m.innerWidth}`);
    return m;
  }

  function assertButtonsNoOverlap(session) {
    const overlaps = evalJs(session, `(() => {
      const btns = Array.from(document.querySelectorAll('button, a.btn, .admin-nav-link, .admin-brand, .buyer-top-in a'))
        .filter(el => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden';
        });
      const bad = [];
      for (let i = 0; i < btns.length; i++) {
        const a = btns[i].getBoundingClientRect();
        for (let j = i + 1; j < btns.length; j++) {
          const b = btns[j].getBoundingClientRect();
          const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (ox > 1.5 && oy > 1.5) {
            bad.push((btns[i].textContent || '').trim() + ' vs ' + (btns[j].textContent || '').trim());
          }
        }
      }
      return bad;
    })()`);
    nodeAssert.deepEqual(overlaps, [], `按钮重叠: ${overlaps.join('; ')}`);
    return true;
  }

  function shot(session, moduleId, scenarioSlug, viewportLabel) {
    const mm = String(moduleId).padStart(2, '0');
    const label = viewportLabel === '375' ? '375' : '1280';
    const fileName = `${mm}-${scenarioSlug}-${label}.png`;
    const fullPath = path.join(outDir, fileName);
    ab(session, ['screenshot', fullPath], { timeout: 45000 });
    if (!existsSync(fullPath) || statSync(fullPath).size === 0) {
      sleep(300);
      ab(session, ['screenshot', fullPath], { timeout: 45000 });
    }
    if (!existsSync(fullPath) || statSync(fullPath).size === 0) {
      throw new Error(`截图文件未生成或为空: ${fullPath}`);
    }
    if (!screenshotRegistry.some((s) => s.file === fileName)) {
      screenshotRegistry.push({ file: fileName, module: mm });
    }
    if (currentCheck && !currentCheck.screenshots.includes(fileName)) {
      currentCheck.screenshots.push(fileName);
    }
    return fileName;
  }

  async function check(moduleId, item, fn) {
    const mm = String(moduleId).padStart(2, '0');
    const rec = { module: mm, item, passed: false, actual: '', screenshots: [] };
    currentCheck = rec;
    try {
      const val = await fn(rec);
      rec.passed = true;
      rec.actual = typeof val === 'string' ? val : JSON.stringify(val ?? '符合预期');
    } catch (err) {
      rec.passed = false;
      rec.actual = String(err?.message || err).slice(0, 600);
      try {
        const anySession = rec.session || lastSession;
        const fnExists = fullPathForFail(mm, ++failureSeq);
        ab(anySession, ['screenshot', fnExists], { timeout: 20000 });
        if (existsSync(fnExists) && statSync(fnExists).size > 0) {
          const fName = path.basename(fnExists);
          rec.screenshots.push(fName);
          screenshotRegistry.push({ file: fName, module: mm });
        }
      } catch {}
    } finally {
      currentCheck = null;
    }
    checks.push(rec);
    console.log(`${rec.passed ? '✅' : '❌'} [模块${mm}] ${item} -> ${rec.actual.slice(0, 150)}`);
    return rec;
  }

  function fullPathForFail(mm, seq) {
    return path.join(outDir, `${mm}-fail-${String(seq).padStart(2, '0')}-1280.png`);
  }

  // ---------------- Dev 生命周期与端口精确清理 ----------------
  function findPortListeners(port) {
    if (process.platform !== 'win32') {
      const r = spawnSync('sh', ['-c', `lsof -ti tcp:${port} -sTCP:LISTEN`], { encoding: 'utf8' });
      return (r.stdout || '').split(/\s+/).filter(Boolean).map((pid) => ({ pid: Number(pid), commandLine: '' }));
    }
    const ps = `$ErrorActionPreference='SilentlyContinue'; $cs = Get-NetTCPConnection -LocalPort ${port} -State Listen; foreach ($c in $cs) { $p = Get-CimInstance Win32_Process -Filter ("ProcessId=" + $c.OwningProcess); if ($p) { Write-Output ($p.ProcessId.ToString() + [char]124 + $p.CommandLine) } }`;
    const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', timeout: 20000 });
    return (r.stdout || '')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((line) => {
        const idx = line.indexOf('|');
        return { pid: Number(line.slice(0, idx)), commandLine: line.slice(idx + 1) };
      })
      .filter((x) => Number.isInteger(x.pid) && x.pid > 0);
  }

  function normPath(p) {
    return String(p || '').replace(/\//g, '\\').toLowerCase();
  }

  function stopProcessesOnPort(port, { onlyOwnTree = true } = {}) {
    const listeners = findPortListeners(port);
    for (const item of listeners) {
      const cmd = normPath(item.commandLine);
      const rootNorm = normPath(root);
      const isOwnCwd = cmd.includes(rootNorm);
      if (onlyOwnTree && !isOwnCwd) {
        throw new Error(`端口 ${port} 被非本工作目录进程占用，拒绝强杀: PID=${item.pid} ${item.commandLine}`);
      }
      spawnSync('taskkill.exe', ['/PID', String(item.pid), '/T', '/F'], { stdio: 'ignore' });
      try { process.kill(item.pid, 'SIGKILL'); } catch {}
    }
  }

  async function waitHttpReady(url, timeoutMs = 60000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      try {
        const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(5000) });
        if (res.status < 500) return true;
      } catch {}
      await new Promise((r) => setTimeout(r, 400));
    }
    return false;
  }

  async function warmRoutes() {
    const paths = ['/', '/login', '/products/1', '/cart', '/orders', '/admin', '/admin/products', '/admin/products/new', '/admin/categories', '/admin/orders'];
    for (const p of paths) {
      try {
        await fetch(`${options.url}${p}`, { redirect: 'manual', signal: AbortSignal.timeout(30000) });
      } catch {}
    }
  }

  async function startDev() {
    if (!options.manageDev) return;
    const existing = findPortListeners(options.port);
    if (existing.length > 0) stopProcessesOnPort(options.port, { onlyOwnTree: true });
    await waitPortFree(options.port);

    const cmdStr = `npx next dev -p ${options.port}`;
    devChild = spawn('cmd.exe', ['/d', '/s', '/c', cmdStr], {
      cwd: root,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    const pushLog = (chunk) => {
      devLog = (devLog + chunk.toString('utf8')).slice(-80000);
    };
    devChild.stdout?.on('data', pushLog);
    devChild.stderr?.on('data', pushLog);
    devChild.on('error', (e) => pushLog(`\n[spawn error] ${e.message}\n`));

    const ready = await waitHttpReady(`${options.url}/login`, 60000);
    if (!ready) {
      throw new Error(`开发服务器 60 秒内未就绪 (${options.url})，日志尾部：\n${devLog.slice(-3000)}`);
    }
    await warmRoutes();
  }

  async function waitPortFree(port, timeoutMs = 15000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const left = findPortListeners(port);
      if (left.length === 0) return true;
      await new Promise((r) => setTimeout(r, 300));
    }
    return findPortListeners(port).length === 0;
  }

  async function stopDev() {
    if (devChild && devChild.pid) {
      spawnSync('taskkill.exe', ['/PID', String(devChild.pid), '/T', '/F'], { stdio: 'ignore' });
      try { process.kill(devChild.pid); } catch {}
    }
    devChild = null;
    const left = findPortListeners(options.port);
    if (left.length > 0) {
      stopProcessesOnPort(options.port, { onlyOwnTree: true });
    }
    await waitPortFree(options.port, 15000);
  }

  function runDbReset() {
    const res = spawnSync(process.execPath, ['scripts/db-reset.mjs'], {
      cwd: root,
      env,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
      timeout: 120000,
    });
    if (res.status !== 0) {
      throw new Error(`db:reset 失败 (exit ${res.status}):\n${res.stdout}\n${res.stderr}`);
    }
  }

  async function resetBaseline() {
    closeAllSessions();
    if (options.manageDev) {
      await stopDev();
      runDbReset();
      await startDev();
    } else if (options.resetDb) {
      stopProcessesOnPort(options.port, { onlyOwnTree: true });
      await waitPortFree(options.port, 15000);
      runDbReset();
      devChild = spawn('cmd.exe', ['/d', '/s', '/c', `npx next dev -p ${options.port}`], { cwd: root, env, stdio: 'ignore' });
      if (!(await waitHttpReady(`${options.url}/login`, 60000))) throw new Error('重置后重启 dev 未就绪');
      await warmRoutes();
    }
  }

  function dbSnapshot() {
    return dbQuery(`
      const orders = await prisma.order.findMany({ select: { id: true, status: true, shippedAt: true, completedAt: true, cancelledAt: true }, orderBy: { id: 'asc' } });
      const products = await prisma.product.findMany({ select: { id: true, isActive: true, stock: true, priceCents: true }, orderBy: { id: 'asc' } });
      const carts = await prisma.cartItem.findMany({ select: { userId: true, productId: true, quantity: true }, orderBy: { id: 'asc' } });
      return { orders, products, carts };
    `);
  }

  function productPayloadFromDb(prod, overrides = {}) {
    return {
      name: prod.name,
      description: prod.description || '',
      priceYuan: (prod.priceCents / 100).toFixed(2),
      stock: prod.stock,
      categoryId: prod.categoryId,
      imageUrl: prod.imageUrl || null,
      isActive: prod.isActive,
      ...overrides,
    };
  }

  function seedExactOrders(statuses) {
    return dbQuery(`
      const buyer = await prisma.user.findUnique({ where: { username: 'buyer' } });
      const prod = await prisma.product.findFirst({ orderBy: { id: 'asc' } });
      await prisma.orderItem.deleteMany();
      await prisma.order.deleteMany();
      const created = [];
      const baseTime = Date.now() - 120000;
      for (let i = 0; i < ${JSON.stringify(statuses)}.length; i++) {
        const status = ${JSON.stringify(statuses)}[i];
        const now = new Date(baseTime + i * 1000);
        const row = await prisma.order.create({
          data: {
            userId: buyer.id,
            status,
            totalCents: prod.priceCents,
            receiverName: '测试收货人',
            receiverPhone: '13800138000',
            receiverAddress: '北京市海淀区测试路 88 号',
            paidAt: status === 'PENDING_PAYMENT' || status === 'CANCELLED' ? null : now,
            shippedAt: status === 'SHIPPED' || status === 'COMPLETED' ? new Date(now.getTime() + 5000) : null,
            completedAt: status === 'COMPLETED' ? new Date(now.getTime() + 9000) : null,
            cancelledAt: status === 'CANCELLED' ? now : null,
            items: { create: [{ productId: prod.id, productName: prod.name, priceCents: prod.priceCents, quantity: 1 }] },
          },
        });
        created.push({ id: row.id, status: row.status });
      }
      return created;
    `);
  }

  async function finalize(leaveDevAndPass) {
    closeAllSessions();
    if (leaveDevAndPass && options.leaveDev) {
      await stopDev();
      runDbReset();
      // 用 detached 方式启动常驻 dev 服务器，不随脚本退出关闭
      const detachedChild = spawn('cmd.exe', ['/d', '/s', '/c', `npx next dev -p ${options.port}`], {
        cwd: root,
        env,
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      detachedChild.unref();
      const ok = await waitHttpReady(`${options.url}/`, 60000);
      if (!ok) throw new Error('最终交付常驻 dev 服务器启动超时');
      await warmRoutes();
    } else {
      if (options.manageDev || devChild || options.resetDb) {
        try {
          await stopDev();
        } catch (e) {
          console.error('停服清理警告:', e.message);
        }
        try {
          runDbReset();
        } catch (e) {
          console.error('收尾 db:reset 警告:', e.message);
        }
      }
    }
  }

  function writeReport(meta) {
    const total = checks.length;
    const passed = checks.filter((c) => c.passed).length;
    const failed = total - passed;
    const rate = failed === 0 && total > 0 ? '100%' : `${((passed / Math.max(1, total)) * 100).toFixed(2)}%`;

    const linked = new Set();
    for (const c of checks) for (const s of c.screenshots) linked.add(s);
    const orphans = screenshotRegistry.filter((s) => !linked.has(s.file));

    const lines = [];
    lines.push('# Mini Mall 全自动验收报告', '');
    lines.push(`- 生成时间：${meta.finishedAt}`);
    lines.push(`- 目标地址：${options.url}`);
    lines.push(`- 环境：Next.js 16.5.3 / Prisma 5.22.0 / Node ${process.version} / agent-browser v0.45.0`);
    lines.push('- 视口：`1280×800` 与 `375×812`');
    lines.push('- 浏览器会话：`ab-buyer`、`ab-admin`（及未登录检查用 `ab-guest`），由 `AGENT_BROWSER_NAMESPACE` 隔离 Cookie 互不顶号');
    lines.push(`- 浏览器命名空间：\`${options.namespace}\`；是否由脚本自管开发服（\`--manage-dev\`）：${options.manageDev ? '是' : '否'}`);
    lines.push(`- 执行耗时：${((meta.durationMs || 0) / 1000).toFixed(1)} 秒`, '');
    lines.push('## 汇总', '');
    lines.push(`- 总检查项数：**${total}**`);
    lines.push(`- 通过数：**${passed}**`);
    lines.push(`- 失败数：**${failed}**`);
    lines.push(`- 通过率：**${rate}**`);
    lines.push(`- 总结论：${failed === 0 ? `**全部通过 ${passed}/${total} 项**` : `存在失败项（${passed}/${total} 项通过），详见下方失败行`}`, '');

    const moduleTitles = {
      '01': '模块① 买家闭环',
      '02': '模块② 管理员闭环',
      '03': '模块③ 刷新与关重开持久化、退出与越权拦截',
      '04': '模块④ 库存三层防线与下架拦截',
      '05': '模块⑤ 后台批量操作 4 动作、三态、权限与参数兜底',
      '06': '模块⑥ 13 页 × 2 视口矩阵与状态屏/窄屏细节',
    };
    const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
    for (const mm of ['01', '02', '03', '04', '05', '06']) {
      const list = checks.filter((c) => c.module === mm);
      if (list.length === 0) continue;
      lines.push(`## ${moduleTitles[mm]}`, '');
      lines.push('| 编号 | 检查项 | 结果 | 实际观测值 | 截图 |');
      lines.push('|---|---|---|---|---|');
      list.forEach((c, idx) => {
        const links = c.screenshots.map((f) => `[${f}](${f})`).join('<br>');
        lines.push(`| ${mm}-${String(idx + 1).padStart(2, '0')} | ${esc(c.item)} | ${c.passed ? '✅ 通过' : '❌ 失败'} | ${esc(c.actual)} | ${links} |`);
      });
      lines.push('');
    }

    if (orphans.length > 0) {
      lines.push('## 补充截图索引', '');
      for (const s of orphans) lines.push(`- [${s.file}](${s.file})`);
      lines.push('');
    }

    if (failed > 0) {
      lines.push('## 失败项明细', '');
      for (const c of checks.filter((x) => !x.passed)) lines.push(`- [模块${c.module}] ${c.item}：${esc(c.actual)}`);
      lines.push('');
    }

    writeFileSync(path.join(outDir, 'REPORT.md'), lines.join('\n'), 'utf8');
    return { total, passed, failed, rate, reportPath: path.join(outDir, 'REPORT.md') };
  }

  return {
    options,
    root,
    outDir,
    env,
    CORE_SESSIONS,
    checks,
    screenshotRegistry,
    passwordFor,
    sleep,
    abRaw,
    ab,
    evalJs,
    waitFor,
    clickSafe,
    clickAndWait,
    fill,
    selectOption,
    open,
    setViewport,
    closeSession,
    closeAllSessions,
    ensureGuest,
    loginAs,
    confirmClick,
    apiFetch,
    dbQuery,
    assertNoOverflow,
    assertButtonsNoOverlap,
    shot,
    check,
    resetBaseline,
    runDbReset,
    startDev,
    stopDev,
    finalize,
    writeReport,
    dbSnapshot,
    productPayloadFromDb,
    seedExactOrders,
    getDevLog: () => devLog,
  };
}
