// Ticket 03 接缝二浏览器验收脚本：使用本机 agent-browser（--session ab-03-*）驱动 3103 端口真实开发服务器。
// 用法：node scripts/verify-ticket-03.mjs [--slice=add-to-cart|cart-interactions|cart-receiver-and-inactive|cart-stock-banner|cart-responsive|all] [--url=http://localhost:3103]
import { spawnSync } from 'node:child_process';
import nodeAssert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
const BASE_URL = urlArg ? urlArg.split('=')[1] : 'http://localhost:3103';
const BIN = process.platform === 'win32' ? 'agent-browser.exe' : 'agent-browser';
const usedSessions = new Set();

const SESSIONS = {
  guest: 'ab-03-guest',
  buyer: 'ab-03-buyer',
  other: 'ab-03-other',
};

const DEFAULT_RECEIVER = {
  receiverName: '测试买家',
  receiverPhone: '13800138000',
  receiverAddress: '北京市海淀区测试路 88 号',
};

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function abRaw(session, commandArgs, options = {}) {
  usedSessions.add(session);
  const result = spawnSync(BIN, ['--session', session, ...commandArgs], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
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
      if (evalJs(session, script)) {
        return;
      }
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
      "Boolean(document.querySelector('h1, .status-title, input[name=username]'))",
    );
  }
}

function clearCookies(session) {
  try {
    ab(session, ['cookies', 'clear']);
  } catch {
    // 忽略未启动会话错误
  }
}

function getUrl(session) {
  return String(evalJs(session, 'location.href'));
}

function runtimeErrors(session) {
  const parsed = JSON.parse(ab(session, ['--json', 'errors']));
  return parsed.data?.errors || [];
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
  console.log(`  [OK] ${label} 无横向溢出 (${metrics.scrollWidth} <= ${metrics.innerWidth})`);
}

// 仅用于外部旁证（改库存/上下架模拟管理员操作、核对 DB 库存与订单数），页面行为仍由真实浏览器断言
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

function loginSession(session, username = 'buyer', password = '123456') {
  abRaw(session, ['close'], { allowFail: true });
  ab(session, ['set', 'viewport', '1280', '800']);
  ab(session, ['errors', '--clear']);
  open(session, '/login', "Boolean(document.querySelector('input[name=username]'))");
  clearCookies(session);
  open(session, '/login', "Boolean(document.querySelector('input[name=username]'))");
  submitAuthForm(session, username, password);
  waitFor(
    session,
    `${session} ${username} 登录成功回首页`,
    `location.pathname === '/' && document.querySelector('.buyer-top')?.innerText.includes('你好，${username}')`,
  );
}

function clearUserCart(username) {
  dbQuery(`
    const u = await prisma.user.findUnique({ where: { username: '${username}' } });
    if (u) await prisma.cartItem.deleteMany({ where: { userId: u.id } });
    return true;
  `);
}

function badgeText(session) {
  return evalJs(
    session,
    "document.querySelector('[data-testid=\"cart-badge\"]')?.textContent.trim() ?? null",
  );
}

function rowSelector(productId) {
  return `[data-testid="cart-item"][data-product-id="${productId}"]`;
}

const slices = new Map();
function runSlice(name, fn) {
  slices.set(name, fn);
}

