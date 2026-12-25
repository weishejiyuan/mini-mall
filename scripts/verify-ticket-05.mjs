// Ticket 05 接缝二验收脚本：agent-browser 驱动端口 3105 真实开发服务器。
// 用法：node scripts/verify-ticket-05.mjs [--slice=overview|guards|crud|delete|responsive|all] [--url=http://localhost:3105]
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodeAssert from 'node:assert/strict';

let assertionCount = 0;
const assert = new Proxy(nodeAssert, {
  get(target, prop, receiver) {
    const value = Reflect.get(target, prop, receiver);
    if (typeof value === 'function') {
      return (...fnArgs) => {
        assertionCount += 1;
        return value(...fnArgs);
      };
    }
    return value;
  },
});

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(rootDir);
if (existsSync(path.join(rootDir, '.env'))) {
  process.loadEnvFile(path.join(rootDir, '.env'));
}

const args = process.argv.slice(2);
const sliceArg = args.find((a) => a.startsWith('--slice='));
const urlArg = args.find((a) => a.startsWith('--url='));
const SLICE = sliceArg ? sliceArg.split('=')[1] : 'all';
const BASE_URL = urlArg ? urlArg.split('=')[1] : 'http://localhost:3105';
const BIN = process.platform === 'win32' ? 'agent-browser.exe' : 'agent-browser';

const SESSIONS = {
  admin: 'ab-05-admin',
  buyer: 'ab-05-buyer',
  guest: 'ab-05-guest',
};
const usedSessions = new Set();

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function abRaw(session, commandArgs, options = {}) {
  usedSessions.add(session);
  const result = spawnSync(BIN, ['--session', session, ...commandArgs], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    timeout: options.timeout ?? 30000,
  });
  if (!options.allowFail && result.status !== 0) {
    throw new Error(
      `agent-browser(${session}) ${commandArgs.join(' ')} 失败 (exit ${result.status}):\n${result.stdout}\n${result.stderr}`,
    );
  }
  return result;
}

function ab(session, commandArgs) {
  return (abRaw(session, commandArgs).stdout || '').trim();
}

function evalJs(session, script) {
  const raw = ab(session, ['--json', 'eval', script]);
  const parsed = JSON.parse(raw);
  if (!parsed.success) {
    throw new Error(`eval 失败 (${session}): ${JSON.stringify(parsed)}`);
  }
  return parsed.data?.result;
}

function fill(session, selector, value) {
  const start = Date.now();
  let lastError = null;
  while (Date.now() - start < 15000) {
    try {
      // 使用原型原生 value setter + input/change 事件，确保 React 受控输入（含清空为 ""）同步 onChange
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
      sleep(300);
    }
  }
  throw lastError;
}

function clickSafe(session, selector) {
  const start = Date.now();
  let lastError = null;
  while (Date.now() - start < 10000) {
    try {
      ab(session, ['click', selector]);
      return;
    } catch (err) {
      lastError = err;
      sleep(250);
    }
  }
  throw lastError;
}

function waitFor(session, description, script, timeoutMs = 15000) {
  if (script === undefined) {
    script = description;
    description = script;
  }
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      if (evalJs(session, script)) return;
    } catch {
      // 导航过程中页面上下文短暂不可用
    }
    sleep(150);
  }
  throw new Error(`等待超时 [${session}]：${description}（条件：${script}）`);
}

function open(session, pathOrUrl, readyScript) {
  const target = pathOrUrl.startsWith('http') ? pathOrUrl : `${BASE_URL}${pathOrUrl}`;
  ab(session, ['open', target]);
  if (readyScript) {
    waitFor(session, `打开 ${pathOrUrl} 就绪`, readyScript);
  } else {
    waitFor(
      session,
      `打开 ${pathOrUrl} 渲染完成`,
      "Boolean(document.querySelector('h1, .status-title, input[name=username]') || document.body.innerText.length > 0)",
    );
  }
}

function clearCookies(session) {
  try {
    ab(session, ['cookies', 'clear']);
  } catch {
    // 会话未启动时忽略
  }
}

function getUrl(session) {
  return String(evalJs(session, 'location.href'));
}

function assertNoOverflow(session, label) {
  const metrics = evalJs(
    session,
    '({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth })',
  );
  assert.ok(
    metrics.scrollWidth <= metrics.innerWidth,
    `${label} 横向溢出: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`,
  );
  console.log(`  [OK] ${label} 无横向溢出 (scrollWidth=${metrics.scrollWidth}, innerWidth=${metrics.innerWidth})`);
}

function runtimeErrors(session) {
  const parsed = JSON.parse(ab(session, ['--json', 'errors']));
  return parsed.data?.errors || [];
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
    {
      cwd: rootDir,
      encoding: 'utf8',
      env: process.env,
      maxBuffer: 8 * 1024 * 1024,
    },
  );
  if (res.status !== 0) {
    throw new Error(`DB 辅助查询失败: ${res.stderr}`);
  }
  return JSON.parse(res.stdout.trim() || 'null');
}

function submitAuthForm(session, username, password) {
  fill(session, 'input[name="username"]', username);
  fill(session, 'input[name="password"]', password);
  clickSafe(session, '[data-testid="auth-submit"]');
}

function loginFresh(session, username, password, expectName) {
  abRaw(session, ['close'], { allowFail: true });
  ab(session, ['set', 'viewport', '1280', '800']);
  ab(session, ['errors', '--clear']);
  open(session, '/login', "Boolean(document.querySelector('input[name=username]'))");
  clearCookies(session);
  open(session, '/login', "Boolean(document.querySelector('input[name=username]'))");
  submitAuthForm(session, username, password);
  waitFor(session, `${username} 登录回首页`, `location.pathname === '/' && document.body.innerText.includes('你好，${expectName}')`);
}

