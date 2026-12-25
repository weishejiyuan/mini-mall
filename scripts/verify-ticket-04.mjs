// Ticket 04 接缝二浏览器验收脚本：单 Node 进程内同步驱动 agent-browser（仅使用 ab-04-* 会话）。
// 用法：node scripts/verify-ticket-04.mjs [--slice=all|empty-and-guards|pay-and-complete|cancel-flow|list-and-snapshot|privacy-and-responsive] [--url=http://localhost:3104]
import { spawnSync } from 'node:child_process';
import nodeAssert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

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
const args = process.argv.slice(2);
const sliceArg = args.find((a) => a.startsWith('--slice='));
const urlArg = args.find((a) => a.startsWith('--url='));
const SLICE = sliceArg ? sliceArg.split('=')[1] : 'all';
const BASE_URL = urlArg ? urlArg.split('=')[1] : 'http://localhost:3104';
const BIN = process.platform === 'win32' ? 'agent-browser.exe' : 'agent-browser';

const envPath = path.join(rootDir, '.env');
if (!process.env.DATABASE_URL && fs.existsSync(envPath)) {
  const match = fs.readFileSync(envPath, 'utf8').match(/DATABASE_URL\s*=\s*["']?([^"'\r\n]+)["']?/);
  if (match) process.env.DATABASE_URL = match[1];
}
const prisma = new PrismaClient();
const usedSessions = new Set();

const DATETIME_TEXT = '\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}';
const DATETIME_RE = new RegExp(DATETIME_TEXT);
const PASSWORD = 'T04test123';
let userSeq = 0;

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function abRaw(session, commandArgs, options = {}) {
  usedSessions.add(session);
  if (!session.startsWith('ab-04-')) {
    throw new Error(`安全限制：verify-04 禁止操作非 ab-04-* 会话 ${session}`);
  }
  const result = spawnSync(BIN, ['--session', session, ...commandArgs], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    timeout: 30000,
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
      ab(session, ['fill', selector, value]);
      return;
    } catch (err) {
      lastError = err;
      sleep(250);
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
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      if (evalJs(session, script)) return;
    } catch {
      // 导航或刷新期间上下文短暂不可用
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
      "Boolean(document.querySelector('h1, .status-title, [data-testid=\"order-status-badge\"]'))",
    );
  }
}

function getUrl(session) {
  return String(evalJs(session, 'location.href'));
}

function runtimeErrors(session) {
  const parsed = JSON.parse(ab(session, ['--json', 'errors']));
  return parsed.data?.errors || [];
}