runSlice('add-to-cart', () => {
  const g = SESSIONS.guest;
  const b = SESSIONS.buyer;
  clearUserCart('buyer');
  clearUserCart('admin');
  dbQuery("await prisma.product.update({ where: { id: 4 }, data: { stock: 2, isActive: true } }); await prisma.product.update({ where: { id: 3 }, data: { stock: 100, isActive: true } }); await prisma.product.update({ where: { id: 5 }, data: { stock: 38, isActive: true } }); return true;");

  // 1. 游客详情点「加入购物车」-> /login?next=%2Fproducts%2F4，登录后回原详情页
  abRaw(g, ['close'], { allowFail: true });
  ab(g, ['set', 'viewport', '1280', '800']);
  ab(g, ['errors', '--clear']);
  open(g, '/products/4', "Boolean(document.querySelector('h1'))");
  clearCookies(g);
  open(g, '/products/4', "document.querySelector('h1')?.textContent.includes('Type-C 编织数据线')");
  assert.equal(evalJs(g, "document.querySelector('[data-testid=\"cart-badge\"]') !== null"), false, '游客顶栏不显示购物车数字角标');
  clickSafe(g, '[data-testid="detail-add"]');
  waitFor(g, '游客详情点加购跳转登录页', "location.pathname === '/login'");
  const loginUrl = new URL(getUrl(g));
  assert.equal(loginUrl.searchParams.get('next'), '/products/4', 'next 参数解码后应为 /products/4');
  assert.ok(loginUrl.search.includes('next=%2Fproducts%2F4'), `URL 应编码为 next=%2Fproducts%2F4，实际 ${loginUrl.search}`);

  submitAuthForm(g, 'buyer', '123456');
  waitFor(
    g,
    '登录成功回跳 /products/4 详情页',
    "location.pathname === '/products/4' && document.querySelector('.buyer-top')?.innerText.includes('你好，buyer')",
  );
  assert.deepEqual(runtimeErrors(g), [], '详情游客回跳流程无 JS 运行异常');
  console.log('  [OK] 游客详情加购 -> /login?next=%2Fproducts%2F4 -> 登录回跳原详情页');

  // 首页卡片按钮状态 & 游客首页加购跳登录带合法 next
  clearCookies(g);
  open(g, '/', "document.querySelectorAll('[data-testid=\"product-card\"]').length === 12");
  const cardStates = evalJs(g, `(() => {
    const find = (text) => Array.from(document.querySelectorAll('[data-testid="product-card"]')).find(c => c.textContent.includes(text))?.querySelector('[data-testid="card-add"]');
    const normal = find('Type-C 编织数据线');
    const off = find('极简帆布袋');
    const sold = find('简约桌面收纳盒');
    return {
      normalText: normal?.textContent.trim(), normalDisabled: normal?.disabled,
      offText: off?.textContent.trim(), offDisabled: off?.disabled,
      soldText: sold?.textContent.trim(), soldDisabled: sold?.disabled,
    };
  })()`);
  assert.equal(cardStates.normalText, '+ 加购');
  assert.equal(cardStates.normalDisabled, false);
  assert.equal(cardStates.offText, '已下架');
  assert.equal(cardStates.offDisabled, true);
  assert.equal(cardStates.soldText, '售罄');
  assert.equal(cardStates.soldDisabled, true);

  clickSafe(g, '[data-testid="product-card"] [data-testid="card-add"]:not(:disabled)');
  waitFor(g, '游客首页点卡片加购跳登录', "location.pathname === '/login'");
  const homeNext = new URL(getUrl(g)).searchParams.get('next');
  assert.ok(homeNext && homeNext.startsWith('/') && !homeNext.startsWith('//'), `首页加购 next 合法，实际 ${homeNext}`);
  assert.deepEqual(runtimeErrors(g), [], '首页游客加购流程无 JS 异常');

  // 2. 已登录详情页选数量 2 加购 -> 留当前页 + 绿 Toast「已加入购物车」+ 角标立即变 2，再加 1 -> 角标 3、购物车单行数量 3
  loginSession(b, 'buyer', '123456');
  clearUserCart('buyer');
  open(b, '/products/3', "document.querySelector('h1')?.textContent.includes('65W 快充充电器')");
  ab(b, ['reload']);
  waitFor(b, '刷新后无角标残留', "document.querySelector('h1')?.textContent.includes('65W 快充充电器')");

  clickSafe(b, '[data-testid="qty-plus"]');
  waitFor(b, '详情数量加至 2', "document.querySelector('[data-testid=\"qty-value\"]').textContent.trim() === '2'");
  clickSafe(b, '[data-testid="detail-add"]');
  waitFor(
    b,
    '详情加购弹绿 Toast「已加入购物车」',
    "Array.from(document.querySelectorAll('.toast-item')).some(el => el.textContent.trim() === '已加入购物车')",
  );
  waitFor(b, '顶栏角标无手动刷新变为 2', "document.querySelector('[data-testid=\"cart-badge\"]')?.textContent.trim() === '2'");
  assert.equal(new URL(getUrl(b)).pathname, '/products/3', '加购成功后留在当前详情页');
  const toastBg = evalJs(b, "(() => { const el = Array.from(document.querySelectorAll('.toast-item')).find(e => e.textContent.trim() === '已加入购物车'); return el ? getComputedStyle(el).backgroundColor : ''; })()");
  assert.equal(toastBg, 'rgb(22, 163, 74)', '成功 Toast 应为绿色 #16a34a');

  clickSafe(b, '[data-testid="qty-minus"]');
  waitFor(b, '详情数量回到 1', "document.querySelector('[data-testid=\"qty-value\"]').textContent.trim() === '1'");
  clickSafe(b, '[data-testid="detail-add"]');
  waitFor(b, '再次加购角标变 3', "document.querySelector('[data-testid=\"cart-badge\"]')?.textContent.trim() === '3'");

  const cartRowsP3 = dbQuery(`
    const u = await prisma.user.findUnique({ where: { username: 'buyer' } });
    return await prisma.cartItem.findMany({ where: { userId: u.id, productId: 3 } });
  `);
  assert.equal(cartRowsP3.length, 1, '同一商品加购合并为一行');
  assert.equal(cartRowsP3[0].quantity, 3, '重复加购数量累加为 3');

  // 3. 详情超库存加购拦截：数据线库存 2，先加 2 再重复加 2 -> 提示「库存不足，当前仅剩 2 件」且不超库存
  open(b, '/products/4', "document.querySelector('h1')?.textContent.includes('Type-C 编织数据线')");
  clickSafe(b, '[data-testid="qty-plus"]');
  waitFor(b, '数据线详情数量加到 2', "document.querySelector('[data-testid=\"qty-value\"]').textContent.trim() === '2'");
  clickSafe(b, '[data-testid="detail-add"]');
  waitFor(b, '数据线首次加 2 成功绿 Toast', "Array.from(document.querySelectorAll('.toast-item')).some(el => el.textContent.trim() === '已加入购物车')");
  clickSafe(b, '[data-testid="detail-add"]');
  waitFor(
    b,
    '超库存加购弹红 Toast「库存不足，当前仅剩 2 件」',
    "Array.from(document.querySelectorAll('.toast-item.error')).some(el => el.textContent.includes('库存不足，当前仅剩 2 件'))",
  );
  const p4CartQty = dbQuery(`
    const u = await prisma.user.findUnique({ where: { username: 'buyer' } });
    return (await prisma.cartItem.findUnique({ where: { userId_productId: { userId: u.id, productId: 4 } } }))?.quantity;
  `);
  assert.equal(p4CartQty, 2, '超库存加购后购物车该行数量仍为 2');
  assert.equal(dbQuery("return (await prisma.product.findUnique({ where: { id: 4 } })).stock;"), 2, '加购不扣减库存');

  // 已登录首页卡片加购：留在首页弹绿 Toast 且角标增加
  open(b, '/', "document.querySelectorAll('[data-testid=\"product-card\"]').length === 12");
  const badgeBefore = Number(badgeText(b));
  const targetCardSel = '[data-testid="product-card"][data-product-id="5"] [data-testid="card-add"]';
  clickSafe(b, targetCardSel);
  waitFor(
    b,
    '首页加购成功弹绿 Toast 且角标 +1',
    `document.querySelector('[data-testid="cart-badge"]')?.textContent.trim() === '${badgeBefore + 1}' && Array.from(document.querySelectorAll('.toast-item')).some(el => el.textContent.trim() === '已加入购物车')`,
  );
  assert.equal(new URL(getUrl(b)).pathname, '/', '首页加购后留在首页');
  assert.deepEqual(runtimeErrors(b), [], 'buyer 加购会话无 JS 运行异常');
  console.log('切片 add-to-cart 通过 ✔');
});

