// Ticket 02 接缝二浏览器验收脚本：使用本机 agent-browser（--session ab-02-*）驱动 3102 端口真实开发服务器。
// 用法：node scripts/verify-ticket-02.mjs [--slice=redirect-guards|login|next|admin-guard|register|session|mobile|all] [--url=http://localhost:3102]
import { spawnSync } from 'node:child_process';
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
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const sliceArg = args.find((a) => a.startsWith('--slice='));
const urlArg = args.find((a) => a.startsWith('--url='));
const SLICE = sliceArg ? sliceArg.split('=')[1] : 'all';
const BASE_URL = urlArg ? urlArg.split('=')[1] : 'http://localhost:3102';
const BIN = process.platform === 'win32' ? 'agent-browser.exe' : 'agent-browser';
const usedSessions = new Set();

const SESSIONS = {
  guest: 'ab-02-guest',
  buyer: 'ab-02-buyer',
  admin: 'ab-02-admin',
  multiA: 'ab-02-multiA',
  multiB: 'ab-02-multiB',
  mobile: 'ab-02-mobile',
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
      // 页面跳转期间上下文短暂不可用，继续轮询
    }
    sleep(150);
  }
  throw new Error(`等待超时 [${session}]：${description}（条件：${script}）`);
}

function getUrl(session) {
  return String(evalJs(session, 'location.href'));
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
    // 会话尚未启动时 open 后再清理
  }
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
    `${label} 出现横向溢出: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`,
  );
  console.log(`  [OK] ${label} 无横向溢出 (${metrics.scrollWidth} <= ${metrics.innerWidth})`);
}

// 仅用于接缝二外部结果的旁证核对（Session 行存在/删除、角色落库、过期时间调整），不替代浏览器行为断言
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

function topBarText(session) {
  return String(evalJs(session, "document.querySelector('.buyer-top')?.innerText || ''"));
}

function submitAuthForm(session, values) {
  if (values.username !== undefined) fill(session, 'input[name="username"]', values.username);
  if (values.password !== undefined) fill(session, 'input[name="password"]', values.password);
  if (values.confirmPassword !== undefined) {
    fill(session, 'input[name="confirmPassword"]', values.confirmPassword);
  }
  clickSafe(session, '[data-testid="auth-submit"]');
}

const slices = new Map();
function runSlice(name, fn) {
  slices.set(name, fn);
}

runSlice('redirect-guards', () => {
  const s = SESSIONS.guest;
  abRaw(s, ['close'], { allowFail: true });
  ab(s, ['set', 'viewport', '1280', '800']);
  ab(s, ['errors', '--clear']);
  open(s, '/', "Boolean(document.querySelector('.buyer-top'))");
  clearCookies(s);

  for (const path of ['/cart', '/orders', '/admin', '/admin/products']) {
    open(s, path);
    waitFor(s, `未登录访问 ${path} 跳转到登录页`, "location.pathname === '/login'");
    const url = new URL(getUrl(s));
    assert.equal(url.searchParams.get('next'), path, `${path} 的 next 参数应为 ${path}`);
    assert.ok(
      url.search.includes(`next=${encodeURIComponent(path)}`),
      `URL 查询串应包含 next=${encodeURIComponent(path)}，实际为 ${url.search}`,
    );
    waitFor(s, '登录页表单渲染', "Boolean(document.querySelector('input[name=username]') && document.querySelector('input[name=password]'))");
    assertNoOverflow(s, `登录页 ${path} 重定向 1280×800`);
  }

  open(s, '/register', "Boolean(document.querySelector('input[name=username]'))");
  assert.equal(
    evalJs(s, "Boolean(document.querySelector('input[name=password]') && document.querySelector('input[name=confirmPassword]'))"),
    true,
    '注册页应包含密码与确认密码输入框',
  );
  assert.deepEqual(runtimeErrors(s), [], 'redirect-guards 切片不应有 JS 运行异常');
  console.log('切片 redirect-guards 通过 ✔');
});