function formatYuan(cents) {
  const abs = Math.abs(Math.trunc(cents));
  return `¥${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

function freshSession(session, width = 1280, height = 800) {
  abRaw(session, ['close'], { allowFail: true });
  ab(session, ['set', 'viewport', String(width), String(height)]);
  open(session, '/', "Boolean(document.querySelector('.buyer-top'))");
  ab(session, ['errors', '--clear']);
}

async function registerFreshBuyer(session, tag) {
  userSeq += 1;
  const username = `u04${tag}${Date.now().toString(36).slice(-5)}${userSeq}`.slice(0, 20);
  freshSession(session);
  open(session, '/register', "Boolean(document.querySelector('[data-testid=\"register-username\"]'))");
  fill(session, '[data-testid="register-username"]', username);
  fill(session, '[data-testid="register-password"]', PASSWORD);
  fill(session, '[data-testid="register-confirm-password"]', PASSWORD);
  clickSafe(session, '[data-testid="auth-submit"]');
  waitFor(
    session,
    `注册 ${username} 自动登录回首页`,
    `location.pathname === '/' && document.querySelector('.buyer-top')?.innerText.includes('你好，${username}')`,
  );
  const user = await prisma.user.findUnique({ where: { username } });
  assert.ok(user && user.role === 'CUSTOMER', `注册用户 ${username} 应以 CUSTOMER 角色落库`);
  return user;
}

function readSeedBuyerCredentials() {
  const readme = fs.readFileSync(path.join(rootDir, 'README.md'), 'utf8');
  const match = readme.match(/\|\s*`buyer`\s*\|\s*`([^`]+)`\s*\|/);
  if (!match) throw new Error('未能从 README.md 解析 buyer 测试账号密码');
  return { username: 'buyer', password: match[1] };
}

function loginWithCredentials(session, username, password) {
  freshSession(session);
  open(session, '/login', "Boolean(document.querySelector('input[name=\"username\"]'))");
  fill(session, 'input[name="username"]', username);
  fill(session, 'input[name="password"]', password);
  clickSafe(session, '[data-testid="auth-submit"]');
  waitFor(
    session,
    `${username} 登录成功回首页`,
    `location.pathname === '/' && document.querySelector('.buyer-top')?.innerText.includes('你好，${username}')`,
  );
}

async function ensureProductStock(productId, minStock) {
  const p = await prisma.product.update({
    where: { id: productId },
    data: { isActive: true, stock: { set: minStock } },
  });
  return p;
}

// 通过真实详情加购 -> 购物车提交 UI 下单；下单前清理本人购物车确保前置条件独立
async function placeOrderViaUi(session, user, rows, receiverOverride = {}) {
  await prisma.cartItem.deleteMany({ where: { userId: user.id } });
  let expectedBadge = 0;
  for (const row of rows) {
    await ensureProductStock(row.productId, Math.max(50, row.quantity + 10));
    open(session, `/products/${row.productId}`, "Boolean(document.querySelector('[data-testid=\"detail-add\"]'))");
    for (let q = 1; q < row.quantity; q += 1) {
      clickSafe(session, '[data-testid="qty-plus"]');
      const want = q + 1;
      waitFor(session, `数量加到 ${want}`, `document.querySelector('[data-testid="qty-value"]')?.textContent.trim() === '${want}'`);
    }
    expectedBadge += row.quantity;
    clickSafe(session, '[data-testid="detail-add"]');
    const wantBadge = expectedBadge;
    waitFor(
      session,
      `加购后顶栏角标为 ${wantBadge}`,
      `document.querySelector('[data-testid="cart-badge"]')?.textContent.trim() === '${wantBadge}'`,
    );
  }

  open(session, '/cart', `document.querySelectorAll('[data-testid="cart-item"]').length === ${rows.length}`);
  const receiver = {
    receiverName: receiverOverride.receiverName || `${user.username}收货`,
    receiverPhone: receiverOverride.receiverPhone || '13812345678',
    receiverAddress: receiverOverride.receiverAddress || `测试地址-${user.username}-${Date.now()}`,
  };
  if (receiver.receiverName.length > 30) receiver.receiverName = receiver.receiverName.slice(0, 30);
  fill(session, '[data-testid="receiver-name"]', receiver.receiverName);
  fill(session, '[data-testid="receiver-phone"]', receiver.receiverPhone);
  fill(session, '[data-testid="receiver-address"]', receiver.receiverAddress);

  const stockBefore = {};
  for (const row of rows) {
    stockBefore[row.productId] = (await prisma.product.findUnique({ where: { id: row.productId } })).stock;
  }

  clickSafe(session, '[data-testid="cart-submit"]');
  waitFor(
    session,
    '提交订单跳转真实订单详情页',
    "location.pathname.startsWith('/orders/') && /^\\/orders\\/\\d+$/.test(location.pathname) && document.querySelector('[data-testid=\"order-status-badge\"]')?.textContent.trim() === '待支付'",
  );
  const orderId = Number(new URL(getUrl(session)).pathname.split('/').pop());
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { items: { orderBy: { id: 'asc' } } },
  });
  assert.ok(order && order.status === 'PENDING_PAYMENT', '下单后 DB 中订单为待支付');
  for (const row of rows) {
    const afterStock = (await prisma.product.findUnique({ where: { id: row.productId } })).stock;
    assert.equal(afterStock, stockBefore[row.productId] - row.quantity, `下单原子扣减商品 ${row.productId} 库存`);
  }
  return { order, stockBefore, receiver };
}

function badgeStateJs(label, bgRgb) {
  return `(() => {
    const el = document.querySelector('[data-testid="order-status-badge"]');
    return Boolean(el && el.textContent.trim() === '${label}' && getComputedStyle(el).backgroundColor === '${bgRgb}');
  })()`;
}

