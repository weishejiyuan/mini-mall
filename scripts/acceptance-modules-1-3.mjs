import assert from 'node:assert/strict';

const BATCH_URLS = [
  '/api/admin/orders/batch-ship',
  '/api/admin/orders/batch-complete',
  '/api/admin/products/batch-on-shelf',
  '/api/admin/products/batch-off-shelf',
];

function greenToastScript(text) {
  return `Array.from(document.querySelectorAll('.toast-item')).some(el => el.textContent.includes(${JSON.stringify(text)}) && getComputedStyle(el).backgroundColor === 'rgb(22, 163, 74)')`;
}

function redToastScript(text) {
  return `Array.from(document.querySelectorAll('.toast-item.error')).some(el => el.textContent.includes(${JSON.stringify(text)}))`;
}

async function module1(H) {
  const { ab, evalJs, waitFor, clickSafe, clickAndWait, fill, selectOption, open, setViewport, loginAs, ensureGuest, confirmClick, dbQuery, shot, check } = H;
  const buyerS = 'ab-buyer';
  const guestS = 'ab-guest';
  const adminS = 'ab-admin';

  await check('01', '1.1 游客浏览首页：12 件商品、帆布袋已下架徽章、数据线仅剩 2 件', () => {
    ensureGuest(guestS);
    setViewport(guestS, '1280');
    open(guestS, '/', "document.querySelectorAll('[data-testid=\"product-card\"]').length === 12");
    const info = evalJs(guestS, `(() => {
      const cards = Array.from(document.querySelectorAll('[data-testid="product-card"]'));
      const find = (t) => cards.find(c => c.textContent.includes(t));
      const tote = find('极简帆布袋');
      const cable = find('Type-C 编织数据线');
      return {
        count: cards.length,
        toteBadge: tote?.querySelector('[data-testid="card-badge"]')?.textContent.trim(),
        cableText: cable?.innerText.replace(/\\s+/g, ' '),
        topAuth: document.querySelector('.desktop-auth')?.innerText.replace(/\\s+/g, ' '),
      };
    })()`);
    assert.equal(info.count, 12);
    assert.equal(info.toteBadge, '已下架');
    assert.ok(info.cableText.includes('仅剩 2 件'), `数据线提示=${info.cableText}`);
    assert.ok(info.topAuth.includes('登录') && info.topAuth.includes('注册'));
    shot(guestS, '01', 'home-guest', '1280');
    setViewport(guestS, '375');
    shot(guestS, '01', 'home-guest', '375');
    return JSON.stringify(info);
  });

  const ids = dbQuery(`
    const earbud = await prisma.product.findFirst({ where: { name: '无线蓝牙耳机' } });
    const cable = await prisma.product.findFirst({ where: { name: { contains: '数据线' } } });
    const mug = await prisma.product.findFirst({ where: { name: { contains: '马克杯' } } });
    const charger = await prisma.product.findFirst({ where: { name: { contains: '快充充电器' } } });
    const catDigital = await prisma.category.findFirst({ where: { name: '数码配件' } });
    const catDaily = await prisma.category.findFirst({ where: { name: '生活日用' } });
    return { earbudId: earbud.id, cableId: cable.id, mugId: mug.id, chargerId: charger.id, catDigitalId: catDigital.id, catDailyId: catDaily.id };
  `);

  await check('01', '1.1b 无线蓝牙耳机详情：¥199.00、库存 49、分类与最小数量 1 步进器', () => {
    setViewport(guestS, '1280');
    open(guestS, `/products/${ids.earbudId}`, "Boolean(document.querySelector('[data-testid=\"detail-add\"]'))");
    const info = evalJs(guestS, `({
      price: document.querySelector('.detail-price')?.textContent.trim(),
      body: document.body.innerText,
      qty: document.querySelector('[data-testid="qty-value"]')?.textContent.trim(),
      minusDisabled: document.querySelector('[data-testid="qty-minus"]')?.disabled,
      plusDisabled: document.querySelector('[data-testid="qty-plus"]')?.disabled,
      tag: document.querySelector('.tag')?.textContent.trim(),
    })`);
    assert.equal(info.price, '¥199.00');
    assert.ok(info.body.includes('库存数量：49 件'), info.body.slice(0, 200));
    assert.equal(info.tag, '数码配件');
    assert.equal(info.qty, '1');
    assert.equal(info.minusDisabled, true);
    assert.equal(info.plusDisabled, false);
    shot(guestS, '01', 'detail-earbuds', '1280');
    return `价格=${info.price}，库存 49，分类=${info.tag}，qty=${info.qty}，−禁用=${info.minusDisabled}`;
  });

  await check('01', '1.2 未登录点加购跳 /login?next=... 且登录 buyer 后回跳详情页', () => {
    open(guestS, `/products/${ids.earbudId}`, "Boolean(document.querySelector('[data-testid=\"detail-add\"]'))");
    clickAndWait(guestS, '[data-testid="detail-add"]', `location.pathname === '/login' && new URL(location.href).searchParams.get('next') === ${JSON.stringify(`/products/${ids.earbudId}`)}`, '跳登录携带 next');
    const beforeUrl = evalJs(guestS, 'location.href');
    fill(guestS, 'input[name="username"]', 'buyer');
    fill(guestS, 'input[name="password"]', H.passwordFor('buyer'));
    clickAndWait(guestS, '[data-testid="auth-submit"]', `location.pathname === ${JSON.stringify(`/products/${ids.earbudId}`)} && document.body.innerText.includes('你好，buyer')`, 'buyer 登录回跳详情页');
    const afterUrl = evalJs(guestS, 'location.href');
    shot(guestS, '01', 'login-return-detail', '1280');
    return `跳登录URL=${beforeUrl}；登录回跳URL=${afterUrl}`;
  });

  await check('01', '1.2b 回跳详情后手动加购：留当前页绿 Toast「已加入购物车」、角标 1、顶栏你好 buyer', () => {
    clickSafe(guestS, '[data-testid="detail-add"]');
    waitFor(guestS, '绿 Toast 已加入购物车', greenToastScript('已加入购物车'));
    waitFor(guestS, '购物车角标为 1', "document.querySelector('[data-testid=\"cart-badge\"]')?.textContent.trim() === '1'");
    const info = evalJs(guestS, `({
      path: location.pathname,
      badge: document.querySelector('[data-testid="cart-badge"]')?.textContent.trim(),
      user: document.querySelector('.top-user-name')?.textContent.trim(),
      toastBg: document.querySelector('.toast-item') ? getComputedStyle(document.querySelector('.toast-item')).backgroundColor : null,
    })`);
    assert.equal(info.path, `/products/${ids.earbudId}`);
    assert.equal(info.badge, '1');
    assert.equal(info.user, '你好，buyer');
    assert.equal(info.toastBg, 'rgb(22, 163, 74)');
    shot(guestS, '01', 'detail-add-toast-badge', '1280');
    return JSON.stringify(info);
  });

  await check('01', '1.3 关键词+分类+排序三叠加（打字不改 URL）与清空筛选恢复 12 件', () => {
    loginAs(buyerS, 'buyer');
    setViewport(buyerS, '1280');
    open(buyerS, '/', "document.querySelectorAll('[data-testid=\"product-card\"]').length === 12");
    fill(buyerS, '[data-testid="search-input"]', '耳机');
    const duringType = evalJs(buyerS, `({ search: location.search, count: document.querySelectorAll('[data-testid="product-card"]').length })`);
    assert.equal(duringType.count, 12, '打字未提交时列表不变');
    assert.ok(!duringType.search.includes('q='), `打字未提交时 URL 不含 q：${duringType.search}`);
    clickAndWait(buyerS, '[data-testid="search-submit"]', `new URL(location.href).searchParams.get('q') === '耳机' && document.querySelectorAll('[data-testid="product-card"]').length < 12`, '搜索提交 URL 带 q=耳机');
    clickAndWait(buyerS, `[data-testid="category-pill"][data-category-id="${ids.catDigitalId}"]`, `new URL(location.href).searchParams.get('category') === '${ids.catDigitalId}'`, '分类胶囊带 category');
    const midParams = evalJs(buyerS, 'location.search');
    assert.ok(midParams.includes('q=') && midParams.includes(`category=${ids.catDigitalId}`), `搜索+分类 URL=${midParams}`);
    selectOption(buyerS, '[data-testid="sort-select"]', 'price_desc');
    waitFor(buyerS, 'URL 同时带 q/category/sort=price_desc', `(() => { const p = new URL(location.href).searchParams; return p.get('q') === '耳机' && p.get('category') === '${ids.catDigitalId}' && p.get('sort') === 'price_desc'; })()`);
    const combined = evalJs(buyerS, `(() => {
      const cards = Array.from(document.querySelectorAll('[data-testid="product-card"]'));
      return { href: location.href, count: cards.length, allMatch: cards.every(c => c.textContent.includes('耳机') && c.textContent.includes('数码配件')) };
    })()`);
    assert.ok(combined.allMatch && combined.count >= 1, `叠加结果=${JSON.stringify(combined)}`);
    shot(buyerS, '01', 'home-filter-combo', '1280');
    clickAndWait(buyerS, '[data-testid="clear-filters"]', `location.pathname === '/' && !location.search.includes('q=') && !location.search.includes('category=') && !location.search.includes('sort=') && document.querySelectorAll('[data-testid="product-card"]').length === 12`, '清空筛选恢复 12 件');
    return `打字中途 count=${duringType.count}；叠加 href=${combined.href} 匹配 ${combined.count} 件；清空后恢复 12 件`;
  });

  await check('01', '1.3b 无匹配搜索「没找到相关商品」与「清空筛选看全部」恢复 12 件', () => {
    open(buyerS, '/', "document.querySelectorAll('[data-testid=\"product-card\"]').length === 12");
    fill(buyerS, '[data-testid="search-input"]', 'zzzz');
    clickAndWait(buyerS, '[data-testid="search-submit"]', `new URL(location.href).searchParams.get('q') === 'zzzz' && Boolean(document.querySelector('[data-testid="status-card-empty"]'))`, '空状态出现');
    assert.ok(evalJs(buyerS, `document.body.innerText.includes('没找到相关商品') && Boolean(document.querySelector('[data-testid="empty-clear-all"]'))`));
    setViewport(buyerS, '375');
    shot(buyerS, '01', 'home-search-empty', '375');
    setViewport(buyerS, '1280');
    shot(buyerS, '01', 'home-search-empty', '1280');
    clickAndWait(buyerS, '[data-testid="empty-clear-all"]', `location.pathname === '/' && !location.search && document.querySelectorAll('[data-testid="product-card"]').length === 12`, '清空筛选看全部恢复 12');
    return 'zzzz 触发「没找到相关商品」，点击「清空筛选看全部」恢复 12 件';
  });

  await check('01', '1.3c 搜索无结果后清空关键词：点「搜索」/「全部」恢复 12 件，切换分类按当前输入框筛选', () => {
    const qWaterCup = JSON.stringify('水杯');
    open(buyerS, '/', "document.querySelectorAll('[data-testid=\"product-card\"]').length === 12");
    fill(buyerS, '[data-testid="search-input"]', '水杯');
    clickAndWait(buyerS, '[data-testid="search-submit"]', `new URL(location.href).searchParams.get('q') === ${qWaterCup} && Boolean(document.querySelector('[data-testid="status-card-empty"]'))`, '搜索水杯进入空状态');
    assert.equal(evalJs(buyerS, "document.querySelectorAll('[data-testid=\"product-card\"]').length"), 0);

    fill(buyerS, '[data-testid="search-input"]', '');
    clickAndWait(buyerS, '[data-testid="search-submit"]', `location.pathname === '/' && location.search === '' && document.querySelectorAll('[data-testid="product-card"]').length === 12`, '清空关键词后再点搜索恢复 12 件');
    assert.equal(evalJs(buyerS, "document.querySelector('[data-testid=\"search-input\"]').value"), '', '恢复后搜索框应为空');

    open(buyerS, '/', "document.querySelectorAll('[data-testid=\"product-card\"]').length === 12");
    fill(buyerS, '[data-testid="search-input"]', '水杯');
    clickAndWait(buyerS, '[data-testid="search-submit"]', `new URL(location.href).searchParams.get('q') === ${qWaterCup} && Boolean(document.querySelector('[data-testid="status-card-empty"]'))`, '搜索水杯再次进入空状态');
    fill(buyerS, '[data-testid="search-input"]', '');
    clickAndWait(buyerS, '[data-testid="category-pill"][data-category-id="all"]', `location.pathname === '/' && location.search === '' && document.querySelectorAll('[data-testid="product-card"]').length === 12`, '清空关键词后点全部恢复 12 件');

    open(buyerS, '/', "document.querySelectorAll('[data-testid=\"product-card\"]').length === 12");
    fill(buyerS, '[data-testid="search-input"]', '水杯');
    clickAndWait(buyerS, '[data-testid="search-submit"]', `new URL(location.href).searchParams.get('q') === ${qWaterCup} && Boolean(document.querySelector('[data-testid="status-card-empty"]'))`, '搜索水杯第三次进入空状态');
    fill(buyerS, '[data-testid="search-input"]', '');
    clickAndWait(buyerS, `[data-testid="category-pill"][data-category-id="${ids.catDigitalId}"]`, `new URL(location.href).searchParams.get('category') === '${ids.catDigitalId}' && !new URL(location.href).searchParams.get('q') && document.querySelectorAll('[data-testid="product-card"]').length > 0`, '清空关键词后切分类仅保留分类');
    const catOnly = evalJs(buyerS, `({
      allMatch: Array.from(document.querySelectorAll('[data-testid="product-card"]')).every(c => c.textContent.includes('数码配件')),
      input: document.querySelector('[data-testid="search-input"]').value,
      activePill: document.querySelector('[data-testid="category-pill"].active')?.textContent.trim(),
    })`);
    assert.ok(catOnly.allMatch && catOnly.input === '' && catOnly.activePill === '数码配件', `切分类后结果=${JSON.stringify(catOnly)}`);
    return '清空关键词后点「搜索」/「全部」恢复 12 件，点「数码配件」仅保留 category 且全部匹配';
  });

  const regName = `买家${String(Date.now()).slice(-6)}`;

  await check('01', '1.4 现场注册：密码不一致警示卡 → 改对后自动登录跳首页并显示用户名', () => {
    ensureGuest(guestS);
    setViewport(guestS, '1280');
    open(guestS, '/register', "location.pathname === '/register' && Boolean(document.querySelector('input[name=\"username\"]'))");
    fill(guestS, 'input[name="username"]', regName);
    fill(guestS, 'input[name="password"]', '123456');
    fill(guestS, 'input[name="confirmPassword"]', '654321');
    clickAndWait(guestS, '[data-testid="auth-submit"]', `Boolean(document.querySelector('[data-testid="auth-warning"]')) && document.querySelector('[data-testid="auth-warning"]').textContent.includes('两次输入的密码不一致')`, '密码不一致顶部红卡');
    assert.equal(evalJs(guestS, 'location.pathname'), '/register');
    shot(guestS, '01', 'register-password-mismatch', '1280');
    // React 19 form action 提交后会重置未受控输入框，需重新填写三项
    fill(guestS, 'input[name="username"]', regName);
    fill(guestS, 'input[name="password"]', '123456');
    fill(guestS, 'input[name="confirmPassword"]', '123456');
    clickAndWait(guestS, '[data-testid="auth-submit"]', `location.pathname === '/' && document.body.innerText.includes(${JSON.stringify(`你好，${regName}`)})`, '注册自动登录回首页');
    const dbUser = dbQuery(`return await prisma.user.findUnique({ where: { username: ${JSON.stringify(regName)} } });`);
    assert.equal(dbUser?.role, 'CUSTOMER');
    shot(guestS, '01', 'register-auto-login', '1280');
    return `新用户 ${regName} 注册后 pathname=/ 且顶栏显示「你好，${regName}」，角色 CUSTOMER`;
  });

  let firstOrderId = 0;

  await check('01', '1.5 加购多件、步进改数量金额精确、收货非空校验不生成订单', () => {
    // 当前 guestS 已是刚注册的干净买家
    open(guestS, `/products/${ids.cableId}`, "Boolean(document.querySelector('[data-testid=\"detail-add\"]'))");
    clickAndWait(guestS, '[data-testid="detail-add"]', greenToastScript('已加入购物车'), '数据线加购 1 件');
    open(guestS, `/products/${ids.mugId}`, "Boolean(document.querySelector('[data-testid=\"detail-add\"]'))");
    clickAndWait(guestS, '[data-testid="detail-add"]', greenToastScript('已加入购物车'), '马克杯加购 1 件');
    open(guestS, '/cart', "document.querySelectorAll('[data-testid=\"cart-item\"]').length === 2");
    const prefilled = evalJs(guestS, `({
      name: document.querySelector('[data-testid="receiver-name"]').value,
      phone: document.querySelector('[data-testid="receiver-phone"]').value,
      addr: document.querySelector('[data-testid="receiver-address"]').value,
    })`);
    assert.ok(prefilled.name && prefilled.phone && prefilled.addr, `默认预填非空：${JSON.stringify(prefilled)}`);
    clickSafe(guestS, `article[data-product-id="${ids.cableId}"] [data-testid="cart-plus"]`);
    waitFor(guestS, '数据线数量变 2 且小计 ¥39.80 合计 ¥79.70 遮罩消失', `(() => {
      const row = document.querySelector('article[data-product-id="${ids.cableId}"]');
      return row?.querySelector('[data-testid="cart-qty"]')?.textContent.trim() === '2'
        && row?.querySelector('[data-testid="cart-subtotal"]')?.textContent.trim() === '¥39.80'
        && document.querySelector('[data-testid="cart-total"]')?.textContent.trim() === '¥79.70'
        && !document.querySelector('.load-cover');
    })()`);
    shot(guestS, '01', 'cart-qty-subtotal', '1280');
    const orderCountBefore = dbQuery('return await prisma.order.count();');
    fill(guestS, '[data-testid="receiver-name"]', '');
    clickSafe(guestS, '[data-testid="cart-submit"]');
    waitFor(guestS, '收货人非空校验提示出现', `Boolean(document.querySelector('[data-testid="receiver-name-error"]')) || (document.querySelector('[data-testid="cart-error-banner"]')?.textContent || '').includes('姓名')`);
    const orderCountAfter = dbQuery('return await prisma.order.count();');
    assert.equal(orderCountAfter, orderCountBefore, '校验失败不生成订单');
    assert.equal(evalJs(guestS, 'location.pathname'), '/cart');
    shot(guestS, '01', 'cart-receiver-validation', '1280');
    fill(guestS, '[data-testid="receiver-name"]', '测试买家');
    return `2 行商品；数据线 qty=2 小计 ¥39.80 总 ¥79.70；清空姓名拦截且订单数 ${orderCountBefore} 不变`;
  });

  await check('01', '1.6 提交订单跳详情待支付 → 模拟支付变蓝标已支付/等待发货/绿 Toast → 列表与扣库存', () => {
    clickAndWait(guestS, '[data-testid="cart-submit"]', "location.pathname.startsWith('/orders/') && location.pathname !== '/orders' && Boolean(document.querySelector('[data-testid=\"order-pay\"]'))", '提交订单跳订单详情');
    firstOrderId = Number(evalJs(guestS, 'location.pathname.split("/").pop()'));
    const pending = evalJs(guestS, `({
      badge: document.querySelector('[data-testid="order-status-badge"]')?.textContent.trim(),
      bg: getComputedStyle(document.querySelector('[data-testid="order-status-badge"]')).backgroundColor,
      total: document.querySelector('[data-testid="order-detail-total"]')?.textContent.trim(),
    })`);
    assert.equal(pending.badge, '待支付');
    assert.equal(pending.bg, 'rgb(234, 88, 12)');
    assert.equal(pending.total, '¥79.70');
    shot(guestS, '01', 'order-pending-detail', '1280');

    clickSafe(guestS, '[data-testid="order-pay"]');
    waitFor(guestS, '原地变蓝标已支付 + 等待卖家发货 + 支付成功绿 Toast', `(() => {
      const b = document.querySelector('[data-testid="order-status-badge"]');
      return b?.textContent.trim() === '已支付' && getComputedStyle(b).backgroundColor === 'rgb(37, 99, 235)'
        && document.body.innerText.includes('等待卖家发货') && ${greenToastScript('支付成功')};
    })()`);
    assert.equal(evalJs(guestS, 'location.pathname'), `/orders/${firstOrderId}`, '原地刷新不跳 URL');
    shot(guestS, '01', 'order-paid-success', '1280');
    setViewport(guestS, '375');
    shot(guestS, '01', 'order-paid-success', '375');
    setViewport(guestS, '1280');

    open(guestS, '/orders', `document.querySelectorAll('[data-testid="order-card"]').length === 1`);
    const listText = evalJs(guestS, 'document.querySelector(\'[data-testid="order-list"]\').innerText');
    assert.ok(listText.includes(`#${firstOrderId}`) && listText.includes('Type-C 编织数据线') && listText.includes('¥79.70'), `订单卡片=${listText}`);
    shot(guestS, '01', 'orders-list-new-order', '1280');

    const stocks = dbQuery(`const c = await prisma.product.findUnique({ where: { id: ${ids.cableId} } }); const m = await prisma.product.findUnique({ where: { id: ${ids.mugId} } }); return { cable: c.stock, mug: m.stock };`);
    assert.equal(stocks.cable, 0, `数据线库存 2→0，实际 ${stocks.cable}`);
    assert.equal(stocks.mug, 37, `马克杯库存 38→37，实际 ${stocks.mug}`);
    open(guestS, `/products/${ids.cableId}`, `document.body.innerText.includes('库存数量：0 件')`);
    assert.equal(evalJs(guestS, "document.querySelector('[data-testid=\"detail-add\"]').disabled"), true);
    return `新订单 #${firstOrderId} 待支付→已支付（¥79.70），数据线 2→0、马克杯 38→37，列表可见`;
  });

  await check('01', '1.7 取消未支付订单：原生 confirm 先取消后确定，库存精确退回 99→100', () => {
    const stockBefore = dbQuery(`return (await prisma.product.findUnique({ where: { id: ${ids.chargerId} } })).stock;`);
    open(guestS, `/products/${ids.chargerId}`, "Boolean(document.querySelector('[data-testid=\"detail-add\"]'))");
    clickAndWait(guestS, '[data-testid="detail-add"]', greenToastScript('已加入购物车'), '充电器加购');
    open(guestS, '/cart', `Boolean(document.querySelector('article[data-product-id="${ids.chargerId}"]'))`);
    clickAndWait(guestS, '[data-testid="cart-submit"]', "location.pathname.startsWith('/orders/') && location.pathname !== '/orders' && Boolean(document.querySelector('[data-testid=\"order-cancel\"]'))", '提交充电器订单');
    const cancelOrderId = Number(evalJs(guestS, 'location.pathname.split("/").pop()'));
    const stockAfterOrder = dbQuery(`return (await prisma.product.findUnique({ where: { id: ${ids.chargerId} } })).stock;`);
    assert.equal(stockAfterOrder, stockBefore - 1, `下单先扣库存 ${stockBefore}→${stockBefore - 1}`);

    const st1 = confirmClick(guestS, '[data-testid="order-cancel"]', 'dismiss');
    waitFor(guestS, 'dismiss 后仍可读取状态且仍为待支付', `document.querySelector('[data-testid="order-status-badge"]')?.textContent.trim() === '待支付'`);
    const stockAfterDismiss = dbQuery(`return (await prisma.product.findUnique({ where: { id: ${ids.chargerId} } })).stock;`);
    assert.equal(stockAfterDismiss, stockBefore - 1, 'dismiss 不退库存');

    confirmClick(guestS, '[data-testid="order-cancel"]', 'accept');
    waitFor(guestS, 'accept 后变灰标已取消 + 按钮消失 + 绿 Toast', `(() => {
      const b = document.querySelector('[data-testid="order-status-badge"]');
      return b?.textContent.trim() === '已取消' && getComputedStyle(b).backgroundColor === 'rgb(107, 114, 128)'
        && !document.querySelector('[data-testid="order-pay"]') && !document.querySelector('[data-testid="order-cancel"]')
        && ${greenToastScript('订单已取消，库存已退回')};
    })()`);
    const stockAfterCancel = dbQuery(`return (await prisma.product.findUnique({ where: { id: ${ids.chargerId} } })).stock;`);
    assert.equal(stockAfterCancel, stockBefore, `取消退回库存 ${stockBefore}`);
    shot(guestS, '01', 'order-cancel-refund', '1280');
    open(guestS, `/products/${ids.chargerId}`, `document.body.innerText.includes('库存数量：${stockBefore} 件')`);
    return `confirm 文案含库存退回提示（${st1.slice(0, 50).replace(/\s+/g, ' ')}）；订单 #${cancelOrderId} 已取消；库存 ${stockBefore}→${stockAfterOrder}→${stockAfterCancel}；首次 dismiss 状态不变`;
  });

  // 关闭干净买家会话，保证模块②入口干净（模块②自带 clean reset）
  H.closeAllSessions();
  return { buyerIdInDb: dbQuery(`return (await prisma.user.findUnique({ where: { username: 'buyer' } })).id;`) };
}