runSlice('login', () => {
  const s = SESSIONS.buyer;
  abRaw(s, ['close'], { allowFail: true });
  ab(s, ['set', 'viewport', '1280', '800']);
  ab(s, ['errors', '--clear']);
  open(s, '/login', "Boolean(document.querySelector('input[name=username]'))");
  clearCookies(s);
  // 独立保证空购物车前置条件，避免前序验收脚本遗留购物车数据影响角标断言
  dbQuery("await prisma.cartItem.deleteMany({ where: { user: { username: 'buyer' } } }); return true;");
  open(s, '/login', "Boolean(document.querySelector('input[name=username]'))");

  // 空字段 -> 顶部警示卡「请输入用户名和密码」
  submitAuthForm(s, { username: '', password: '' });
  waitFor(s, '空字段显示顶部警示卡', "document.body.innerText.includes('请输入用户名和密码')");
  assert.equal(new URL(getUrl(s)).pathname, '/login', '空字段校验失败停留在 /login');

  // 纯空格用户名 trim 后为空
  submitAuthForm(s, { username: '   ', password: '123456' });
  waitFor(
    s,
    '空格用户名仍提示请输入用户名和密码',
    "Array.from(document.querySelectorAll('[data-testid=\"auth-warning\"]')).some(el => el.textContent.includes('请输入用户名和密码'))",
  );

  // 密码错误与用户名不存在统一「用户名或密码错误」
  submitAuthForm(s, { username: 'buyer', password: 'wrong-password' });
  waitFor(
    s,
    '密码错误显示统一提示',
    "Array.from(document.querySelectorAll('[data-testid=\"auth-warning\"]')).some(el => el.textContent.trim().includes('用户名或密码错误'))",
  );
  let warningText = String(evalJs(s, "document.querySelector('[data-testid=\"auth-warning\"]').textContent"));
  assert.ok(!warningText.includes('该用户名'), '密码错误不应提示用户名未注册');

  submitAuthForm(s, { username: 'no_such_user_99', password: '123456' });
  waitFor(
    s,
    '不存在账号显示同样统一提示',
    "Array.from(document.querySelectorAll('[data-testid=\"auth-warning\"]')).some(el => el.textContent.trim().includes('用户名或密码错误'))",
  );
  assert.equal(new URL(getUrl(s)).pathname, '/login', '凭据错误停留在 /login');

  // 正确登录 -> 回 /，顶栏显示「你好，buyer」无「后台管理」
  submitAuthForm(s, { username: 'buyer', password: '123456' });
  waitFor(s, 'buyer 登录成功回首页', "location.pathname === '/' && document.querySelector('.buyer-top')?.innerText.includes('你好，buyer')");
  const buyerTop = topBarText(s);
  assert.ok(buyerTop.includes('你好，buyer'), `顶栏应显示「你好，buyer」，实际：${buyerTop}`);
  assert.ok(!buyerTop.includes('后台管理'), 'CUSTOMER 顶栏不得出现「后台管理」');
  assert.ok(buyerTop.includes('退出'), '登录后顶栏应有「退出」按钮');
  assert.equal(evalJs(s, "Boolean(document.querySelector('.top-auth a[href=\"/login\"]'))"), false, '登录后桌面不显示「登录」链接');
  assert.equal(evalJs(s, "Boolean(document.querySelector('.cart-badge'))"), false, '空购物车时不显示数字角标');
  assert.equal(evalJs(s, "document.cookie.includes('mini_mall_session')"), false, 'httpOnly Cookie 不应被 document.cookie 读取');

  // 已登录访问 /login 或 /register -> 回 /
  for (const path of ['/login', '/register']) {
    open(s, path, "location.pathname === '/' && document.querySelector('.buyer-top')?.innerText.includes('你好，buyer')");
  }

  // 退出 -> 回 / 并恢复游客顶栏，再访问受保护页被重定向
  clickSafe(s, '[data-testid="logout-button"]');
  waitFor(s, '退出后回首页且顶栏显示登录注册', "location.pathname === '/' && document.querySelector('.buyer-top')?.innerText.includes('登录') && document.querySelector('.buyer-top')?.innerText.includes('注册')");
  assert.ok(!topBarText(s).includes('你好，'), '退出后顶栏不再显示用户名');
  open(s, '/cart');
  waitFor(s, '退出后访问 /cart 跳登录页', "location.pathname === '/login' && new URL(location.href).searchParams.get('next') === '/cart'");

  assert.deepEqual(runtimeErrors(s), [], 'login 切片不应有 JS 运行异常');
  console.log('切片 login 通过 ✔');
});