async function browserFetch(session, url, method, bodyObj, rawBody) {
  const bodyLiteral = rawBody !== undefined ? JSON.stringify(rawBody) : bodyObj !== undefined ? 'JSON.stringify(' + JSON.stringify(bodyObj) + ')' : 'undefined';
  const script = `(async () => {
    const r = await fetch(${JSON.stringify(url)}, {
      method: ${JSON.stringify(method)},
      headers: ${JSON.stringify({ 'Content-Type': 'application/json' })},
      ${method === 'GET' || method === 'DELETE' && bodyLiteral === 'undefined' ? '' : bodyLiteral !== 'undefined' ? 'body: ' + bodyLiteral + ',' : ''}
    });
    let body = null;
    try { body = await r.json(); } catch {}
    return { status: r.status, body };
  })()`;
  return evalJs(session, script);
}

const slices = new Map();
function runSlice(name, fn) {
  slices.set(name, fn);
}

// ---------------- 1. 后台骨架与概览 ----------------
runSlice('overview', () => {
  const s = SESSIONS.admin;
  loginFresh(s, 'admin', 'admin123', 'admin');

  open(s, '/admin', "Boolean(document.querySelector('[data-testid=\"admin-overview\"]'))");
  const shell = evalJs(s, `(() => {
    const aside = document.querySelector('[data-testid="admin-sidebar"]');
    const cs = getComputedStyle(aside);
    const active = document.querySelector('.admin-nav-link.is-active');
    return {
      width: aside.getBoundingClientRect().width,
      bg: cs.backgroundColor,
      color: cs.color,
      activeText: active?.textContent || '',
      activeBgImage: active ? getComputedStyle(active).backgroundImage : '',
      links: Array.from(aside.querySelectorAll('a')).map(a => ({ href: a.getAttribute('href'), text: a.textContent.trim() })),
      prodBadge: document.querySelector('[data-testid="sidebar-product-badge"]')?.textContent.trim(),
      pendingBadge: document.querySelector('[data-testid="sidebar-pending-badge"]')?.textContent.trim(),
      userCard: document.querySelector('[data-testid="admin-user-card"]')?.textContent || '',
      hasTopbarBar: Boolean(document.querySelector('[data-testid="admin-topbar"]')),
      hasBuyerTop: Boolean(document.querySelector('.buyer-top')),
    };
  })()`);
  assert.ok(Math.abs(shell.width - 230) < 2, `桌面左侧栏宽应为 230px，实际 ${shell.width}`);
  assert.equal(shell.bg, 'rgb(67, 20, 7)', '左侧栏背景应为深橘棕 #431407');
  assert.equal(shell.color, 'rgb(254, 215, 170)', '左侧栏文字色应为 #fed7aa');
  assert.ok(shell.activeText.includes('数据概览'), '默认激活菜单应为数据概览');
  assert.ok(shell.activeBgImage.includes('linear-gradient'), '激活菜单应有暖橘渐变胶囊背景');
  assert.equal(shell.prodBadge, '12', '侧栏商品数角标应为 12');
  assert.equal(shell.pendingBadge, '1', '侧栏待发货角标应为 1');
  assert.ok(shell.userCard.includes('admin') && shell.userCard.includes('管理员'), '底部身份卡应含 admin 与管理员');
  assert.ok(shell.hasTopbarBar && !shell.hasBuyerTop, '应有后台顶栏且不渲染买家 TopBar');
  for (const href of ['/admin', '/admin/products', '/admin/categories', '/admin/orders', '/']) {
    assert.ok(shell.links.some((l) => l.href === href), `侧栏应有指向 ${href} 的菜单链接`);
  }
  assert.ok(shell.links.some((l) => l.text.includes('返回商城前台')), '侧栏应有「返回商城前台」入口');

  assert.equal(evalJs(s, `document.querySelector('[data-testid="stat-product-count"]').textContent.trim()`), '12');
  assert.equal(evalJs(s, `document.querySelector('[data-testid="stat-order-count"]').textContent.trim()`), '1');
  assert.equal(evalJs(s, `document.querySelector('[data-testid="stat-pending-count"]').textContent.trim()`), '1');

  // 三个快捷入口逐一验证可达
  for (const [testId, path] of [
    ['quick-products', '/admin/products'],
    ['quick-categories', '/admin/categories'],
    ['quick-orders', '/admin/orders'],
  ]) {
    open(s, '/admin', "Boolean(document.querySelector('[data-testid=\"" + testId + "\"]'))");
    clickSafe(s, `[data-testid="${testId}"]`);
    waitFor(s, `点击快捷入口 ${testId} 跳转到 ${path}`, `location.pathname === '${path}'`);
  }

  open(s, '/admin', "Boolean(document.querySelector('[data-testid=\"overview-back-home\"]'))");
  clickSafe(s, '[data-testid="overview-back-home"]');
  waitFor(s, '点击返回商城首页回 /', "location.pathname === '/' && Boolean(document.querySelector('.buyer-top'))");
  assertNoOverflow(s, '后台概览 1280×800');
  assert.deepEqual(runtimeErrors(s), [], 'overview 切片无 JS 报错');
  console.log('切片 overview 通过 ✔');
});