function waitForGreenToast(session, message) {
  waitFor(
    session,
    `绿色成功 Toast「${message}」`,
    `Array.from(document.querySelectorAll('[data-testid="toast-stack"] .toast-item')).some(el => el.textContent.includes('${message}') && getComputedStyle(el).backgroundColor === 'rgb(22, 163, 74)' && getComputedStyle(el).color === 'rgb(255, 255, 255)')`,
  );
}

function waitForDialogOpen(session, expectedTextPart) {
  const start = Date.now();
  while (Date.now() - start < 8000) {
    const out = ab(session, ['dialog', 'status']);
    if (out.includes('is open')) {
      assert.ok(out.includes(expectedTextPart), `原生 confirm 文案含「${expectedTextPart}」：${out}`);
      return out;
    }
    sleep(150);
  }
  throw new Error(`原生 confirm 弹窗未在预期时间打开（${session}）`);
}

function assertNoButtonOverlapJs() {
  return `(() => {
    const els = Array.from(document.querySelectorAll('main button, main a.btn')).filter(el => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (r.left < -1 || r.right > window.innerWidth + 1) return { ok: false, reason: '按钮超出视口', text: el.innerText, rect: { left: r.left, right: r.right } };
    }
    for (let i = 0; i < els.length; i++) {
      for (let j = i + 1; j < els.length; j++) {
        const a = els[i].getBoundingClientRect();
        const b = els[j].getBoundingClientRect();
        const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ox > 1 && oy > 1) return { ok: false, reason: '按钮重叠', a: els[i].innerText, b: els[j].innerText };
      }
    }
    return { ok: true, count: els.length };
  })()`;
}

const slices = new Map();
function runSlice(name, fn) {
  slices.set(name, fn);
}

runSlice('empty-and-guards', async () => {
  const buyer = await registerFreshBuyer('ab-04-empty-buyer', 'em');
  const guest = 'ab-04-guest';

  // 1. 新用户空订单页与去商城下单按钮
  open('ab-04-empty-buyer', '/orders', "document.querySelector('h1')?.textContent.includes('我的订单')");
  assert.equal(
    evalJs('ab-04-empty-buyer', "document.querySelector('[data-testid=\"status-card-empty\"]')?.innerText.includes('你还没有订单')"),
    true,
    '空订单显示「你还没有订单」',
  );
  assert.equal(
    evalJs('ab-04-empty-buyer', "document.querySelector('[data-testid=\"orders-go-shopping\"]')?.textContent.trim()"),
    '去商城下单',
    '空状态按钮文案为「去商城下单」',
  );
  clickSafe('ab-04-empty-buyer', '[data-testid="orders-go-shopping"]');
  waitFor('ab-04-empty-buyer', '点击去商城下单回首页', "location.pathname === '/'");

  // 2. 种子买家账号用 README 凭据登录并看到预置订单
  const seedCred = readSeedBuyerCredentials();
  loginWithCredentials('ab-04-seed', seedCred.username, seedCred.password);
  open('ab-04-seed', '/orders', "document.querySelector('h1')?.textContent.includes('我的订单')");
  const seedOrder = await prisma.order.findFirst({ where: { user: { username: seedCred.username } }, orderBy: { id: 'asc' } });
  assert.ok(seedOrder, '种子买家存在预置订单');
  assert.equal(
    evalJs('ab-04-seed', `Array.from(document.querySelectorAll('[data-testid="order-card"]')).some(c => c.innerText.includes('#${seedOrder.id}'))`),
    true,
    '种子买家能看到自己的预置订单卡片',
  );

  // 3. 游客访问 /orders 与 /orders/<id> 重定向到带 next 的登录页
  freshSession(guest);
  open(guest, '/orders');
  waitFor(guest, '游客访问 /orders 跳登录', "location.pathname === '/login'");
  let url = new URL(getUrl(guest));
  assert.equal(url.searchParams.get('next'), '/orders', 'next 解码后等于 /orders');
  assert.ok(url.search.includes('next=%2Forders'), 'next 在 URL 中编码为 %2Forders');

  open(guest, '/orders/98765432');
  waitFor(guest, '游客访问他人/不存在订单也先跳登录', "location.pathname === '/login'");
  url = new URL(getUrl(guest));
  assert.equal(url.searchParams.get('next'), '/orders/98765432', '详情 next 解码后保留完整路径');
  assert.ok(getUrl(guest).includes('next=%2Forders%2F98765432'), '详情 next 已 URL 编码');

  // 4. 已登录访问不存在/非法 ID 显示友好 404，无报错堆栈
  open('ab-04-empty-buyer', '/orders/99999999');
  assert.equal(evalJs('ab-04-empty-buyer', "document.querySelector('[data-testid=\"status-card-404\"]')?.innerText.includes('404')"), true, '不存在订单显示 404');
  const nfText = evalJs('ab-04-empty-buyer', "document.querySelector('[data-testid=\"status-card-404\"]').innerText");
  assert.ok(nfText.includes('订单不存在') && nfText.includes('该订单不存在或已被移除'), '404 含友好订单不存在说明');
  assert.ok(!nfText.includes('PrismaClient') && !documentBodyHasStack('ab-04-empty-buyer'), '404 不泄露数据库报错或堆栈');

  open('ab-04-empty-buyer', '/orders/not-a-number');
  assert.equal(evalJs('ab-04-empty-buyer', "Boolean(document.querySelector('[data-testid=\"status-card-404\"]'))"), true, '非数字订单 ID 也显示 404 而非报错');
  assert.deepEqual(runtimeErrors('ab-04-empty-buyer'), [], '空列表与 404 切片无 JS 运行错误');
  assert.deepEqual(runtimeErrors(guest), [], '游客守卫切片无 JS 运行错误');
  console.log('  [OK] empty-and-guards 全部断言通过');
});