runSlice('next', () => {
  const s = SESSIONS.guest;
  abRaw(s, ['close'], { allowFail: true });
  ab(s, ['set', 'viewport', '1280', '800']);
  ab(s, ['errors', '--clear']);

  const cases = [
    { raw: '/products/4', expectedPath: '/products/4' },
    { raw: '/cart', expectedPath: '/cart' },
    { raw: '/admin', expectedPath: '/admin' },
    { raw: 'https://evil.example.com', expectedPath: '/' },
    { raw: '//evil.example.com', expectedPath: '/' },
    { raw: '/login', expectedPath: '/' },
    { raw: '/register', expectedPath: '/' },
    { raw: '/login?foo=1', expectedPath: '/' },
    { raw: '/register?x=1', expectedPath: '/' },
    { raw: '/%2Fevil.example.com', expectedPath: '/' },
    { raw: '/%5Cevil.example.com', expectedPath: '/' },
    { raw: '\\evil.example.com', expectedPath: '/' },
    { raw: '/\\evil.example.com', expectedPath: '/' },
    { raw: '/%E0%A4', expectedPath: '/' },
    { raw: 'javascript:alert(1)', expectedPath: '/' },
  ];

  for (const item of cases) {
    clearCookies(s);
    const loginUrl = `/login?${new URLSearchParams({ next: item.raw }).toString()}`;
    open(s, loginUrl, "Boolean(document.querySelector('input[name=username]'))");
    submitAuthForm(s, { username: 'buyer', password: '123456' });
    waitFor(s, `next=${item.raw} 登录完成`, "location.pathname !== '/login'");
    const landed = new URL(getUrl(s));
    assert.equal(
      landed.origin,
      new URL(BASE_URL).origin,
      `next=${item.raw} 不得跳到外部 origin，实际 ${landed.href}`,
    );
    assert.equal(
      landed.pathname,
      item.expectedPath,
      `next=${item.raw} 应落到 ${item.expectedPath}，实际 ${landed.pathname}`,
    );
    clearCookies(s);
  }

  // 空 next 回 /
  clearCookies(s);
  open(s, '/login', "Boolean(document.querySelector('input[name=username]'))");
  submitAuthForm(s, { username: 'buyer', password: '123456' });
  waitFor(s, '空 next 回首页 /', "location.pathname === '/'");

  assert.deepEqual(runtimeErrors(s), [], 'next 切片不应有 JS 运行异常');
  console.log('切片 next 通过 ✔');
});

