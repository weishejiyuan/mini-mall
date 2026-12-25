// 接缝二浏览器验收脚本：使用本机 agent-browser 驱动真实开发服务器（不依赖任何测试框架包）。
// 用法：node scripts/verify-ticket-01.mjs [--slice=home|filters|detail|mobile|all] [--url=http://localhost:3101]
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const args = process.argv.slice(2);
const sliceArg = args.find((a) => a.startsWith('--slice='));
const urlArg = args.find((a) => a.startsWith('--url='));
const SLICE = sliceArg ? sliceArg.split('=')[1] : 'all';
const BASE_URL = urlArg ? urlArg.split('=')[1] : 'http://localhost:3101';
const SESSION = 'ab-01-guest';
const BIN = process.platform === 'win32' ? 'agent-browser.exe' : 'agent-browser';

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function ab(commandArgs, options = {}) {
  const result = spawnSync(BIN, ['--session', SESSION, ...commandArgs], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  if (!options.allowFail && result.status !== 0) {
    throw new Error(
      `agent-browser ${commandArgs.join(' ')} 失败 (exit ${result.status}):\n${result.stdout}\n${result.stderr}`,
    );
  }
  return (result.stdout || '').trim();
}

function evalJs(script) {
  const raw = ab(['--json', 'eval', script]);
  const parsed = JSON.parse(raw);
  if (!parsed.success) {
    throw new Error(`eval 失败: ${JSON.stringify(parsed)}`);
  }
  return parsed.data?.result;
}

function fillInput(selector, value) {
  const start = Date.now();
  let lastError = null;
  while (Date.now() - start < 15000) {
    try {
      ab(['fill', selector, value]);
      return;
    } catch (err) {
      lastError = err;
      sleep(300);
    }
  }
  throw lastError;
}

function open(pathOrUrl) {
  const target = pathOrUrl.startsWith('http') ? pathOrUrl : `${BASE_URL}${pathOrUrl}`;
  ab(['open', target]);
  waitFor(
    '页面可见内容渲染完成且无加载遮罩',
    "Boolean(document.querySelector('h1, .status-title') && document.querySelector('h1, .status-title').getBoundingClientRect().height > 0 && !document.querySelector('.load-cover'))",
  );
}

function clickSafe(selector) {
  const start = Date.now();
  let lastError = null;
  while (Date.now() - start < 10000) {
    try {
      ab(['click', selector]);
      return;
    } catch (err) {
      lastError = err;
      sleep(250);
    }
  }
  throw lastError;
}

function waitFor(description, script, timeoutMs = 12000) {
  if (script === undefined) {
    script = description;
    description = script;
  }
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      if (evalJs(script)) {
        return;
      }
    } catch {
      // 导航过程中页面上下文短暂不可用时继续重试
    }
    sleep(150);
  }
  throw new Error(`等待超时：${description}（条件：${script}）`);
}

function getUrl() {
  return String(evalJs('location.href'));
}

function assertNoOverflow(label) {
  const metrics = evalJs(
    '({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth })',
  );
  assert.ok(
    metrics.scrollWidth <= metrics.innerWidth,
    `${label} 出现横向溢出: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`,
  );
  console.log(
    `  [OK] ${label} 无横向溢出 (scrollWidth=${metrics.scrollWidth}, innerWidth=${metrics.innerWidth})`,
  );
}

const slices = new Map();
function runSlice(name, fn) {
  slices.set(name, fn);
}

// 预设 12 件商品名称与价格（来源：规格第 9 节独立事实）
const EXPECTED_ALL = [
  '无线蓝牙耳机',
  '机械键盘 87 键',
  '65W 快充充电器',
  'Type-C 编织数据线 1.5m',
  '北欧陶瓷马克杯',
  '大容量保温杯 500ml',
  '柔软亲肤毛巾两条装',
  '简约桌面收纳盒',
  '《JavaScript 入门与实践》',
  '精装硬壳笔记本 A5',
  '国风金属书签礼盒',
  '极简帆布袋',
];