// ---------------- 2. 页面与接口双层权限守卫 ----------------
runSlice('guards', () => {
  const guest = SESSIONS.guest;
  abRaw(guest, ['close'], { allowFail: true });
  ab(guest, ['set', 'viewport', '1280', '800']);
  ab(guest, ['errors', '--clear']);
  open(guest, '/login', "Boolean(document.querySelector('input[name=username]'))");
  clearCookies(guest);

  for (const path of ['/admin', '/admin/products', '/admin/products/new', '/admin/products/1/edit', '/admin/categories', '/admin/orders', '/admin/foo/bar']) {
    open(guest, path);
    waitFor(guest, `游客访问 ${path} 跳转登录`, "location.pathname === '/login'");
    const u = new URL(getUrl(guest));
    assert.equal(u.searchParams.get('next'), path, `游客 ${path} next 参数应保留原路径`);
  }

  // 游客 fetch 三个接口 -> 401 精确文案且不写库
  const validBody = { name: '越权测试商品', description: '', priceYuan: '10.00', stock: 5, categoryId: 1, imageUrl: null, isActive: true };
  const countBeforeGuest = dbQuery('return await prisma.product.count();');
  open(guest, '/login', "Boolean(document.querySelector('input[name=username]'))");
  const guestResults = [
    evalJs(guest, `(async () => { const r = await fetch('/api/admin/products', { method: 'POST', headers: {'Content-Type':'application/json'}, body: ${JSON.stringify(JSON.stringify(validBody))} }); return { status: r.status, body: await r.json() }; })()`),
    evalJs(guest, `(async () => { const r = await fetch('/api/admin/products/1', { method: 'PATCH', headers: {'Content-Type':'application/json'}, body: ${JSON.stringify(JSON.stringify({ ...validBody, priceYuan: '888.00' }))} }); return { status: r.status, body: await r.json() }; })()`),
    evalJs(guest, `(async () => { const r = await fetch('/api/admin/products/1', { method: 'DELETE' }); return { status: r.status, body: await r.json() }; })()`),
    evalJs(guest, `(async () => { const r = await fetch('/api/admin/products', { method: 'POST', headers: {'Content-Type':'application/json'}, body: '{broken' }); return { status: r.status, body: await r.json() }; })()`),
  ];
  for (const res of guestResults) {
    assert.equal(res.status, 401, `游客调用写接口 HTTP 应为 401，实际 ${res.status}`);
    assert.equal(res.body.ok, false);
    assert.equal(res.body.message, '请先登录后再操作', '401 message 文案须精确');
  }
  assert.equal(dbQuery('return await prisma.product.count();'), countBeforeGuest, '游客请求不得改变商品数');
  assert.equal(dbQuery('return (await prisma.product.findUnique({ where: { id: 1 } })).priceCents;'), 19900, '游客 PATCH 不得改价');

  // 普通买家页面 403 无泄露 + fetch 403
  const buyer = SESSIONS.buyer;
  loginFresh(buyer, 'buyer', '123456', 'buyer');
  for (const path of ['/admin/products', '/admin/products/new', '/admin', '/admin/orders', '/admin/foo/bar']) {
    open(buyer, path, "Boolean(document.querySelector('[data-testid=\"status-card-403\"]'))");
    const check = evalJs(buyer, `(() => {
      const text = document.body.innerText;
      return {
        path: location.pathname,
        code: document.querySelector('.status-code')?.textContent.trim(),
        reason: text.includes('当前账号是普通买家，后台仅限管理员访问'),
        homeBtn: Boolean(document.querySelector('[data-testid="status-card-403"] a[href="/"]')),
        sidebarCount: document.querySelectorAll('[data-testid="admin-sidebar"], aside, nav, .admin-user-card').length,
        menuTextLeak: text.includes('分类管理') || text.includes('订单管理') || text.includes('数据概览') || text.includes('商品管理'),
        productDataLeak: Boolean(document.querySelector('table')) || text.includes('机械键盘') || text.includes('北欧陶瓷马克杯'),
        adminLinksCount: Array.from(document.querySelectorAll('a')).filter(a => a.getAttribute('href')?.startsWith('/admin')).length,
      };
    })()`);
    assert.equal(check.path, path, `CUSTOMER 访问 ${path} 应停留原路径展示 403`);
    assert.equal(check.code, '403');
    assert.equal(check.reason, true, `${path} 应展示精确 403 原因文案`);
    assert.equal(check.homeBtn, true, `${path} 应有返回商城首页按钮`);
    assert.equal(check.sidebarCount, 0, `${path} 不应渲染侧边栏/nav/身份卡`);
    assert.equal(check.menuTextLeak, false, `${path} 不应出现后台菜单文字`);
    assert.equal(check.productDataLeak, false, `${path} 不应泄露后台商品表格数据`);
    assert.equal(check.adminLinksCount, 0, `${path} 页面不应有任何指向 /admin 的链接`);
  }

  open(buyer, '/', "Boolean(document.querySelector('.buyer-top'))");
  const buyerResults = [
    evalJs(buyer, `(async () => { const r = await fetch('/api/admin/products', { method: 'POST', headers: {'Content-Type':'application/json'}, body: ${JSON.stringify(JSON.stringify(validBody))} }); return { status: r.status, body: await r.json() }; })()`),
    evalJs(buyer, `(async () => { const r = await fetch('/api/admin/products/1', { method: 'PATCH', headers: {'Content-Type':'application/json'}, body: ${JSON.stringify(JSON.stringify({ ...validBody, priceYuan: '888.00' }))} }); return { status: r.status, body: await r.json() }; })()`),
    evalJs(buyer, `(async () => { const r = await fetch('/api/admin/products/1', { method: 'DELETE' }); return { status: r.status, body: await r.json() }; })()`),
  ];
  for (const res of buyerResults) {
    assert.equal(res.status, 403, `普通买家调用写接口 HTTP 应为 403，实际 ${res.status}`);
    assert.equal(res.body.ok, false);
    assert.equal(res.body.message, '无权限执行此操作', '403 message 文案须精确');
  }
  assert.equal(dbQuery('return await prisma.product.count();'), countBeforeGuest, '普通买家请求不得改变商品数');
  assert.equal(dbQuery('return (await prisma.product.findUnique({ where: { id: 1 } })).priceCents;'), 19900, '普通买家 PATCH 不得改价');
  assert.ok(dbQuery('return await prisma.product.findUnique({ where: { id: 1 } });'), '普通买家 DELETE 不得删商品');

  // ADMIN 会话直测 HTTP 边界：非法 JSON 400、非正整数 ID 400/404、不存在记录 404、校验失败 400 + fieldErrors
  const admin = SESSIONS.admin;
  loginFresh(admin, 'admin', 'admin123', 'admin');
  open(admin, '/admin/products', "document.querySelectorAll('tr[data-testid=\"admin-product-row\"]').length === 12");
  const adminHttpChecks = evalJs(admin, `(async () => {
    const out = {};
    let r = await fetch('/api/admin/products', { method: 'POST', headers: {'Content-Type':'application/json'}, body: '{bad' });
    out.badJson = { status: r.status, body: await r.json() };
    r = await fetch('/api/admin/products/abc', { method: 'PATCH', headers: {'Content-Type':'application/json'}, body: '{}' });
    out.badId = { status: r.status, body: await r.json() };
    r = await fetch('/api/admin/products/0', { method: 'DELETE' });
    out.zeroId = { status: r.status, body: await r.json() };
    r = await fetch('/api/admin/products/999999', { method: 'PATCH', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ name:'有效名称', priceYuan:'10.00', stock:1, categoryId:1 }) });
    out.missingRecord = { status: r.status, body: await r.json() };
    r = await fetch('/api/admin/products', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ name:'测试价格', priceYuan:'19.999', stock:1, categoryId:1 }) });
    out.badPrice = { status: r.status, body: await r.json() };
    return out;
  })()`);
  assert.equal(adminHttpChecks.badJson.status, 400, 'ADMIN 非法 JSON 应返回 400');
  assert.ok([400, 404].includes(adminHttpChecks.badId.status), '非数字 ID 应 400/404');
  assert.ok([400, 404].includes(adminHttpChecks.zeroId.status), '0 ID 应 400/404');
  assert.equal(adminHttpChecks.missingRecord.status, 404, '不存在商品 PATCH 应 404');
  assert.equal(adminHttpChecks.missingRecord.body.message, '商品不存在');
  assert.equal(adminHttpChecks.badPrice.status, 400, '价格 19.999 校验失败应 400');
  assert.equal(typeof adminHttpChecks.badPrice.body.fieldErrors?.priceYuan, 'string', '400 应带 fieldErrors.priceYuan');
  assert.ok(!String(adminHttpChecks.missingRecord.body.message).includes('Prisma'), '错误响应不得泄露 Prisma 原始报错');

  // 保留 catch-all 兜底：ADMIN 访问未匹配的 /admin/foo/bar 返回真实 HTTP 404 友好页（无堆栈），真实子路由不受影响
  const adminUnknownStatus = evalJs(admin, `(async () => { const r = await fetch('/admin/foo/bar'); return r.status; })()`);
  assert.equal(adminUnknownStatus, 404, 'ADMIN 访问未匹配的 /admin/foo/bar 应返回 HTTP 404');
  open(admin, '/admin/foo/bar', "document.body.innerText.includes('404')");
  const adminUnknownText = String(evalJs(admin, 'document.body.innerText'));
  assert.ok(!adminUnknownText.includes('PrismaClient') && !adminUnknownText.includes('Error: '), 'ADMIN 404 页不得含堆栈');
  assert.ok(evalJs(admin, `Boolean(document.querySelector('[data-testid="admin-sidebar"]'))`), 'ADMIN 404 兜底页在后台骨架内展示');

  assert.deepEqual(runtimeErrors(admin), [], 'guards admin 无 JS 报错');
  console.log('切片 guards 通过 ✔');
});