async function module2(H) {
  const { ab, evalJs, waitFor, clickSafe, clickAndWait, fill, open, setViewport, loginAs, ensureGuest, confirmClick, apiFetch, dbQuery, shot, check } = H;
  const adminS = 'ab-admin';
  const buyerS = 'ab-buyer';
  const guestS = 'ab-guest';
  await H.resetBaseline();
  loginAs(adminS, 'admin');
  loginAs(buyerS, 'buyer');

  const seedInfo = dbQuery(`
    const buyer = await prisma.user.findUnique({ where: { username: 'buyer' } });
    const order = await prisma.order.findFirst({ where: { userId: buyer.id } });
    const catDaily = await prisma.category.findFirst({ where: { name: '生活日用' } });
    const catDigital = await prisma.category.findFirst({ where: { name: '数码配件' } });
    const earbud = await prisma.product.findFirst({ where: { name: '无线蓝牙耳机' } });
    return { seedOrderId: order.id, catDailyId: catDaily.id, catDigitalId: catDigital.id, earbudId: earbud.id };
  `);

  await check('02', '2.1 后台概览：商品总数 12、订单总数、待发货 1，三快捷入口与侧栏角标', () => {
    setViewport(adminS, '1280');
    open(adminS, '/admin', "Boolean(document.querySelector('[data-testid=\"admin-stats\"]'))");
    const info = evalJs(adminS, `({
      prod: document.querySelector('[data-testid="stat-product-count"]')?.textContent.trim(),
      ord: document.querySelector('[data-testid="stat-order-count"]')?.textContent.trim(),
      pend: document.querySelector('[data-testid="stat-pending-count"]')?.textContent.trim(),
      quicks: document.querySelectorAll('[data-testid^="quick-"]').length,
      backHome: document.querySelector('[data-testid="overview-back-home"]')?.textContent.trim(),
      badgeProd: document.querySelector('[data-testid="sidebar-product-badge"]')?.textContent.trim(),
      badgePend: document.querySelector('[data-testid="sidebar-pending-badge"]')?.textContent.trim(),
      adminEntryInShop: true,
    })`);
    assert.deepEqual([info.prod, info.pend, info.quicks, info.badgeProd, info.badgePend], ['12', '1', 3, '12', '1']);
    assert.equal(info.backHome, '返回商城首页');
    shot(adminS, '02', 'admin-overview', '1280');
    setViewport(adminS, '375');
    shot(adminS, '02', 'admin-overview', '375');
    setViewport(adminS, '1280');
    return `商品总数=${info.prod} 订单总数=${info.ord} 待发货=${info.pend} 快捷入口=${info.quicks} 角标=${info.badgeProd}/${info.badgePend}`;
  });

  let createdProductId = 0;

  await check('02', '2.2 新建商品（图片留空、29.9 元转 2990 分）并在前台显示默认图不破裂', () => {
    open(adminS, '/admin/products/new', "Boolean(document.querySelector('[data-testid=\"product-name-input\"]'))");
    fill(adminS, '[data-testid="product-name-input"]', '测试保温杯定制款');
    fill(adminS, '[data-testid="product-price-input"]', '29.9');
    fill(adminS, '[data-testid="product-stock-input"]', '5');
    fill(adminS, '[data-testid="product-category-select"]', seedInfo.catDailyId);
    assert.equal(evalJs(adminS, "document.querySelector('[data-testid=\"product-image-input\"]').value"), '');
    clickAndWait(adminS, '[data-testid="product-submit"]', "location.pathname === '/admin/products' && document.body.innerText.includes('测试保温杯定制款')", '保存新建商品回列表');
    const prod = dbQuery(`return await prisma.product.findFirst({ where: { name: '测试保温杯定制款' } });`);
    assert.ok(prod, 'DB 已建商品');
    assert.equal(prod.priceCents, 2990);
    assert.equal(prod.stock, 5);
    createdProductId = prod.id;
    const rowInfo = evalJs(adminS, `(() => {
      const r = document.querySelector('tr[data-product-id="${prod.id}"]');
      return r ? { text: r.innerText.replace(/\\s+/g, ' '), pill: r.querySelector('.admin-status-pill')?.textContent.trim() } : null;
    })()`);
    assert.ok(rowInfo && rowInfo.pill === '已上架' && rowInfo.text.includes('¥29.90'), `新商品行=${JSON.stringify(rowInfo)}`);
    shot(adminS, '02', 'product-created-row', '1280');

    // 游客前台搜索验证默认图 naturalWidth > 0
    ensureGuest(guestS);
    setViewport(guestS, '1280');
    open(guestS, '/admin'.replace('/admin', '/') + `?q=${encodeURIComponent('测试保温杯定制款')}`, `Boolean(document.querySelector('img'))`);
    open(guestS, `/?q=${encodeURIComponent('测试保温杯')}`, "document.querySelectorAll('[data-testid=\"product-card\"]').length === 1 && Array.from(document.querySelectorAll('img')).every(i => i.complete)");
    const imgInfo = evalJs(guestS, `(() => {
      const card = Array.from(document.querySelectorAll('[data-testid="product-card"]')).find(c => c.textContent.includes('测试保温杯定制款'));
      const img = card?.querySelector('img');
      return img ? { src: img.getAttribute('src'), naturalWidth: img.naturalWidth, price: card.querySelector('[data-testid="card-price"]')?.textContent.trim() } : null;
    })()`);
    assert.ok(imgInfo && imgInfo.naturalWidth > 0 && imgInfo.src.includes('default-product.svg'), `默认图=${JSON.stringify(imgInfo)}`);
    assert.equal(imgInfo.price, '¥29.90');
    shot(guestS, '02', 'storefront-default-image', '1280');
    return `列表显示 ¥29.90 / 已上架 / 库存 5，priceCents=${prod.priceCents}；前台默认图 ${imgInfo.src} naturalWidth=${imgInfo.naturalWidth}`;
  });

  await check('02', '2.3 编辑商品价格与库存生效，且历史订单单价快照不变', () => {
    open(adminS, `/admin/products/${createdProductId}/edit`, `document.querySelector('[data-testid="product-name-input"]')?.value === '测试保温杯定制款'`);
    fill(adminS, '[data-testid="product-price-input"]', '39.9');
    fill(adminS, '[data-testid="product-stock-input"]', '8');
    clickAndWait(adminS, '[data-testid="product-submit"]', "location.pathname === '/admin/products' && Boolean(document.querySelector('tr[data-product-id=\"" + createdProductId + "\"]'))", '编辑新商品保存回列表');
    const rowText = evalJs(adminS, `document.querySelector('tr[data-product-id="${createdProductId}"]').innerText.replace(/\\s+/g, ' ')`);
    assert.ok(rowText.includes('¥39.90'), `编辑后价格行=${rowText}`);

    // 改种子蓝牙耳机价格为 299.00
    open(adminS, `/admin/products/${seedInfo.earbudId}/edit`, `document.querySelector('[data-testid="product-name-input"]')?.value === '无线蓝牙耳机'`);
    fill(adminS, '[data-testid="product-price-input"]', '299.00');
    clickAndWait(adminS, '[data-testid="product-submit"]', `location.pathname === '/admin/products' && (document.querySelector('tr[data-product-id="${seedInfo.earbudId}"]')?.innerText || '').includes('¥299.00')`, '蓝牙耳机改价 299 生效');
    const prodAfter = dbQuery(`return (await prisma.product.findUnique({ where: { id: ${createdProductId} } })).priceCents;`);
    assert.equal(prodAfter, 3990);

    open(buyerS, `/orders/${seedInfo.seedOrderId}`, "Boolean(document.querySelector('[data-testid=\"order-detail-total\"]'))");
    const snap = evalJs(buyerS, `({
      text: document.body.innerText,
      total: document.querySelector('[data-testid="order-detail-total"]').textContent.trim(),
    })`);
    assert.ok(snap.text.includes('¥199.00'), '历史蓝牙耳机单价快照仍 ¥199.00');
    assert.equal(snap.total, '¥278.80');
    shot(buyerS, '02', 'order-snapshot-unchanged', '1280');
    return `新商品改为 ¥39.90/库存8（priceCents=${prodAfter}）；耳机现价 ¥299.00，但历史订单快照 ¥199.00 与总额 ¥278.80 不变`;
  });

  await check('02', '2.4 删除商品：普通商品 confirm 可删；被订单引用 confirm 后 409 红 Toast 且不再弹窗', () => {
    open(adminS, '/admin/products', `Boolean(document.querySelector('tr[data-product-id="${createdProductId}"]'))`);
    const delSel = `tr[data-product-id="${createdProductId}"] [data-testid="delete-product-btn"]`;
    confirmClick(adminS, delSel, 'dismiss');
    waitFor(adminS, '取消删除后行保留', `Boolean(document.querySelector('tr[data-product-id="${createdProductId}"]'))`);
    confirmClick(adminS, delSel, 'accept');
    waitFor(adminS, '确认后新商品行消失', `!document.querySelector('tr[data-product-id="${createdProductId}"]')`);
    const deletedInDb = dbQuery(`return await prisma.product.findUnique({ where: { id: ${createdProductId} } });`);
    assert.equal(deletedInDb, null);

    // 删除被引用耳机 -> 原生 confirm accept -> 红 Toast 409 无第二次弹窗
    const earbudDel = `tr[data-product-id="${seedInfo.earbudId}"] [data-testid="delete-product-btn"]`;
    evalJs(adminS, `window.__delConfirmCount = 0; if (!window.__origConfirmForT08) { window.__origConfirmForT08 = window.confirm; window.confirm = function(...a) { window.__delConfirmCount++; return window.__origConfirmForT08.apply(this, a); }; } true`);
    ab(adminS, ['click', earbudDel]);
    sleepShort(H);
    const st = ab(adminS, ['dialog', 'status']);
    assert.ok(st.toLowerCase().includes('confirm') || st.includes('确定'), `原生 confirm 出现: ${st}`);
    ab(adminS, ['dialog', 'accept']);
    waitFor(adminS, '409 禁删红 Toast', redToastScript('该商品已被订单引用，禁止删除'));
    const post = evalJs(adminS, `({
      confirmCount: window.__delConfirmCount,
      dialogs: document.querySelectorAll('[role="dialog"], dialog[open]').length,
      rowExists: Boolean(document.querySelector('tr[data-product-id="${seedInfo.earbudId}"]')),
      toastBg: getComputedStyle(document.querySelector('.toast-item.error')).backgroundColor,
    })`);
    assert.equal(post.confirmCount, 1, '只弹一次原生 confirm');
    assert.equal(post.dialogs, 0, '无 DOM 结果弹窗');
    assert.equal(post.rowExists, true);
    assert.equal(post.toastBg, 'rgb(220, 38, 38)');
    const apiDel = apiFetch(adminS, 'DELETE', `/api/admin/products/${seedInfo.earbudId}`);
    assert.equal(apiDel.status, 409);
    assert.equal(apiDel.json?.message, '该商品已被订单引用，禁止删除');
    const stillInDb = dbQuery(`return Boolean(await prisma.product.findUnique({ where: { id: ${seedInfo.earbudId} } }));`);
    assert.equal(stillInDb, true);
    shot(adminS, '02', 'product-delete-409-toast', '1280');
    return `普通商品 confirm 取消/确认正常；引用商品 409 message=${apiDel.json.message}、UI 红 Toast rgb(220,38,38)、confirm 次数=${post.confirmCount}`;
  });

  await check('02', '2.5 分类一页 CRUD（无勾选列、新增清空、行内改名/取消、重名 409、非空禁删、空分类删除）', () => {
    open(adminS, '/admin/categories', "Boolean(document.querySelector('[data-testid=\"admin-categories-table\"]'))");
    assert.equal(evalJs(adminS, "document.querySelectorAll('[data-testid=\"admin-categories-table\"] input[type=\"checkbox\"]').length"), 0);
    fill(adminS, '[data-testid="category-create-input"]', '临时测试分类');
    clickAndWait(adminS, '[data-testid="category-create-btn"]', "Array.from(document.querySelectorAll('[data-testid=\"category-name\"]')).some(el => el.textContent.trim() === '临时测试分类') && document.querySelector('[data-testid=\"category-create-input\"]').value === ''", '新增分类出现且输入框清空');
    let catRow = evalJs(adminS, `(() => { const r = Array.from(document.querySelectorAll('tr[data-testid="category-row"]')).find(x => x.textContent.includes('临时测试分类')); return { id: Number(r.dataset.categoryId), count: r.querySelector('[data-testid="category-product-count"]').textContent.trim() }; })()`);
    assert.equal(catRow.count, '0');
    shot(adminS, '02', 'category-created', '1280');

    // 取消编辑不改名
    clickSafe(adminS, `tr[data-category-id="${catRow.id}"] [data-testid="category-edit-btn"]`);
    waitFor(adminS, '编辑输入框预填原名', `document.querySelector('tr[data-category-id="${catRow.id}"] [data-testid="category-edit-input"]')?.value === '临时测试分类'`);
    fill(adminS, `tr[data-category-id="${catRow.id}"] [data-testid="category-edit-input"]`, '不应保存的分类名');
    clickSafe(adminS, `tr[data-category-id="${catRow.id}"] [data-testid="category-cancel-btn"]`);
    waitFor(adminS, '取消后恢复原名', `!document.querySelector('tr[data-category-id="${catRow.id}"] [data-testid="category-edit-input"]') && document.querySelector('tr[data-category-id="${catRow.id}"]').innerText.includes('临时测试分类')`);

    // 保存改名
    clickSafe(adminS, `tr[data-category-id="${catRow.id}"] [data-testid="category-edit-btn"]`);
    waitFor(adminS, '再次进入编辑态', `Boolean(document.querySelector('tr[data-category-id="${catRow.id}"] [data-testid="category-edit-input"]'))`);
    fill(adminS, `tr[data-category-id="${catRow.id}"] [data-testid="category-edit-input"]`, '临时改名分类');
    clickAndWait(adminS, `tr[data-category-id="${catRow.id}"] [data-testid="category-save-btn"]`, `!document.querySelector('tr[data-category-id="${catRow.id}"] [data-testid="category-edit-input"]') && (document.querySelector('tr[data-category-id="${catRow.id}"] [data-testid="category-name"]')?.textContent.trim() === '临时改名分类')`, '改名保存生效');

    // 重名新增与重名改名 409
    fill(adminS, '[data-testid="category-create-input"]', '数码配件');
    clickAndWait(adminS, '[data-testid="category-create-btn"]', redToastScript('分类名称已存在'), '重名新增提示');
    fill(adminS, '[data-testid="category-create-input"]', '');
    clickSafe(adminS, `tr[data-category-id="${catRow.id}"] [data-testid="category-edit-btn"]`);
    waitFor(adminS, '进入编辑态测重名改名', `Boolean(document.querySelector('tr[data-category-id="${catRow.id}"] [data-testid="category-edit-input"]'))`);
    fill(adminS, `tr[data-category-id="${catRow.id}"] [data-testid="category-edit-input"]`, '数码配件');
    clickAndWait(adminS, `tr[data-category-id="${catRow.id}"] [data-testid="category-save-btn"]`, redToastScript('分类名称已存在'), '重名改名提示');
    clickSafe(adminS, `tr[data-category-id="${catRow.id}"] [data-testid="category-cancel-btn"]`);

    // 非空分类禁删
    const nonEmptyCatId = dbQuery(`return (await prisma.category.findFirst({ where: { name: '数码配件' } })).id;`);
    const nonEmptyDel = `tr[data-category-id="${nonEmptyCatId}"] [data-testid="category-delete-btn"]`;
    confirmClick(adminS, nonEmptyDel, 'accept');
    waitFor(adminS, '非空分类禁删红 Toast', redToastScript('该分类下还有商品，不能删除'));
    assert.ok(evalJs(adminS, `Boolean(document.querySelector('tr[data-category-id="${nonEmptyCatId}"]'))`), '非空分类保留');
    shot(adminS, '02', 'category-nonempty-409-toast', '1280');

    // 空分类可删
    confirmClick(adminS, `tr[data-category-id="${catRow.id}"] [data-testid="category-delete-btn"]`, 'accept');
    waitFor(adminS, '空测试分类删除后行消失', `!document.querySelector('tr[data-category-id="${catRow.id}"]')`);
    const stillDb = dbQuery(`return await prisma.category.findUnique({ where: { id: ${catRow.id} } });`);
    assert.equal(stillDb, null);
    return '新增清空输入框、取消/保存行内编辑、重名「分类名称已存在」、非空「该分类下还有商品，不能删除」、空分类删除全部符合预期';
  });

  await check('02', '2.6 订单状态流转：待支付无按钮，PAID 仅发货 → SHIPPED 仅标记完成/角标减 → COMPLETED 无按钮', () => {
    // 造一笔 PENDING_PAYMENT 订单测试无按钮
    const pendingOrder = dbQuery(`
      const buyer = await prisma.user.findUnique({ where: { username: 'buyer' } });
      return await prisma.order.create({ data: { userId: buyer.id, status: 'PENDING_PAYMENT', totalCents: 3990, receiverName: '测试买家', receiverPhone: '13800138000', receiverAddress: '北京市海淀区测试路 88 号', items: { create: [{ productId: 5, productName: '北欧陶瓷马克杯', priceCents: 3990, quantity: 1 }] } } });
    `);
    open(adminS, '/admin/orders', `Boolean(document.querySelector('tr[data-order-id="${seedInfo.seedOrderId}"]'))`);
    const initial = evalJs(adminS, `(() => {
      const r = document.querySelector('tr[data-order-id="${seedInfo.seedOrderId}"]');
      const p = document.querySelector('tr[data-order-id="${pendingOrder.id}"]');
      return {
        ship: r.querySelectorAll('[data-testid="order-ship-btn"]').length,
        complete: r.querySelectorAll('[data-testid="order-complete-btn"]').length,
        cancel: r.querySelectorAll('[data-testid="order-cancel"]').length,
        selects: r.querySelectorAll('select').length,
        status: r.querySelector('[data-testid="admin-order-status"]')?.textContent.trim(),
        pendShip: p.querySelectorAll('[data-testid="order-ship-btn"]').length,
        pendComplete: p.querySelectorAll('[data-testid="order-complete-btn"]').length,
        badge: document.querySelector('[data-testid="sidebar-pending-badge"]')?.textContent.trim(),
      };
    })()`);
    assert.deepEqual(initial, { ship: 1, complete: 0, cancel: 0, selects: 0, status: '已支付', pendShip: 0, pendComplete: 0, badge: '1' });

    clickSafe(adminS, `tr[data-order-id="${seedInfo.seedOrderId}"] [data-testid="order-ship-btn"]`);
    waitFor(adminS, '发货后行变已发货紫标、只亮标记完成、角标 0', `(() => {
      const r = document.querySelector('tr[data-order-id="${seedInfo.seedOrderId}"]');
      const s = r.querySelector('[data-testid="admin-order-status"]');
      return s?.dataset.status === 'SHIPPED' && getComputedStyle(s).backgroundColor === 'rgb(124, 58, 237)'
        && Boolean(r.querySelector('[data-testid="order-complete-btn"]')) && !r.querySelector('[data-testid="order-ship-btn"]')
        && document.querySelector('[data-testid="sidebar-pending-badge"]')?.textContent.trim() === '0';
    })()`);
    shot(adminS, '02', 'order-shipped-buttons', '1280');
    clickAndWait(adminS, `tr[data-order-id="${seedInfo.seedOrderId}"] [data-testid="order-complete-btn"]`, `(() => {
      const r = document.querySelector('tr[data-order-id="${seedInfo.seedOrderId}"]');
      const s = r.querySelector('[data-testid="admin-order-status"]');
      return s?.dataset.status === 'COMPLETED' && getComputedStyle(s).backgroundColor === 'rgb(22, 163, 74)' && r.querySelectorAll('td:last-child button').length === 0;
    })()`, '标记完成后绿标已完成且无按钮');
    shot(adminS, '02', 'order-completed-no-buttons', '1280');
    return '初始行按钮=["发货"] 无 select；PENDING 行无状态按钮；发货后紫标/角标 1→0；完成后绿标「已完成」按钮清空';
  });

  H.closeAllSessions();
}