runSlice('home', () => {
  ab(['set', 'viewport', '1280', '800']);
  open('/');
  waitFor('首页商品卡渲染', "document.querySelectorAll('[data-testid=\"product-card\"]').length >= 1");

  const cardCount = Number(
    evalJs("document.querySelectorAll('[data-testid=\"product-card\"]').length"),
  );
  assert.equal(cardCount, 12, '首页默认应展示全部 12 件商品（含已下架）');

  const names = evalJs(
    "Array.from(document.querySelectorAll('[data-testid=\"product-name\"]')).map(el => el.textContent.trim())",
  );
  assert.deepEqual(names, EXPECTED_ALL, '默认列表应按 id 升序展示 12 件商品');

  const countText = String(evalJs("document.querySelector('[data-testid=\"product-count\"]').textContent"));
  assert.ok(countText.includes('12'), `商品数量统计应包含 12，实际为「${countText}」`);

  const inactiveCard = evalJs(`(() => {
    const card = Array.from(document.querySelectorAll('[data-testid="product-card"]')).find(c => c.textContent.includes('极简帆布袋'));
    if (!card) return null;
    const btn = card.querySelector('[data-testid="card-add"]');
    return { badge: card.querySelector('[data-testid="card-badge"]')?.textContent.trim(), disabled: btn?.disabled };
  })()`);
  assert.equal(inactiveCard?.badge, '已下架', '帆布袋卡片徽章应为「已下架」');
  assert.equal(inactiveCard?.disabled, true, '已下架商品卡片加购按钮应禁用');

  const soldOutCard = evalJs(`(() => {
    const card = Array.from(document.querySelectorAll('[data-testid="product-card"]')).find(c => c.textContent.includes('简约桌面收纳盒'));
    if (!card) return null;
    const btn = card.querySelector('[data-testid="card-add"]');
    return { badge: card.querySelector('[data-testid="card-badge"]')?.textContent.trim(), btnText: btn?.textContent.trim(), disabled: btn?.disabled, cardText: card.textContent };
  })()`);
  assert.equal(soldOutCard?.badge, '已售罄', '收纳盒卡片徽章应为「已售罄」');
  assert.equal(soldOutCard?.disabled, true, '0 库存商品卡片按钮应禁用');
  assert.ok(soldOutCard.btnText.includes('售罄'), '0 库存按钮文案应包含售罄');

  const lowStockText = String(evalJs(`(() => {
    const card = Array.from(document.querySelectorAll('[data-testid="product-card"]')).find(c => c.textContent.includes('Type-C 编织数据线'));
    return card ? card.textContent : '';
  })()`));
  assert.ok(lowStockText.includes('仅剩 2 件'), '数据线卡片应显示琥珀提示「仅剩 2 件」');

  const priceSample = String(evalJs(`document.querySelector('[data-testid="product-card"] [data-testid="card-price"]').textContent.trim()`));
  assert.equal(priceSample, '¥199.00', '首件商品价格胶囊格式应为 ¥199.00');

  const svgLoad = evalJs(`(async () => {
    const imgs = Array.from(document.querySelectorAll('[data-testid="product-card"] img'));
    await Promise.all(imgs.map(img => img.complete ? Promise.resolve() : new Promise(r => { img.onload = r; img.onerror = r; })));
    return { count: imgs.length, allLoaded: imgs.every(img => img.naturalWidth > 0) };
  })()`);
  // eval 对 Promise 结果会自动等待
  assert.equal(svgLoad?.count, 12, '首页应渲染 12 张商品图');
  assert.equal(svgLoad?.allLoaded, true, '12 张本地 SVG 商品图应全部成功加载 (naturalWidth > 0)');

  assertNoOverflow('首页 1280×800');
  console.log('切片 home 通过 ✔');
});

function currentCardIds() {
  return evalJs(
    "Array.from(document.querySelectorAll('[data-testid=\"product-card\"]')).map(el => Number(el.getAttribute('data-product-id')))",
  ).map(Number);
}