runSlice('admin-guard', () => {
  // 1. 管理员空 next 登录 -> 回 /，顶栏出现「后台管理」
  const admin = SESSIONS.admin;
  abRaw(admin, ['close'], { allowFail: true });
  ab(admin, ['set', 'viewport', '1280', '800']);
  ab(admin, ['errors', '--clear']);
  open(admin, '/login', "Boolean(document.querySelector('input[name=username]'))");
  clearCookies(admin);
  open(admin, '/login', "Boolean(document.querySelector('input[name=username]'))");
  submitAuthForm(admin, { username: 'admin', password: 'admin123' });
  waitFor(admin, 'admin 登录成功回首页', "location.pathname === '/' && document.querySelector('.buyer-top')?.innerText.includes('你好，admin')");
  assert.ok(topBarText(admin).includes('后台管理'), '管理员顶栏应显示「后台管理」');
  assert.equal(
    evalJs(admin, "document.querySelector('.buyer-top a[href=\"/admin\"]')?.textContent.trim()"),
    '后台管理',
    '顶栏应有指向 /admin 的「后台管理」链接',
  );

  // 2. admin 访问 /admin 与各子路径 -> 200 正式页，不显示 403，无买家 TopBar
  const expectedH1ByPath = {
    '/admin': '数据概览',
    '/admin/products': '商品管理',
    '/admin/categories': '分类管理',
    '/admin/orders': '订单管理',
  };
  for (const path of ['/admin', '/admin/products', '/admin/categories', '/admin/orders']) {
    open(admin, path, "Boolean(document.querySelector('h1'))");
    const info = evalJs(admin, `({
      h1: document.querySelector('h1')?.textContent || '',
      has403: Boolean(document.querySelector('[data-testid="status-card-403"]')),
      hasBuyerTop: Boolean(document.querySelector('.buyer-top')),
    })`);
    assert.ok(info.h1.includes(expectedH1ByPath[path]), `${path} 对 admin 应显示正式标题「${expectedH1ByPath[path]}」，实际：${info.h1}`);
    assert.equal(info.has403, false, `${path} 对 admin 不应渲染 403 卡`);
    assert.equal(info.hasBuyerTop, false, `${path} 后台页不应渲染买家 TopBar`);
    assertNoOverflow(admin, `后台 ${path} 1280×800`);
  }

  // 3. CUSTOMER 登录后顶栏无后台入口（含手机菜单）
  const buyer = SESSIONS.buyer;
  abRaw(buyer, ['close'], { allowFail: true });
  ab(buyer, ['set', 'viewport', '1280', '800']);
  ab(buyer, ['errors', '--clear']);
  open(buyer, '/login', "Boolean(document.querySelector('input[name=username]'))");
  clearCookies(buyer);
  open(buyer, '/login', "Boolean(document.querySelector('input[name=username]'))");
  submitAuthForm(buyer, { username: 'buyer', password: '123456' });
  waitFor(buyer, 'buyer 登录成功', "location.pathname === '/' && document.querySelector('.buyer-top')?.innerText.includes('你好，buyer')");
  assert.equal(evalJs(buyer, "Boolean(document.querySelector('a[href=\"/admin\"]'))"), false, 'buyer 页面任何位置都不应有 /admin 链接');

  // 4. CUSTOMER 直接访问任意 /admin 路径 -> 403 全幅卡，无侧边栏/敏感数据/演示切换按钮
  for (const path of ['/admin', '/admin/products', '/admin/products/new', '/admin/foo/bar']) {
    open(buyer, path, "Boolean(document.querySelector('[data-testid=\"status-card-403\"]'))");
    assert.equal(new URL(getUrl(buyer)).pathname, path, `CUSTOMER 访问 ${path} 应停留在原路径展示 403 卡`);
    const check = evalJs(buyer, `(() => {
      const card = document.querySelector('[data-testid="status-card-403"]');
      const links = Array.from(card.querySelectorAll('a'));
      const homeBtn = links.find(a => a.textContent.trim() === '返回商城首页');
      const svg = card.querySelector('svg');
      return {
        code: card.querySelector('.status-code')?.textContent.trim(),
        hasSvg: Boolean(svg && svg.getBoundingClientRect().width > 0),
        hasExactReason: document.body.innerText.includes('当前账号是普通买家，后台仅限管理员访问'),
        homeHref: homeBtn?.getAttribute('href'),
        homeVisible: Boolean(homeBtn && homeBtn.getBoundingClientRect().width > 0),
        bodyHasAdminEntry: document.body.innerText.includes('后台管理'),
        asideCount: document.querySelectorAll('aside, nav, .admin-sidebar').length,
        hasDemoSwitch: document.body.innerText.includes('切换账号') || document.body.innerText.includes('演示切换'),
        hasSensitiveData: Boolean(document.querySelector('[data-testid="admin-stats"], table')),
      };
    })()`);
    assert.equal(check.code, '403', `${path} 应显示大数字 403`);
    assert.equal(check.hasSvg, true, `${path} 应显示橙色锁头 SVG 插画`);
    assert.equal(check.hasExactReason, true, `${path} 应显示精确文案「当前账号是普通买家，后台仅限管理员访问」`);
    assert.equal(check.homeHref, '/', `${path} 「返回商城首页」按钮 href 应为 /`);
    assert.equal(check.homeVisible, true, `${path} 「返回商城首页」按钮应可见`);
    assert.equal(check.bodyHasAdminEntry, false, `${path} 页面不应出现「后台管理」入口/侧边栏文字`);
    assert.equal(check.asideCount, 0, `${path} 403 页不应渲染 aside/nav/侧边栏`);
    assert.equal(check.hasDemoSwitch, false, `${path} 不应包含演示切换账号按钮`);
    assert.equal(check.hasSensitiveData, false, `${path} 不应渲染任何后台数据表格或统计`);
  }

  // 5. 点击「返回商城首页」按钮回到 /
  clickSafe(buyer, '[data-testid="status-card-403"] a[href="/"]');
  waitFor(buyer, '点击返回商城首页回 /', "location.pathname === '/' && Boolean(document.querySelector('.buyer-top'))");

  assert.deepEqual(runtimeErrors(admin), [], 'admin-guard admin 会话不应有 JS 异常');
  assert.deepEqual(runtimeErrors(buyer), [], 'admin-guard buyer 会话不应有 JS 异常');
  console.log('切片 admin-guard 通过 ✔');
});