function sleepShort(H) {
  H.sleep(300);
}

async function module3(H) {
  const { abRaw, ab, evalJs, waitFor, clickSafe, clickAndWait, open, setViewport, loginAs, ensureGuest, apiFetch, dbQuery, shot, check } = H;
  const buyerS = 'ab-buyer';
  const adminS = 'ab-admin';
  const guestS = 'ab-guest';
  await H.resetBaseline();

  const setupIds = dbQuery(`
    const buyer = await prisma.user.findUnique({ where: { username: 'buyer' } });
    const mug = await prisma.product.findFirst({ where: { name: { contains: '马克杯' } } });
    const charger = await prisma.product.findFirst({ where: { name: { contains: '快充充电器' } } });
    return { buyerId: buyer.id, mugId: mug.id, mugName: mug.name, chargerId: charger.id, chargerName: charger.name };
  `);

  await check('03', '3.1 买家加购留车一件、另下一件生成订单并记录订单号', () => {
    // 从一开始就通过原生 --restore 启动会话，保证关重开自动保存与恢复
    loginAs(buyerS, 'buyer', { restore: true });
    open(buyerS, `/products/${setupIds.chargerId}`, "Boolean(document.querySelector('[data-testid=\"detail-add\"]'))");
    clickAndWait(buyerS, '[data-testid="detail-add"]', "document.querySelectorAll('.toast-item').length > 0 && document.body.innerText.includes('已加入购物车')", '充电器加购');
    open(buyerS, '/cart', `Boolean(document.querySelector('article[data-product-id="${setupIds.chargerId}"]'))`);
    clickAndWait(buyerS, '[data-testid="cart-submit"]', "location.pathname.startsWith('/orders/') && location.pathname !== '/orders' && Boolean(document.querySelector('[data-testid=\"order-status-badge\"]'))", '结算下单成功');
    const orderId = Number(evalJs(buyerS, 'location.pathname.split("/").pop()'));
    open(buyerS, `/products/${setupIds.mugId}`, "Boolean(document.querySelector('[data-testid=\"detail-add\"]'))");
    clickAndWait(buyerS, '[data-testid="detail-add"]', "document.body.innerText.includes('已加入购物车')", '马克杯加购留车');
    open(buyerS, '/cart', `Boolean(document.querySelector('article[data-product-id="${setupIds.mugId}"]'))`);
    H.moduleState = { ...(H.moduleState || {}), m3OrderId: orderId, m3CartProductId: setupIds.mugId };
    return `下单订单号 #${orderId}；购物车留存 ${setupIds.mugName} × 1`;
  });

  await check('03', '3.2 F5 刷新 /cart 与 /orders 登录态、购物车商品数量与订单保留', () => {
    setViewport(buyerS, '1280');
    open(buyerS, '/cart', `Boolean(document.querySelector('article[data-product-id="${H.moduleState.m3CartProductId}"]'))`);
    ab(buyerS, ['reload']);
    waitFor(buyerS, 'F5 后 /cart 仍登录且商品在', `document.body.innerText.includes('你好，buyer') && Boolean(document.querySelector('article[data-product-id="${H.moduleState.m3CartProductId}"]')) && document.querySelector('[data-testid="cart-qty"]')?.textContent.trim() === '1'`);
    shot(buyerS, '03', 'cart-after-f5', '1280');
    open(buyerS, '/orders', `document.body.innerText.includes('#${H.moduleState.m3OrderId}')`);
    ab(buyerS, ['reload']);
    waitFor(buyerS, 'F5 后 /orders 仍登录且订单在', `document.body.innerText.includes('你好，buyer') && document.body.innerText.includes('#${H.moduleState.m3OrderId}')`);
    shot(buyerS, '03', 'orders-after-f5', '1280');
    return `F5 后顶栏「你好，buyer」、购物车商品与数量 1、订单 #${H.moduleState.m3OrderId} 均在`;
  });

  await check('03', '3.3 使用 --restore 彻底关闭浏览器进程再重开：无需登录直接进 /cart 与 /orders 且数据完整', () => {
    setViewport(buyerS, '1280');
    open(buyerS, '/cart', `location.pathname === '/cart' && document.body.innerText.includes('你好，buyer') && Boolean(document.querySelector('[data-testid="cart-item"]'))`, { restore: true });
    // 彻底关闭整个浏览器进程（不是只关标签页）
    ab(buyerS, ['close']);
    H.sleep(800);
    // 用原生 --restore 重新拉起浏览器会话
    ab(buyerS, ['--restore', 'open', `${H.options.url}/cart`]);
    waitFor(buyerS, '关重开后 /cart 未跳登录且商品保留', `location.pathname === '/cart' && document.body.innerText.includes('你好，buyer') && Boolean(document.querySelector('article[data-product-id="${H.moduleState.m3CartProductId}"]'))`, 30000);
    const cartInfo = evalJs(buyerS, `({ path: location.pathname, badge: document.querySelector('[data-testid="cart-badge"]')?.textContent.trim(), user: document.querySelector('.top-user-name')?.textContent.trim() })`);
    shot(buyerS, '03', 'cart-after-browser-reopen', '1280');
    open(buyerS, '/orders', `location.pathname === '/orders' && document.body.innerText.includes('#${H.moduleState.m3OrderId}')`);
    shot(buyerS, '03', 'orders-after-browser-reopen', '1280');
    return `--restore 关重开浏览器后直接进入 /cart（商品保留）和 /orders（订单 #${H.moduleState.m3OrderId} 保留），顶栏 ${cartInfo.user}，未跳 /login`;
  });

  await check('03', '3.4 退出回首页；手动访问 /cart、/orders、/orders/<id>、/admin 全部重定向 /login?next=... 且不泄露旧内容', () => {
    setViewport(buyerS, '1280');
    open(buyerS, '/', "document.body.innerText.includes('你好，buyer')");
    clickAndWait(buyerS, '[data-testid="logout-button"]', "location.pathname === '/' && document.body.innerText.includes('登录') && document.body.innerText.includes('注册') && !document.body.innerText.includes('你好，')", '退出回首页显示登录注册');
    shot(buyerS, '03', 'after-logout-home', '1280');
    const targets = ['/cart', '/orders', `/orders/${H.moduleState.m3OrderId}`, '/admin'];
    const details = [];
    for (const t of targets) {
      ab(buyerS, ['open', `${H.options.url}${t}`]);
      waitFor(buyerS, `访问 ${t} 重定向到 /login`, `location.pathname === '/login' && Boolean(document.querySelector('input[name="username"]'))`, 30000);
      const st = evalJs(buyerS, `({ pathname: location.pathname, next: new URL(location.href).searchParams.get('next'), raw: location.href, leaked: Boolean(document.querySelector('[data-testid="cart-item"], [data-testid="order-card"], [data-testid="admin-sidebar"], [data-testid="order-list"]')) })`);
      assert.equal(st.next, t, `next 参数解码后应等于原路径 ${t}，实际 ${st.next}`);
      assert.equal(st.leaked, false, `${t} 登录页泄露旧内容`);
      details.push(`${t}→${st.pathname}?next=${st.next}(泄露=${st.leaked})`);
    }
    shot(buyerS, '03', 'protected-redirect-login', '1280');
    return details.join('；');
  });

  await check('03', '3.5 普通买家访问 /admin 与 /admin/products 为 403 状态卡无后台数据；批量接口买家 403、游客 401 且不改库', () => {
    loginAs(buyerS, 'buyer');
    for (const p of ['/admin', '/admin/products']) {
      open(buyerS, p, "Boolean(document.querySelector('[data-testid=\"status-card-403\"]'))");
      const info = evalJs(buyerS, `({
        text: document.querySelector('[data-testid="status-card-403"]').innerText,
        svg: Boolean(document.querySelector('[data-testid="status-card-403"] svg')),
        homeBtn: document.querySelector('[data-testid="forbidden-home-link"]')?.textContent.trim(),
        sidebar: Boolean(document.querySelector('[data-testid="admin-sidebar"]')),
        table: Boolean(document.querySelector('.admin-table')),
      })`);
      assert.ok(info.text.includes('403') && info.text.includes('当前账号是普通买家，后台仅限管理员访问'), `403 文案=${info.text}`);
      assert.ok(info.svg && info.homeBtn === '返回商城首页' && !info.sidebar && !info.table, JSON.stringify(info));
      if (p === '/admin') {
        shot(buyerS, '03', 'buyer-admin-403', '1280');
        setViewport(buyerS, '375');
        shot(buyerS, '03', 'buyer-admin-403', '375');
        setViewport(buyerS, '1280');
      }
    }

    const snapBefore = H.dbSnapshot();
    const buyerResults = [];
    for (const u of BATCH_URLS) {
      const r = apiFetch(buyerS, 'POST', u, { ids: [1] });
      buyerResults.push(`${u.split('/').pop()}:${r.status}:${r.json?.message}`);
      assert.equal(r.status, 403, `${u} 买家应 403，实际 ${r.status}`);
      assert.equal(r.json?.message, '无权限执行此操作');
    }
    // 普通写接口顺带校验
    assert.equal(apiFetch(buyerS, 'POST', '/api/admin/categories', { name: '越权分类' }).status, 403);

    ensureGuest(guestS);
    const guestResults = [];
    for (const u of BATCH_URLS) {
      const r = apiFetch(guestS, 'POST', u, { ids: [1] });
      guestResults.push(`${u.split('/').pop()}:${r.status}`);
      assert.equal(r.status, 401, `${u} 游客应 401，实际 ${r.status}`);
      assert.equal(r.json?.message, '请先登录后再操作');
    }
    assert.equal(apiFetch(guestS, 'POST', '/api/admin/categories', { name: '游客越权分类' }).status, 401);
    const snapAfter = H.dbSnapshot();
    assert.deepEqual(snapAfter, snapBefore, '401/403 调用后数据库完全未改动');
    return `买家 403（${buyerResults.length} 个批量接口均 message=无权限执行此操作），游客 401（message=请先登录后再操作），DB 快照前后完全一致`;
  });

  H.closeAllSessions();
}

export { module1, module2, module3 };