function currentCardNames() {
  return evalJs(
    "Array.from(document.querySelectorAll('[data-testid=\"product-name\"]')).map(el => el.textContent.trim())",
  );
}

runSlice('filters', () => {
  ab(['set', 'viewport', '1280', '800']);
  open('/');
  waitFor("document.querySelectorAll('[data-testid=\"product-card\"]').length === 12", undefined);

  // 打字中途不改变 URL、不刷新列表
  waitFor('搜索输入框就绪且无加载遮罩', "document.querySelector('[data-testid=\"search-input\"]') && !document.querySelector('.load-cover')");
  fillInput('[data-testid="search-input"]', '机');
  sleep(400);
  assert.equal(new URL(getUrl()).searchParams.get('q'), null, '打字中途 URL 不应更新 q');
  assert.equal(Number(evalJs("document.querySelectorAll('[data-testid=\"product-card\"]').length")), 12, '打字中途不应刷新列表');

  // 点击「搜索」才更新 URL
  clickSafe('[data-testid="search-submit"]');
  waitFor('搜索后 URL 带 q=机', "new URL(location.href).searchParams.get('q') === '机'");
  waitFor('搜索后展示 2 件结果', "document.querySelectorAll('[data-testid=\"product-card\"]').length === 2");
  assert.deepEqual(currentCardNames(), ['无线蓝牙耳机', '机械键盘 87 键'], '关键词「机」默认 id 排序结果');

  // 切换排序保留 q
  ab(['select', '[data-testid="sort-select"]', 'price_desc', '--by', 'value']);
  waitFor('排序参数 price_desc 且保留 q', "new URL(location.href).searchParams.get('sort') === 'price_desc' && new URL(location.href).searchParams.get('q') === '机'");
  waitFor('价格排序后两件顺序正确', "document.querySelectorAll('[data-testid=\"product-name\"]').length === 2 && document.querySelector('[data-testid=\"product-name\"]').textContent.includes('机械键盘')");
  assert.deepEqual(currentCardNames(), ['机械键盘 87 键', '无线蓝牙耳机'], 'price_desc 下机械键盘应在耳机前');

  // 点击分类胶囊保留 q 与 sort
  const catId = Number(evalJs(`(() => {
    const btn = Array.from(document.querySelectorAll('[data-testid="category-pill"]')).find(b => b.textContent.trim() === '数码配件');
    return btn ? btn.getAttribute('data-category-id') : '';
  })()`));
  assert.ok(catId > 0, '能找到「数码配件」分类胶囊');
  ab(['click', `[data-testid="category-pill"][data-category-id="${catId}"]`]);
  waitFor('三条件全部写入 URL', `new URL(location.href).searchParams.get('q') === '机' && new URL(location.href).searchParams.get('category') === '${catId}' && new URL(location.href).searchParams.get('sort') === 'price_desc'`);
  assert.equal(Number(evalJs("document.querySelectorAll('[data-testid=\"product-card\"]').length")), 2, '三条件叠加仍命中 2 件');

  // 刷新后筛选不丢
  ab(['reload']);
  waitFor('刷新后筛选仍保留', "document.querySelectorAll('[data-testid=\"product-card\"]').length === 2 && new URL(location.href).searchParams.get('category') !== null");
  assert.deepEqual(currentCardNames(), ['机械键盘 87 键', '无线蓝牙耳机']);

  // 浏览器 Back 退回上一次筛选
  ab(['back']);
  waitFor('Back 后 category 参数移除', "new URL(location.href).searchParams.get('category') === null && new URL(location.href).searchParams.get('q') === '机'");
  waitFor('Back 后列表渲染恢复', "document.querySelectorAll('[data-testid=\"product-card\"]').length === 2");

  // 清空筛选恢复 12 件
  clickSafe('[data-testid="clear-filters"]');
  waitFor('清空筛选后恢复 12 件且 URL 无筛选参数', "document.querySelectorAll('[data-testid=\"product-card\"]').length === 12 && location.search === ''");

  // 非法 category 与非法 sort
  for (const badCategory of ['abc', '-1', '0', '1.5']) {
    open(`/?category=${encodeURIComponent(badCategory)}`);
    waitFor(`非法 category=${badCategory} 视为全部`, "document.querySelectorAll('[data-testid=\"product-card\"]').length === 12");
  }
  open('/?sort=bogus');
  waitFor('非法 sort 回退默认排序 12 件', "document.querySelectorAll('[data-testid=\"product-card\"]').length === 12");
  assert.deepEqual(currentCardIds(), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], '非法 sort 应按 id 升序');

  // 完整价格排序与同价 id 升序平局规则
  open('/?sort=price_asc');
  waitFor('price_asc 12 件渲染', "document.querySelectorAll('[data-testid=\"product-card\"]').length === 12");
  assert.deepEqual(currentCardIds(), [8, 4, 12, 10, 7, 11, 5, 9, 6, 3, 1, 2], 'price_asc 顺序及同价 4 在 12 前');
  open('/?sort=price_desc');
  waitFor('price_desc 12 件渲染', "document.querySelectorAll('[data-testid=\"product-card\"]').length === 12");
  assert.deepEqual(currentCardIds(), [2, 1, 3, 6, 9, 5, 11, 7, 10, 4, 12, 8], 'price_desc 顺序及同价 4 在 12 前');

  // 无结果状态卡与「清空筛选看全部」
  open('/');
  waitFor('回到完整列表且加载遮罩消失', "document.querySelectorAll('[data-testid=\"product-card\"]').length === 12 && !document.querySelector('.load-cover')");
  fillInput('[data-testid="search-input"]', '不存在的商品关键词xyz');
  ab(['press', 'Enter']);
  waitFor('回车提交后进入无结果状态', "document.body.innerText.includes('没找到相关商品')");
  assert.ok(getUrl().includes('q='), '回车提交后 URL 应带 q');
  const clearEmptyText = String(evalJs(`(() => {
    const el = Array.from(document.querySelectorAll('a, button')).find(b => b.textContent.includes('清空筛选看全部'));
    return el ? el.textContent.trim() : '';
  })()`));
  assert.ok(clearEmptyText.includes('清空筛选看全部'), '空结果卡应有「清空筛选看全部」按钮');
  clickSafe('[data-testid="empty-clear-all"]');
  waitFor('点击清空筛选看全部恢复 12 件', "document.querySelectorAll('[data-testid=\"product-card\"]').length === 12");

  // 游客点击首页「+ 加购」跳登录并携带合法单斜杠 next
  ab(['errors', '--clear']);
  clickSafe('.p-overlay-add:not(:disabled)');
  waitFor('游客首页点加购跳登录页', "location.pathname === '/login'");
  const cardNext = new URL(getUrl()).searchParams.get('next');
  assert.ok(
    cardNext && cardNext.startsWith('/') && !cardNext.startsWith('//'),
    `游客首页加购 next 应为站内单斜杠路径，实际 ${cardNext}`,
  );
  open('/');
  waitFor('回到首页 12 件渲染', "document.querySelectorAll('[data-testid=\"product-card\"]').length === 12");

  assertNoOverflow('首页筛选状态 1280×800');
  console.log('切片 filters 通过 ✔');
});