function documentBodyHasStack(session) {
  const text = evalJs(session, 'document.body.innerText');
  return text.includes('PrismaClientKnownRequestError') || text.includes('node_modules/.prisma');
}

runSlice('pay-and-complete', async () => {
  const session = 'ab-04-pay';
  const user = await registerFreshBuyer(session, 'pay');
  const { order } = await placeOrderViaUi(session, user, [{ productId: 11, quantity: 2 }]);
  const orderId = order.id;
  const productAfterOrder = await prisma.product.findUnique({ where: { id: 11 } });

  // 待支付详情内容
  assert.equal(evalJs(session, badgeStateJs('待支付', 'rgb(234, 88, 12)')), true, '待支付胶囊为橙色 #ea580c');
  const detailText = evalJs(session, 'document.body.innerText');
  assert.ok(detailText.includes(`#${orderId}`), '详情显示订单编号 #<id>');
  assert.match(detailText, new RegExp(`下单时间：${DATETIME_TEXT}`), '下单时间精确到秒');
  assert.ok(detailText.includes(order.items[0].productName), '明细展示快照商品名');
  assert.ok(detailText.includes(formatYuan(order.items[0].priceCents)), '明细展示单价快照');
  assert.ok(detailText.includes(formatYuan(order.items[0].priceCents * order.items[0].quantity)), '明细展示小计');
  assert.ok(detailText.includes(order.receiverName) && detailText.includes(order.receiverPhone) && detailText.includes(order.receiverAddress), '收货三项完整展示');
  assert.equal(evalJs(session, "document.querySelector('[data-testid=\"order-detail-total\"]').textContent.trim()"), formatYuan(order.totalCents), '实付金额正确');
  assert.equal(evalJs(session, "document.querySelector('[data-testid=\"order-pay\"]').textContent.trim()"), `模拟支付（${formatYuan(order.totalCents)}）`, '模拟支付按钮含全角括号金额');
  assert.equal(evalJs(session, "Boolean(document.querySelector('[data-testid=\"order-cancel\"]'))"), true, '取消订单按钮可见');

  // 模拟支付
  clickSafe(session, '[data-testid="order-pay"]');
  waitFor(session, '原地变为蓝色已支付', badgeStateJs('已支付', 'rgb(37, 99, 235)'));
  waitForGreenToast(session, '支付成功');
  assert.equal(evalJs(session, "document.body.innerText.includes('等待卖家发货')"), true, '已支付显示等待卖家发货');
  assert.equal(evalJs(session, "document.querySelector('[data-testid=\"order-pay\"]') === null && document.querySelector('[data-testid=\"order-cancel\"]') === null && document.querySelectorAll('main button').length === 0"), true, '已支付无任何操作按钮');
  assert.match(evalJs(session, 'document.body.innerText'), new RegExp(`支付时间：${DATETIME_TEXT}`), '时间线新增支付时间（精确到秒）');
  const paidOrder = await prisma.order.findUnique({ where: { id: orderId } });
  assert.equal(paidOrder.status, 'PAID');
  assert.ok(paidOrder.paidAt instanceof Date, 'DB paidAt 已写入');
  assert.equal((await prisma.product.findUnique({ where: { id: 11 } })).stock, productAfterOrder.stock, '支付不重复扣库存');

  // 模拟后台发货 -> 确认收货
  await prisma.order.update({ where: { id: orderId }, data: { status: 'SHIPPED', shippedAt: new Date() } });
  ab(session, ['reload']);
  waitFor(session, '刷新后紫色已发货', badgeStateJs('已发货', 'rgb(124, 58, 237)'));
  assert.match(evalJs(session, 'document.body.innerText'), new RegExp(`发货时间：${DATETIME_TEXT}`), '时间线显示发货时间');
  assert.equal(evalJs(session, "document.querySelector('[data-testid=\"order-pay\"]') === null && document.querySelector('[data-testid=\"order-cancel\"]') === null && Boolean(document.querySelector('[data-testid=\"order-confirm-receive\"]'))"), true, '已发货仅显示确认收货按钮');

  clickSafe(session, '[data-testid="order-confirm-receive"]');
  waitFor(session, '原地变为绿色已完成', badgeStateJs('已完成', 'rgb(22, 163, 74)'));
  waitForGreenToast(session, '已确认收货');
  assert.equal(evalJs(session, "document.querySelectorAll('main button').length === 0"), true, '已完成无操作按钮');
  const doneText = evalJs(session, 'document.body.innerText');
  for (const label of ['下单时间', '支付时间', '发货时间', '完成时间']) {
    assert.match(doneText, new RegExp(`${label}：${DATETIME_TEXT}`), `时间线含 ${label} 秒级时间戳`);
  }
  assert.equal(evalJs(session, "document.querySelector('[data-testid=\"back-to-orders\"]').getAttribute('href')"), '/orders', '底部返回订单列表链接指向 /orders');
  clickSafe(session, '[data-testid="back-to-orders"]');
  waitFor(session, '点击返回订单列表跳转', "location.pathname === '/orders'");
  assert.deepEqual(runtimeErrors(session), [], '支付到完成全流程无 JS 运行错误');
  console.log(`  [OK] pay-and-complete 订单 #${orderId} 全生命周期通过`);
});