runSlice('register', () => {
  const s = 'ab-02-register';
  abRaw(s, ['close'], { allowFail: true });
  ab(s, ['set', 'viewport', '1280', '800']);
  ab(s, ['errors', '--clear']);
  open(s, '/register', "Boolean(document.querySelector('input[name=username]'))");
  clearCookies(s);
  open(s, '/register', "Boolean(document.querySelector('input[name=username]'))");

  // 两次密码不一致 -> 表单顶部红色警示卡
  submitAuthForm(s, { username: 'reguser1', password: '123456', confirmPassword: '123457' });
  waitFor(
    s,
    '密码不一致顶部警示卡',
    "Array.from(document.querySelectorAll('[data-testid=\"auth-warning\"]')).some(el => el.textContent.includes('两次输入的密码不一致'))",
  );
  assert.equal(new URL(getUrl(s)).pathname, '/register', '密码不一致停留在 /register');

  // 非法用户名 -> 字段红字（输入框红边 + 12px 红字）
  for (const badName of ['ab', 'has space', 'a'.repeat(21), 'user!', '']) {
    open(s, '/register', "Boolean(document.querySelector('input[name=username]'))");
    submitAuthForm(s, { username: badName, password: '123456', confirmPassword: '123456' });
    waitFor(
      s,
      `用户名 ${JSON.stringify(badName)} 显示字段红字且红边过渡完成`,
      "Boolean(document.querySelector('[data-testid=\"field-error-username\"]')) && getComputedStyle(document.querySelector('input[name=\"username\"]')).borderTopColor === 'rgb(239, 68, 68)'",
    );
    const info = evalJs(s, `(() => {
      const err = document.querySelector('[data-testid="field-error-username"]');
      const input = document.querySelector('input[name="username"]');
      const r = err.getBoundingClientRect();
      return {
        text: err.textContent.trim(),
        fontSize: parseFloat(getComputedStyle(err).fontSize),
        color: getComputedStyle(err).color,
        visible: r.width > 0 && r.height > 0,
        belowInput: err.getBoundingClientRect().top >= input.getBoundingClientRect().bottom - 1,
        borderColor: getComputedStyle(input).borderTopColor,
      };
    })()`);
    assert.ok(info.text.length > 0 && info.visible, '用户名字段错误文案应可见');
    assert.equal(info.fontSize, 12, '字段错误字号应为 12px');
    assert.equal(info.color, 'rgb(220, 38, 38)', '字段错误颜色应为 #dc2626');
    assert.equal(info.belowInput, true, '字段错误应显示在输入框正下方');
    assert.equal(info.borderColor, 'rgb(239, 68, 68)', '校验失败输入框边框应为 #ef4444');
    assert.equal(new URL(getUrl(s)).pathname, '/register', '用户名校验失败停留在 /register');
  }

  // 密码过短 -> 密码字段红字
  open(s, '/register', "Boolean(document.querySelector('input[name=username]'))");
  submitAuthForm(s, { username: 'reguser2', password: '12345', confirmPassword: '12345' });
  waitFor(s, '密码过短显示字段红字', "Boolean(document.querySelector('[data-testid=\"field-error-password\"]'))");
  assert.ok(
    String(evalJs(s, "document.querySelector('[data-testid=\"field-error-password\"]').textContent")).includes('6'),
    '密码错误提示应包含最少 6 位说明',
  );
  assert.equal(new URL(getUrl(s)).pathname, '/register');

  // 重名 -> 顶部红色警示卡「该用户名已被注册」
  open(s, '/register', "Boolean(document.querySelector('input[name=username]'))");
  submitAuthForm(s, { username: 'buyer', password: '123456', confirmPassword: '123456' });
  waitFor(
    s,
    '重名显示顶部警示卡',
    "Array.from(document.querySelectorAll('[data-testid=\"auth-warning\"]')).some(el => el.textContent.includes('该用户名已被注册'))",
  );
  assert.equal(new URL(getUrl(s)).pathname, '/register', '重名注册停留在 /register');

  // 成功注册（含首尾空格 trim、注入 role=ADMIN 仍强制 CUSTOMER）-> 自动登录回 /
  const runSuffix = Date.now().toString(36);
  const freshName = 't02r' + runSuffix;
  open(s, '/register', "Boolean(document.querySelector('input[name=username]'))");
  evalJs(s, `(() => {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = 'role';
    input.value = 'ADMIN';
    document.querySelector('form.auth-form').appendChild(input);
    return true;
  })()`);
  submitAuthForm(s, { username: `  ${freshName}  `, password: '123456', confirmPassword: '123456' });
  waitFor(s, '注册成功自动登录回首页', `location.pathname === '/' && document.querySelector('.buyer-top')?.innerText.includes('你好，${freshName}')`);
  const topText = topBarText(s);
  assert.ok(topText.includes(`你好，${freshName}`), `顶栏应显示 trim 后的用户名 ${freshName}，实际：${topText}`);
  assert.ok(!topText.includes('后台管理'), '注入 role=ADMIN 的注册用户顶栏也不得有后台入口');

  const dbUser = dbQuery(`return await prisma.user.findUnique({ where: { username: '${freshName}' }, include: { sessions: true } });`);
  assert.ok(dbUser, 'DB 中应存在新注册用户');
  assert.equal(dbUser.username, freshName, '落库用户名应已 trim');
  assert.equal(dbUser.role, 'CUSTOMER', '后端必须硬编码 role=CUSTOMER，忽略表单 role 注入');
  assert.ok(dbUser.passwordHash.includes(':') && !dbUser.passwordHash.includes('123456'), '密码应以 salt:hash 哈希形式存储');
  assert.ok(dbUser.sessions.length >= 1, '注册成功应创建 Session 行实现自动登录');

  // 边界长度：3 字用户名 + 6 位密码；20 字用户名（每次运行唯一后缀，可重复执行）
  const b3 = ('t' + runSuffix.slice(-2)).slice(0, 3);
  const b20 = ('t' + runSuffix).padEnd(20, '7').slice(0, 20);
  for (const uname of [b3, b20]) {
    clearCookies(s);
    open(s, '/register', "Boolean(document.querySelector('input[name=username]'))");
    submitAuthForm(s, { username: uname, password: '123456', confirmPassword: '123456' });
    waitFor(s, `边界用户名 ${uname} 注册成功回首页`, `location.pathname === '/' && document.querySelector('.buyer-top')?.innerText.includes('${uname}')`);
  }

  // 已登录访问 /register 或 /login -> 回 /
  open(s, '/register', "location.pathname === '/'");
  open(s, '/login', "location.pathname === '/'");

  assert.deepEqual(runtimeErrors(s), [], 'register 切片不应有 JS 异常');
  console.log('切片 register 通过 ✔');
});