runSlice('detail', async () => {
  ab(['set', 'viewport', '1280', '800']);
  ab(['errors', '--clear']);

  // 正常商品详情：蓝牙耳机 id=1（预置订单扣减后库存 49）
  open('/products/1');
  waitFor('详情页标题渲染', "document.querySelector('h1') && document.querySelector('h1').textContent.includes('无线蓝牙耳机')");
  const detailText = String(evalJs('document.body.innerText'));
  for (const expected of ['¥199.00', '数码配件', '49', '仅剩']) {
    if (expected !== '仅剩') assert.ok(detailText.includes(expected), `详情页应包含「${expected}」`);
  }
  assert.ok(!detailText.includes('仅剩 49'), '库存 49 不应显示低库存提示');

  // 步进器最小为 1
  const qtyValue = () => Number(evalJs("document.querySelector('[data-testid=\"qty-value\"]').textContent.trim()"));
  assert.equal(qtyValue(), 1, '步进器初始数量应为 1');
  assert.equal(evalJs("document.querySelector('[data-testid=\"qty-minus\"]').disabled"), true, '数量为 1 时「−」应禁用');
  ab(['click', '[data-testid="qty-plus"]']);
  waitFor('点击 + 后数量为 2', "Number(document.querySelector('[data-testid=\"qty-value\"]').textContent.trim()) === 2");
  ab(['click', '[data-testid="qty-minus"]']);
  waitFor('点击 - 后数量回到 1', "Number(document.querySelector('[data-testid=\"qty-value\"]').textContent.trim()) === 1");
  assert.equal(evalJs("document.querySelector('[data-testid=\"qty-minus\"]').disabled"), true, '回到 1 后「−」禁用');

  // 游客详情加购跳 /login?next=/products/1
  const detailAddDisabled = evalJs("document.querySelector('[data-testid=\"detail-add\"]').disabled");
  assert.equal(detailAddDisabled, false, '正常商品详情加购按钮可点击');
  ab(['click', '[data-testid="detail-add"]']);
  waitFor('游客详情点加购跳登录页且 next 指向当前详情', "location.pathname === '/login' && new URL(location.href).searchParams.get('next') === '/products/1'");
  open('/products/1');
  waitFor('回到详情页标题渲染', "document.querySelector('h1') && document.querySelector('h1').textContent.includes('无线蓝牙耳机')");

  // 图片 onError 回退到 default-product.svg
  const fallbackSrc = evalJs(`(() => {
    const img = document.querySelector('[data-testid="detail-image"]');
    img.src = '/images/not-exist-test-image.svg';
    return true;
  })()`);
  assert.equal(fallbackSrc, true);
  waitFor('图片失败后回退默认图', "document.querySelector('[data-testid=\"detail-image\"]').getAttribute('src').endsWith('/images/default-product.svg')");
  const fallbackLoaded = evalJs(`new Promise(resolve => {
    const img = document.querySelector('[data-testid="detail-image"]');
    if (img.complete && img.naturalWidth > 0) return resolve(true);
    img.onload = () => resolve(img.naturalWidth > 0);
    img.onerror = () => resolve(false);
  })`);
  assert.equal(fallbackLoaded, true, '回退默认图应成功加载');

  // 低库存样本：数据线 stock=2
  open('/products/4');
  waitFor('数据线详情渲染', "document.querySelector('h1') && document.querySelector('h1').textContent.includes('Type-C 编织数据线')");
  assert.ok(String(evalJs('document.body.innerText')).includes('仅剩 2 件'), '数据线详情应显示「仅剩 2 件」');

  // 0 库存样本：收纳盒 stock=0 -> 已售罄禁用
  open('/products/8');
  waitFor('收纳盒详情渲染', "document.querySelector('h1') && document.querySelector('h1').textContent.includes('简约桌面收纳盒')");
  assert.equal(evalJs("document.querySelector('[data-testid=\"detail-add\"]').disabled"), true, '0 库存详情按钮禁用');
  assert.ok(String(evalJs("document.querySelector('[data-testid=\"detail-add\"]').textContent")).includes('已售罄'), '0 库存详情按钮文案「已售罄」');

  // 下架样本：帆布袋 -> 已下架禁用（优先于库存判断）
  open('/products/12');
  waitFor('帆布袋详情渲染', "document.querySelector('h1') && document.querySelector('h1').textContent.includes('极简帆布袋')");
  assert.equal(evalJs("document.querySelector('[data-testid=\"detail-add\"]').disabled"), true, '下架商品详情按钮禁用');
  assert.ok(String(evalJs("document.querySelector('[data-testid=\"detail-add\"]').textContent")).includes('已下架'), '下架商品详情按钮文案「已下架」');
  assert.ok(String(evalJs('document.body.innerText')).includes('加厚棉麻帆布'), '下架商品仍正常展示详情图文');

  // 不存在与非法 ID -> HTTP 404 + 友好全幅状态卡、无堆栈
  for (const badId of ['999999', 'abc', '0', '-1']) {
    const res = await fetch(`${BASE_URL}/products/${badId}`);
    assert.equal(res.status, 404, `/products/${badId} 应返回 HTTP 404，实际 ${res.status}`);
    open(`/products/${badId}`);
    waitFor(`${badId} 友好 404 状态卡`, "document.body.innerText.includes('商品不存在') && document.body.innerText.includes('404')");
    const text = String(evalJs('document.body.innerText'));
    for (const forbidden of ['PrismaClient', 'Error: ', 'node_modules', ' at ']) {
      assert.ok(!text.includes(forbidden), `404 页不应泄露「${forbidden}」`);
    }
  }

  // 从首页点击商品名可进入详情
  open('/');
  waitFor('首页 12 件渲染', "document.querySelectorAll('[data-testid=\"product-card\"]').length === 12");
  clickSafe('[data-testid="product-name"]');
  waitFor('点击商品名进入详情页', "location.pathname === '/products/1' && document.querySelector('h1') && document.querySelector('h1').textContent.includes('无线蓝牙耳机')");

  assertNoOverflow('详情页 1280×800');
  console.log('切片 detail 通过 ✔');
});