runSlice('cancel-flow', async () => {
  const session = 'ab-04-cancel';
  const user = await registerFreshBuyer(session, 'can');
  const { order, stockBefore } = await placeOrderViaUi(session, user, [{ productId: 7, quantity: 2 }]);
  const orderId = order.id;

  // A. 点取消但 dismiss 原生 confirm -> 什么都不发生
  clickSafe(session, '[data-testid="order-cancel"]');
  waitForDialogOpen(session, '库存将退回');
  ab(session, ['dialog', 'dismiss']);
  sleep(500);
  assert.equal(evalJs(session, badgeStateJs('待支付', 'rgb(234, 88, 12)')), true, '取消 confirm 后订单仍为待支付');
  assert.equal(evalJs(session, "Boolean(document.querySelector('[data-testid=\"order-pay\"]')) && !document.querySelector('[data-testid=\"order-pay\"]').disabled && Boolean(document.querySelector('[data-testid=\"order-cancel\"]'))"), true, '取消 confirm 后按钮仍在且可用');
  assert.equal(evalJs(session, "Array.from(document.querySelectorAll('.toast-item')).some(el => el.textContent.includes('订单已取消'))"), false, '取消 confirm 不弹已取消 Toast');
  assert.equal((await prisma.order.findUnique({ where: { id: orderId } })).status, 'PENDING_PAYMENT', 'DB 状态未变');
  assert.equal((await prisma.product.findUnique({ where: { id: 7 } })).stock, stockBefore[7] - 2, '取消 confirm 库存不退回');

  // B. 再次取消并 accept confirm -> 退库存变灰标
  clickSafe(session, '[data-testid="order-cancel"]');
  waitForDialogOpen(session, '库存将退回');
  ab(session, ['dialog', 'accept']);
  waitFor(session, '详情原地变为灰色已取消', badgeStateJs('已取消', 'rgb(107, 114, 128)'));
  waitForGreenToast(session, '订单已取消，库存已退回');
  assert.equal(evalJs(session, "document.querySelector('[data-testid=\"order-pay\"]') === null && document.querySelector('[data-testid=\"order-cancel\"]') === null && document.querySelectorAll('main button').length === 0"), true, '已取消后操作按钮全部消失');
  assert.match(evalJs(session, 'document.body.innerText'), new RegExp(`取消时间：${DATETIME_TEXT}`), '时间线含取消时间秒级时间戳');
  const cancelled = await prisma.order.findUnique({ where: { id: orderId } });
  assert.equal(cancelled.status, 'CANCELLED');
  assert.ok(cancelled.cancelledAt instanceof Date, 'cancelledAt 已写入');
  assert.equal((await prisma.product.findUnique({ where: { id: 7 } })).stock, stockBefore[7], '库存精确退回至下单前的数值（仅一次）');
  assert.deepEqual(runtimeErrors(session), [], '取消流程无 JS 运行错误');
  console.log(`  [OK] cancel-flow dismiss/accept 与库存退回通过，订单 #${orderId}`);
});