function getSessionCookie(session) {
  const parsed = JSON.parse(ab(session, ['--json', 'cookies', 'get']));
  const list = parsed.data?.cookies || [];
  return list.find((c) => c.name === 'mini_mall_session') || null;
}

function loginAsBuyer(session) {
  abRaw(session, ['close'], { allowFail: true });
  ab(session, ['set', 'viewport', '1280', '800']);
  ab(session, ['errors', '--clear']);
  open(session, '/login', "Boolean(document.querySelector('input[name=username]'))");
  clearCookies(session);
  open(session, '/login', "Boolean(document.querySelector('input[name=username]'))");
  submitAuthForm(session, { username: 'buyer', password: '123456' });
  waitFor(session, `${session} buyer 登录成功`, "location.pathname === '/' && document.querySelector('.buyer-top')?.innerText.includes('你好，buyer')");
}

runSlice('session', () => {
  const a = SESSIONS.multiA;
  const b = SESSIONS.multiB;

  // 1. 多会话同时登录互不影响，生成不同 token 与独立 Session 行
  loginAsBuyer(a);
  loginAsBuyer(b);
  const cookieA = getSessionCookie(a);
  const cookieB = getSessionCookie(b);
  assert.ok(cookieA && cookieB, '两端登录后均应有 mini_mall_session Cookie');
  assert.notEqual(cookieA.value, cookieB.value, '每次登录应生成全新独立 token');
  assert.match(cookieA.value, /^[0-9a-f]{64}$/, 'token 应为 32 字节随机 hex（64 位十六进制）');

  // 2. Cookie 属性与 DB expiresAt 一致性（+7 天）
  assert.equal(cookieB.httpOnly, true, 'Cookie httpOnly 必须为 true');
  assert.equal(String(cookieB.sameSite).toLowerCase(), 'lax', 'Cookie sameSite 必须为 Lax');
  assert.equal(cookieB.path, '/', 'Cookie path 必须为 /');
  assert.equal(cookieB.secure, false, '本地 HTTP 下 Cookie secure 必须为 false');
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  const cookieExpiresMs = cookieB.expires * 1000;
  assert.ok(
    Math.abs(cookieExpiresMs - (Date.now() + sevenDaysMs)) < 60_000,
    `Cookie expires 应在当前时间 +7 天左右，实际 ${new Date(cookieExpiresMs).toISOString()}`,
  );
  const dbSessionB = dbQuery(`return await prisma.session.findUnique({ where: { token: '${cookieB.value}' } });`);
  assert.ok(dbSessionB, 'DB 中应存在 token 对应的 Session 行');
  assert.ok(
    Math.abs(cookieExpiresMs - new Date(dbSessionB.expiresAt).getTime()) <= 2000,
    `Cookie expires 与 DB expiresAt 必须一致（误差<=2s），差值 ${Math.abs(cookieExpiresMs - new Date(dbSessionB.expiresAt).getTime())}ms`,
  );

  // 3. A 退出只删 A 的 Session 行并清 A 的 Cookie，B 不受影响
  clickSafe(a, '[data-testid="logout-button"]');
  waitFor(a, 'A 退出后回首页且恢复游客顶栏', "location.pathname === '/' && document.querySelector('.buyer-top')?.innerText.includes('登录')");
  assert.equal(getSessionCookie(a), null, 'A 退出后 Cookie 应被删除');
  const dbSessionAAfter = dbQuery(`return await prisma.session.findUnique({ where: { token: '${cookieA.value}' } });`);
  assert.equal(dbSessionAAfter, null, 'A 退出后 A 的 Session 行应从 DB 删除');

  ab(b, ['reload']);
  waitFor(b, 'B 刷新后仍保持 buyer 登录态', "document.querySelector('.buyer-top')?.innerText.includes('你好，buyer')");
  const dbSessionBStill = dbQuery(`return await prisma.session.findUnique({ where: { token: '${cookieB.value}' } });`);
  assert.ok(dbSessionBStill, 'A 退出不得删除 B 的 Session 行');

  // 4. 持久化与受保护页正常访问
  open(b, '/cart', "Boolean(document.querySelector('h1') && document.querySelector('h1').textContent.includes('购物车'))");
  open(b, '/orders', "document.querySelector('h1')?.textContent.includes('我的订单')");

  // 5. 过期 Session 自动删行并视为未登录
  const exp = 'ab-02-expiry';
  loginAsBuyer(exp);
  const cookieExp = getSessionCookie(exp);
  assert.ok(cookieExp, '过期测试会话应有登录 Cookie');
  dbQuery(`await prisma.session.updateMany({ where: { token: '${cookieExp.value}' }, data: { expiresAt: new Date(Date.now() - 10000) } }); return true;`);
  open(exp, '/cart');
  waitFor(exp, '过期会话访问 /cart 被重定向到登录页', "location.pathname === '/login' && new URL(location.href).searchParams.get('next') === '/cart'");
  const dbSessionExpAfter = dbQuery(`return await prisma.session.findUnique({ where: { token: '${cookieExp.value}' } });`);
  assert.equal(dbSessionExpAfter, null, '过期 Session 行应已被后端顺手删除');

  assert.deepEqual(runtimeErrors(a), [], 'session A 会话不应有 JS 异常');
  assert.deepEqual(runtimeErrors(b), [], 'session B 会话不应有 JS 异常');
  assert.deepEqual(runtimeErrors(exp), [], 'session exp 会话不应有 JS 异常');
  console.log('切片 session 通过 ✔');
});