runSlice('cart-interactions', () => {
  const b = SESSIONS.buyer;
  const other = SESSIONS.other;

  dbQuery(`
    await prisma.cartItem.deleteMany({});
    await prisma.product.update({ where: { id: 1 }, data: { stock: 49, isActive: true } });
    await prisma.product.update({ where: { id: 4 }, data: { stock: 2, isActive: true } });
    const buyer = await prisma.user.findUnique({ where: { username: 'buyer' } });
    await prisma.cartItem.create({ data: { userId: buyer.id, productId: 1, quantity: 1 } });
    await prisma.cartItem.create({ data: { userId: buyer.id, productId: 4, quantity: 1 } });
    return true;
  `);

  // 另一账号 admin 也放购物车行，验证跨用户删除隔离
  loginSession(other, 'admin', 'admin123');
  dbQuery(`
    const admin = await prisma.user.findUnique({ where: { username: 'admin' } });
    await prisma.cartItem.create({ data: { userId: admin.id, productId: 4, quantity: 1 } });
    return true;
  `);

  loginSession(b, 'buyer', '123456');
  open(b, '/cart', "document.querySelectorAll('[data-testid=\"cart-item\"]').length === 2");
  assert.equal(evalJs(b, "Boolean(document.querySelector('h1') && document.querySelector('h1').textContent.includes('购物车'))"), true, '购物车页有标题');

  const initialCart = evalJs(b, `(() => {
    const row1 = document.querySelector('${rowSelector(1)}');
    const row4 = document.querySelector('${rowSelector(4)}');
    return {
      row1Img: Boolean(row1.querySelector('img') && row1.querySelector('img').getBoundingClientRect().width > 0),
      row1Width: row1.querySelector('img').getBoundingClientRect().width,
      row1Subtotal: row1.querySelector('[data-testid="cart-subtotal"]').textContent.trim(),
      row4Subtotal: row4.querySelector('[data-testid="cart-subtotal"]').textContent.trim(),
      total: document.querySelector('[data-testid="cart-total"]').textContent.trim(),
      nameVal: document.querySelector('[data-testid="receiver-name"]').value,
      phoneVal: document.querySelector('[data-testid="receiver-phone"]').value,
      addrVal: document.querySelector('[data-testid="receiver-address"]').value,
      minusDisabled1: row1.querySelector('[data-testid="cart-minus"]').disabled,
    };
  })()`);
  assert.equal(initialCart.row1Img, true, '购物车行展示商品图');
  assert.ok(Math.abs(initialCart.row1Width - 82) < 2, `行图宽约 82px，实际 ${initialCart.row1Width}`);
  assert.equal(initialCart.row1Subtotal, '¥199.00');
  assert.equal(initialCart.row4Subtotal, '¥19.90');
  assert.equal(initialCart.total, '¥218.90', '整数分合计准确 ¥218.90');
  assert.equal(initialCart.nameVal, DEFAULT_RECEIVER.receiverName);
  assert.equal(initialCart.phoneVal, DEFAULT_RECEIVER.receiverPhone);
  assert.equal(initialCart.addrVal, DEFAULT_RECEIVER.receiverAddress);
  assert.equal(initialCart.minusDisabled1, true, '数量为 1 时「−」按钮置灰 disabled');
  assert.equal(badgeText(b), '2', '顶栏角标初始为 2');
  console.log('  [OK] 行卡/单价/小计/合计/默认收货预填/数量为 1 减号置灰');

  // 点击 + 加至 2 成功更新小计与合计与角标；再点 + 超库存拦截且数量不变
  clickSafe(b, `${rowSelector(4)} [data-testid="cart-plus"]`);
  waitFor(b, '数据线数量加至 2 且小计原地更新为 ¥39.80', `document.querySelector('${rowSelector(4)} [data-testid="cart-qty"]').textContent.trim() === '2' && document.querySelector('${rowSelector(4)} [data-testid="cart-subtotal"]').textContent.trim() === '¥39.80'`);
  assert.equal(evalJs(b, `document.querySelector('[data-testid="cart-total"]').textContent.trim()`), '¥238.80');
  assert.equal(badgeText(b), '3', '改数量成功后角标同步变为 3');

  clickSafe(b, `${rowSelector(4)} [data-testid="cart-plus"]`);
  waitFor(
    b,
    '购物车超库存加号弹红 Toast「库存不足，当前仅剩 2 件」',
    "Array.from(document.querySelectorAll('.toast-item.error')).some(el => el.textContent.includes('库存不足，当前仅剩 2 件'))",
  );
  assert.equal(evalJs(b, `document.querySelector('${rowSelector(4)} [data-testid="cart-qty"]').textContent.trim()`), '2', '超库存时数量不变仍为 2');
  assert.equal(evalJs(b, `document.querySelector('[data-testid="cart-total"]').textContent.trim()`), '¥238.80', '超库存失败合计不变');

  // 删除不弹 confirm、只删本人行，删最后一行后展示空状态 +「去逛逛」
  evalJs(b, 'window.__confirmCalls = []; window.confirm = (msg) => { window.__confirmCalls.push(String(msg)); return false; }; true');
  clickSafe(b, `${rowSelector(1)} [data-testid="cart-remove"]`);
  waitFor(b, '删除商品 1 行后购物车只剩 1 行', "document.querySelectorAll('[data-testid=\"cart-item\"]').length === 1");
  assert.equal(evalJs(b, 'window.__confirmCalls.length'), 0, '删除购物车行不调用原生 confirm');
  assert.equal(badgeText(b), '2', '删除后角标由 3 变为 2');
  assert.equal(evalJs(b, `document.querySelector('[data-testid="cart-total"]').textContent.trim()`), '¥39.80', '删除后合计原地更新');
  assert.equal(
    dbQuery(`const u = await prisma.user.findUnique({ where: { username: 'buyer' } }); return await prisma.cartItem.count({ where: { userId: u.id, productId: 1 } });`),
    0,
    'DB 中本人商品 1 购物车行已删除',
  );
  assert.equal(
    dbQuery(`const u = await prisma.user.findUnique({ where: { username: 'admin' } }); return await prisma.cartItem.count({ where: { userId: u.id } });`),
    1,
    '买家删除自己的行不影响 admin 账号购物车行',
  );

  clickSafe(b, `${rowSelector(4)} [data-testid="cart-remove"]`);
  waitFor(b, '删除最后一行后显示「购物车空空如也」', "document.body.innerText.includes('购物车空空如也')");
  assert.equal(evalJs(b, "Boolean(document.querySelector('[data-testid=\"cart-badge\"]'))"), false, '清空购物车后角标隐藏');
  const goHref = evalJs(b, "Array.from(document.querySelectorAll('a')).find(a => a.textContent.trim() === '去逛逛')?.getAttribute('href')");
  assert.equal(goHref, '/', '「去逛逛」链接指向首页 /');
  clickSafe(b, "a[data-testid=\"cart-go-shopping\"]");
  waitFor(b, '点击「去逛逛」回到首页', "location.pathname === '/' && document.querySelectorAll('[data-testid=\"product-card\"]').length === 12");

  open(other, '/cart', "document.querySelectorAll('[data-testid=\"cart-item\"]').length === 1");
  assert.ok(String(evalJs(other, 'document.body.innerText')).includes('Type-C 编织数据线'), 'admin 页面购物车行仍在');
  assert.deepEqual(runtimeErrors(b), [], 'buyer 购物车交互无 JS 运行异常');
  assert.deepEqual(runtimeErrors(other), [], 'admin 跨用户核对无 JS 运行异常');
  console.log('切片 cart-interactions 通过 ✔');
});