runSlice('list-and-snapshot', async () => {
  const session = 'ab-04-list';
  const user = await registerFreshBuyer(session, 'lst');
  const o1 = (await placeOrderViaUi(session, user, [{ productId: 10, quantity: 1 }])).order;
  const o2 = (await placeOrderViaUi(session, user, [{ productId: 11, quantity: 2 }])).order;
  const o3 = (await placeOrderViaUi(session, user, [
    { productId: 7, quantity: 1 },
    { productId: 10, quantity: 1 },
    { productId: 11, quantity: 2 },
  ])).order;

  open(session, '/orders', "document.querySelectorAll('[data-testid=\"order-card\"]').length === 3");
  waitFor(session, '订单缩略图全部加载成功', "Array.from(document.querySelectorAll('[data-testid=\"order-thumb\"]')).every(img => img.complete && img.naturalWidth > 0)");

  const expectedSorted = await prisma.order.findMany({
    where: { userId: user.id },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  const cards = await evalJs(session, `Array.from(document.querySelectorAll('[data-testid="order-card"]')).map(c => ({
    text: c.innerText,
    bg: getComputedStyle(c.querySelector('[data-testid="order-status-badge"]')).backgroundColor,
    badgeText: c.querySelector('[data-testid="order-status-badge"]').textContent.trim()
  }))`);
  assert.deepEqual(
    cards.map((c) => c.text.match(/#\d+/)?.[0]),
    expectedSorted.map((o) => `#${o.id}`),
    '列表按 createdAt desc, id desc 排列',
  );
  assert.equal(cards[0].text.includes(`#${o3.id}`), true, '最新订单排第一');
  assert.ok(o3.id > o2.id && o2.id > o1.id, '后下的订单 ID 更大');
  assert.ok(cards[0].text.includes('等 4 件'), '3 种商品共 4 件摘要追加「等 4 件」');
  assert.ok(cards[0].text.includes(`${o3.items[0].productName} ×${o3.items[0].quantity}`) || cards[0].text.includes(o3.items[0].productName), '摘要展示前两项名称数量');
  for (const c of cards) {
    assert.match(c.text, DATETIME_RE, '每张卡片下单时间精确到秒');
    assert.equal(c.bg, 'rgb(234, 88, 12)', '待支付卡片胶囊橙色');
  }
  assert.ok(cards[0].text.includes(formatYuan(o3.totalCents)), '卡片展示实付金额');

  // 快照隔离：改商品 7 名称/价格/下架后恢复，不影响历史订单
  const p7Original = await prisma.product.findUnique({ where: { id: 7 } });
  const snapItem = o3.items.find((i) => i.productId === 7);
  const snapUnit = formatYuan(snapItem.priceCents);
  const snapSubtotal = formatYuan(snapItem.priceCents * snapItem.quantity);
  const snapTotal = formatYuan(o3.totalCents);
  try {
    await prisma.product.update({
      where: { id: 7 },
      data: { name: '事后篡改商品名XYZ', priceCents: 777777, isActive: false },
    });
    open(session, `/orders/${o3.id}`);
    ab(session, ['reload']);
    waitFor(session, '改价后详情重新加载', "document.body.innerText.includes('商品明细')");
    const detailAfterChange = evalJs(session, 'document.body.innerText');
    assert.ok(detailAfterChange.includes(snapItem.productName), '改价后详情仍显示快照名称');
    assert.ok(!detailAfterChange.includes('事后篡改商品名XYZ'), '详情不显示篡改后的商品名');
    assert.ok(detailAfterChange.includes(snapUnit) && detailAfterChange.includes(snapSubtotal) && detailAfterChange.includes(snapTotal), '详情单价、小计、总额快照不变');
    assert.equal(evalJs(session, "document.querySelector('[data-testid=\"order-detail-thumb\"]').complete && document.querySelector('[data-testid=\"order-detail-thumb\"]').naturalWidth > 0"), true, '详情缩略图正常显示');

    open(session, '/orders', "document.querySelectorAll('[data-testid=\"order-card\"]').length === 3");
    const listAfterChange = evalJs(session, 'document.querySelector("[data-testid=\\"order-list\\"]").innerText');
    assert.ok(listAfterChange.includes(snapItem.productName) && listAfterChange.includes(snapTotal), '改价后列表摘要名称与实付金额不变');
    assert.ok(!listAfterChange.includes('事后篡改商品名XYZ'), '列表不显示篡改后的商品名');
  } finally {
    await prisma.product.update({
      where: { id: 7 },
      data: { name: p7Original.name, priceCents: p7Original.priceCents, isActive: p7Original.isActive },
    });
  }
  assert.deepEqual(runtimeErrors(session), [], '列表与快照切片无 JS 运行错误');
  console.log(`  [OK] list-and-snapshot 列表排序、摘要与快照隔离通过（#${o1.id}/#${o2.id}/#${o3.id}）`);
});

runSlice('privacy-and-responsive', async () => {
  const sA = 'ab-04-buyerA';
  const sB = 'ab-04-buyerB';
  const userA = await registerFreshBuyer(sA, 'ua');
  const userB = await registerFreshBuyer(sB, 'ub');
  const privateAddress = `买家A绝密地址-${userA.username}-不可外泄`;
  const { order } = await placeOrderViaUi(sA, userA, [{ productId: 7, quantity: 1 }], {
    receiverAddress: privateAddress,
    receiverName: `${userA.username}阿甲`.slice(0, 30),
  });
  const totalText = formatYuan(order.totalCents);
  const itemName = order.items[0].productName;

  // 本人可见
  open(sA, `/orders/${order.id}`);
  assert.ok(evalJs(sA, 'document.body.innerText').includes(privateAddress), '本人详情可见自己的收货地址');

  // B 打开 A 的订单 -> 403 且不泄露任何订单字段
  open(sB, `/orders/${order.id}`, "Boolean(document.querySelector('[data-testid=\"status-card-403\"]'))");
  const forbiddenText = evalJs(sB, "document.querySelector('[data-testid=\"status-card-403\"]').innerText");
  assert.ok(forbiddenText.includes('403'), '403 状态卡含大数字 403');
  assert.ok(forbiddenText.includes('该订单不属于当前账号'), '403 提示「该订单不属于当前账号」');
  const bBodyText = evalJs(sB, 'document.body.innerText');
  assert.ok(!bBodyText.includes(privateAddress), '不渲染他人收货地址');
  assert.ok(!bBodyText.includes(order.receiverName), '不渲染他人收货人姓名');
  assert.ok(!bBodyText.includes(itemName), '不渲染他人订单商品名');
  assert.ok(!bBodyText.includes(totalText), '不渲染他人订单总金额');

  open(sB, '/orders', "document.querySelector('h1')?.textContent.includes('我的订单')");
  const bOrderNos = await evalJs(sB, `Array.from(document.querySelectorAll('[data-testid="order-card"]')).map(el => el.innerText.match(/#\\d+/)?.[0]).filter(Boolean)`);
  assert.ok(!bOrderNos.includes(`#${order.id}`), '买家 B 订单列表不出现买家 A 的订单号');

  // 响应式：1280 与 375 下待支付（2 按钮）与已支付、已取消状态均无溢出且按钮不重叠、可点击
  for (const [w, h] of [[1280, 800], [375, 812]]) {
    ab(sA, ['set', 'viewport', String(w), String(h)]);
    open(sA, `/orders/${order.id}`, badgeStateJs('待支付', 'rgb(234, 88, 12)'));
    const m1 = evalJs(sA, '({ s: document.documentElement.scrollWidth, w: window.innerWidth })');
    assert.ok(m1.s <= m1.w, `待支付详情 ${w}x${h} 无横向溢出 (${m1.s}<=${m1.w})`);
    assert.equal(evalJs(sA, assertNoButtonOverlapJs()).ok, true, `待支付详情 ${w} 按钮不重叠且不出界`);

    open(sA, '/orders', "document.querySelectorAll('[data-testid=\"order-card\"]').length >= 1");
    const m2 = evalJs(sA, '({ s: document.documentElement.scrollWidth, w: window.innerWidth })');
    assert.ok(m2.s <= m2.w, `订单列表 ${w}x${h} 无横向溢出 (${m2.s}<=${m2.w})`);
  }

  // 375px 下真实点击支付验证按钮可点击，再检查已支付态响应式
  ab(sA, ['set', 'viewport', '375', '812']);
  open(sA, `/orders/${order.id}`, badgeStateJs('待支付', 'rgb(234, 88, 12)'));
  clickSafe(sA, '[data-testid="order-pay"]');
  waitFor(sA, '375px 下点击模拟支付成功', badgeStateJs('已支付', 'rgb(37, 99, 235)'));
  waitForGreenToast(sA, '支付成功');
  for (const [w, h] of [[1280, 800], [375, 812]]) {
    ab(sA, ['set', 'viewport', String(w), String(h)]);
    open(sA, `/orders/${order.id}`, badgeStateJs('已支付', 'rgb(37, 99, 235)'));
    const m = evalJs(sA, '({ s: document.documentElement.scrollWidth, w: window.innerWidth })');
    assert.ok(m.s <= m.w, `已支付详情 ${w}x${h} 无横向溢出`);
    assert.equal(evalJs(sA, assertNoButtonOverlapJs()).ok, true, `已支付详情 ${w} 按钮不重叠`);
  }
  // 已取消状态详情 375 检查
  const cancelMe = (await placeOrderViaUi(sA, userA, [{ productId: 10, quantity: 1 }])).order;
  await prisma.order.update({ where: { id: cancelMe.id }, data: { status: 'CANCELLED', cancelledAt: new Date() } });
  for (const [w, h] of [[1280, 800], [375, 812]]) {
    ab(sA, ['set', 'viewport', String(w), String(h)]);
    open(sA, `/orders/${cancelMe.id}`, badgeStateJs('已取消', 'rgb(107, 114, 128)'));
    const m = evalJs(sA, '({ s: document.documentElement.scrollWidth, w: window.innerWidth })');
    assert.ok(m.s <= m.w, `已取消详情 ${w}x${h} 无横向溢出`);
  }

  assert.deepEqual(runtimeErrors(sA), [], '买家 A 会话无 JS 运行错误');
  assert.deepEqual(runtimeErrors(sB), [], '买家 B 会话无 JS 运行错误');
  console.log('  [OK] privacy-and-responsive 越权 403、列表隔离与双宽度响应式通过');
});

async function main() {
  const order = [
    'empty-and-guards',
    'pay-and-complete',
    'cancel-flow',
    'list-and-snapshot',
    'privacy-and-responsive',
  ];
  const passed = [];
  try {
    for (const name of order) {
      if (SLICE !== 'all' && SLICE !== name) continue;
      console.log(`\n=== 接缝二切片：${name} ===`);
      await slices.get(name)();
      passed.push(name);
    }
    if (passed.length === 0) {
      console.error(`未找到切片 ${SLICE}`);
      process.exitCode = 2;
      return;
    }
    console.log(`\n汇总：${passed.length} 个切片全部通过，累计 ${assertionCount} 条断言全部通过 ✔`);
  } finally {
    for (const s of usedSessions) {
      if (s.startsWith('ab-04-')) {
        spawnSync(BIN, ['--session', s, 'close'], { encoding: 'utf8', timeout: 15000 });
      }
    }
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