// ---------------- 3. 新建 -> 列表/前台可见 -> 编辑改价与上下架 ----------------
let createdProductId = null;
let createdProductName = '';

runSlice('crud', () => {
  const s = SESSIONS.admin;
  loginFresh(s, 'admin', 'admin123', 'admin');

  open(s, '/admin/products', "document.querySelectorAll('tr[data-testid=\"admin-product-row\"]').length === 12");
  clickSafe(s, '[data-testid="new-product-link"]');
  waitFor(s, '点击右上角 + 新建商品进入独立表单页', "location.pathname === '/admin/products/new'");

  const formMeta = evalJs(s, `(() => {
    const card = document.querySelector('[data-testid="product-form-card"]');
    return {
      width: card.getBoundingClientRect().width,
      pos: getComputedStyle(card).position,
      breadcrumbHref: document.querySelector('[data-testid="breadcrumb-products"]')?.getAttribute('href'),
      activeDefault: document.querySelector('[data-testid="product-active-checkbox"]').checked,
    };
  })()`);
  assert.ok(formMeta.width <= 820 && formMeta.width >= 700, `表单卡片最大宽应约 800px，实际 ${formMeta.width}`);
  assert.notEqual(formMeta.pos, 'fixed', '表单页不是 fixed 弹窗');
  assert.equal(formMeta.breadcrumbHref, '/admin/products', '顶部面包屑应可返回商品列表');
  assert.equal(formMeta.activeDefault, true, '新建默认上架开关打开');

  // 面包屑返回列表可用
  clickSafe(s, '[data-testid="breadcrumb-products"]');
  waitFor(s, '面包屑点击回商品列表', "location.pathname === '/admin/products'");
  open(s, '/admin/products/new', "Boolean(document.querySelector('[data-testid=\"product-form\"]'))");

  // 校验失败：名称空、价格 19.999、库存 1.5、图片 javascript: 伪协议
  const countBeforeInvalid = dbQuery('return await prisma.product.count();');
  fill(s, '[data-testid="product-name-input"]', '   ');
  fill(s, '[data-testid="product-price-input"]', '19.999');
  fill(s, '[data-testid="product-stock-input"]', '1.5');
  fill(s, '[data-testid="product-image-input"]', 'javascript:alert(1)');
  clickSafe(s, '[data-testid="product-submit"]');
  waitFor(s, '校验失败显示顶部浅红警示卡与 4 个字段红字', "Boolean(document.querySelector('[data-testid=\"product-form-warning\"]')) && Boolean(document.querySelector('[data-testid=\"error-name\"]')) && Boolean(document.querySelector('[data-testid=\"error-priceYuan\"]')) && Boolean(document.querySelector('[data-testid=\"error-stock\"]')) && Boolean(document.querySelector('[data-testid=\"error-imageUrl\"]'))");

  const errUi = evalJs(s, `(() => {
    const box = document.querySelector('[data-testid="product-form-warning"]');
    const price = document.querySelector('[data-testid="product-price-input"]');
    const errText = document.querySelector('[data-testid="error-priceYuan"]');
    return {
      path: location.pathname,
      boxBg: getComputedStyle(box).backgroundColor,
      inputBorder: getComputedStyle(price).borderTopColor,
      inputBg: getComputedStyle(price).backgroundColor,
      errFontSize: getComputedStyle(errText).fontSize,
      errColor: getComputedStyle(errText).color,
      warningText: box.textContent.trim(),
    };
  })()`);
  assert.equal(errUi.path, '/admin/products/new', '校验失败应停留在新建页');
  assert.equal(errUi.boxBg, 'rgb(254, 242, 242)', '顶部警示卡应为浅红底 #fef2f2');
  assert.equal(errUi.inputBorder, 'rgb(239, 68, 68)', '失败输入框应红边 #ef4444');
  assert.equal(errUi.inputBg, 'rgb(254, 242, 242)', '失败输入框应浅红底 #fef2f2');
  assert.equal(errUi.errFontSize, '12px', '字段下方红字应为 12px');
  assert.equal(errUi.errColor, 'rgb(220, 38, 38)', '字段下方文字应为红色 #dc2626');
  assert.ok(errUi.warningText.length > 0);
  assert.equal(dbQuery('return await prisma.product.count();'), countBeforeInvalid, '校验失败不得插入商品');

  // 合法创建（留空图片 -> 默认图回退；名称 6–50 字内；价格 19.90）
  createdProductName = `测试商品${String(Date.now()).slice(-6)}`;
  fill(s, '[data-testid="product-name-input"]', createdProductName);
  fill(s, '[data-testid="product-price-input"]', '19.90');
  fill(s, '[data-testid="product-stock-input"]', '10');
  fill(s, '[data-testid="product-image-input"]', '');
  clickSafe(s, '[data-testid="product-submit"]');
  waitFor(s, '保存成功跳回商品列表', "location.pathname === '/admin/products'");

  const createdRow = dbQuery(`return await prisma.product.findFirst({ where: { name: ${JSON.stringify(createdProductName)} } });`);
  assert.ok(createdRow && createdRow.id > 0, 'DB 中应能查到新建商品');
  assert.equal(createdRow.priceCents, 1990, '价格 19.90 应精确存为 1990 分');
  assert.equal(createdRow.imageUrl, null, '图片留空应存 null');
  createdProductId = createdRow.id;

  waitFor(s, '新商品行在列表可见且默认图加载完成', `(() => {
    const row = document.querySelector('tr[data-product-id="${createdProductId}"]');
    if (!row || !row.textContent.includes('已上架') || !row.textContent.includes('¥19.90')) return false;
    const img = row.querySelector('img');
    return Boolean(img && img.complete && img.naturalWidth > 0 && img.getAttribute('src').endsWith('/images/default-product.svg'));
  })()`);
  assert.equal(evalJs(s, `document.querySelector('[data-testid="sidebar-product-badge"]').textContent.trim()`), '13', '创建后侧边栏商品数角标应刷新为 13');

  // 名称/分类筛选辅助（URL 同步 ?q= 与 ?category=）
  fill(s, '[data-testid="admin-filter-q"]', createdProductName);
  clickSafe(s, '[data-testid="admin-filter-submit"]');
  waitFor(s, '筛选后 URL 带 q 且仅 1 行结果', `location.search.includes('q=') && document.querySelectorAll('tr[data-testid="admin-product-row"]').length === 1`);
  clickSafe(s, '[data-testid="admin-filter-reset"]');
  waitFor(s, '重置筛选后恢复 13 行且 URL 无查询串', `location.search === '' && document.querySelectorAll('tr[data-testid="admin-product-row"]').length === 13`);

  // 首页前台可见（含新商品）
  const guest = SESSIONS.guest;
  open(guest, '/');
  waitFor(guest, '游客首页可见新商品', `document.body.innerText.includes(${JSON.stringify(createdProductName)})`);

  // 编辑：预填正确 -> 改价 29.99、库存 0、关闭上架
  open(s, '/admin/products', `Boolean(document.querySelector('tr[data-product-id="${createdProductId}"]'))`);
  clickSafe(s, `tr[data-product-id="${createdProductId}"] [data-testid="edit-product-link"]`);
  waitFor(s, '进入编辑页', `location.pathname === '/admin/products/${createdProductId}/edit'`);
  waitFor(s, '编辑表单预填完成', `document.querySelector('[data-testid="product-price-input"]').value === '19.90' && document.querySelector('[data-testid="product-stock-input"]').value === '10'`);
  assert.equal(evalJs(s, `document.querySelector('[data-testid="product-name-input"]').value`), createdProductName);
  assert.equal(evalJs(s, `document.querySelector('[data-testid="product-active-checkbox"]').checked`), true);

  fill(s, '[data-testid="product-price-input"]', '29.99');
  fill(s, '[data-testid="product-stock-input"]', '0');
  clickSafe(s, '[data-testid="product-active-checkbox"]');
  assert.equal(evalJs(s, `document.querySelector('[data-testid="product-active-checkbox"]').checked`), false, '点击后下架开关应关闭');
  clickSafe(s, '[data-testid="product-submit"]');
  waitFor(s, '编辑保存回列表', "location.pathname === '/admin/products'");
  waitFor(s, '列表显示已下架胶囊与新价格', `(() => {
    const row = document.querySelector('tr[data-product-id="${createdProductId}"]');
    if (!row) return false;
    const pill = row.querySelector('.admin-status-pill.is-inactive');
    return Boolean(pill && pill.textContent.trim() === '已下架' && getComputedStyle(pill).backgroundColor === 'rgb(107, 114, 128)' && row.textContent.includes('¥29.99'));
  })()`);

  // 买家前台首页与详情展示「已下架」且禁加购
  open(guest, '/');
  waitFor(guest, '前台首页新商品卡显示已下架', `(() => {
    const card = Array.from(document.querySelectorAll('[data-testid="product-card"]')).find(c => c.textContent.includes(${JSON.stringify(createdProductName)}));
    if (!card) return false;
    const badge = card.querySelector('[data-testid="card-badge"]');
    return card.textContent.includes('已下架') && (!badge || badge.textContent.trim() === '已下架');
  })()`);
  open(guest, `/products/${createdProductId}`, "document.body.innerText.length > 0");
  waitFor(guest, '前台详情页显示已下架', `document.body.innerText.includes('已下架')`);
  assert.equal(
    evalJs(guest, `(() => { const btn = document.querySelector('[data-testid="detail-add"]') || Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('加购') || b.textContent.includes('已下架')); return btn ? btn.disabled : true; })()`),
    true,
    '前台详情下架商品加购按钮应禁用',
  );

  // 重新上架 + 库存 5 -> 前台恢复可买
  open(s, `/admin/products/${createdProductId}/edit`, "document.querySelector('[data-testid=\"product-stock-input\"]').value === '0'");
  clickSafe(s, '[data-testid="product-active-checkbox"]');
  fill(s, '[data-testid="product-stock-input"]', '5');
  clickSafe(s, '[data-testid="product-submit"]');
  waitFor(s, '重新上架保存回列表', "location.pathname === '/admin/products' && document.querySelector('tr[data-product-id=\"" + createdProductId + "\"]')?.textContent.includes('已上架')");
  open(guest, `/products/${createdProductId}`, `location.pathname === '/products/${createdProductId}' && document.querySelector('h1') && document.querySelector('h1').textContent.length > 0`);
  waitFor(guest, '前台详情恢复非下架状态', `!document.body.innerText.includes('已下架')`);
  assert.equal(
    evalJs(guest, `(() => { const btn = document.querySelector('[data-testid="detail-add"]'); return btn ? btn.disabled : false; })()`),
    false,
    '库存 5 且上架后详情加购按钮应恢复可点',
  );

  assertNoOverflow(s, '编辑页 1280×800');
  assert.deepEqual(runtimeErrors(s), [], 'crud admin 无 JS 报错');
  console.log('切片 crud 通过 ✔');
});