runSlice('cart-receiver-and-inactive', () => {
  const b = SESSIONS.buyer;
  dbQuery(`
    await prisma.cartItem.deleteMany({ where: { user: { username: 'buyer' } } });
    await prisma.product.update({ where: { id: 2 }, data: { isActive: true, stock: 30 } });
    await prisma.product.update({ where: { id: 6 }, data: { isActive: true, stock: 25 } });
    const buyer = await prisma.user.findUnique({ where: { username: 'buyer' } });
    await prisma.cartItem.create({ data: { userId: buyer.id, productId: 2, quantity: 1 } });
    await prisma.cartItem.create({ data: { userId: buyer.id, productId: 6, quantity: 1 } });
    return true;
  `);

  loginSession(b, 'buyer', '123456');
  open(b, '/cart', "document.querySelectorAll('[data-testid=\"cart-item\"]').length === 2");

  // 1. 收货信息校验：纯空格姓名与 31 字超长姓名均提示且不生成订单
  const orderCountBefore = dbQuery("return await prisma.order.count();");
  fill(b, '[data-testid="receiver-name"]', '   ');
  clickSafe(b, '[data-testid="cart-submit"]');
  waitFor(
    b,
    '空白姓名显示字段红字与常驻横幅提示',
    "Boolean(document.querySelector('[data-testid=\"receiver-name-error\"]')) && Boolean(document.querySelector('[data-testid=\"cart-error-banner\"]'))",
  );
  assert.equal(dbQuery("return await prisma.order.count();"), orderCountBefore, '空白姓名不生成订单');
  assert.equal(dbQuery("return prisma.cartItem.count({ where: { user: { username: 'buyer' } } });"), 2, '校验失败购物车不变');

  fill(b, '[data-testid="receiver-name"]', '张'.repeat(31));
  clickSafe(b, '[data-testid="cart-submit"]');
  waitFor(b, '31 字超长姓名显示错误提示', "document.querySelector('[data-testid=\"cart-error-banner\"]')?.textContent.includes('1–30')");
  assert.equal(dbQuery("return await prisma.order.count();"), orderCountBefore, '超长姓名不生成订单');

  // 2. 商品下架：该行标「已下架」、加减禁用、删除可用；提交整单拦截并在横幅写明下架商品名
  fill(b, '[data-testid="receiver-name"]', DEFAULT_RECEIVER.receiverName);
  dbQuery("await prisma.product.update({ where: { id: 2 }, data: { isActive: false } }); return true;");
  ab(b, ['reload']);
  waitFor(b, '刷新后出现已下架标识且行数为 2', `document.querySelectorAll('[data-testid="cart-item"]').length === 2 && Boolean(document.querySelector('${rowSelector(2)} [data-testid="cart-item-inactive"]'))`);

  const offRow = evalJs(b, `(() => {
    const r = document.querySelector('${rowSelector(2)}');
    return {
      text: r.innerText,
      minus: r.querySelector('[data-testid="cart-minus"]').disabled,
      plus: r.querySelector('[data-testid="cart-plus"]').disabled,
      remove: r.querySelector('[data-testid="cart-remove"]').disabled,
    };
  })()`);
  assert.ok(offRow.text.includes('已下架'), '下架行显示「已下架」');
  assert.equal(offRow.minus, true, '下架行「−」禁用');
  assert.equal(offRow.plus, true, '下架行「+」禁用');
  assert.equal(offRow.remove, false, '下架行「删除」保持可用');

  clickSafe(b, '[data-testid="cart-submit"]');
  waitFor(b, '含下架商品提交弹常驻横幅并写明商品名', "document.querySelector('[data-testid=\"cart-error-banner\"]')?.textContent.includes('机械键盘 87 键')");
  assert.equal(dbQuery("return await prisma.order.count();"), orderCountBefore, '含下架商品提交不生成订单');
  assert.equal(dbQuery("return (await prisma.product.findUnique({ where: { id: 6 } })).stock;"), 25, '整单回滚：在售保温杯库存不变');
  assert.equal(dbQuery("return prisma.cartItem.count({ where: { user: { username: 'buyer' } } });"), 2, '整单回滚：两个购物车行均保留');

  // 移除下架商品后其余商品可正常结算
  clickSafe(b, `${rowSelector(2)} [data-testid="cart-remove"]`);
  waitFor(b, '移除下架商品后剩 1 行', "document.querySelectorAll('[data-testid=\"cart-item\"]').length === 1");
  clickSafe(b, '[data-testid="cart-submit"]');
  waitFor(b, '剩余在售商品提交成功跳 /orders/<id>', "location.pathname.startsWith('/orders/') && /^\\/orders\\/\\d+$/.test(location.pathname) && Boolean(document.querySelector('h1') && document.querySelector('h1').textContent.includes('订单详情')) && document.body.innerText.includes('待支付')");
  assert.match(new URL(getUrl(b)).pathname, /^\/orders\/\d+$/, '跳转到新订单详情路径');
  assert.equal(dbQuery("return (await prisma.product.findUnique({ where: { id: 6 } })).stock;"), 24, '成功订单原子扣减保温杯库存 1 件');
  assert.equal(dbQuery("return prisma.cartItem.count({ where: { user: { username: 'buyer' } } });"), 0, '成功下单后清空对应购物车');
  assert.equal(dbQuery("return await prisma.order.count();"), orderCountBefore + 1, '成功生成且只生成一笔订单');
  assert.deepEqual(runtimeErrors(b), [], '收货校验与下架拦截流程无 JS 异常');
  console.log('切片 cart-receiver-and-inactive 通过 ✔');
});