runSlice('mobile', () => {
  const s = SESSIONS.mobile;
  abRaw(s, ['close'], { allowFail: true });
  ab(s, ['set', 'viewport', '375', '812']);
  ab(s, ['errors', '--clear']);

  // 1. 未登录 375×812 首页与详情页 Bottom Sheet
  open(s, '/', "document.querySelectorAll('[data-testid=\"product-card\"]').length === 12");
  assert.equal(evalJs(s, "getComputedStyle(document.querySelector('.desktop-nav')).display"), 'none', '375px 隐藏桌面导航');
  assert.notEqual(evalJs(s, "getComputedStyle(document.querySelector('[data-testid=\"mobile-menu-button\"]')).display"), 'none', '375px 显示菜单圆钮');
  clickSafe(s, '[data-testid="mobile-menu-button"]');
  waitFor(s, '打开游客 Bottom Sheet', "Boolean(document.querySelector('[role=\"dialog\"]'))");
  let sheet = String(evalJs(s, "document.querySelector('[role=\"dialog\"]').innerText"));
  assert.ok(sheet.includes('登录') && sheet.includes('注册'), `游客手机菜单应有登录/注册，实际：${sheet}`);
  assert.ok(!sheet.includes('你好，') && !sheet.includes('后台管理'), '游客手机菜单不得有用户问候或后台管理');
  assert.equal(
    evalJs(s, "getComputedStyle(document.querySelector('.m-grid-2')).gridTemplateColumns.split(' ').filter(Boolean).length"),
    2,
    'Bottom Sheet 磁贴应为 2 列',
  );
  ab(s, ['press', 'Escape']);
  waitFor(s, 'Esc 关闭 Bottom Sheet', "!document.querySelector('[role=\"dialog\"]')");
  assertNoOverflow(s, '游客首页 375×812');

  open(s, '/products/1', "document.querySelector('h1') && document.querySelector('h1').textContent.includes('无线蓝牙耳机')");
  clickSafe(s, '[data-testid="mobile-menu-button"]');
  waitFor(s, '详情页打开游客菜单', "Boolean(document.querySelector('[role=\"dialog\"]'))");
  sheet = String(evalJs(s, "document.querySelector('[role=\"dialog\"]').innerText"));
  assert.ok(sheet.includes('登录') && sheet.includes('注册'), '详情页游客菜单同步显示登录/注册');
  ab(s, ['press', 'Escape']);
  assertNoOverflow(s, '游客详情页 375×812');

  // 2. 手机端 buyer 登录后菜单同步显示用户名与退出，无后台管理
  open(s, '/login', "Boolean(document.querySelector('input[name=username]'))");
  clearCookies(s);
  open(s, '/login', "Boolean(document.querySelector('input[name=username]'))");
  submitAuthForm(s, { username: 'buyer', password: '123456' });
  waitFor(s, '手机端 buyer 登录成功', "location.pathname === '/' && Boolean(document.querySelector('.buyer-top'))");
  for (const path of ['/', '/products/1']) {
    open(s, path, path === '/' ? "document.querySelectorAll('[data-testid=\"product-card\"]').length === 12" : "Boolean(document.querySelector('h1'))");
    clickSafe(s, '[data-testid="mobile-menu-button"]');
    waitFor(s, `打开登录态菜单 ${path}`, "Boolean(document.querySelector('[role=\"dialog\"]'))");
    sheet = String(evalJs(s, "document.querySelector('[role=\"dialog\"]').innerText"));
    assert.ok(sheet.includes('你好，buyer') && sheet.includes('退出'), `${path} 登录后菜单应有「你好，buyer」和「退出」，实际：${sheet}`);
    assert.ok(!sheet.includes('后台管理'), 'buyer 手机菜单不得有后台管理');
    assert.equal(
      evalJs(s, "Array.from(document.querySelectorAll('[role=\"dialog\"] a')).some(a => a.textContent.trim() === '登录' || a.textContent.trim() === '注册')"),
      false,
      '登录后手机菜单不应再有登录/注册链接',
    );
    ab(s, ['press', 'Escape']);
    waitFor(s, '关闭菜单', "!document.querySelector('[role=\"dialog\"]')");
    assertNoOverflow(s, `buyer ${path} 375×812`);
  }

  // 3. admin 手机菜单显示「后台管理」
  clearCookies(s);
  open(s, '/login', "Boolean(document.querySelector('input[name=username]'))");
  submitAuthForm(s, { username: 'admin', password: 'admin123' });
  waitFor(s, 'admin 登录成功', "location.pathname === '/' && Boolean(document.querySelector('.buyer-top'))");
  clickSafe(s, '[data-testid="mobile-menu-button"]');
  waitFor(s, 'admin 手机菜单打开', "Boolean(document.querySelector('[role=\"dialog\"] a[href=\"/admin\"]'))");
  assert.equal(String(evalJs(s, "document.querySelector('[role=\"dialog\"] a[href=\"/admin\"]').textContent.trim()")), '后台管理');
  ab(s, ['press', 'Escape']);
  assertNoOverflow(s, 'admin 首页 375×812');

  // 4. /login 与 /register 在 1280×800 与 375×812 下无横向溢出、字段按钮可见
  clearCookies(s);
  for (const [w, h] of [[1280, 800], [375, 812]]) {
    ab(s, ['set', 'viewport', String(w), String(h)]);
    for (const path of ['/login', '/register']) {
      open(s, path, "Boolean(document.querySelector('input[name=username]'))");
      assert.equal(evalJs(s, "Boolean(document.querySelector('.buyer-top'))"), false, `${path} 使用独立居中卡片布局，不渲染买家顶栏`);
      const formVisible = evalJs(s, `(() => {
        const btn = document.querySelector('[data-testid="auth-submit"]');
        const inputs = Array.from(document.querySelectorAll('form.auth-form input:not([type=hidden])'));
        return Boolean(btn) && inputs.every(i => {
          const r = i.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= window.innerWidth;
        }) && btn.getBoundingClientRect().right <= window.innerWidth;
      })()`);
      assert.equal(formVisible, true, `${path} 在 ${w}×${h} 下输入框与提交按钮应完整可见`);
      assertNoOverflow(s, `${path} ${w}×${h}`);
    }
  }

  assert.deepEqual(runtimeErrors(s), [], 'mobile 会话不应有 JS 运行异常');
  console.log('切片 mobile 通过 ✔');
});

async function main() {
  const order = [
    'redirect-guards',
    'login',
    'next',
    'admin-guard',
    'register',
    'session',
    'mobile',
  ];
  const passedSlices = [];
  try {
    for (const name of order) {
      if (SLICE !== 'all' && SLICE !== name) continue;
      const fn = slices.get(name);
      if (!fn) continue;
      console.log(`\n=== 接缝二切片：${name} ===`);
      await fn();
      passedSlices.push(name);
    }
    console.log(`\n汇总：${passedSlices.length} 个切片全部通过，累计 ${assertionCount} 条断言全部通过 ✔`);
  } finally {
    for (const s of usedSessions) {
      if (s.startsWith('ab-02-')) {
        spawnSync(BIN, ['--session', s, 'close'], { encoding: 'utf8' });
      }
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