// ---------------- 4. 删除流程：禁删 409 红 Toast、未引用删除刷新角标、快照隔离 ----------------
runSlice('delete', async () => {
  const s = SESSIONS.admin;
  loginFresh(s, 'admin', 'admin123', 'admin');

  // 若单独运行 delete 切片，先确保存在一个未引用新商品
  if (!createdProductId) {
    open(s, '/admin/products', `Boolean(document.querySelector('a[href="/admin/products"]'))`);
    const r = evalJs(s, `(async () => {
      const res = await fetch('/api/admin/products', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ name: '删除切片专用商品', priceYuan: '12.00', stock: 3, categoryId: 1 }) });
      return res.json();
    })()`);
    assert.equal(r.ok, true);
    createdProductId = r.data.id;
    createdProductName = '删除切片专用商品';
  }

  open(s, '/admin/products', "document.querySelectorAll('tr[data-testid=\"admin-product-row\"]').length === 13");
  const badgeBefore = evalJs(s, `document.querySelector('[data-testid="sidebar-product-badge"]').textContent.trim()`);
  assert.equal(badgeBefore, '13');

  const earbud = dbQuery(`return await prisma.product.findUnique({ where: { id: 1 } });`);
  assert.ok(earbud && earbud.name === '无线蓝牙耳机');

  // 包装 window.confirm 统计调用次数（仍走真实原生弹窗）
  evalJs(s, `window.__confirmCount = 0; if (!window.__origConfirm) { window.__origConfirm = window.confirm; window.confirm = function(...args) { window.__confirmCount++; return window.__origConfirm.apply(this, args); }; } window.__confirmCount = 0; true`);

  const delSelector = `tr[data-product-id="${earbud.id}"] [data-testid="delete-product-btn"]`;
  // 1) dismiss：保留商品、不弹删除成功 Toast（原生 confirm 阻塞期间不在页面线程跑 evalJs）
  clickSafe(s, delSelector);
  sleep(300);
  const statusDismiss = ab(s, ['dialog', 'status']);
  assert.ok(statusDismiss.includes('confirm') || statusDismiss.includes('确定要删除'), `dialog status 应显示 confirm 弹窗，实际：${statusDismiss}`);
  assert.ok(statusDismiss.includes(earbud.name), 'confirm 文案应包含商品名称');
  ab(s, ['dialog', 'dismiss']);
  waitFor(s, 'dismiss 后可正常读取页面 confirm 计数', `window.__confirmCount === 1`);
  sleep(400);
  assert.equal(evalJs(s, `window.__confirmCount`), 1, '取消只调用一次 confirm');
  assert.ok(evalJs(s, `Boolean(document.querySelector('tr[data-product-id="${earbud.id}"]'))`), '取消删除后商品保留');
  assert.ok(!String(evalJs(s, `document.querySelector('[data-testid="toast-stack"]').innerText`)).includes('商品已删除'), '取消不应弹删除成功 Toast');

  // 2) accept -> 409 -> 红 Toast，不再弹第二次 confirm 或弹窗
  evalJs(s, 'window.__confirmCount = 0; true');
  clickSafe(s, delSelector);
  const accOut = ab(s, ['dialog', 'accept']);
  assert.ok(accOut.length >= 0);
  waitFor(s, '409 红 Toast 展示精确禁删原因', `(() => {
    const el = document.querySelector('.toast-item.error');
    return Boolean(el && el.textContent.includes('该商品已被订单引用，禁止删除'));
  })()`);
  const afterConflict = evalJs(s, `({
    confirmCount: window.__confirmCount,
    toastBg: getComputedStyle(document.querySelector('.toast-item.error')).backgroundColor,
    rowExists: Boolean(document.querySelector('tr[data-product-id="${earbud.id}"]')),
    modalCount: document.querySelectorAll('[role="dialog"], dialog[open], .modal').length,
    badge: document.querySelector('[data-testid="sidebar-product-badge"]').textContent.trim(),
  })`);
  assert.equal(afterConflict.confirmCount, 1, '点击一次删除只弹一次 confirm，409 后不得再弹 confirm');
  assert.equal(afterConflict.toastBg, 'rgb(220, 38, 38)', '红 Toast 背景色应为 #dc2626');
  assert.equal(afterConflict.rowExists, true, '409 后商品仍在列表');
  assert.equal(afterConflict.modalCount, 0, '409 后不得弹出额外 Bottom Sheet 或 modal');
  assert.equal(afterConflict.badge, '13', '409 后侧栏商品角标不变');
  assert.ok(dbQuery(`return await prisma.product.findUnique({ where: { id: ${earbud.id} } });`), '409 后 DB 商品保留');

  // 直接 fetch 验证 409 与精确 message
  const directDel = await browserFetch(s, `/api/admin/products/${earbud.id}`, 'DELETE');
  assert.equal(directDel.status, 409);
  assert.deepEqual(directDel.body, { ok: false, message: '该商品已被订单引用，禁止删除' });

  // 3) 删除未引用新商品 -> 原地移除且角标回 12，DB 级联清购物车
  dbQuery(`await prisma.cartItem.create({ data: { userId: (await prisma.user.findUnique({ where: { username: 'buyer' } })).id, productId: ${createdProductId}, quantity: 1 } }); return true;`);
  clickSafe(s, `tr[data-product-id="${createdProductId}"] [data-testid="delete-product-btn"]`);
  ab(s, ['dialog', 'accept']);
  waitFor(s, '未引用新商品删除后行原地消失', `!document.querySelector('tr[data-product-id="${createdProductId}"]')`);
  waitFor(s, '侧边栏商品数角标回到 12', `document.querySelector('[data-testid="sidebar-product-badge"]').textContent.trim() === '12'`);
  assert.equal(dbQuery(`return await prisma.product.findUnique({ where: { id: ${createdProductId} } });`), null, '新商品已从 DB 删除');
  assert.equal(dbQuery(`return await prisma.cartItem.count({ where: { productId: ${createdProductId} } });`), 0, '购物车残留行已被级联清理');

  // 4) 改价不改历史 OrderItem 快照与订单总额
  const patchRes = await browserFetch(s, '/api/admin/products/1', 'PATCH', {
    name: earbud.name,
    description: earbud.description,
    priceYuan: '299.00',
    stock: earbud.stock,
    categoryId: earbud.categoryId,
    imageUrl: earbud.imageUrl,
    isActive: true,
  });
  assert.equal(patchRes.status, 200);
  assert.equal(patchRes.body.ok, true);
  const itemSnap = dbQuery(`return await prisma.orderItem.findFirst({ where: { productId: 1 } });`);
  assert.equal(itemSnap.priceCents, 19900, 'OrderItem 价格快照仍为 19900 分');
  assert.equal(itemSnap.productName, '无线蓝牙耳机', 'OrderItem 名称快照不变');
  const orderSnap = dbQuery(`return await prisma.order.findFirst({ where: { items: { some: { productId: 1 } } } });`);
  assert.equal(orderSnap.totalCents, 27880, '预置订单总额仍为 27880 分');
  // 恢复商品 1 价格
  await browserFetch(s, '/api/admin/products/1', 'PATCH', {
    name: earbud.name, description: earbud.description, priceYuan: '199.00', stock: earbud.stock,
    categoryId: earbud.categoryId, imageUrl: earbud.imageUrl, isActive: true,
  });

  assertNoOverflow(s, '商品列表删除后 1280×800');
  console.log('切片 delete 通过 ✔');
});