runSlice('cart-stock-banner', () => {
  const b = SESSIONS.buyer;
  dbQuery(`
    await prisma.cartItem.deleteMany({ where: { user: { username: 'buyer' } } });
    await prisma.product.update({ where: { id: 3 }, data: { isActive: true, stock: 10, priceCents: 8900 } });
    const buyer = await prisma.user.findUnique({ where: { username: 'buyer' } });
    await prisma.cartItem.create({ data: { userId: buyer.id, productId: 3, quantity: 2 } });
    return true;
  `);

  loginSession(b, 'buyer', '123456');
  open(b, '/cart', "document.querySelectorAll('[data-testid=\"cart-item\"]').length === 1");
  const orderCountBefore = dbQuery("return await prisma.order.count();");

  // 模拟管理员改小库存：10 -> 1，而买家车里有 2 件
  dbQuery("await prisma.product.update({ where: { id: 3 }, data: { stock: 1 } }); return true;");
  clickSafe(b, '[data-testid="cart-submit"]');
  waitFor(b, '提交后弹出库存不足常驻横幅', "Boolean(document.querySelector('[data-testid=\"cart-error-banner\"]'))");

  const bannerInfo = evalJs(b, `(() => {
    const banner = document.querySelector('[data-testid="cart-error-banner"]');
    const submit = document.querySelector('[data-testid="cart-submit"]');
    const cs = getComputedStyle(banner);
    const br = banner.getBoundingClientRect();
    const sr = submit.getBoundingClientRect();
    return {
      text: banner.innerText,
      bg: cs.backgroundColor,
      color: cs.color,
      border: cs.borderTopColor,
      aboveSubmit: br.top < sr.top && br.bottom <= sr.top + 2,
    };
  })()`);
  assert.ok(bannerInfo.text.includes('65W 快充充电器') && bannerInfo.text.includes('仅剩 1 件'), `横幅文案含商品名与剩余件数：${bannerInfo.text}`);
  assert.equal(bannerInfo.bg, 'rgb(254, 242, 242)', '横幅浅红底 #fef2f2');
  assert.equal(bannerInfo.color, 'rgb(185, 28, 28)', '横幅深红字 #b91c1c');
  assert.equal(bannerInfo.border, 'rgb(252, 165, 165)', '横幅边框 #fca5a5');
  assert.equal(bannerInfo.aboveSubmit, true, '横幅位于提交按钮正上方');

  // 等待 3.2 秒，横幅绝不自动消失
  sleep(3200);
  assert.equal(evalJs(b, "Boolean(document.querySelector('[data-testid=\"cart-error-banner\"]'))"), true, '等待 3 秒以上横幅仍常驻不消失');
  assert.equal(dbQuery("return await prisma.order.count();"), orderCountBefore, '库存不足整单回滚：未生成新订单');
  assert.equal(dbQuery("return (await prisma.product.findUnique({ where: { id: 3 } })).stock;"), 1, '库存仍为 1 未误扣');
  assert.equal(dbQuery("return prisma.cartItem.count({ where: { user: { username: 'buyer' } } });"), 1, '购物车行保留未清空');

  // 手动点 × 关闭横幅 -> 再提交重新出现
  clickSafe(b, '[data-testid="cart-banner-close"]');
  waitFor(b, '点 × 后横幅消失', "!document.querySelector('[data-testid=\"cart-error-banner\"]')");
  clickSafe(b, '[data-testid="cart-submit"]');
  waitFor(b, '再次提交横幅重新出现', "document.querySelector('[data-testid=\"cart-error-banner\"]')?.textContent.includes('仅剩 1 件')");

  // 步进器把数量从 2 减到 1（成功改数量清除横幅），再提交成功跳详情
  clickSafe(b, `${rowSelector(3)} [data-testid="cart-minus"]`);
  waitFor(b, '减号点击后数量变为 1 且减号置灰', `document.querySelector('${rowSelector(3)} [data-testid="cart-qty"]').textContent.trim() === '1' && document.querySelector('${rowSelector(3)} [data-testid="cart-minus"]').disabled === true`);
  assert.equal(evalJs(b, "Boolean(document.querySelector('[data-testid=\"cart-error-banner\"]'))"), false, '成功修改数量后常驻横幅已清除');

  clickSafe(b, '[data-testid="cart-submit"]');
  waitFor(
    b,
    '调整数量后重新提交成功跳 /orders/<id> 且真实详情页正常渲染',
    "location.pathname.startsWith('/orders/') && /^\\/orders\\/\\d+$/.test(location.pathname) && Boolean(document.querySelector('h1') && document.querySelector('h1').textContent.includes('订单详情')) && document.body.innerText.includes('待支付')",
  );
  const finalOrderId = Number(new URL(getUrl(b)).pathname.split('/').pop());
  assert.ok(Number.isInteger(finalOrderId) && finalOrderId > 0);
  assert.equal(dbQuery("return (await prisma.product.findUnique({ where: { id: 3 } })).stock;"), 0, '成功结算 1 件后库存从 1 减到 0');
  assert.equal(dbQuery("return await prisma.order.count();"), orderCountBefore + 1, '调整数量后成功生成 1 笔新订单');
  const createdOrder = dbQuery(`return await prisma.order.findUnique({ where: { id: ${finalOrderId} }, include: { items: true } });`);
  assert.equal(createdOrder.status, 'PENDING_PAYMENT');
  assert.equal(createdOrder.totalCents, 8900, '订单金额快照 8900 分');
  assert.equal(createdOrder.items[0].quantity, 1);
  assert.deepEqual(runtimeErrors(b), [], '常驻红横幅全流程无 JS 运行异常');
  dbQuery("await prisma.product.update({ where: { id: 3 }, data: { stock: 100 } }); return true;");
  console.log('切片 cart-stock-banner 通过 ✔');
});

