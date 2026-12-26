// Ticket 07 接缝二验收脚本：agent-browser 驱动端口 3107 真实开发服务器（4 批量接口 + 三态 UI + 375/1280 适配 + 权限）。
// 用法：AGENT_BROWSER_NAMESPACE=t07 node scripts/verify-ticket-07.mjs [--slice=all|selection|partial|all-skipped|all-success|products|http|responsive] [--url=http://localhost:3107]
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import os from 'node:os';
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
process.env.AGENT_BROWSER_NAMESPACE = process.env.AGENT_BROWSER_NAMESPACE || 't07';
if (existsSync(path.join(rootDir, '.env'))) {
  process.loadEnvFile(path.join(rootDir, '.env'));
}

const readme = readFileSync(path.join(rootDir, 'README.md'), 'utf8');
function passwordFor(username) {
  const row = readme.split(/\r?\n/).find((line) => line.includes(`| \`${username}\` |`));
  const m = row?.match(/\| `[^`]+` \| `([^`]+)` \|/);
  if (!m) throw new Error(`README 中未找到账号 ${username} 的密码`);
  return m[1];
}

const args = process.argv.slice(2);
const sliceArg = args.find((a) => a.startsWith('--slice='));
const urlArg = args.find((a) => a.startsWith('--url='));
const SLICE = sliceArg ? sliceArg.split('=')[1] : 'all';
const BASE_URL = urlArg ? urlArg.split('=')[1] : 'http://localhost:3107';
const BIN = process.platform === 'win32' ? 'agent-browser.exe' : 'agent-browser';
const SHOT_DIR = path.join(os.tmpdir(), 'mini-mall-t07-screenshots');

const SESSIONS = {
  admin: 'ab-07-admin',
  buyer: 'ab-07-buyer',
  guest: 'ab-07-guest',
};
const usedSessions = new Set();

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function abRaw(session, commandArgs, options = {}) {
  if (!session.startsWith('ab-07-')) {
    throw new Error(`安全限制：verify-07 禁止操作非 ab-07-* 会话 ${session}`);
  }
  usedSessions.add(session);
  const result = spawnSync(BIN, ['--session', session, ...commandArgs], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    timeout: options.timeout ?? 30000,
    env: process.env,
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
      evalJs(session, `(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) throw new Error('not found: ' + ${JSON.stringify(selector)});
        const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(String(value))});
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      })()`);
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
  while (Date.now() - start < 12000) {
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

// 点击批量栏「全选当前列表」并等待勾选生效（兼容页面刚导航完 React 尚未完成 hydration 的极短窗口）
function clickSelectAllBar(session, rowSelector) {
  const sel = rowSelector || 'table.admin-table tbody tr';
  const start = Date.now();
  while (Date.now() - start < 12000) {
    try {
      clickSafe(session, '[data-testid="select-all-bar"]');
      waitFor(
        session,
        '批量栏全选勾选生效',
        `document.querySelectorAll('${sel} [data-testid="row-checkbox"]:checked').length > 0`,
        1500,
      );
      return;
    } catch {
      sleep(200);
    }
  }
  throw new Error('点击批量栏「全选当前列表」后勾选未生效');
}

function waitFor(session, description, script, timeoutMs = 18000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      if (evalJs(session, script)) return;
    } catch {
      // 导航/刷新期间上下文短暂不可用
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
    // 忽略
  }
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

function screenshot(session, filename) {
  mkdirSync(SHOT_DIR, { recursive: true });
  const fullPath = path.join(SHOT_DIR, filename);
  ab(session, ['screenshot', fullPath]);
  assert.ok(existsSync(fullPath), `截图已生成：${fullPath}`);
  console.log(`  [截图] ${fullPath}`);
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
      maxBuffer: 16 * 1024 * 1024,
    },
  );
  if (res.status !== 0) {
    throw new Error(`DB 辅助操作失败: ${res.stderr}`);
  }
  return JSON.parse(res.stdout.trim() || 'null');
}

function browserFetch(session, endpoint, body, rawBody) {
  const hasBody = rawBody !== undefined || body !== undefined;
  const bodyExpr = rawBody !== undefined
    ? JSON.stringify(rawBody)
    : body !== undefined
      ? `JSON.stringify(${JSON.stringify(body)})`
      : 'undefined';
  const script = `(async () => {
    const res = await fetch(${JSON.stringify(endpoint)}, {
      method: 'POST',
      headers: ${hasBody ? "{'Content-Type': 'application/json'}" : '{}'},
      ${hasBody ? `body: ${bodyExpr},` : ''}
    });
    let json = null;
    try { json = await res.json(); } catch {}
    return { status: res.status, json };
  })()`;
  return evalJs(session, script);
}

function loginFresh(session, username, expectName) {
  abRaw(session, ['close'], { allowFail: true });
  ab(session, ['set', 'viewport', '1280', '800']);
  ab(session, ['errors', '--clear']);
  open(session, '/login', "Boolean(document.querySelector('input[name=username]'))");
  clearCookies(session);
  open(session, '/login', "Boolean(document.querySelector('input[name=username]'))");
  fill(session, 'input[name="username"]', username);
  fill(session, 'input[name="password"]', passwordFor(username));
  clickSafe(session, '[data-testid="auth-submit"]');
  waitFor(session, `${username} 登录回首页`, `location.pathname === '/' && document.body.innerText.includes('你好，${expectName}')`);
}

const ORDER_ENDPOINTS = [
  '/api/admin/orders/batch-ship',
  '/api/admin/orders/batch-complete',
  '/api/admin/products/batch-on-shelf',
  '/api/admin/products/batch-off-shelf',
];

// 清空现有订单并按给定状态序列精确创建测试订单（保证角标计数等断言完全确定）
function seedExactOrders(statuses) {
  return dbQuery(`
    const buyer = await prisma.user.findUnique({ where: { username: 'buyer' } });
    const prod = await prisma.product.findFirst({ orderBy: { id: 'asc' } });
    await prisma.orderItem.deleteMany();
    await prisma.order.deleteMany();
    const created = [];
    for (const status of ${JSON.stringify(statuses)}) {
      const now = new Date(Date.now() - 60000);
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
          completedAt: status === 'COMPLETED' ? now : null,
          cancelledAt: status === 'CANCELLED' ? now : null,
          items: { create: [{ productId: prod.id, productName: prod.name, priceCents: prod.priceCents, quantity: 1 }] },
        },
      });
      created.push({ id: row.id, status: row.status });
    }
    return created;
  `);
}

function findProductIdByName(name) {
  const p = dbQuery(`return await prisma.product.findFirst({ where: { name: ${JSON.stringify(name)} } });`);
  assert.ok(p, `种子商品存在：${name}`);
  return p.id;
}

function captureDbState() {
  return dbQuery(`
    const orders = await prisma.order.findMany({ select: { id: true, status: true, shippedAt: true, completedAt: true }, orderBy: { id: 'asc' } });
    const products = await prisma.product.findMany({ select: { id: true, isActive: true, priceCents: true, stock: true }, orderBy: { id: 'asc' } });
    return { orders, products };
  `);
}

function restoreSeedProductShelf() {
  dbQuery(`
    await prisma.product.updateMany({ where: { name: '极简帆布袋' }, data: { isActive: false } });
    await prisma.product.updateMany({ where: { name: { not: '极简帆布袋' } }, data: { isActive: true } });
    return true;
  `);
}

function checkDisabledBatchButtons(s, label) {
  const info = evalJs(s, `(() => {
    const btns = Array.from(document.querySelectorAll('[data-testid="batch-action-bar"] .batch-action-btn'));
    return btns.map(b => ({ text: b.textContent.trim(), disabled: b.disabled, opacity: getComputedStyle(b).opacity }));
  })()`);
  assert.equal(info.length, 2, `${label} 批量栏有两个动作按钮`);
  for (const b of info) {
    assert.equal(b.disabled, true, `${label} 未勾选时按钮「${b.text}」disabled`);
    assert.equal(b.opacity, '0.45', `${label} 未勾选时按钮「${b.text}」透明度 0.45（实际 ${b.opacity}）`);
  }
}

// 1. 初始禁用、表头三态半选、清空、全选当前筛选结果、勾选框颜色尺寸与选中行底色
function sliceSelection() {
  const admin = SESSIONS.admin;
  loginFresh(admin, 'admin', 'admin');

  const prepared = seedExactOrders([
    'PENDING_PAYMENT',
    'PAID',
    'PAID',
    'SHIPPED',
    'COMPLETED',
    'CANCELLED',
  ]);
  const allCount = prepared.length;
  const paidOrders = prepared.filter((o) => o.status === 'PAID');

  open(admin, '/admin/orders', "document.querySelectorAll('tr[data-testid=\"admin-order-row\"]').length === " + allCount);
  checkDisabledBatchButtons(admin, '订单页初始 0 勾选');
  assert.equal(
    evalJs(admin, "document.querySelector('[data-testid=\"batch-selected-count\"]').textContent.trim()"),
    '已选 0 笔',
  );
  assert.equal(evalJs(admin, "document.querySelector('[data-testid=\"select-all-header\"]').checked"), false);

  // 点第一个行勾选框 -> 半选态 indeterminate = true，清空选择恢复
  clickSafe(admin, `tr[data-order-id="${prepared[0].id}"] [data-testid="row-checkbox"]`);
  assert.equal(
    evalJs(admin, "document.querySelector('[data-testid=\"select-all-header\"]').indeterminate"),
    true,
    '部分勾选时表头全选框 indeterminate === true',
  );
  assert.equal(
    evalJs(admin, "document.querySelector('[data-testid=\"select-all-bar\"]').indeterminate"),
    true,
    '批量栏全选框同步 indeterminate',
  );
  assert.equal(
    evalJs(admin, "document.querySelector('[data-testid=\"batch-selected-count\"]').textContent.trim()"),
    '已选 1 笔',
  );
  clickSafe(admin, '[data-testid="batch-clear-btn"]');
  assert.equal(
    evalJs(admin, "document.querySelector('[data-testid=\"batch-selected-count\"]').textContent.trim()"),
    '已选 0 笔',
  );
  checkDisabledBatchButtons(admin, '清空选择后');

  // 批量栏「全选当前列表」全选所有可见行，检查选中行底色、勾选框尺寸与 accent-color
  clickSelectAllBar(admin);
  const selInfo = evalJs(admin, `(() => {
    const cbs = Array.from(document.querySelectorAll('tr[data-testid="admin-order-row"] [data-testid="row-checkbox"]'));
    const tr = document.querySelector('tr[data-testid="admin-order-row"]');
    const cb = cbs[0];
    const r = cb.getBoundingClientRect();
    return {
      total: cbs.length,
      checked: cbs.filter(c => c.checked).length,
      countText: document.querySelector('[data-testid="batch-selected-count"]').textContent.trim(),
      trBg: getComputedStyle(tr).backgroundColor,
      tdBg: getComputedStyle(tr.querySelector('td')).backgroundColor,
      accent: getComputedStyle(cb).accentColor,
      w: r.width,
      h: r.height,
      headerIndeterminate: document.querySelector('[data-testid="select-all-header"]').indeterminate,
      headerChecked: document.querySelector('[data-testid="select-all-header"]').checked,
      barTop: document.querySelector('[data-testid="batch-action-bar"]').getBoundingClientRect().top,
      tabsBottom: document.querySelector('[data-testid="order-status-tabs"]').getBoundingClientRect().bottom,
      tableTop: document.querySelector('[data-testid="admin-orders-table"]').getBoundingClientRect().top,
    };
  })()`);
  assert.equal(selInfo.checked, allCount, '全选后所有可见行勾选框选中');
  assert.equal(selInfo.total, allCount);
  assert.equal(selInfo.countText, `已选 ${allCount} 笔`);
  assert.equal(selInfo.trBg, 'rgb(255, 251, 235)', '选中行 tr 底色 #fffbeb');
  assert.equal(selInfo.tdBg, 'rgb(255, 251, 235)', '选中行 td 底色 #fffbeb');
  assert.ok(selInfo.accent === 'rgb(234, 88, 12)' || selInfo.accent === '#ea580c', `勾选框 accent-color #ea580c（实际 ${selInfo.accent}）`);
  assert.ok(Math.abs(selInfo.w - 18) < 0.6 && Math.abs(selInfo.h - 18) < 0.6, `勾选框尺寸 18×18（实际 ${selInfo.w}×${selInfo.h}）`);
  assert.equal(selInfo.headerIndeterminate, false);
  assert.equal(selInfo.headerChecked, true);
  assert.ok(selInfo.barTop >= selInfo.tabsBottom - 1 && selInfo.barTop < selInfo.tableTop, '批量栏位于状态筛选标签之下、列表之上');

  // 批量栏样式：白底圆角 20px、浅杏边 #fde6c4
  const barStyle = evalJs(admin, `(() => {
    const cs = getComputedStyle(document.querySelector('[data-testid="batch-action-bar"]'));
    return { bg: cs.backgroundColor, radius: cs.borderTopLeftRadius, borderColor: cs.borderTopColor };
  })()`);
  assert.equal(barStyle.bg, 'rgb(255, 255, 255)');
  assert.equal(barStyle.radius, '20px');
  assert.equal(barStyle.borderColor, 'rgb(253, 230, 196)');

  // 点击表头全选取消全选
  clickSafe(admin, '[data-testid="select-all-header"]');
  assert.equal(
    evalJs(admin, "Array.from(document.querySelectorAll('tr[data-testid=\"admin-order-row\"] [data-testid=\"row-checkbox\"]')).filter(c => c.checked).length"),
    0,
    '表头全选再点一次取消全选',
  );

  // 筛选作用域：?status=PAID 下全选只选中 PAID 行
  const paidView = openPaidFilterAndCount(admin, paidOrders.length);
  clickSelectAllBar(admin);
  const scoped = evalJs(admin, `(() => {
    const rows = Array.from(document.querySelectorAll('tr[data-testid="admin-order-row"]'));
    return {
      visible: rows.length,
      allVisiblePaid: rows.every(r => r.querySelector('[data-testid="admin-order-status"]').getAttribute('data-status') === 'PAID'),
      checkedRows: rows.filter(r => r.querySelector('[data-testid="row-checkbox"]').checked).length,
      countText: document.querySelector('[data-testid="batch-selected-count"]').textContent.trim(),
    };
  })()`);
  assert.equal(paidView, paidOrders.length);
  assert.equal(scoped.visible, paidOrders.length, '?status=PAID 只渲染已支付订单');
  assert.equal(scoped.allVisiblePaid, true);
  assert.equal(scoped.checkedRows, paidOrders.length, '筛选视图全选只勾选当前筛选结果');
  assert.equal(scoped.countText, `已选 ${paidOrders.length} 笔`);

  // 商品页基础全选与已选 X 件
  const prodCount = dbQuery('return await prisma.product.count();');
  open(admin, '/admin/products', `document.querySelectorAll('tr[data-testid="admin-product-row"]').length === ${prodCount}`);
  checkDisabledBatchButtons(admin, '商品页初始 0 勾选');
  assert.equal(evalJs(admin, "document.querySelector('[data-testid=\"batch-selected-count\"]').textContent.trim()"), '已选 0 件');
  clickSafe(admin, '[data-testid="select-all-header"]');
  assert.equal(
    evalJs(admin, "document.querySelector('[data-testid=\"batch-selected-count\"]').textContent.trim()"),
    `已选 ${prodCount} 件`,
  );
  assert.deepEqual(runtimeErrors(admin), [], 'selection 切片无 JS 运行报错');
  console.log('切片 selection 通过 ✔');
}

function openPaidFilterAndCount(admin, expectedPaid) {
  open(admin, '/admin/orders?status=PAID', `document.querySelectorAll('tr[data-testid="admin-order-row"]').length === ${expectedPaid}`);
  return expectedPaid;
}

// 2. 部分成功 UI：眉标/标题/滚动明细/知道了/Esc/遮罩关闭、行已变已发货、角标减少、清空勾选
function slicePartial() {
  const admin = SESSIONS.admin;
  loginFresh(admin, 'admin', 'admin');

  const prepared = seedExactOrders([
    'PAID',
    'PENDING_PAYMENT',
    'PAID',
    'PENDING_PAYMENT',
    'PAID',
  ]);
  const paids = prepared.filter((o) => o.status === 'PAID');
  const pendings = prepared.filter((o) => o.status === 'PENDING_PAYMENT');
  const pickedPaid = [paids[0], paids[1]];
  const allPaidRemainingAfter = 1;

  open(admin, '/admin/orders', `document.querySelectorAll('tr[data-testid="admin-order-row"]').length === ${prepared.length}`);
  assert.equal(
    evalJs(admin, "document.querySelector('[data-testid=\"sidebar-pending-badge\"]').textContent.trim()"),
    '3',
    '初始侧边栏待发货角标为 PAID 数 3',
  );

  const selectedIds = [...pickedPaid.map((o) => o.id), ...pendings.map((o) => o.id)];
  for (const id of selectedIds) {
    clickSafe(admin, `tr[data-order-id="${id}"] [data-testid="row-checkbox"]`);
  }
  assert.equal(
    evalJs(admin, "document.querySelector('[data-testid=\"batch-selected-count\"]').textContent.trim()"),
    `已选 ${selectedIds.length} 笔`,
  );

  clickSafe(admin, '[data-testid="batch-ship-btn"]');
  waitFor(admin, '部分成功弹窗出现', "Boolean(document.querySelector('[data-testid=\"batch-result-modal\"]'))");
  // 能在弹窗打开时运行 eval，直接证明它不是原生 confirm/alert 阻塞弹窗
  assert.equal(evalJs(admin, '1 + 1'), 2, 'DOM 弹窗打开时页面 JS 主线程可执行（非原生 confirm）');
  screenshot(admin, 't07-partial-modal-1280.png');

  assert.equal(
    evalJs(admin, "document.querySelector('[data-testid=\"batch-modal-eyebrow\"]').textContent.trim()"),
    '部分成功明细',
    '眉标精确为「部分成功明细」',
  );
  const title = evalJs(admin, "document.querySelector('[data-testid=\"batch-modal-title\"]').textContent.trim()");
  assert.ok(title.includes('成功 2') && title.includes('跳过 2'), `标题写明成功 2 跳过 2（实际：${title}）`);

  const listInfo = evalJs(admin, `(() => {
    const list = document.querySelector('[data-testid="batch-modal-list"]');
    const items = Array.from(list.querySelectorAll('[data-testid="batch-modal-item"]'));
    const cs = getComputedStyle(list);
    return {
      count: items.length,
      overflowY: cs.overflowY,
      maxHeight: cs.maxHeight,
      texts: items.map(i => i.textContent),
      okBtnText: document.querySelector('[data-testid="batch-modal-ok"]').textContent.trim(),
      role: document.querySelector('[data-testid="batch-result-modal"]').getAttribute('role'),
    };
  })()`);
  assert.equal(listInfo.count, 2, '弹窗逐项列出 2 个跳过项');
  assert.ok(listInfo.overflowY === 'auto' || listInfo.overflowY === 'scroll', `明细列表可滚动 overflowY=${listInfo.overflowY}`);
  for (const p of pendings) {
    const hit = listInfo.texts.find((t) => t.includes(`#${p.id}`));
    assert.ok(hit, `明细包含订单编号 #${p.id}`);
    assert.ok(hit.includes('待支付') && hit.includes('已支付'), `原因含当前状态与所需状态：${hit}`);
  }
  assert.equal(listInfo.okBtnText, '知道了');
  assert.equal(listInfo.role, 'dialog');

  // 选择已清空；关闭弹窗后成功项已变紫色「已发货」，跳过项仍为「待支付」
  clickSafe(admin, '[data-testid="batch-modal-ok"]');
  waitFor(admin, '弹窗已关闭', "!document.querySelector('[data-testid=\"batch-result-modal\"]')");
  waitFor(
    admin,
    '成功项行状态刷新为已发货且选中清空',
    `(() => {
      const okIds = ${JSON.stringify(pickedPaid.map((o) => o.id))};
      const rowsOk = okIds.every(id => {
        const el = document.querySelector('tr[data-order-id="' + id + '"] [data-testid="admin-order-status"]');
        return el && el.getAttribute('data-status') === 'SHIPPED' && el.textContent.trim() === '已发货';
      });
      const unchecked = Array.from(document.querySelectorAll('tr[data-testid="admin-order-row"] [data-testid="row-checkbox"]')).every(c => !c.checked);
      const countZero = document.querySelector('[data-testid="batch-selected-count"]').textContent.trim() === '已选 0 笔';
      return rowsOk && unchecked && countZero;
    })()`,
  );
  assert.equal(
    evalJs(admin, "getComputedStyle(document.querySelector('tr[data-order-id=\"" + pickedPaid[0].id + "\"] [data-testid=\"admin-order-status\"]')).backgroundColor"),
    'rgb(124, 58, 237)',
    '已发货状态胶囊为紫色 #7c3aed',
  );
  assert.equal(
    evalJs(admin, `document.querySelector('tr[data-order-id="${pendings[0].id}"] [data-testid="admin-order-status"]').getAttribute('data-status')`),
    'PENDING_PAYMENT',
    '跳过的待支付订单仍为待支付',
  );
  assert.equal(
    evalJs(admin, "document.querySelector('[data-testid=\"sidebar-pending-badge\"]').textContent.trim()"),
    String(allPaidRemainingAfter),
    '左侧待发货角标从 3 减少为剩余 PAID 数 1',
  );
  const dbAfter = dbQuery(`return await prisma.order.findMany({ where: { id: { in: ${JSON.stringify(pendings.map((o) => o.id))} } }, select: { status: true, shippedAt: true } });`);
  assert.ok(dbAfter.every((o) => o.status === 'PENDING_PAYMENT' && o.shippedAt === null), 'DB 中跳过订单状态与发货时间未变');

  // Esc 关闭测试：构造一次全部跳过弹窗后按 Escape
  open(admin, '/admin/orders?status=PENDING_PAYMENT', "document.querySelectorAll('tr[data-testid=\"admin-order-row\"]').length >= 2");
  clickSelectAllBar(admin);
  clickSafe(admin, '[data-testid="batch-ship-btn"]');
  waitFor(admin, '全部跳过弹窗出现供 Esc 测试', "Boolean(document.querySelector('[data-testid=\"batch-result-modal\"]'))");
  ab(admin, ['press', 'Escape']);
  waitFor(admin, 'Esc 关闭弹窗', "!document.querySelector('[data-testid=\"batch-result-modal\"]')");

  // 遮罩点击关闭测试：再次打开后确认左上角命中遮罩并触发关闭
  clickSelectAllBar(admin);
  clickSafe(admin, '[data-testid="batch-ship-btn"]');
  waitFor(admin, '全部跳过弹窗出现供遮罩测试', "Boolean(document.querySelector('[data-testid=\"batch-modal-backdrop\"]'))");
  const topLeftIsBackdrop = evalJs(admin, `(() => {
    const bd = document.querySelector('[data-testid="batch-modal-backdrop"]');
    return document.elementFromPoint(6, 6) === bd;
  })()`);
  assert.equal(topLeftIsBackdrop, true, '遮罩覆盖视口左上角区域');
  evalJs(admin, `document.querySelector('[data-testid="batch-modal-backdrop"]').click()`);
  waitFor(admin, '点遮罩关闭弹窗', "!document.querySelector('[data-testid=\"batch-result-modal\"]')");

  assert.deepEqual(runtimeErrors(admin), [], 'partial 切片无 JS 运行报错');
  console.log('切片 partial 通过 ✔');
}

// 3. 全部跳过 UI：眉标、额外保留勾选提示、弹窗打开与关闭后勾选均保留、DB 零变更
function sliceAllSkipped() {
  const admin = SESSIONS.admin;
  loginFresh(admin, 'admin', 'admin');

  const prepared = seedExactOrders(['PENDING_PAYMENT', 'PAID', 'PENDING_PAYMENT']);
  const pendings = prepared.filter((o) => o.status === 'PENDING_PAYMENT');

  open(admin, '/admin/orders?status=PENDING_PAYMENT', `document.querySelectorAll('tr[data-testid="admin-order-row"]').length === ${pendings.length}`);
  clickSelectAllBar(admin);
  assert.equal(
    evalJs(admin, "document.querySelector('[data-testid=\"batch-selected-count\"]').textContent.trim()"),
    `已选 ${pendings.length} 笔`,
  );

  clickSafe(admin, '[data-testid="batch-ship-btn"]');
  waitFor(admin, '全部跳过弹窗出现', "Boolean(document.querySelector('[data-testid=\"batch-result-modal\"]'))");
  assert.equal(
    evalJs(admin, "document.querySelector('[data-testid=\"batch-modal-eyebrow\"]').textContent.trim()"),
    '全部跳过明细',
  );
  const title = evalJs(admin, "document.querySelector('[data-testid=\"batch-modal-title\"]').textContent.trim()");
  assert.ok(title.includes('成功 0') && title.includes(`跳过 ${pendings.length}`), `全部跳过标题计数准确（实际 ${title}）`);
  const hint = evalJs(admin, "document.querySelector('[data-testid=\"batch-modal-keep-hint\"]').textContent");
  assert.ok(hint.includes('保留') && hint.includes('勾选'), `额外提示包含「保留」「勾选」：${hint}`);

  // 等 router.refresh() 完成后，在弹窗打开时勾选仍在
  sleep(700);
  assert.equal(
    evalJs(admin, `Array.from(document.querySelectorAll('tr[data-testid="admin-order-row"] [data-testid="row-checkbox"]')).filter(c => c.checked).length`),
    pendings.length,
    '全部跳过弹窗打开期间（含 refresh 后）勾选保持选中',
  );

  clickSafe(admin, '[data-testid="batch-modal-ok"]');
  waitFor(admin, '全部跳过弹窗关闭', "!document.querySelector('[data-testid=\"batch-result-modal\"]')");
  sleep(300);
  assert.equal(
    evalJs(admin, `Array.from(document.querySelectorAll('tr[data-testid="admin-order-row"] [data-testid="row-checkbox"]')).filter(c => c.checked).length`),
    pendings.length,
    '点击「知道了」关闭弹窗后行勾选框仍全部选中',
  );
  assert.equal(
    evalJs(admin, "document.querySelector('[data-testid=\"batch-selected-count\"]').textContent.trim()"),
    `已选 ${pendings.length} 笔`,
  );
  for (const b of ['batch-ship-btn', 'batch-complete-btn']) {
    assert.equal(evalJs(admin, `document.querySelector('[data-testid="${b}"]').disabled`), false, '保留勾选时批量按钮可用');
  }

  const dbRows = dbQuery(`return await prisma.order.findMany({ where: { id: { in: ${JSON.stringify(pendings.map((o) => o.id))} } } });`);
  assert.ok(dbRows.every((o) => o.status === 'PENDING_PAYMENT' && o.shippedAt === null && o.cancelledAt === null), '全部跳过 DB 零状态写入、不代取消');

  clickSafe(admin, '[data-testid="batch-clear-btn"]');
  assert.equal(
    evalJs(admin, "document.querySelector('[data-testid=\"batch-selected-count\"]').textContent.trim()"),
    '已选 0 笔',
  );
  checkDisabledBatchButtons(admin, '全部跳过后手动清空选择');
  assert.deepEqual(runtimeErrors(admin), [], 'all-skipped 切片无 JS 运行报错');
  console.log('切片 all-skipped 通过 ✔');
}

// 4. 全部成功绿 Toast 不弹窗 + 切换状态标签清空勾选 + 批量标记完成全成功
function sliceAllSuccess() {
  const admin = SESSIONS.admin;
  loginFresh(admin, 'admin', 'admin');

  const prepared = seedExactOrders([
    'PENDING_PAYMENT',
    'PENDING_PAYMENT',
    'PAID',
    'PAID',
    'SHIPPED',
  ]);
  const pendingCount = prepared.filter((o) => o.status === 'PENDING_PAYMENT').length;
  const paidCount = prepared.filter((o) => o.status === 'PAID').length;

  // US61：在待支付视图有勾选时切换「已支付」标签 -> 清空勾选
  open(admin, '/admin/orders?status=PENDING_PAYMENT', `document.querySelectorAll('tr[data-testid="admin-order-row"]').length === ${pendingCount}`);
  clickSelectAllBar(admin);
  assert.equal(
    evalJs(admin, "document.querySelector('[data-testid=\"batch-selected-count\"]').textContent.trim()"),
    `已选 ${pendingCount} 笔`,
  );
  clickSafe(admin, '[data-testid="order-filter-PAID"]');
  waitFor(admin, '切换到已支付标签 URL', "location.search.includes('status=PAID')");
  waitFor(
    admin,
    '切换筛选标签后勾选自动清空',
    `document.querySelectorAll('tr[data-testid="admin-order-row"]').length === ${paidCount} && document.querySelector('[data-testid="batch-selected-count"]').textContent.trim() === '已选 0 笔' && Array.from(document.querySelectorAll('tr[data-testid="admin-order-row"] [data-testid="row-checkbox"]')).every(c => !c.checked)`,
  );
  checkDisabledBatchButtons(admin, '切换标签后');

  // PAID 视图全选批量发货 -> 绿 Toast 精确文案 + 不弹窗 + 勾选清空 + 角标归零
  clickSelectAllBar(admin);
  clickSafe(admin, '[data-testid="batch-ship-btn"]');
  const shipToastSel = '[data-testid="toast-stack"] .toast-item.success';
  waitFor(
    admin,
    '批量发货全成功绿 Toast 精确文案',
    `Array.from(document.querySelectorAll('${shipToastSel}')).some(t => t.textContent.trim() === ${JSON.stringify(`批量发货成功：已处理 ${paidCount} 笔订单`)})`,
  );
  assert.equal(
    evalJs(admin, `getComputedStyle(Array.from(document.querySelectorAll('${shipToastSel}')).find(t => t.textContent.trim() === ${JSON.stringify(`批量发货成功：已处理 ${paidCount} 笔订单`)})).backgroundColor`),
    'rgb(22, 163, 74)',
    '成功 Toast 背景为 #16a34a 绿',
  );
  sleep(600); // 给潜在的弹窗状态充分时间（若有误弹窗必已出现）
  assert.equal(
    evalJs(admin, "Boolean(document.querySelector('[data-testid=\"batch-result-modal\"]')) || document.querySelectorAll('[role=\"dialog\"]').length > 0"),
    false,
    '全部成功不弹结果弹窗',
  );
  waitFor(
    admin,
    '全成功发货后清空勾选、行变已发货且角标归零',
    `Array.from(document.querySelectorAll('tr[data-testid="admin-order-row"] [data-testid="row-checkbox"]')).every(c => !c.checked) && document.querySelector('[data-testid="batch-selected-count"]').textContent.trim() === '已选 0 笔' && document.querySelector('[data-testid="sidebar-pending-badge"]').textContent.trim() === '0'`,
  );
  screenshot(admin, 't07-all-success-toast-1280.png');

  // SHIPPED 视图全选批量标记完成 -> 绿 Toast 不弹窗，行变绿色已完成
  open(admin, '/admin/orders?status=SHIPPED', "document.querySelectorAll('tr[data-testid=\"admin-order-row\"]').length >= 1");
  const shippedCount = evalJs(admin, "document.querySelectorAll('tr[data-testid=\"admin-order-row\"]').length");
  clickSelectAllBar(admin);
  clickSafe(admin, '[data-testid="batch-complete-btn"]');
  waitFor(
    admin,
    '批量标记完成全成功绿 Toast 精确文案',
    `Array.from(document.querySelectorAll('${shipToastSel}')).some(t => t.textContent.trim() === ${JSON.stringify(`批量标记完成成功：已处理 ${shippedCount} 笔订单`)})`,
  );
  sleep(500);
  assert.equal(
    evalJs(admin, "Boolean(document.querySelector('[data-testid=\"batch-result-modal\"]'))"),
    false,
    '批量标记完成全部成功不弹窗',
  );
  waitFor(
    admin,
    '标记完成后勾选清空且本页无残留未完成行',
    `document.querySelector('[data-testid="batch-selected-count"]').textContent.trim() === '已选 0 笔' && document.querySelectorAll('tr[data-testid="admin-order-row"]').length === 0`,
  );
  // 当前筛选 SHIPPED 下全部转 COMPLETED 后列表为空，切到已完成标签查看绿色胶囊
  clickSafe(admin, '[data-testid="order-filter-COMPLETED"]');
  waitFor(admin, '已完成标签展示完成订单', `document.querySelectorAll('tr[data-testid="admin-order-row"]').length >= ${shippedCount}`);
  const completedGreen = evalJs(admin, `Array.from(document.querySelectorAll('tr[data-testid="admin-order-row"] [data-testid="admin-order-status"]')).every(el => el.getAttribute('data-status') === 'COMPLETED' && getComputedStyle(el).backgroundColor === 'rgb(22, 163, 74)')`);
  assert.equal(completedGreen, true, '已完成订单胶囊为绿色 #16a34a');

  // 校验待支付订单从未被代取消或跨边改动
  const pendingDb = dbQuery("return await prisma.order.findMany({ where: { status: 'PENDING_PAYMENT' } });");
  assert.equal(pendingDb.length, pendingCount, '待支付订单未被取消或跨边流转');
  assert.ok(pendingDb.every((o) => o.cancelledAt === null), '待支付订单 cancelledAt 均为空');

  assert.deepEqual(runtimeErrors(admin), [], 'all-success 切片无 JS 运行报错');
  console.log('切片 all-success 通过 ✔');
}

// 5. 商品批量上下架幂等 + 价格库存隔离 + 前台即时同步 + 0 库存仍售罄 + 商品部分跳过原因
function sliceProducts() {
  const admin = SESSIONS.admin;
  loginFresh(admin, 'admin', 'admin');
  restoreSeedProductShelf();

  const bagId = findProductIdByName('极简帆布袋');
  const chargerId = findProductIdByName('65W 快充充电器');
  const boxId = findProductIdByName('简约桌面收纳盒');

  const beforeRows = dbQuery(`return await prisma.product.findMany({ where: { id: { in: [${bagId}, ${chargerId}] } }, select: { id: true, priceCents: true, stock: true, isActive: true } });`);
  assert.equal(beforeRows.find((r) => r.id === bagId).isActive, false, '帆布袋预置为已下架');

  open(admin, '/admin/products', "document.querySelectorAll('tr[data-testid=\"admin-product-row\"]').length >= 12");
  clickSafe(admin, `tr[data-product-id="${bagId}"] [data-testid="row-checkbox"]`);
  clickSafe(admin, `tr[data-product-id="${chargerId}"] [data-testid="row-checkbox"]`);
  clickSafe(admin, '[data-testid="batch-off-shelf-btn"]');

  const offToast = '批量下架成功：已处理 2 件商品';
  const selToast = '[data-testid="toast-stack"] .toast-item.success';
  waitFor(admin, '含已下架帆布袋批量下架幂等全成功 Toast', `Array.from(document.querySelectorAll('${selToast}')).some(t => t.textContent.trim() === ${JSON.stringify(offToast)})`);
  sleep(600);
  assert.equal(evalJs(admin, "Boolean(document.querySelector('[data-testid=\"batch-result-modal\"]'))"), false, '批量下架全成功不弹窗');

  // 后台两行均灰色「已下架」胶囊
  const adminOffInfo = evalJs(admin, `(() => {
    return [${bagId}, ${chargerId}].map(id => {
      const row = document.querySelector('tr[data-product-id="' + id + '"]');
      const pill = row.querySelector('.admin-status-pill');
      return { text: pill.textContent.trim(), cls: pill.className, color: getComputedStyle(pill).backgroundColor };
    });
  })()`);
  for (const p of adminOffInfo) {
    assert.equal(p.text, '已下架');
    assert.ok(p.cls.includes('is-inactive'), '下架胶囊为灰色 is-inactive 样式');
  }

  // DB 只改 isActive，价格与库存不变
  const afterRows = dbQuery(`return await prisma.product.findMany({ where: { id: { in: [${bagId}, ${chargerId}] } }, select: { id: true, priceCents: true, stock: true, isActive: true } });`);
  for (const id of [bagId, chargerId]) {
    const b = beforeRows.find((r) => r.id === id);
    const a = afterRows.find((r) => r.id === id);
    assert.equal(a.isActive, false);
    assert.equal(a.priceCents, b.priceCents, '批量下架不改 priceCents');
    assert.equal(a.stock, b.stock, '批量下架不改 stock');
  }

  // 前台首页与详情页体现「已下架」与禁加购
  open(admin, '/', `Boolean(document.querySelector('[data-testid="product-card"][data-product-id="${chargerId}"]'))`);
  for (const id of [bagId, chargerId]) {
    const cardInfo = evalJs(admin, `(() => {
      const card = document.querySelector('[data-testid="product-card"][data-product-id="${id}"]');
      if (!card) return null;
      const badge = card.querySelector('[data-testid="card-badge"]');
      const add = card.querySelector('[data-testid="card-add"]');
      return { badge: badge?.textContent.trim(), addDisabled: add?.disabled, addText: add?.textContent.trim() };
    })()`);
    assert.ok(cardInfo, `前台商品卡存在 #${id}`);
    assert.equal(cardInfo.badge, '已下架', '前台卡片显示已下架徽章');
    assert.equal(cardInfo.addDisabled, true, '前台卡片加购按钮禁用');
  }
  open(admin, `/products/${chargerId}`, "Boolean(document.querySelector('[data-testid=\"detail-add\"]'))");
  assert.equal(evalJs(admin, "document.querySelector('[data-testid=\"detail-status-badge\"]').textContent.trim()"), '已下架');
  assert.equal(evalJs(admin, "document.querySelector('[data-testid=\"detail-add\"]').disabled"), true, '详情页下架商品加购按钮禁用');

  // 返回后台批量上架恢复（帆布袋 stock>0 恢复可买）
  open(admin, '/admin/products', "document.querySelectorAll('tr[data-testid=\"admin-product-row\"]').length >= 12");
  clickSafe(admin, `tr[data-product-id="${bagId}"] [data-testid="row-checkbox"]`);
  clickSafe(admin, `tr[data-product-id="${chargerId}"] [data-testid="row-checkbox"]`);
  clickSafe(admin, '[data-testid="batch-on-shelf-btn"]');
  const onToast = '批量上架成功：已处理 2 件商品';
  waitFor(admin, '批量上架全成功 Toast', `Array.from(document.querySelectorAll('${selToast}')).some(t => t.textContent.trim() === ${JSON.stringify(onToast)})`);
  sleep(600);
  assert.equal(evalJs(admin, "Boolean(document.querySelector('[data-testid=\"batch-result-modal\"]'))"), false);

  open(admin, '/', `Boolean(document.querySelector('[data-testid="product-card"][data-product-id="${chargerId}"]'))`);
  for (const id of [bagId, chargerId]) {
    const buyable = evalJs(admin, `(() => {
      const card = document.querySelector('[data-testid="product-card"][data-product-id="${id}"]');
      const badge = card.querySelector('[data-testid="card-badge"]').textContent.trim();
      const add = card.querySelector('[data-testid="card-add"]');
      return badge !== '已下架' && badge !== '已售罄' && !add.disabled;
    })()`);
    assert.equal(buyable, true, `上架后商品 #${id} 在前台恢复可买`);
  }

  // 0 库存商品批量上架幂等成功后，前台仍显示「已售罄」
  open(admin, '/admin/products', "document.querySelectorAll('tr[data-testid=\"admin-product-row\"]').length >= 12");
  clickSafe(admin, `tr[data-product-id="${boxId}"] [data-testid="row-checkbox"]`);
  clickSafe(admin, '[data-testid="batch-on-shelf-btn"]');
  waitFor(admin, '0 库存商品批量上架幂等成功 Toast', `Array.from(document.querySelectorAll('${selToast}')).some(t => t.textContent.trim() === '批量上架成功：已处理 1 件商品')`);
  open(admin, '/', `Boolean(document.querySelector('[data-testid="product-card"][data-product-id="${boxId}"]'))`);
  assert.equal(
    evalJs(admin, `document.querySelector('[data-testid="product-card"][data-product-id="${boxId}"] [data-testid="card-badge"]').textContent.trim()`),
    '已售罄',
    '0 库存商品上架后前台仍显示已售罄',
  );

  // 商品部分成功弹窗：勾选 2 个商品后在点击前删除其中 1 个（新临时商品无订单引用可删）
  open(admin, '/admin/products', "document.querySelectorAll('tr[data-testid=\"admin-product-row\"]').length >= 12");
  const tempProd = dbQuery(`
    const cat = await prisma.category.findFirst({ orderBy: { id: 'asc' } });
    return await prisma.product.create({ data: { name: 'T07临时部分跳过商品', description: '', priceCents: 1000, stock: 3, categoryId: cat.id, isActive: true } });
  `);
  open(admin, '/admin/products', `document.querySelectorAll('tr[data-testid="admin-product-row"]').length >= 13`);
  clickSafe(admin, `tr[data-product-id="${chargerId}"] [data-testid="row-checkbox"]`);
  clickSafe(admin, `tr[data-product-id="${tempProd.id}"] [data-testid="row-checkbox"]`);
  dbQuery(`await prisma.product.delete({ where: { id: ${tempProd.id} } }); return true;`);
  clickSafe(admin, '[data-testid="batch-off-shelf-btn"]');
  waitFor(admin, '商品部分成功弹窗出现', "Boolean(document.querySelector('[data-testid=\"batch-result-modal\"]'))");
  assert.equal(evalJs(admin, "document.querySelector('[data-testid=\"batch-modal-eyebrow\"]').textContent.trim()"), '部分成功明细');
  const prodFailedText = evalJs(admin, "Array.from(document.querySelectorAll('[data-testid=\"batch-modal-item\"]')).map(el => el.textContent).join(' | ')");
  assert.ok(prodFailedText.includes(`#${tempProd.id}`) && prodFailedText.includes('商品不存在（可能已被删除）'), `商品部分跳过明细列出编号与不存在原因：${prodFailedText}`);
  clickSafe(admin, '[data-testid="batch-modal-ok"]');
  waitFor(admin, '商品部分成功弹窗关闭', "!document.querySelector('[data-testid=\"batch-result-modal\"]')");

  restoreSeedProductShelf();
  assert.deepEqual(runtimeErrors(admin), [], 'products 切片无 JS 运行报错');
  console.log('切片 products 通过 ✔');
}

// 6. 批量 HTTP 接口：400 校验、200 上限闭区间、统一返回结构、401/403 零写库
function sliceHttp() {
  const admin = SESSIONS.admin;
  const buyer = SESSIONS.buyer;
  const guest = SESSIONS.guest;
  loginFresh(admin, 'admin', 'admin');
  loginFresh(buyer, 'buyer', 'buyer');
  clearCookies(guest);
  open(guest, '/', 'location.pathname === "/"');

  const stateBefore = captureDbState();

  // 非法入参 -> 400 且不写库（admin）
  const badBodies = [
    { ids: [] },
    { ids: Array.from({ length: 201 }, (_, i) => i + 1) },
    { ids: [0] },
    { ids: [-2] },
    { ids: [1.5] },
    { ids: ['1'] },
    { ids: 'bad' },
    {},
  ];
  for (const endpoint of ORDER_ENDPOINTS) {
    for (const body of badBodies) {
      const r = browserFetch(admin, endpoint, body);
      assert.equal(r.status, 400, `${endpoint} 入参 ${JSON.stringify(body)?.slice(0, 30)} 返回 400（实际 ${r.status}）`);
      assert.equal(r.json?.ok, false);
      assert.equal(typeof r.json?.message, 'string');
    }
    // 非合法 JSON 请求体也返回 400
    const rawBad = browserFetch(admin, endpoint, undefined, 'not-json{');
    assert.equal(rawBad.status, 400, `${endpoint} 非 JSON body 返回 400`);
    assert.equal(rawBad.json?.ok, false);
  }
  assert.deepEqual(captureDbState(), stateBefore, '全部 400 请求后数据库零写入');

  // 边界 200 个 ID 允许（HTTP 200 而非 400）
  const twoHundred = Array.from({ length: 200 }, (_, i) => 900000 + i);
  for (const endpoint of ORDER_ENDPOINTS) {
    const r = browserFetch(admin, endpoint, { ids: twoHundred });
    assert.equal(r.status, 200, `${endpoint} 200 个正整数 ID 返回 HTTP 200（实际 ${r.status}）`);
    assert.equal(r.json?.ok, true);
    assert.equal(r.json.data.succeededCount + r.json.data.skippedCount, 200);
    assert.ok(Array.isArray(r.json.data.failed));
  }

  // 有效混合输入返回结构与精确跳过原因
  const inactiveBagId = findProductIdByName('极简帆布袋');
  const prodRes = browserFetch(admin, '/api/admin/products/batch-off-shelf', { ids: [inactiveBagId, 999991] });
  assert.equal(prodRes.status, 200);
  assert.equal(prodRes.json.ok, true);
  assert.equal(typeof prodRes.json.message, 'string');
  assert.equal(prodRes.json.data.succeededCount, 1);
  assert.equal(prodRes.json.data.skippedCount, 1);
  assert.equal(prodRes.json.data.failed.length, 1);
  assert.equal(prodRes.json.data.failed[0].id, 999991);
  assert.equal(prodRes.json.data.failed[0].reason, '商品不存在（可能已被删除）');

  const orderRes = browserFetch(admin, '/api/admin/orders/batch-ship', { ids: [999992] });
  assert.equal(orderRes.status, 200);
  assert.equal(orderRes.json.ok, true);
  assert.equal(orderRes.json.data.succeededCount, 0);
  assert.equal(orderRes.json.data.skippedCount, 1);
  assert.equal(orderRes.json.data.failed[0].reason, '订单不存在（可能已被删除）');

  const compRes = browserFetch(admin, '/api/admin/orders/batch-complete', { ids: [999993] });
  assert.equal(compRes.status, 200);
  assert.equal(compRes.json.data.failed[0].reason, '订单不存在（可能已被删除）');

  const beforeAuth = captureDbState();

  // 普通买家 buyer：4 接口 + 合法/非法 body 全部 403 且精确 message，零写入
  for (const endpoint of ORDER_ENDPOINTS) {
    for (const body of [{ ids: [1] }, { ids: [] }]) {
      const r = browserFetch(buyer, endpoint, body);
      assert.equal(r.status, 403, `buyer 调 ${endpoint} 返回 403`);
      assert.equal(r.json?.ok, false);
      assert.equal(r.json?.message, '无权限执行此操作');
    }
  }

  // 未登录 guest：4 接口 + 合法/非法 body 全部 401 且精确 message，零写入
  for (const endpoint of ORDER_ENDPOINTS) {
    for (const body of [{ ids: [1] }, { ids: [] }]) {
      const r = browserFetch(guest, endpoint, body);
      assert.equal(r.status, 401, `guest 调 ${endpoint} 返回 401`);
      assert.equal(r.json?.ok, false);
      assert.equal(r.json?.message, '请先登录后再操作');
    }
  }

  assert.deepEqual(captureDbState(), beforeAuth, 'buyer 403 与 guest 401 调用前后数据库完全不变');
  assert.deepEqual(runtimeErrors(admin), [], 'http 切片无 JS 运行报错');
  console.log('切片 http 通过 ✔');
}

// 7. 375px / 1280px 响应式与手机勾选行、批量栏全选可用、弹窗适配、分类页无勾选框
function sliceResponsive() {
  const admin = SESSIONS.admin;
  loginFresh(admin, 'admin', 'admin');
  seedExactOrders(['PENDING_PAYMENT', 'PENDING_PAYMENT', 'PAID', 'SHIPPED']);

  // ---- 375px 移动端 ----
  ab(admin, ['set', 'viewport', '375', '812']);
  for (const path of ['/admin/orders', '/admin/products']) {
    const rowTestId = path === '/admin/orders' ? 'admin-order-row' : 'admin-product-row';
    open(admin, path, `document.querySelectorAll('tr[data-testid="${rowTestId}"]').length >= 1`);
    assertNoOverflow(admin, `375px ${path} 初始`);
    const info = evalJs(admin, `(() => {
      const thead = document.querySelector('table.admin-table thead');
      const rows = Array.from(document.querySelectorAll('tr[data-testid="${rowTestId}"]'));
      const cards = rows.slice(0, 3).map(tr => {
        const tds = Array.from(tr.querySelectorAll('td'));
        const tops = tds.map(td => td.getBoundingClientRect().top);
        const first = tds[0];
        const cellRect = first.getBoundingClientRect();
        const cb = first.querySelector('input[type="checkbox"]').getBoundingClientRect();
        return {
          firstIsCheck: first.classList.contains('batch-check-cell'),
          firstTopIsMin: first.getBoundingClientRect().top === Math.min(...tops),
          bg: getComputedStyle(first).backgroundColor,
          pseudoLabel: getComputedStyle(first, '::before').content,
          justify: getComputedStyle(first).justifyContent,
          display: getComputedStyle(first).display,
          cbInRightHalf: cb.left > cellRect.left + cellRect.width * 0.5,
        };
      });
      const btns = Array.from(document.querySelectorAll('.batch-action-btn')).map(b => {
        const r = b.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      });
      return { theadDisplay: getComputedStyle(thead).display, cards, btns };
    })()`);
    assert.equal(info.theadDisplay, 'none', `375px ${path} 表头隐藏`);
    for (const c of info.cards) {
      assert.equal(c.firstIsCheck, true, '卡片第一个 td 为勾选行 batch-check-cell');
      assert.equal(c.firstTopIsMin, true, '勾选行是卡片内位置最靠上的行');
      assert.equal(c.bg, 'rgb(255, 247, 237)', '手机勾选行背景 #fff7ed');
      assert.ok(c.pseudoLabel.includes('勾选'), `手机勾选行标签为「勾选」：${c.pseudoLabel}`);
      assert.equal(c.display, 'flex');
      assert.equal(c.justify, 'space-between');
      assert.equal(c.cbInRightHalf, true, '勾选框位于勾选行右侧（左标签右勾选框）');
    }
    for (let i = 0; i < info.btns.length; i++) {
      for (let j = i + 1; j < info.btns.length; j++) {
        const a = info.btns[i], b = info.btns[j];
        const overlap = a.right > b.left + 1 && a.left < b.right - 1 && a.bottom > b.top + 1 && a.top < b.bottom - 1;
        assert.equal(overlap, false, '375px 批量栏两个动作按钮不重叠');
      }
    }

    // 手机卡片勾选框点击 + 批量栏「全选当前列表」可用
    clickSafe(admin, `tr[data-testid="${rowTestId}"] [data-testid="row-checkbox"]`);
    const unit = path === '/admin/orders' ? '笔' : '件';
    assert.equal(
      evalJs(admin, "document.querySelector('[data-testid=\"batch-selected-count\"]').textContent.trim()"),
      `已选 1 ${unit}`,
      `375px ${path} 点击手机卡片勾选框后已选 1`,
    );
    clickSelectAllBar(admin);
    const mobileAll = evalJs(admin, `(() => {
      const cbs = Array.from(document.querySelectorAll('tr[data-testid="${rowTestId}"] [data-testid="row-checkbox"]'));
      return { total: cbs.length, checked: cbs.filter(c => c.checked).length };
    })()`);
    assert.equal(mobileAll.checked, mobileAll.total, `375px ${path} 点批量栏全选后所有可见卡片勾选`);
    screenshot(admin, path === '/admin/orders' ? 't07-orders-mobile-selected-375.png' : 't07-products-mobile-selected-375.png');
    assertNoOverflow(admin, `375px ${path} 全选后`);
  }

  // 375px 弹窗适配 + 知道了关闭 + 勾选保留
  open(admin, '/admin/orders?status=PENDING_PAYMENT', "document.querySelectorAll('tr[data-testid=\"admin-order-row\"]').length >= 2");
  clickSelectAllBar(admin);
  clickSafe(admin, '[data-testid="batch-ship-btn"]');
  waitFor(admin, '375px 弹窗打开', "Boolean(document.querySelector('[data-testid=\"batch-result-modal\"]'))");
  const modalFit = evalJs(admin, `(() => {
    const m = document.querySelector('[data-testid="batch-result-modal"]').getBoundingClientRect();
    const ok = document.querySelector('[data-testid="batch-modal-ok"]').getBoundingClientRect();
    return { left: m.left, right: m.right, width: m.width, innerWidth: window.innerWidth, innerHeight: window.innerHeight, okTop: ok.top, okBottom: ok.bottom };
  })()`);
  assert.ok(modalFit.width <= modalFit.innerWidth && modalFit.left >= -0.5, `375px 弹窗宽度不超出屏幕（实际 width=${modalFit.width}）`);
  assert.ok(modalFit.okTop >= 0 && modalFit.okBottom <= modalFit.innerHeight, '「知道了」按钮在 375×812 视口内可见可点');
  assertNoOverflow(admin, '375px 弹窗打开时');
  screenshot(admin, 't07-modal-all-skipped-375.png');
  clickSafe(admin, '[data-testid="batch-modal-ok"]');
  waitFor(admin, '375px 弹窗知道了关闭', "!document.querySelector('[data-testid=\"batch-result-modal\"]')");
  assert.equal(
    evalJs(admin, "Array.from(document.querySelectorAll('tr[data-testid=\"admin-order-row\"] [data-testid=\"row-checkbox\"]')).every(c => c.checked)"),
    true,
    '375px 全部跳过关闭弹窗后卡片勾选仍保留',
  );

  // ---- 1280px 桌面端 ----
  ab(admin, ['set', 'viewport', '1280', '800']);
  for (const path of ['/admin/orders', '/admin/products']) {
    open(admin, path, 'document.querySelectorAll("table.admin-table tbody tr").length >= 1');
    assertNoOverflow(admin, `1280px ${path} 0 勾选时`);
    if (path === '/admin/orders') {
      clickSelectAllBar(admin);
      clickSafe(admin, '[data-testid="batch-complete-btn"]'); // 当前选中含 PAID 等 -> 弹部分成功或全跳过弹窗
      waitFor(admin, '1280px 弹窗打开', "Boolean(document.querySelector('[data-testid=\"batch-result-modal\"]'))");
      const mWidth = evalJs(admin, "document.querySelector('[data-testid=\"batch-result-modal\"]').getBoundingClientRect().width");
      assert.ok(mWidth <= 600.5, `1280px 桌面弹窗最大宽 600px（实际 ${mWidth}）`);
      assertNoOverflow(admin, '1280px 弹窗打开时');
      const desktopBtnsOverlap = evalJs(admin, `(() => {
        const btns = Array.from(document.querySelectorAll('.batch-action-btn')).map(b => b.getBoundingClientRect());
        for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) {
          const a = btns[i], b = btns[j];
          if (a.right > b.left + 1 && a.left < b.right - 1 && a.bottom > b.top + 1 && a.top < b.bottom - 1) return true;
        }
        return false;
      })()`);
      assert.equal(desktopBtnsOverlap, false, '1280px 批量按钮不重叠');
      clickSafe(admin, '[data-testid="batch-modal-ok"]');
      waitFor(admin, '关闭桌面弹窗', "!document.querySelector('[data-testid=\"batch-result-modal\"]')");
    }
  }

  // 分类管理页保持 0 勾选框（桌面 + 手机）
  for (const vp of [['1280', '800'], ['375', '812']]) {
    ab(admin, ['set', 'viewport', vp[0], vp[1]]);
    open(admin, '/admin/categories', "Boolean(document.querySelector('[data-testid=\"admin-categories-table\"]'))");
    assert.equal(
      evalJs(admin, "document.querySelectorAll('input[type=\"checkbox\"]').length"),
      0,
      `${vp[0]}px 下分类页保持 0 个勾选框`,
    );
    assertNoOverflow(admin, `${vp[0]}px /admin/categories`);
  }

  assert.deepEqual(runtimeErrors(admin), [], 'responsive 切片无 JS 运行报错');
  console.log('切片 responsive 通过 ✔');
}

const SLICE_MAP = {
  selection: sliceSelection,
  partial: slicePartial,
  'all-skipped': sliceAllSkipped,
  'all-success': sliceAllSuccess,
  products: sliceProducts,
  http: sliceHttp,
  responsive: sliceResponsive,
};

async function main() {
  const order = ['selection', 'partial', 'all-skipped', 'all-success', 'products', 'http', 'responsive'];
  const passed = [];
  try {
    for (const name of order) {
      if (SLICE !== 'all' && SLICE !== name) continue;
      console.log(`\n=== 执行切片 ${name} ===`);
      SLICE_MAP[name]();
      passed.push(name);
    }
    console.log(`\n全部指定切片通过：${passed.join(', ')}（累计断言 ${assertionCount} 项）`);
    console.log(`截图目录：${SHOT_DIR}`);
  } catch (err) {
    console.error('\n验收失败：', err);
    process.exitCode = 1;
  } finally {
    for (const s of usedSessions) {
      try {
        abRaw(s, ['close'], { allowFail: true });
      } catch {
        // 忽略关闭异常
      }
    }
    try {
      restoreSeedProductShelf();
    } catch {
      // 忽略恢复失败
    }
  }
}

main();