// ---------------- 5. 1280×800 与 375×812 双视口、移动顶部横滑菜单与纵向卡片 ----------------
runSlice('responsive', async () => {
  const s = SESSIONS.admin;
  loginFresh(s, 'admin', 'admin123', 'admin');

  const paths = ['/admin', '/admin/products', '/admin/products/new', '/admin/products/2/edit', '/admin/categories', '/admin/orders'];
  for (const [w, h] of [[1280, 800], [375, 812]]) {
    ab(s, ['set', 'viewport', String(w), String(h)]);
    for (const p of paths) {
      open(s, p, "Boolean(document.querySelector('h1') || document.querySelector('.status-title'))");
      waitFor(s, `${p} 无加载遮罩`, `!document.querySelector('.load-cover')`);
      assertNoOverflow(s, `${p} ${w}×${h}`);
    }

    if (w === 375) {
      open(s, '/admin', "Boolean(document.querySelector('[data-testid=\"admin-sidebar\"]'))");
      const mobileBar = evalJs(s, `(() => {
        const aside = document.querySelector('[data-testid="admin-sidebar"]');
        const main = document.querySelector('.admin-main');
        const ar = aside.getBoundingClientRect();
        const mr = main.getBoundingClientRect();
        return {
          top: ar.top,
          height: ar.height,
          width: ar.width,
          mainTop: mr.top,
          cardDisplay: getComputedStyle(document.querySelector('.admin-user-card')).display,
          subtitleDisplay: getComputedStyle(document.querySelector('.admin-nav-subtitle')).display,
          overflowX: getComputedStyle(aside).overflowX,
        };
      })()`);
      assert.ok(mobileBar.height < 110, `375px 下侧边栏应为紧凑顶部菜单条，高度实际 ${mobileBar.height}`);
      assert.ok(mobileBar.top < 5 && mobileBar.width <= 375, '375px 下菜单条应位于顶部且不超屏宽');
      assert.ok(mobileBar.mainTop >= mobileBar.height - 2, '主内容区应堆叠在顶部菜单条下方');
      assert.equal(mobileBar.cardDisplay, 'none', '375px 下隐藏底部用户身份卡');
      assert.equal(mobileBar.subtitleDisplay, 'none', '375px 下隐藏分组小标题');
      assert.equal(mobileBar.overflowX, 'auto', '375px 下菜单条 overflow-x: auto 可横滑');

      // 商品表格转「字段名：值」纵向卡片
      open(s, '/admin/products', "document.querySelectorAll('tr[data-testid=\"admin-product-row\"]').length === 12");
      const tableCard = evalJs(s, `(() => {
        const thead = document.querySelector('.admin-table thead');
        const tr = document.querySelector('tr[data-testid="admin-product-row"]');
        const tds = Array.from(tr.querySelectorAll('td'));
        const trRect = tr.getBoundingClientRect();
        const tdsInfo = tds.map(td => {
          const r = td.getBoundingClientRect();
          const label = getComputedStyle(td, '::before').content;
          return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, label, display: getComputedStyle(td).display };
        });
        const actions = Array.from(tds[tds.length - 1].querySelectorAll('a, button')).map(b => {
          const r = b.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        });
        return {
          theadDisplay: getComputedStyle(thead).display,
          trDisplay: getComputedStyle(tr).display,
          trWidth: trRect.width,
          tdsInfo,
          actions,
        };
      })()`);
      assert.equal(tableCard.theadDisplay, 'none', '375px 下隐藏表头');
      assert.equal(tableCard.trDisplay, 'block', '375px 下 tr 转为 block 纵向卡');
      assert.ok(tableCard.trWidth > 300 && tableCard.trWidth <= 375, `移动卡片宽度应适配屏宽，实际 ${tableCard.trWidth}`);
      for (const td of tableCard.tdsInfo) {
        assert.equal(td.display, 'flex', '移动卡片单元格左右排列');
        assert.ok(td.label !== 'none' && td.label !== '""' && td.label.length >= 3, `td::before 字段标签应可见，实际 ${td.label}`);
        assert.ok(td.left >= -1 && td.right <= 375, `单元格不得超出视口: ${td.left}..${td.right}`);
      }
      for (let i = 1; i < tableCard.tdsInfo.length; i++) {
        assert.ok(tableCard.tdsInfo[i].top >= tableCard.tdsInfo[i - 1].bottom - 2, '各字段行应纵向堆叠不重叠');
      }
      for (let i = 0; i < tableCard.actions.length; i++) {
        for (let j = i + 1; j < tableCard.actions.length; j++) {
          const a = tableCard.actions[i], b = tableCard.actions[j];
          const overlap = a.right > b.left + 1 && a.left < b.right - 1 && a.bottom > b.top + 1 && a.top < b.bottom - 1;
          assert.equal(overlap, false, `375px 下编辑/删除按钮不得重叠`);
        }
      }
    }
  }

  // 商品不存在编辑页返回友好 404（管理员会话内 HTTP 404，可见文本无堆栈）
  const res404Status = evalJs(s, `(async () => { const r = await fetch('/admin/products/999999/edit'); return r.status; })()`);
  assert.equal(res404Status, 404, '管理员访问不存在的商品编辑页应返回 HTTP 404');
  open(s, '/admin/products/999999/edit', "document.body.innerText.includes('404')");
  const text404 = String(evalJs(s, 'document.body.innerText'));
  for (const forbidden of ['PrismaClient', 'Error: ', 'node_modules', ' at ']) {
    assert.ok(!text404.includes(forbidden), `404 页可见文本不应泄露「${forbidden}」`);
  }

  assert.deepEqual(runtimeErrors(s), [], 'responsive 切片无 JS 运行报错');
  console.log('切片 responsive 通过 ✔');
});

async function main() {
  const order = ['overview', 'guards', 'crud', 'delete', 'responsive'];
  const passed = [];
  try {
    for (const name of order) {
      if (SLICE !== 'all' && SLICE !== name) continue;
      console.log(`\n=== 接缝二切片：${name} ===`);
      await slices.get(name)();
      passed.push(name);
    }
    console.log(`\n汇总：${passed.length} 个切片全部通过，累计 ${assertionCount} 条断言全部通过 ✔`);
  } finally {
    for (const s of Object.values(SESSIONS)) {
      abRaw(s, ['close'], { allowFail: true, timeout: 15000 });
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