runSlice('cart-responsive', () => {
  const b = SESSIONS.buyer;
  dbQuery(`
    await prisma.cartItem.deleteMany({ where: { user: { username: 'buyer' } } });
    await prisma.product.update({ where: { id: 1 }, data: { stock: 49, isActive: true } });
    await prisma.product.update({ where: { id: 3 }, data: { stock: 10, isActive: true } });
    const buyer = await prisma.user.findUnique({ where: { username: 'buyer' } });
    await prisma.cartItem.create({ data: { userId: buyer.id, productId: 1, quantity: 1 } });
    await prisma.cartItem.create({ data: { userId: buyer.id, productId: 3, quantity: 3 } });
    return true;
  `);

  loginSession(b, 'buyer', '123456');
  ab(b, ['set', 'viewport', '1280', '800']);
  open(b, '/cart', "document.querySelectorAll('[data-testid=\"cart-item\"]').length === 2");
  assertNoOverflow(b, '购物车 1280×800 两行商品');
  assert.equal(
    evalJs(b, "getComputedStyle(document.querySelector('[data-testid=\"cart-layout\"]')).gridTemplateColumns.split(' ').filter(Boolean).length"),
    2,
    '桌面购物车为左右双栏（8:4）',
  );
  assert.equal(
    evalJs(b, "getComputedStyle(document.querySelector('[data-testid=\"cart-summary\"]')).position"),
    'sticky',
    '桌面结算卡吸顶 sticky',
  );

  dbQuery("await prisma.product.update({ where: { id: 3 }, data: { stock: 1 } }); return true;");
  clickSafe(b, '[data-testid="cart-submit"]');
  waitFor(b, '窄屏测试前常驻横幅已弹出', "Boolean(document.querySelector('[data-testid=\"cart-error-banner\"]'))");

  ab(b, ['set', 'viewport', '375', '812']);
  sleep(300);
  assertNoOverflow(b, '购物车含常驻横幅 375×812');
  assert.equal(
    evalJs(b, "getComputedStyle(document.querySelector('[data-testid=\"cart-layout\"]')).gridTemplateColumns.split(' ').filter(Boolean).length"),
    1,
    '375px 下购物车改单列',
  );

  const mobileRow = evalJs(b, `(() => {
    const row = document.querySelector('[data-testid="cart-item"]');
    const info = row.querySelector('h2').parentElement;
    const actions = row.querySelector('[data-testid="cart-minus"]').closest('div').parentElement;
    const submit = document.querySelector('[data-testid="cart-submit"]').getBoundingClientRect();
    const plus = row.querySelector('[data-testid="cart-plus"]').getBoundingClientRect();
    const cs = getComputedStyle(actions);
    return {
      actionsBelowInfo: actions.getBoundingClientRect().top >= info.getBoundingClientRect().bottom - 1,
      borderStyle: cs.borderTopStyle,
      submitVisible: submit.width > 0 && submit.left >= 0 && submit.right <= window.innerWidth,
      plusVisible: plus.width > 0 && plus.left >= 0 && plus.right <= window.innerWidth,
    };
  })()`);
  assert.equal(mobileRow.actionsBelowInfo, true, '窄屏步进器与操作区移到商品信息下方');
  assert.equal(mobileRow.borderStyle, 'dashed', '窄屏操作区顶部分隔线为虚线 dashed');
  assert.equal(mobileRow.submitVisible, true, '375px 下提交按钮完整可见');
  assert.equal(mobileRow.plusVisible, true, '375px 下加号按钮完整可见');

  clickSafe(b, '[data-testid="cart-banner-close"]');
  waitFor(b, '375px 下可点击 × 关闭横幅', "!document.querySelector('[data-testid=\"cart-error-banner\"]')");
  assertNoOverflow(b, '购物车关闭横幅后 375×812');
  assert.deepEqual(runtimeErrors(b), [], '响应式检查无 JS 运行异常');
  console.log('切片 cart-responsive 通过 ✔');
});

async function main() {
  const order = [
    'add-to-cart',
    'cart-interactions',
    'cart-receiver-and-inactive',
    'cart-stock-banner',
    'cart-responsive',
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
      process.exit(2);
    }
    console.log(`\n汇总：${passed.length} 个切片全部通过，累计 ${assertionCount} 条断言全部通过 ✔`);
  } finally {
    for (const s of usedSessions) {
      if (s.startsWith('ab-03-')) {
        spawnSync(BIN, ['--session', s, 'close'], { encoding: 'utf8' });
      }
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
