// Ticket 06 接缝二验收脚本：agent-browser 驱动端口 3106 真实开发服务器。
// 用法：AGENT_BROWSER_NAMESPACE=t06 node scripts/verify-ticket-06.mjs [--slice=categories|orders|security|responsive|all] [--url=http://localhost:3106]
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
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
process.env.AGENT_BROWSER_NAMESPACE = process.env.AGENT_BROWSER_NAMESPACE || 't06';
if (existsSync(path.join(rootDir, '.env'))) {
  process.loadEnvFile(path.join(rootDir, '.env'));
}

// 密码从仓库 README 明文表格读取，避免在脚本/命令中硬编码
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
const BASE_URL = urlArg ? urlArg.split('=')[1] : 'http://localhost:3106';
const BIN = process.platform === 'win32' ? 'agent-browser.exe' : 'agent-browser';

const SESSIONS = {
  admin: 'ab-06-admin',
  buyer: 'ab-06-buyer',
  guest: 'ab-06-guest',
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
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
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

function browserFetch(session, url, method, bodyObj, rawBody) {
  const hasBody = rawBody !== undefined || bodyObj !== undefined;
  const bodyExpr = rawBody !== undefined
    ? JSON.stringify(rawBody)
    : bodyObj !== undefined
      ? `JSON.stringify(${JSON.stringify(bodyObj)})`
      : 'undefined';
  const script = `(async () => {
    const res = await fetch(${JSON.stringify(url)}, {
      method: ${JSON.stringify(method)},
      headers: ${hasBody ? "{'Content-Type': 'application/json'}" : '{}'},
      ${hasBody ? `body: ${bodyExpr},` : ''}
    });
    let body = null;
    try { body = await res.json(); } catch {}
    return { status: res.status, body };
  })()`;
  return evalJs(session, script);
}

function waitErrorToast(session, text, timeoutMs = 10000) {
  waitFor(
    session,
    `出现红 Toast「${text}」`,
    `Array.from(document.querySelectorAll('.toast-item.error')).some(el => el.textContent.trim().includes(${JSON.stringify(text)}))`,
    timeoutMs,
  );
}

function assertMobileTableCards(session, tableSelector, label) {
  const info = evalJs(session, `(() => {
    const table = document.querySelector(${JSON.stringify(tableSelector)});
    if (!table) return null;
    const thead = getComputedStyle(table.querySelector('thead')).display;
    const rows = Array.from(table.querySelectorAll('tbody tr'));
    const sample = rows.slice(0, 3).map(tr => {
      const tds = Array.from(tr.querySelectorAll('td')).map(td => ({
        display: getComputedStyle(td).display,
        label: getComputedStyle(td, '::before').content,
        left: td.getBoundingClientRect().left,
        right: td.getBoundingClientRect().right,
      }));
      const btns = Array.from(tr.querySelectorAll('button')).filter(b => b.getBoundingClientRect().width > 0).map(b => {
        const r = b.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, text: b.textContent.trim() };
      });
      return { tds, btns };
    });
    return { thead, trDisplay: getComputedStyle(table.querySelector('tbody tr')).display, sample };
  })()`);
  assert.ok(info, `${label} 表格存在`);
  assert.equal(info.thead, 'none', `${label} 375px 下隐藏表头`);
  assert.equal(info.trDisplay, 'block', `${label} 375px 下 tr 转纵向卡片`);
  for (const row of info.sample) {
    for (const td of row.tds) {
      assert.equal(td.display, 'flex', `${label} 移动端 td 左右排列`);
      assert.ok(td.label && td.label !== 'none' && td.label !== '""', `${label} td 显示字段名标签`);
      assert.ok(td.left >= -1 && td.right <= 376, `${label} td 不超出 375px 视口`);
    }
    for (let i = 0; i < row.btns.length; i++) {
      for (let j = i + 1; j < row.btns.length; j++) {
        const a = row.btns[i], b = row.btns[j];
        const overlap = a.right > b.left + 1 && a.left < b.right - 1 && a.bottom > b.top + 1 && a.top < b.bottom - 1;
        assert.equal(overlap, false, `${label} 按钮「${a.text}」与「${b.text}」不重叠`);
      }
    }
  }
}

const slices = new Map();
function runSlice(name, fn) {
  slices.set(name, fn);
}

// ---------------- 1. 分类一页 CRUD、错误保护与改名链接稳定 ----------------
runSlice('categories', async () => {
  const s = SESSIONS.admin;
  const guest = SESSIONS.guest;

  // 幂等清理上一次可能残留的临时数据并恢复图书文创名称
  dbQuery(`
    await prisma.category.deleteMany({ where: { OR: [{ name: { startsWith: '临类' } }, { name: { startsWith: '改类' } }] }, });
    await prisma.category.updateMany({ where: { name: '文创精选' }, data: { name: '图书文创' } });
    return true;
  `);

  loginFresh(s, 'admin', 'admin');
  open(s, '/admin/categories', "Boolean(document.querySelector('[data-testid=\"admin-categories-table\"]'))");

  assert.ok(String(evalJs(s, 'document.querySelector("h1").textContent')).includes('分类管理'), 'h1 为分类管理');
  assert.equal(evalJs(s, `document.querySelectorAll('input[type="checkbox"]').length`), 0, '分类页不加勾选列');

  const seedCounts = dbQuery(`return await prisma.category.findMany({ where: { name: { in: ['数码配件', '生活日用', '图书文创'] } }, orderBy: { id: 'asc' }, include: { _count: { select: { products: true } } } }).then(rows => rows.map(r => ({ id: r.id, name: r.name, count: r._count.products })));`);
  assert.equal(seedCounts.length, 3);
  for (const c of seedCounts) {
    assert.equal(c.count, 4, `种子分类 ${c.name} 商品数应为 4`);
    const rowText = String(evalJs(s, `document.querySelector('tr[data-category-id="${c.id}"]').innerText`));
    assert.ok(rowText.includes(c.name) && rowText.includes('4'), `分类行显示 ${c.name} 与商品数 4`);
  }

  const catCountBefore = dbQuery('return await prisma.category.count();');
  const ts = String(Date.now()).slice(-8);
  const tmpName = `临类${ts}`;
  const renamedName = `改类${ts}`;

  // 新增 -> 清空输入框 -> 原地出现新行商品数 0
  fill(s, '[data-testid="category-create-input"]', tmpName);
  clickSafe(s, '[data-testid="category-create-btn"]');
  waitFor(s, '新增成功后顶部输入框自动清空', `document.querySelector('[data-testid="category-create-input"]').value === ''`);
  const created = dbQuery(`return await prisma.category.findUnique({ where: { name: ${JSON.stringify(tmpName)} } });`);
  assert.ok(created && created.id > 0, 'DB 已写入新分类');
  waitFor(s, '新分类行原地出现且商品数为 0', `(() => {
    const row = document.querySelector('tr[data-category-id="${created.id}"]');
    return Boolean(row && row.querySelector('[data-testid="category-product-count"]')?.textContent.trim() === '0');
  })()`);
  assert.equal(dbQuery('return await prisma.category.count();'), catCountBefore + 1, '分类总数 +1');

  // 行内编辑 -> 取消不请求不改名 -> 再编辑保存
  clickSafe(s, `tr[data-category-id="${created.id}"] [data-testid="category-edit-btn"]`);
  waitFor(s, '进入行内编辑态且输入框预填原名', `document.querySelector('tr[data-category-id="${created.id}"] [data-testid="category-edit-input"]')?.value === ${JSON.stringify(tmpName)}`);
  fill(s, `tr[data-category-id="${created.id}"] [data-testid="category-edit-input"]`, '不应保存的名字');
  clickSafe(s, `tr[data-category-id="${created.id}"] [data-testid="category-cancel-btn"]`);
  waitFor(s, '取消后退出编辑态且原名不变', `(() => {
    const row = document.querySelector('tr[data-category-id="${created.id}"]');
    return row && row.dataset.editing === 'false' && row.textContent.includes(${JSON.stringify(tmpName)}) && !row.querySelector('[data-testid="category-edit-input"]');
  })()`);
  assert.equal(dbQuery(`return (await prisma.category.findUnique({ where: { id: ${created.id} } })).name;`), tmpName, '取消改名 DB 不变');

  clickSafe(s, `tr[data-category-id="${created.id}"] [data-testid="category-edit-btn"]`);
  waitFor(s, '再次进入编辑态', `Boolean(document.querySelector('tr[data-category-id="${created.id}"] [data-testid="category-edit-input"]'))`);
  fill(s, `tr[data-category-id="${created.id}"] [data-testid="category-edit-input"]`, renamedName);
  clickSafe(s, `tr[data-category-id="${created.id}"] [data-testid="category-save-btn"]`);
  waitFor(s, '保存后退出编辑态并显示新名称', `(() => {
    const row = document.querySelector('tr[data-category-id="${created.id}"]');
    return row && row.dataset.editing === 'false' && row.textContent.includes(${JSON.stringify(renamedName)});
  })()`);
  assert.equal(dbQuery(`return (await prisma.category.findUnique({ where: { id: ${created.id} } })).name;`), renamedName, '改名已写库');

  // 新增重名 -> 409 红 Toast 分类名称已存在，DB 数量不变
  fill(s, '[data-testid="category-create-input"]', '数码配件');
  clickSafe(s, '[data-testid="category-create-btn"]');
  waitErrorToast(s, '分类名称已存在');
  assert.equal(dbQuery('return await prisma.category.count();'), catCountBefore + 1, '重名新增未新增分类');
  const createToastStyle = evalJs(s, `(() => {
    const el = Array.from(document.querySelectorAll('.toast-item.error')).find(e => e.textContent.includes('分类名称已存在'));
    return { bg: getComputedStyle(el).backgroundColor, color: getComputedStyle(el).color };
  })()`);
  assert.equal(createToastStyle.bg, 'rgb(220, 38, 38)', '错误 Toast 为红底 #dc2626');

  // 行内改名重名 -> 409 红 Toast，保持编辑态可继续改，取消后退出
  clickSafe(s, `tr[data-category-id="${created.id}"] [data-testid="category-edit-btn"]`);
  waitFor(s, '准备重名改名的编辑框', `Boolean(document.querySelector('tr[data-category-id="${created.id}"] [data-testid="category-edit-input"]'))`);
  fill(s, `tr[data-category-id="${created.id}"] [data-testid="category-edit-input"]`, '数码配件');
  clickSafe(s, `tr[data-category-id="${created.id}"] [data-testid="category-save-btn"]`);
  waitErrorToast(s, '分类名称已存在');
  const dupState = evalJs(s, `(() => {
    const row = document.querySelector('tr[data-category-id="${created.id}"]');
    return { editing: row.dataset.editing, stillThere: Boolean(document.querySelectorAll('tr[data-category-id="${created.id}"]').length === 1) };
  })()`);
  assert.equal(dupState.editing, 'true', '重名保存失败后保持编辑态');
  assert.equal(dupState.stillThere, true, '行未重复');
  assert.equal(dbQuery(`return (await prisma.category.findUnique({ where: { id: ${created.id} } })).name;`), renamedName, '重名改名 DB 未变');
  assert.equal(dbQuery(`return await prisma.category.count({ where: { name: '数码配件' } });`), 1, '数码配件仍只有 1 个');
  clickSafe(s, `tr[data-category-id="${created.id}"] [data-testid="category-cancel-btn"]`);
  waitFor(s, '取消后恢复正常行', `document.querySelector('tr[data-category-id="${created.id}"]')?.dataset.editing === 'false'`);

  // 非空分类删除：先 dismiss 再 accept 验证 409 只弹一次 confirm
  const digitalCat = dbQuery(`return await prisma.category.findUnique({ where: { name: '数码配件' } });`);
  evalJs(s, `window.__confirmCount = 0; if (!window.__origConfirm) { window.__origConfirm = window.confirm; window.confirm = function(...args) { window.__confirmCount++; return window.__origConfirm.apply(this, args); }; } window.__confirmCount = 0; true`);
  const delDigital = `tr[data-category-id="${digitalCat.id}"] [data-testid="category-delete-btn"]`;
  clickSafe(s, delDigital);
  sleep(300);
  const dlg1 = ab(s, ['dialog', 'status']);
  assert.ok(dlg1.includes('confirm') || dlg1.includes('数码配件'), `原生 confirm 打开: ${dlg1}`);
  ab(s, ['dialog', 'dismiss']);
  waitFor(s, '取消原生 confirm 后可恢复 eval', `window.__confirmCount === 1`);
  sleep(300);
  assert.equal(evalJs(s, `window.__confirmCount`), 1, '取消删除只弹 1 次 confirm');
  assert.ok(evalJs(s, `Boolean(document.querySelector('tr[data-category-id="${digitalCat.id}"]'))`), '取消后分类保留在列表');

  evalJs(s, 'window.__confirmCount = 0; true');
  clickSafe(s, delDigital);
  ab(s, ['dialog', 'accept']);
  waitErrorToast(s, '该分类下还有商品，不能删除');
  const after409 = evalJs(s, `({
    confirmCount: window.__confirmCount,
    modalCount: document.querySelectorAll('[role="dialog"], dialog[open], .modal').length,
    rowExists: Boolean(document.querySelector('tr[data-category-id="${digitalCat.id}"]')),
  })`);
  assert.equal(after409.confirmCount, 1, '409 后没有再弹第二次 confirm');
  assert.equal(after409.modalCount, 0, '409 后没有额外弹窗');
  assert.equal(after409.rowExists, true, '非空分类仍在列表');
  assert.ok(dbQuery(`return await prisma.category.findUnique({ where: { id: ${digitalCat.id} } });`), '非空分类仍在 DB');

  // 空分类确认后删除成功，侧栏商品数角标不变
  const prodBadgeBefore = String(evalJs(s, `document.querySelector('[data-testid="sidebar-product-badge"]').textContent.trim()`));
  clickSafe(s, `tr[data-category-id="${created.id}"] [data-testid="category-delete-btn"]`);
  ab(s, ['dialog', 'accept']);
  waitFor(s, '空分类行原地消失', `!document.querySelector('tr[data-category-id="${created.id}"]')`);
  assert.equal(dbQuery(`return await prisma.category.findUnique({ where: { id: ${created.id} } });`), null, '空分类已从 DB 删除');
  assert.equal(String(evalJs(s, `document.querySelector('[data-testid="sidebar-product-badge"]').textContent.trim()`)), prodBadgeBefore, '侧栏商品数角标不变');

  // US55：改名后前台筛选胶囊显示新名，旧 ?category=<id> 链接仍正常筛选
  const bookCat = dbQuery(`return await prisma.category.findUnique({ where: { name: '图书文创' } });`);
  clickSafe(s, `tr[data-category-id="${bookCat.id}"] [data-testid="category-edit-btn"]`);
  waitFor(s, '图书文创进入编辑态', `Boolean(document.querySelector('tr[data-category-id="${bookCat.id}"] [data-testid="category-edit-input"]'))`);
  fill(s, `tr[data-category-id="${bookCat.id}"] [data-testid="category-edit-input"]`, '文创精选');
  clickSafe(s, `tr[data-category-id="${bookCat.id}"] [data-testid="category-save-btn"]`);
  waitFor(s, '图书文创行改名为文创精选', `document.querySelector('tr[data-category-id="${bookCat.id}"]')?.textContent.includes('文创精选')`);

  // 在游客会话验证前台胶囊与旧链接
  abRaw(guest, ['close'], { allowFail: true });
  open(guest, '/', `Array.from(document.querySelectorAll('[data-testid="category-pill"]')).some(el => el.textContent.trim() === '文创精选')`);
  const newPill = evalJs(guest, `(() => {
    const pill = Array.from(document.querySelectorAll('[data-testid="category-pill"]')).find(el => el.dataset.categoryId === '${bookCat.id}');
    return { text: pill.textContent.trim(), dataId: pill.dataset.categoryId };
  })()`);
  assert.equal(newPill.text, '文创精选', '前台分类胶囊同步显示新名称文创精选');
  assert.equal(newPill.dataId, String(bookCat.id), '胶囊仍绑定原分类 ID');

  // 点击胶囊后 URL category=<id>
  clickSafe(guest, `[data-testid="category-pill"][data-category-id="${bookCat.id}"]`);
  waitFor(guest, '点击新胶囊 URL 带原分类 ID', `new URL(location.href).searchParams.get('category') === '${bookCat.id}'`);

  // 直接访问旧链接 ?category=<id>
  open(guest, `/?category=${bookCat.id}`, `Array.from(document.querySelectorAll('[data-testid="category-pill"]')).some(el => el.dataset.categoryId === '${bookCat.id}' && el.classList.contains('active'))`);
  const oldLinkCheck = evalJs(guest, `({
    categoryParam: new URL(location.href).searchParams.get('category'),
    pillText: Array.from(document.querySelectorAll('[data-testid="category-pill"]')).find(el => el.classList.contains('active'))?.textContent.trim(),
    names: Array.from(document.querySelectorAll('[data-testid="product-name"]')).map(el => el.textContent.trim()),
    productCountText: document.querySelector('[data-testid="product-count"]')?.textContent || '',
  })`);
  assert.equal(oldLinkCheck.categoryParam, String(bookCat.id), '旧链接保留 category=<数字ID>');
  assert.equal(oldLinkCheck.pillText, '文创精选', '旧链接下激活胶囊为新名');
  assert.equal(oldLinkCheck.names.length, 4, '旧链接筛选出 4 件图书文创商品');
  assert.ok(oldLinkCheck.names.some((n) => n.includes('国风金属书签礼盒')), '包含国风金属书签礼盒');

  assert.deepEqual(runtimeErrors(s), [], 'admin 会话分类切片无 JS 报错');
  assert.deepEqual(runtimeErrors(guest), [], 'guest 会话前台筛选无 JS 报错');
  console.log('切片 categories 通过 ✔');
});

// ---------------- 2. 订单筛选、合法按钮、发货/完成流转与侧栏角标 ----------------
runSlice('orders', async () => {
  const s = SESSIONS.admin;
  const buyer = SESSIONS.buyer;

  // 幂等准备：恢复 buyer 种子订单为 PAID（清除发货/完成时间），清理旧临时待支付订单
  dbQuery(`
    const buyerUser = await prisma.user.findUnique({ where: { username: 'buyer' } });
    const seedOrder = await prisma.order.findFirst({ where: { userId: buyerUser.id, status: { in: ['PAID', 'SHIPPED', 'COMPLETED'] } }, orderBy: { id: 'asc' } });
    await prisma.order.deleteMany({ where: { receiverName: '临时待支付收货人' } });
    if (seedOrder) {
      await prisma.order.update({
        where: { id: seedOrder.id },
        data: { status: 'PAID', shippedAt: null, completedAt: null, paidAt: seedOrder.paidAt ?? new Date() },
      });
    }
    return true;
  `);

  const seedOrder = dbQuery(`
    const u = await prisma.user.findUnique({ where: { username: 'buyer' } });
    return await prisma.order.findFirst({ where: { userId: u.id, receiverName: { not: '临时待支付收货人' } }, orderBy: { id: 'asc' }, include: { items: { orderBy: { id: 'asc' } } } });
  `);
  assert.ok(seedOrder && seedOrder.status === 'PAID' && seedOrder.totalCents === 27880, '预置 PAID 订单就绪 (27880 分)');
  const origItems = seedOrder.items.map((it) => ({ id: it.id, priceCents: it.priceCents, productName: it.productName, quantity: it.quantity }));

  loginFresh(s, 'admin', 'admin');
  open(s, '/admin/orders', "Boolean(document.querySelector('[data-testid=\"admin-orders-table\"]'))");
  assert.ok(String(evalJs(s, 'document.querySelector("h1").textContent')).includes('订单管理'), 'h1 为订单管理');
  assert.equal(evalJs(s, `document.querySelectorAll('select').length`), 0, '订单页无自由状态下拉框');

  const rowSel = `tr[data-order-id="${seedOrder.id}"]`;
  waitFor(s, '预置订单行出现', `Boolean(document.querySelector('${rowSel}'))`);
  const rowInfo = evalJs(s, `(() => {
    const row = document.querySelector('${rowSel}');
    const pill = row.querySelector('[data-testid="admin-order-status"]');
    const cs = getComputedStyle(pill);
    return {
      text: row.innerText,
      pillText: pill.textContent.trim(),
      pillBg: cs.backgroundColor,
      pillColor: cs.color,
      pillFontSize: cs.fontSize,
      pillFontWeight: cs.fontWeight,
      shipBtns: row.querySelectorAll('[data-testid="order-ship-btn"]').length,
      completeBtns: row.querySelectorAll('[data-testid="order-complete-btn"]').length,
      cancelBtns: Array.from(row.querySelectorAll('button')).filter(b => b.textContent.includes('取消')).length,
      buttons: Array.from(row.querySelectorAll('button')).map(b => b.textContent.trim()),
    };
  })()`);
  assert.ok(rowInfo.text.includes(`#${seedOrder.id}`), '展示订单编号 #<id>');
  assert.ok(rowInfo.text.includes('buyer'), '展示下单用户名 buyer');
  assert.ok(rowInfo.text.includes('¥278.80'), '展示金额 ¥278.80');
  assert.equal(rowInfo.pillText, '已支付');
  assert.equal(rowInfo.pillBg, 'rgb(37, 99, 235)', '已支付胶囊实心蓝 #2563eb');
  assert.equal(rowInfo.pillColor, 'rgb(255, 255, 255)', '胶囊白字');
  assert.equal(rowInfo.pillFontSize, '12px');
  assert.ok(Number(rowInfo.pillFontWeight) >= 700, '胶囊粗体');
  assert.ok(rowInfo.text.includes('蓝牙耳机') && rowInfo.text.includes('马克杯'), '商品明细快照摘要');
  const receiverCheck = dbQuery(`return prisma.order.findUnique({ where: { id: ${seedOrder.id} } }).then(o => [o.receiverName, o.receiverPhone, o.receiverAddress]);`);
  for (const part of receiverCheck) {
    assert.ok(rowInfo.text.includes(part), `收货信息完整展示「${part}」`);
  }
  assert.equal(rowInfo.shipBtns, 1, 'PAID 行只亮发货按钮');
  assert.equal(rowInfo.completeBtns, 0, 'PAID 行不显示标记完成');
  assert.equal(rowInfo.cancelBtns, 0, 'PAID 行无取消订单按钮');
  assert.deepEqual(rowInfo.buttons, ['发货'], 'PAID 行唯一按钮为发货');

  // 状态筛选标签 URL 参数与激活态
  const tabLabels = evalJs(s, `Array.from(document.querySelectorAll('[data-testid="order-status-tabs"] a')).map(a => a.textContent.trim())`);
  assert.deepEqual(tabLabels, ['全部', '待支付', '已支付', '已发货', '已完成', '已取消'], '六个状态筛选标签完整');

  clickSafe(s, '[data-testid="order-filter-PAID"]');
  waitFor(s, '点击已支付标签 URL 带 status=PAID', `location.pathname === '/admin/orders' && new URL(location.href).searchParams.get('status') === 'PAID'`);
  assert.ok(evalJs(s, `Boolean(document.querySelector('${rowSel}'))`), '已支付筛选下种子订单可见');
  assert.equal(evalJs(s, `document.querySelector('[data-testid="order-filter-PAID"]').classList.contains('is-active')`), true, '已支付标签高亮');

  open(s, '/admin/orders?status=INVALID_STATUS', `Boolean(document.querySelector('${rowSel}'))`);
  assert.equal(evalJs(s, `document.querySelector('[data-testid="order-filter-ALL"]').classList.contains('is-active')`), true, '非法状态参数高亮「全部」标签');
  assert.equal(evalJs(s, `document.querySelector('[data-testid="order-filter-PAID"]').classList.contains('is-active')`), false, '非法状态不高亮已支付');

  // 造一笔临时 PENDING_PAYMENT 订单验证待支付无发货/完成按钮、橙色胶囊
  const pendingOrder = dbQuery(`
    const u = await prisma.user.findUnique({ where: { username: 'buyer' } });
    const p = await prisma.product.findFirst({ where: { name: { contains: '蓝牙耳机' } } });
    return await prisma.order.create({
      data: {
        userId: u.id, status: 'PENDING_PAYMENT', totalCents: p.priceCents,
        receiverName: '临时待支付收货人', receiverPhone: '13900001111', receiverAddress: '上海市浦东新区测试路 1 号',
        items: { create: [{ productId: p.id, productName: p.name, priceCents: p.priceCents, quantity: 1 }] },
      },
    });
  `);
  clickSafe(s, '[data-testid="order-filter-PENDING_PAYMENT"]');
  waitFor(s, '点击待支付标签 URL 带 status=PENDING_PAYMENT', `new URL(location.href).searchParams.get('status') === 'PENDING_PAYMENT'`);
  waitFor(s, '待支付临时订单显示', `Boolean(document.querySelector('tr[data-order-id="${pendingOrder.id}"]'))`);
  assert.equal(evalJs(s, `Boolean(document.querySelector('${rowSel}'))`), false, '待支付筛选下不显示已支付种子订单');
  const pendingRow = evalJs(s, `(() => {
    const row = document.querySelector('tr[data-order-id="${pendingOrder.id}"]');
    const pill = row.querySelector('[data-testid="admin-order-status"]');
    return { pillText: pill.textContent.trim(), pillBg: getComputedStyle(pill).backgroundColor, buttons: Array.from(row.querySelectorAll('button')).map(b => b.textContent.trim()) };
  })()`);
  assert.equal(pendingRow.pillText, '待支付');
  assert.equal(pendingRow.pillBg, 'rgb(234, 88, 12)', '待支付胶囊实心橙 #ea580c');
  assert.deepEqual(pendingRow.buttons, [], 'PENDING_PAYMENT 行不显示发货或完成按钮');

  // 其余筛选标签链接 URL 参数逐一校验
  for (const [key, param] of [['SHIPPED', 'status=SHIPPED'], ['COMPLETED', 'status=COMPLETED'], ['CANCELLED', 'status=CANCELLED']]) {
    open(s, `/admin/orders?status=${key === 'SHIPPED' ? 'SHIPPED' : key === 'COMPLETED' ? 'COMPLETED' : 'CANCELLED'}`, `Boolean(document.querySelector('[data-testid="order-filter-ALL"]'))`);
    clickSafe(s, `[data-testid="order-filter-${key}"]`);
    waitFor(s, `点击 ${key} 标签 URL 参数`, `location.search.includes('${param}')`);
  }

  // 切回「全部」执行 PAID -> SHIPPED -> COMPLETED
  clickSafe(s, '[data-testid="order-filter-ALL"]');
  waitFor(s, '回到全部列表无 status 参数', `location.pathname === '/admin/orders' && location.search === ''`);
  waitFor(s, '种子订单行可见', `Boolean(document.querySelector('${rowSel}'))`);
  assert.equal(String(evalJs(s, `document.querySelector('[data-testid="sidebar-pending-badge"]').textContent.trim()`)), '1', '发货前侧栏待发货角标为 1');

  // 提前登录买家会话用于同步跨验
  loginFresh(buyer, 'buyer', 'buyer');
  open(buyer, `/orders/${seedOrder.id}`, "Boolean(document.querySelector('[data-testid=\"order-status-badge\"]'))");
  assert.equal(String(evalJs(buyer, `document.querySelector('[data-testid="order-status-badge"]').textContent.trim()`)), '已支付', '发货前买家详情页状态为已支付');

  clickSafe(s, `${rowSel} [data-testid="order-ship-btn"]`);
  waitFor(s, '点击发货后行变紫色已发货胶囊', `(() => {
    const row = document.querySelector('${rowSel}');
    if (!row) return false;
    const pill = row.querySelector('[data-testid="admin-order-status"]');
    return pill && pill.textContent.trim() === '已发货' && getComputedStyle(pill).backgroundColor === 'rgb(124, 58, 237)';
  })()`);
  waitFor(s, '侧栏待发货角标从 1 变为 0', `document.querySelector('[data-testid="sidebar-pending-badge"]').textContent.trim() === '0'`);
  assert.equal(getUrl(s), `${BASE_URL}/admin/orders`, '发货成功后原地刷新不跳页、不改 URL');
  open(buyer, `/orders/${seedOrder.id}`, "document.querySelector('[data-testid=\"order-status-badge\"]')?.textContent.trim() === '已发货'");
  assert.ok(evalJs(buyer, `Boolean(document.querySelector('[data-testid="order-confirm-receive"]'))`), '已发货后买家详情页出现确认收货按钮');
  const afterShipRow = evalJs(s, `(() => {
    const row = document.querySelector('${rowSel}');
    return {
      buttons: Array.from(row.querySelectorAll('button')).map(b => b.textContent.trim()),
      hasShip: Boolean(row.querySelector('[data-testid="order-ship-btn"]')),
      hasComplete: Boolean(row.querySelector('[data-testid="order-complete-btn"]')),
    };
  })()`);
  assert.equal(afterShipRow.hasShip, false, '已发货后发货按钮消失');
  assert.equal(afterShipRow.hasComplete, true, '已发货后显示标记完成按钮');
  assert.deepEqual(afterShipRow.buttons, ['标记完成']);

  clickSafe(s, `${rowSel} [data-testid="order-complete-btn"]`);
  waitFor(s, '标记完成后行变绿色已完成胶囊', `(() => {
    const row = document.querySelector('${rowSel}');
    if (!row) return false;
    const pill = row.querySelector('[data-testid="admin-order-status"]');
    return pill && pill.textContent.trim() === '已完成' && getComputedStyle(pill).backgroundColor === 'rgb(22, 163, 74)';
  })()`);
  waitFor(s, '已完成行按钮消失', `document.querySelector('${rowSel}').querySelectorAll('button').length === 0`);
  assert.equal(getUrl(s), `${BASE_URL}/admin/orders`, '标记完成后原地刷新不跳页');

  const orderAfter = dbQuery(`return await prisma.order.findUnique({ where: { id: ${seedOrder.id} }, include: { items: { orderBy: { id: 'asc' } } } });`);
  assert.equal(orderAfter.status, 'COMPLETED');
  assert.ok(orderAfter.shippedAt && orderAfter.completedAt, 'shippedAt 与 completedAt 均已写入');
  assert.equal(orderAfter.totalCents, 27880, '订单总额快照不变');
  assert.deepEqual(
    orderAfter.items.map((it) => ({ id: it.id, priceCents: it.priceCents, productName: it.productName, quantity: it.quantity })),
    origItems,
    'OrderItem 单价快照 19900/3990 与名称不变',
  );

  // 04 已合入：真实买家详情页同步显示管理员标记完成后的「已完成」
  open(buyer, `/orders/${seedOrder.id}`, "document.querySelector('[data-testid=\"order-status-badge\"]')?.textContent.trim() === '已完成'");
  assert.equal(evalJs(buyer, `Boolean(document.querySelector('[data-testid="order-confirm-receive"]'))`), false, '已完成订单不再显示确认收货按钮');

  // 交叉验证：另一笔 SHIPPED 订单由买家本人点「确认收货」，写同一 status/completedAt 且不重复改库存
  const stockBeforeBuyerConfirm = dbQuery(`return (await prisma.product.findFirst({ where: { name: { contains: '蓝牙耳机' } } })).stock;`);
  const secondOrder = dbQuery(`
    const u = await prisma.user.findUnique({ where: { username: 'buyer' } });
    const p = await prisma.product.findFirst({ where: { name: { contains: '蓝牙耳机' } } });
    return await prisma.order.create({
      data: {
        userId: u.id, status: 'SHIPPED', totalCents: p.priceCents,
        receiverName: '临时待支付收货人', receiverPhone: '13900001111', receiverAddress: '上海市浦东新区测试路 1 号',
        paidAt: new Date(Date.now() - 120000), shippedAt: new Date(Date.now() - 60000),
        items: { create: [{ productId: p.id, productName: p.name, priceCents: p.priceCents, quantity: 1 }] },
      },
    });
  `);
  open(buyer, `/orders/${secondOrder.id}`, "document.querySelector('[data-testid=\"order-status-badge\"]')?.textContent.trim() === '已发货'");
  clickSafe(buyer, '[data-testid="order-confirm-receive"]');
  waitFor(buyer, '买家本人确认收货后状态变已完成', `document.querySelector('[data-testid="order-status-badge"]')?.textContent.trim() === '已完成'`);
  const secondAfter = dbQuery(`return await prisma.order.findUnique({ where: { id: ${secondOrder.id} } });`);
  assert.equal(secondAfter.status, 'COMPLETED', '买家确认收货后 DB 为 COMPLETED');
  assert.ok(secondAfter.completedAt, '买家确认收货写入 completedAt');
  assert.equal(dbQuery(`return (await prisma.product.findFirst({ where: { name: { contains: '蓝牙耳机' } } })).stock;`), stockBeforeBuyerConfirm, '买家确认收货不重复扣库存');

  assert.ok(!String(evalJs(buyer, 'document.body.innerText')).includes('PrismaClient'), '买家详情页无数据库堆栈泄露');

  assert.deepEqual(runtimeErrors(s), [], 'admin 订单切片无 JS 报错');
  assert.deepEqual(runtimeErrors(buyer), [], 'buyer 会话无 JS 报错');
  console.log('切片 orders 通过 ✔');
});

// ---------------- 3. API 401/403/400/404/409 边界安全（均不写库） ----------------
runSlice('security', () => {
  const admin = SESSIONS.admin;
  const buyer = SESSIONS.buyer;
  const guest = SESSIONS.guest;

  const snapshotDb = () => ({
    catCount: dbQuery('return await prisma.category.count();'),
    catNames: dbQuery(`return (await prisma.category.findMany({ orderBy: { id: 'asc' } })).map(c => c.name);`),
    orderStatus: dbQuery(`return (await prisma.order.findMany({ orderBy: { id: 'asc' } })).map(o => ({ id: o.id, status: o.status, shippedAt: o.shippedAt }));`),
  });
  const beforeDb = snapshotDb();

  const sampleCat = dbQuery('return await prisma.category.findFirst({ orderBy: { id: "asc" } });');
  const sampleOrder = dbQuery('return await prisma.order.findFirst({ orderBy: { id: "asc" } });');
  const urls = [
    ['/api/admin/categories', 'POST', { name: '越权分类' }],
    [`/api/admin/categories/${sampleCat.id}`, 'PATCH', { name: '越权改名' }],
    [`/api/admin/categories/${sampleCat.id}`, 'DELETE', undefined],
    [`/api/admin/orders/${sampleOrder.id}/ship`, 'POST', undefined],
    [`/api/admin/orders/${sampleOrder.id}/complete`, 'POST', undefined],
  ];

  // 普通买家 -> 403 精确文案且页面 403 卡无侧栏
  loginFresh(buyer, 'buyer', 'buyer');
  for (const [url, method, body] of urls) {
    const r = browserFetch(buyer, url, method, body);
    assert.equal(r.status, 403, `买家 ${method} ${url} 应返回 403`);
    assert.equal(r.body?.ok, false);
    assert.equal(r.body?.message, '无权限执行此操作');
  }
  for (const path of ['/admin/categories', '/admin/orders']) {
    open(buyer, path, "document.body.innerText.includes('403')");
    const info = evalJs(buyer, `({
      text: document.body.innerText,
      sidebar: Boolean(document.querySelector('[data-testid="admin-sidebar"]')),
    })`);
    assert.ok(info.text.includes('当前账号是普通买家，后台仅限管理员访问'), `买家访问 ${path} 显示 403 说明文案`);
    assert.equal(info.sidebar, false, `买家访问 ${path} 不渲染后台侧栏`);
  }

  // 游客 -> 401 精确文案（含非法 JSON 先鉴权后解析 body）
  abRaw(guest, ['close'], { allowFail: true });
  open(guest, '/login', "Boolean(document.querySelector('input[name=username]'))");
  clearCookies(guest);
  open(guest, '/login', "Boolean(document.querySelector('input[name=username]'))");
  for (const [url, method, body] of urls) {
    const r = browserFetch(guest, url, method, body);
    assert.equal(r.status, 401, `游客 ${method} ${url} 应返回 401`);
    assert.equal(r.body?.ok, false);
    assert.equal(r.body?.message, '请先登录后再操作');
  }
  const invalidJsonGuest = browserFetch(guest, '/api/admin/categories', 'POST', undefined, 'not-json{{{');
  assert.equal(invalidJsonGuest.status, 401, '游客带非法 JSON body 仍优先返回 401');
  assert.equal(invalidJsonGuest.body?.message, '请先登录后再操作');

  // 管理员参数与业务错误映射
  loginFresh(admin, 'admin', 'admin');
  const patchAbc = browserFetch(admin, '/api/admin/categories/abc', 'PATCH', { name: '合法名' });
  assert.equal(patchAbc.status, 400, 'PATCH 非数字分类 ID 返回 400');
  assert.equal(patchAbc.body.ok, false);
  assert.equal(browserFetch(admin, '/api/admin/categories/0', 'PATCH', { name: '合法名' }).status, 400);
  assert.equal(browserFetch(admin, '/api/admin/categories/-1', 'DELETE').status, 400);
  assert.equal(browserFetch(admin, '/api/admin/orders/abc/ship', 'POST').status, 400);

  const patchMissing = browserFetch(admin, '/api/admin/categories/999999', 'PATCH', { name: '合法名' });
  assert.equal(patchMissing.status, 404);
  assert.equal(patchMissing.body.message, '分类不存在');
  assert.equal(browserFetch(admin, '/api/admin/categories/999999', 'DELETE').status, 404);

  const shipMissing = browserFetch(admin, '/api/admin/orders/999999/ship', 'POST');
  assert.equal(shipMissing.status, 404);
  assert.equal(shipMissing.body.message, '订单不存在');
  const completeMissing = browserFetch(admin, '/api/admin/orders/999999/complete', 'POST');
  assert.equal(completeMissing.status, 404);
  assert.equal(completeMissing.body.message, '订单不存在');

  for (const badName of ['', '   ', '超'.repeat(21), 123, null]) {
    const r = browserFetch(admin, `/api/admin/categories/${sampleCat.id}`, 'PATCH', { name: badName });
    assert.equal(r.status, 400, `PATCH 非法分类名 ${JSON.stringify(badName)} 应 400`);
    assert.equal(r.body.ok, false);
  }
  const badJsonAdmin = browserFetch(admin, '/api/admin/categories', 'POST', undefined, '{bad');
  assert.equal(badJsonAdmin.status, 400, '管理员非法 JSON body 返回 400');

  const postMissingCatName = browserFetch(admin, '/api/admin/categories', 'POST', {});
  assert.equal(postMissingCatName.status, 400);

  // 当前种子订单已被 orders 切片流转为 COMPLETED，再点 ship/complete 接口应 409
  const shipConflict = browserFetch(admin, `/api/admin/orders/${sampleOrder.id}/ship`, 'POST');
  const completeConflict = browserFetch(admin, `/api/admin/orders/${sampleOrder.id}/complete`, 'POST');
  for (const r of [shipConflict, completeConflict]) {
    assert.equal(r.status, 409, '非目标状态流转接口返回 409');
    assert.equal(r.body.ok, false);
  }

  // 越权请求未污染库：除 orders 切片自己 409 冲突测试外，分类库与订单状态保持安全切片初始快照
  assert.equal(dbQuery('return await prisma.category.count();'), beforeDb.catCount, '401/403 越权后分类总数未变');
  assert.deepEqual(dbQuery(`return (await prisma.category.findMany({ orderBy: { id: 'asc' } })).map(c => c.name);`), beforeDb.catNames, '分类名称未被越权修改');
  const afterOrderStatuses = dbQuery(`return (await prisma.order.findMany({ orderBy: { id: 'asc' } })).map(o => o.status);`);
  assert.deepEqual(afterOrderStatuses, beforeDb.orderStatus.map((o) => o.status), '越权请求后订单状态未变');

  assert.deepEqual(runtimeErrors(buyer), [], 'buyer 会话 security 切片无 JS 报错');
  assert.deepEqual(runtimeErrors(guest), [], 'guest 会话 security 切片无 JS 报错');
  assert.deepEqual(runtimeErrors(admin), [], 'admin 会话 security 切片无 JS 报错');
  console.log('切片 security 通过 ✔');
});

// ---------------- 4. 桌面 1280 与手机 375 响应式与无 JS 报错 ----------------
runSlice('responsive', async () => {
  const s = SESSIONS.admin;
  loginFresh(s, 'admin', 'admin');

  for (const [w, h] of [[1280, 800], [375, 812]]) {
    ab(s, ['set', 'viewport', String(w), String(h)]);

    open(s, '/admin/categories', "Boolean(document.querySelector('[data-testid=\"admin-categories-table\"]'))");
    assertNoOverflow(s, `分类页 ${w}×${h}`);
    if (w === 375) {
      assertMobileTableCards(s, '[data-testid="admin-categories-table"]', '分类页');

      // 切换一行进行内编辑：input + 保存/取消可见且不重叠
      clickSafe(s, `tr[data-testid="category-row"]:first-child [data-testid="category-edit-btn"]`);
      waitFor(s, '移动端行进入编辑态', `document.querySelector('tr[data-testid="category-row"][data-editing="true"]') !== null`);
      const editLayout = evalJs(s, `(() => {
        const row = document.querySelector('tr[data-testid="category-row"][data-editing="true"]');
        const input = row.querySelector('[data-testid="category-edit-input"]');
        const save = row.querySelector('[data-testid="category-save-btn"]');
        const cancel = row.querySelector('[data-testid="category-cancel-btn"]');
        const ri = input.getBoundingClientRect(), rs = save.getBoundingClientRect(), rc = cancel.getBoundingClientRect();
        return {
          visible: ri.width > 50 && rs.width > 20 && rc.width > 20,
          inputLeft: ri.left, inputRight: ri.right,
          saveRight: rs.right, cancelRight: rc.right,
          overlapSaveCancel: rs.right > rc.left + 1 && rs.left < rc.right - 1 && rs.bottom > rc.top + 1 && rs.top < rc.bottom - 1,
        };
      })()`);
      assert.ok(editLayout.visible, '375px 行内编辑输入框与保存/取消按钮均可见');
      assert.ok(editLayout.inputLeft >= 0 && editLayout.cancelRight <= 376, '375px 编辑控件在视口内不越界');
      assert.equal(editLayout.overlapSaveCancel, false, '375px 保存与取消按钮不重叠');
      assertNoOverflow(s, '分类页 375×812（行内编辑态）');
      clickSafe(s, `tr[data-testid="category-row"][data-editing="true"] [data-testid="category-cancel-btn"]`);
      waitFor(s, '取消移动端行内编辑', `!document.querySelector('tr[data-testid="category-row"][data-editing="true"]')`);
    }

    open(s, '/admin/orders', "Boolean(document.querySelector('[data-testid=\"admin-orders-table\"]'))");
    assertNoOverflow(s, `订单页 ${w}×${h}`);
    assert.ok(evalJs(s, `document.querySelectorAll('[data-testid="order-status-tabs"] a').length === 6`), `${w}px 下六个筛选标签可见`);
    if (w === 375) {
      assertMobileTableCards(s, '[data-testid="admin-orders-table"]', '订单页');
    }

    open(s, '/admin/orders?status=SHIPPED', "Boolean(document.querySelector('[data-testid=\"admin-orders-table\"]'))");
    assertNoOverflow(s, `订单页筛选列表 ${w}×${h}`);
  }

  assert.deepEqual(runtimeErrors(s), [], 'responsive 切片无 JS 报错');
  console.log('切片 responsive 通过 ✔');
});

async function main() {
  const order = ['categories', 'orders', 'security', 'responsive'];
  const passed = [];
  try {
    for (const name of order) {
      if (SLICE !== 'all' && SLICE !== name) continue;
      console.log(`\n=== 接缝二切片：${name} ===`);
      await slices.get(name)();
      passed.push(name);
    }
    console.log(`\n汇总：${passed.length} 个切片（${passed.join(', ')}）全部通过，累计 ${assertionCount} 条断言全部通过 ✔`);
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