function runtimeErrors() {
  const parsed = JSON.parse(ab(['--json', 'errors']));
  return parsed.data?.errors || [];
}

runSlice('mobile', () => {
  ab(['errors', '--clear']);

  // 桌面 1280×800：顶栏横向导航可见、圆形菜单隐藏、无演示工具栏
  ab(['set', 'viewport', '1280', '800']);
  open('/');
  waitFor('桌面首页 12 件商品渲染', "document.querySelectorAll('[data-testid=\"product-card\"]').length === 12");
  assert.equal(evalJs("getComputedStyle(document.querySelector('[data-testid=\"mobile-menu-button\"]')).display"), 'none', '桌面宽度不显示「菜单」圆钮');
  assert.notEqual(evalJs("getComputedStyle(document.querySelector('.desktop-nav')).display"), 'none', '桌面宽度显示横向导航');
  const topText = String(evalJs("document.querySelector('.buyer-top').innerText"));
  assert.ok(topText.includes('登录') && topText.includes('注册'), '游客顶栏显示「登录」「注册」');
  const bodyText = String(evalJs('document.body.innerText'));
  assert.ok(!bodyText.includes('切换账号') && !bodyText.includes('定稿原型控制栏'), '正式页面不得含演示切换账号或原型控制栏');
  assertNoOverflow('首页 1280×800');

  // 13 张本地 SVG 全部离线可加载（12 张商品图 + default-product.svg）
  const svgCheck = evalJs(`(async () => {
    const urls = Array.from(document.querySelectorAll('[data-testid="product-card"] img')).map(i => i.getAttribute('src'));
    urls.push('/images/default-product.svg');
    const results = await Promise.all(urls.map(u => new Promise(resolve => {
      const img = new Image();
      img.onload = () => resolve(img.naturalWidth > 0);
      img.onerror = () => resolve(false);
      img.src = u;
    })));
    return { count: urls.length, passed: results.filter(Boolean).length };
  })()`);
  assert.equal(svgCheck?.count, 13, '检查 13 个本地 SVG 路径');
  assert.equal(svgCheck?.passed, 13, '13 个本地 SVG 均应 naturalWidth > 0');

  for (const detailPath of ['/products/1', '/products/12']) {
    open(detailPath);
    waitFor(`${detailPath} 详情渲染`, "document.querySelector('h1') && document.querySelector('h1').textContent.length > 0");
    assertNoOverflow(`详情 ${detailPath} 1280×800`);
  }

  // 手机 375×812
  ab(['set', 'viewport', '375', '812']);
  open('/');
  waitFor('手机首页 12 件商品渲染', "document.querySelectorAll('[data-testid=\"product-card\"]').length === 12");
  assert.notEqual(evalJs("getComputedStyle(document.querySelector('[data-testid=\"mobile-menu-button\"]')).display"), 'none', '375px 下显示圆形「菜单」按钮');
  assert.equal(evalJs("getComputedStyle(document.querySelector('.desktop-nav')).display"), 'none', '375px 下隐藏横向导航');
  assert.equal(evalJs("getComputedStyle(document.querySelector('.filter-grid')).gridTemplateColumns.split(' ').filter(Boolean).length"), 1, '375px 下搜索与排序上下叠放为单列');
  assertNoOverflow('首页 375×812');

  // 打开 Bottom Sheet：2 列磁贴、当前页高亮
  ab(['click', '[data-testid="mobile-menu-button"]']);
  waitFor('点击后弹出 Bottom Sheet', "Boolean(document.querySelector('[role=\"dialog\"]'))");
  assert.equal(evalJs("getComputedStyle(document.querySelector('.m-grid-2')).gridTemplateColumns.split(' ').filter(Boolean).length"), 2, 'Bottom Sheet 导航磁贴为 2 列');
  const activeTileText = String(evalJs("document.querySelector('.m-tile.active')?.textContent.trim()"));
  assert.equal(activeTileText, '首页', '当前页磁贴「首页」高亮');

  // Esc 关闭
  ab(['press', 'Escape']);
  waitFor('Esc 后 Bottom Sheet 关闭', "!document.querySelector('[role=\"dialog\"]')");

  // 重新打开后点遮罩关闭
  ab(['click', '[data-testid="mobile-menu-button"]']);
  waitFor('再次打开 Bottom Sheet', "Boolean(document.querySelector('[role=\"dialog\"]'))");
  ab(['click', '[data-testid="mobile-sheet-backdrop"]']);
  waitFor('点遮罩后 Bottom Sheet 关闭', "!document.querySelector('[role=\"dialog\"]')");

  // 关闭按钮也可关闭，保证键盘/触屏双路径可用
  ab(['click', '[data-testid="mobile-menu-button"]']);
  waitFor('第三次打开 Bottom Sheet', "Boolean(document.querySelector('[role=\"dialog\"]'))");
  ab(['click', '[data-testid="mobile-sheet-close"]']);
  waitFor('点击关闭按钮关闭 Bottom Sheet', "!document.querySelector('[role=\"dialog\"]')");

  // 详情页手机单列与无横向溢出
  for (const detailPath of ['/products/1', '/products/4', '/products/12', '/products/999999']) {
    open(detailPath);
    waitFor(`${detailPath} 手机详情渲染`, "document.querySelector('h1, .status-title') && document.querySelector('h1, .status-title').textContent.length > 0");
    if (detailPath !== '/products/999999') {
      assert.equal(evalJs("getComputedStyle(document.querySelector('.detail-grid')).gridTemplateColumns.split(' ').filter(Boolean).length"), 1, `${detailPath} 375px 下详情改单列`);
    }
    assertNoOverflow(`手机 375×812 ${detailPath}`);
  }

  assert.deepEqual(runtimeErrors(), [], '整个接缝二会话不应有任何 JS 运行异常');
  console.log('切片 mobile 通过 ✔');
});

async function main() {
  const results = [];
  const order = ['home', 'filters', 'detail', 'mobile'];
  for (const name of order) {
    if (SLICE !== 'all' && SLICE !== name) continue;
    const fn = slices.get(name);
    if (!fn) continue;
    console.log(`\n=== 接缝二切片：${name} ===`);
    await fn();
    results.push(name);
  }
  if (results.length === 0) {
    console.error(`未找到切片 ${SLICE}`);
    process.exit(2);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
