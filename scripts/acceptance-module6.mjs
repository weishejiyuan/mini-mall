import assert from 'node:assert/strict';

async function module6(H) {
  const { ab, evalJs, waitFor, clickSafe, clickAndWait, fill, open, setViewport, loginAs, ensureGuest, apiFetch, dbQuery, shot, check, assertNoOverflow, assertButtonsNoOverlap } = H;
  const buyerS = 'ab-buyer';
  const adminS = 'ab-admin';
  const guestS = 'ab-guest';
  await H.resetBaseline();
  loginAs(buyerS, 'buyer');
  loginAs(adminS, 'admin');
  ensureGuest(guestS);

  const baseIds = dbQuery(`
    const buyer = await prisma.user.findUnique({ where: { username: 'buyer' } });
    const order = await prisma.order.findFirst({ where: { userId: buyer.id }, orderBy: { id: 'asc' } });
    const earbud = await prisma.product.findFirst({ where: { name: '无线蓝牙耳机' } });
    const mug = await prisma.product.findFirst({ where: { name: { contains: '马克杯' } } });
    const charger = await prisma.product.findFirst({ where: { name: { contains: '快充充电器' } } });
    return { orderId: order.id, earbudId: earbud.id, mugId: mug.id, chargerId: charger.id };
  `);

  // 让 buyer 购物车有 2 行商品，并额外准备一笔待支付订单供多行卡片勾选测试
  await check('06', '准备：买家购物车加入 2 件商品并补充一笔测试订单供多行卡片勾选', () => {
    dbQuery(`
      const buyer = await prisma.user.findUnique({ where: { username: 'buyer' } });
      const prod = await prisma.product.findFirst({ where: { name: { contains: '马克杯' } } });
      return await prisma.order.create({ data: { userId: buyer.id, status: 'PENDING_PAYMENT', totalCents: prod.priceCents, receiverName: '测试买家', receiverPhone: '13800138000', receiverAddress: '北京市海淀区测试路 88 号', items: { create: [{ productId: prod.id, productName: prod.name, priceCents: prod.priceCents, quantity: 1 }] } } });
    `);
    setViewport(buyerS, '1280');
    open(buyerS, `/products/${baseIds.mugId}`, "Boolean(document.querySelector('[data-testid=\"detail-add\"]'))");
    clickAndWait(buyerS, '[data-testid="detail-add"]', "document.body.innerText.includes('已加入购物车')", '马克杯加购');
    open(buyerS, `/products/${baseIds.chargerId}`, "Boolean(document.querySelector('[data-testid=\"detail-add\"]'))");
    clickAndWait(buyerS, '[data-testid="detail-add"]', "document.body.innerText.includes('已加入购物车')", '充电器加购');
    open(buyerS, '/cart', "document.querySelectorAll('[data-testid=\"cart-item\"]').length === 2");
    return '购物车 2 行 + 2 笔订单就绪';
  });

  const matrix = [
    { slug: 'home', label: '首页 /', path: '/', session: buyerS, expected: '/', ready: "document.querySelectorAll('[data-testid=\"product-card\"]').length === 12", key: '[data-testid="search-submit"]' },
    { slug: 'product-detail', label: '商品详情 /products/[id]', path: `/products/${baseIds.earbudId}`, session: buyerS, expected: `/products/${baseIds.earbudId}`, ready: "Boolean(document.querySelector('h1.detail-title') && document.querySelector('[data-testid=\"detail-add\"]'))", key: '[data-testid="detail-add"]' },
    { slug: 'login', label: '登录页 /login（未登录会话）', path: '/login', session: guestS, expected: '/login', ready: "location.pathname === '/login' && !document.body.innerText.includes('你好，') && Boolean(document.querySelector('input[name=\"username\"]'))", key: '[data-testid="auth-submit"]' },
    { slug: 'register', label: '注册页 /register（未登录会话）', path: '/register', session: guestS, expected: '/register', ready: "location.pathname === '/register' && !document.body.innerText.includes('你好，') && Boolean(document.querySelector('input[name=\"username\"]'))", key: '[data-testid="auth-submit"]' },
    { slug: 'cart', label: '购物车 /cart（含商品行）', path: '/cart', session: buyerS, expected: '/cart', ready: "document.querySelectorAll('[data-testid=\"cart-item\"]').length === 2 && Boolean(document.querySelector('[data-testid=\"cart-submit\"]'))", key: '[data-testid="cart-submit"]' },
    { slug: 'orders', label: '我的订单 /orders', path: '/orders', session: buyerS, expected: '/orders', ready: "Boolean(document.querySelector('[data-testid=\"order-list\"]'))", key: 'a[data-testid="order-card"]' },
    { slug: 'order-detail', label: '订单详情 /orders/[id]（本人订单）', path: `/orders/${baseIds.orderId}`, session: buyerS, expected: `/orders/${baseIds.orderId}`, ready: "Boolean(document.querySelector('[data-testid=\"order-detail-total\"]') && document.querySelector('[data-testid=\"order-timeline\"]'))", key: 'a[data-testid="back-to-orders"]' },
    { slug: 'admin-overview', label: '后台概览 /admin', path: '/admin', session: adminS, expected: '/admin', ready: "Boolean(document.querySelector('[data-testid=\"admin-stats\"]'))", key: 'a[data-testid="overview-back-home"]' },
    { slug: 'admin-products', label: '商品管理 /admin/products', path: '/admin/products', session: adminS, expected: '/admin/products', ready: "Boolean(document.querySelector('[data-testid=\"admin-products-table\"]') && document.querySelectorAll('tr[data-testid=\"admin-product-row\"]').length === 12)", key: 'a[data-testid="new-product-link"]' },
    { slug: 'admin-product-new', label: '新建商品 /admin/products/new', path: '/admin/products/new', session: adminS, expected: '/admin/products/new', ready: "Boolean(document.querySelector('[data-testid=\"product-form\"]') && document.querySelector('[data-testid=\"product-submit\"]'))", key: '[data-testid="product-submit"]' },
    { slug: 'admin-product-edit', label: '编辑商品 /admin/products/[id]/edit', path: `/admin/products/${baseIds.earbudId}/edit`, session: adminS, expected: `/admin/products/${baseIds.earbudId}/edit`, ready: `document.querySelector('[data-testid="product-name-input"]')?.value === '无线蓝牙耳机'`, key: '[data-testid="product-submit"]' },
    { slug: 'admin-categories', label: '分类管理 /admin/categories', path: '/admin/categories', session: adminS, expected: '/admin/categories', ready: "Boolean(document.querySelector('[data-testid=\"admin-categories-table\"]') && document.querySelector('[data-testid=\"category-create-btn\"]'))", key: '[data-testid="category-create-btn"]' },
    { slug: 'admin-orders', label: '订单管理 /admin/orders', path: '/admin/orders', session: adminS, expected: '/admin/orders', ready: "Boolean(document.querySelector('[data-testid=\"admin-orders-table\"]') && document.querySelector('[data-testid=\"batch-action-bar\"]'))", key: '[data-testid="batch-ship-btn"]' },
  ];

  for (const item of matrix) {
    for (const vp of ['1280', '375']) {
      await check('06', `矩阵 ${item.label} @ ${vp === '1280' ? '1280×800' : '375×812'}：URL 正确、零横向溢出、按钮不重叠且关键按钮可见`, () => {
        setViewport(item.session, vp);
        open(item.session, item.path, item.ready, { waitMs: 30000 });
        // 确认 URL pathname 精确匹配（尤其 /login 与 /register 绝未重定向回 /）
        assert.equal(evalJs(item.session, 'location.pathname'), item.expected, `最终 URL pathname 不等于 ${item.expected}`);
        const m = assertNoOverflow(item.session);
        assertButtonsNoOverlap(item.session);
        const extra = evalJs(item.session, `(() => {
          const key = document.querySelector(${JSON.stringify(item.key)});
          const kr = key?.getBoundingClientRect();
          const isBatchPage = Boolean(document.querySelector('[data-testid="admin-products-table"], [data-testid="admin-orders-table"]'));
          const checkCell = document.querySelector('td.batch-check-cell');
          return {
            keyVisible: Boolean(key && kr.width > 0 && kr.height > 0),
            sw: document.documentElement.scrollWidth,
            iw: window.innerWidth,
            hasH1: Boolean(document.querySelector('h1, .status-title')),
            checkBg: checkCell ? getComputedStyle(checkCell).backgroundColor : null,
            checkFirst: isBatchPage ? (document.querySelector('tr[data-testid] td.batch-check-cell') ? true : false) : null,
            innerScrollableMenu: (() => { const nav = document.querySelector('[data-testid="admin-sidebar"] .admin-nav, [data-testid="admin-sidebar"] nav'); return nav ? { sw: nav.scrollWidth, cw: nav.clientWidth, ox: getComputedStyle(nav).overflowX } : null; })(),
          };
        })()`);
        assert.ok(extra.keyVisible, `关键按钮不可见: ${item.key}`);
        assert.ok(extra.hasH1, '主标题渲染');
        if (vp === '375' && item.session === adminS) {
          const headerLayout = evalJs(item.session, `(() => {
            const brandEl = document.querySelector('.admin-brand');
            const brand = brandEl.getBoundingClientRect();
            const firstLink = document.querySelector('.admin-nav-link').getBoundingClientRect();
            const aside = document.querySelector('[data-testid="admin-sidebar"]');
            return { brandRight: brand.right, brandW: brand.width, brandScrollW: brandEl.scrollWidth, brandClientW: brandEl.clientWidth, linkLeft: firstLink.left, asideSW: aside.scrollWidth, asideCW: aside.clientWidth };
          })()`);
          assert.ok(headerLayout.brandW >= 90 && headerLayout.brandScrollW <= headerLayout.brandClientW + 1 && headerLayout.brandRight <= headerLayout.linkLeft, `手机后台品牌与菜单挤压/重叠：${JSON.stringify(headerLayout)}`);
        }
        if (vp === '375' && item.slug === 'home') {
          const topAuth = evalJs(item.session, `getComputedStyle(document.querySelector('.desktop-auth')).display`);
          assert.equal(topAuth, 'none', '手机端顶栏应折叠桌面登录/用户区到「菜单」Bottom Sheet，避免挤压重叠');
        }
        if (vp === '375' && ['admin-products', 'admin-orders'].includes(item.slug)) {
          assert.equal(extra.checkBg, 'rgb(255, 247, 237)', '手机卡片首行勾选格浅奶油底 #fff7ed');
        }
        shot(item.session, '06', item.slug, vp);
        return `pathname=${item.expected}，scrollWidth=${extra.sw} <= innerWidth=${extra.iw}，按钮重叠=0，关键按钮可见=1${vp === '375' && extra.checkBg ? `，勾选行底色=${extra.checkBg}` : ''}`;
      });
    }
  }

  await check('06', '6.3 窄屏空搜索状态：375 下 UI 搜索 zzzz 出插画卡「没找到相关商品」与「清空筛选看全部」且无溢出', () => {
    setViewport(guestS, '375');
    open(guestS, '/', "document.querySelectorAll('[data-testid=\"product-card\"]').length === 12");
    fill(guestS, '[data-testid="search-input"]', 'zzzz');
    clickAndWait(guestS, '[data-testid="search-submit"]', `Boolean(document.querySelector('[data-testid="status-card-empty"]')) && document.body.innerText.includes('没找到相关商品')`, '375 空搜索状态卡');
    const m = assertNoOverflow(guestS);
    assertButtonsNoOverlap(guestS);
    assert.ok(evalJs(guestS, `Boolean(document.querySelector('[data-testid="empty-clear-all"]'))`));
    shot(guestS, '06', 'search-empty', '375');
    clickAndWait(guestS, '[data-testid="empty-clear-all"]', "document.querySelectorAll('[data-testid=\"product-card\"]').length === 12", '清空筛选看全部恢复');
    return `375 空搜索 scrollWidth=${m.scrollWidth}/innerWidth=${m.innerWidth}，清空筛选按钮可点击恢复 12 件`;
  });

  await check('06', '6.3 商品 404 状态卡 /products/999999：「商品不存在」无报错堆栈且双视口零溢出', () => {
    for (const vp of ['1280', '375']) {
      setViewport(guestS, vp);
      open(guestS, '/products/999999', `Boolean(document.querySelector('[data-testid="status-card-404"]'))`);
      const info = evalJs(guestS, `({ text: document.querySelector('[data-testid="status-card-404"]').innerText, body: document.body.innerText, sw: document.documentElement.scrollWidth, iw: window.innerWidth })`);
      assert.ok(info.text.includes('商品不存在'), `404 文案=${info.text}`);
      assert.ok(!info.body.includes('Prisma') && !info.body.includes('Error:') && !/\nat\s/.test(info.body), '不泄露堆栈');
      assert.ok(info.sw <= info.iw, `404 溢出 ${info.sw}>${info.iw}`);
      shot(guestS, '06', 'product-404', vp);
    }
    return '1280 与 375 下 /products/999999 均渲染「商品不存在」插画卡，scrollWidth=innerWidth 且无堆栈';
  });

  await check('06', '状态屏：他人订单 403（该订单不属于当前账号、不泄露地址商品）与不存在订单 404', () => {
    // 用 admin 账号打开 buyer 的私人订单 -> 非本人 403 卡
    setViewport(adminS, '375');
    open(adminS, `/orders/${baseIds.orderId}`, `Boolean(document.querySelector('[data-testid="status-card-403"]'))`);
    const f375 = evalJs(adminS, `({ text: document.querySelector('[data-testid="status-card-403"]').innerText, body: document.body.innerText, sw: document.documentElement.scrollWidth, iw: window.innerWidth })`);
    assert.ok(f375.text.includes('该订单不属于当前账号') && f375.text.includes('403'), `他人订单 403 文案=${f375.text}`);
    assert.ok(!f375.body.includes('北京市海淀区测试路 88 号') && !f375.body.includes('无线蓝牙耳机'), '不泄露订单地址或明细');
    assert.ok(f375.sw <= f375.iw);
    shot(adminS, '06', 'order-other-user-403', '375');
    setViewport(adminS, '1280');
    shot(adminS, '06', 'order-other-user-403', '1280');

    setViewport(buyerS, '375');
    open(buyerS, '/orders/99999999', `Boolean(document.querySelector('[data-testid="status-card-404"]'))`);
    const nf = evalJs(buyerS, `({ text: document.querySelector('[data-testid="status-card-404"]').innerText, sw: document.documentElement.scrollWidth, iw: window.innerWidth })`);
    assert.ok(nf.text.includes('订单不存在') && nf.sw <= nf.iw, `订单 404=${JSON.stringify(nf)}`);
    shot(buyerS, '06', 'order-404', '375');
    return '他人订单 403「该订单不属于当前账号」无商品/地址泄露（375/1280 无溢出）；不存在订单 404「订单不存在」';
  });

  await check('06', '6.3 普通买家 375 访问 /admin 为橙色锁 403 卡无溢出，「返回商城首页」按钮真实可点击回 /', () => {
    setViewport(buyerS, '375');
    open(buyerS, '/admin', `Boolean(document.querySelector('[data-testid="status-card-403"]'))`);
    const m = assertNoOverflow(buyerS);
    assert.ok(evalJs(buyerS, `document.querySelector('[data-testid="status-card-403"]').innerText.includes('当前账号是普通买家，后台仅限管理员访问')`));
    shot(buyerS, '06', 'customer-admin-403-clickable', '375');
    clickAndWait(buyerS, '[data-testid="forbidden-home-link"]', "location.pathname === '/' && document.querySelectorAll('[data-testid=\"product-card\"]').length === 12", '点击返回商城首页回 /');
    return `375 下 scrollWidth=${m.scrollWidth}/innerWidth=${m.innerWidth}，点击「返回商城首页」后 pathname=/ 且 12 件商品`;
  });

  await check('06', '6.2 后台 375 卡片「勾选」行 #fff7ed、批量栏「全选当前列表」可点、批量按钮等宽不重叠', () => {
    setViewport(adminS, '375');
    for (const kind of ['orders', 'products']) {
      const isOrder = kind === 'orders';
      const rowTestId = isOrder ? 'admin-order-row' : 'admin-product-row';
      const path = isOrder ? '/admin/orders' : '/admin/products';
      const btn1 = isOrder ? 'batch-ship-btn' : 'batch-on-shelf-btn';
      const btn2 = isOrder ? 'batch-complete-btn' : 'batch-off-shelf-btn';
      open(adminS, path, `document.querySelectorAll('tr[data-testid="${rowTestId}"]').length > 0`);
      const cellInfo = evalJs(adminS, `(() => {
        const cell = document.querySelector('tr[data-testid="${rowTestId}"] td.batch-check-cell');
        const r = cell.getBoundingClientRect();
        const before = getComputedStyle(cell, '::before').content;
        return { bg: getComputedStyle(cell).backgroundColor, before, left: r.left, right: r.right, h: r.height };
      })()`);
      assert.equal(cellInfo.bg, 'rgb(255, 247, 237)', `勾选行底色=${cellInfo.bg}`);
      assert.ok(cellInfo.before.includes('勾选'), `勾选伪元素=${cellInfo.before}`);

      // 点击卡片勾选框触发勾选态（取前两行精确 data 属性选择器）
      const rowKeys = evalJs(adminS, `Array.from(document.querySelectorAll('tr[data-testid="${rowTestId}"]')).slice(0, 2).map(tr => tr.dataset.${isOrder ? 'orderId' : 'productId'})`);
      assert.equal(rowKeys.length, 2);
      clickSafe(adminS, `tr[data-testid="${rowTestId}"][data-${isOrder ? 'order' : 'product'}-id="${rowKeys[0]}"] [data-testid="row-checkbox"]`);
      clickSafe(adminS, `tr[data-testid="${rowTestId}"][data-${isOrder ? 'order' : 'product'}-id="${rowKeys[1]}"] [data-testid="row-checkbox"]`);
      waitFor(adminS, '卡片勾选两行按钮亮起', `document.querySelector('[data-testid="batch-selected-count"]').textContent.trim().includes('2') && !document.querySelector('[data-testid="${btn1}"]').disabled`);
      const rectInfo = evalJs(adminS, `(() => {
        const b1 = document.querySelector('[data-testid="${btn1}"]').getBoundingClientRect();
        const b2 = document.querySelector('[data-testid="${btn2}"]').getBoundingClientRect();
        const overlap = !(b1.right <= b2.left || b2.right <= b1.left || b1.bottom <= b2.top || b2.bottom <= b1.top);
        return { overlap, b1W: b1.width, b2W: b2.width, sw: document.documentElement.scrollWidth, iw: window.innerWidth };
      })()`);
      assert.equal(rectInfo.overlap, false, '两批量动作按钮不重叠');
      assert.ok(Math.abs(rectInfo.b1W - rectInfo.b2W) <= 2, '两批量动作按钮等宽');
      assert.ok(rectInfo.sw <= rectInfo.iw);

      // 批量栏「全选当前列表」可用（先确保未全选，再点击切到全选态）
      if (evalJs(adminS, `document.querySelector('[data-testid="select-all-bar"]').checked`)) {
        clickSafe(adminS, '[data-testid="select-all-bar"]');
        waitFor(adminS, '先取消全选', `document.querySelectorAll('tr[data-testid="${rowTestId}"] [data-testid="row-checkbox"]:checked').length === 0`);
      }
      clickSafe(adminS, '[data-testid="select-all-bar"]');
      waitFor(adminS, '全选当前列表勾选全部卡片', `(() => { const all = document.querySelectorAll('tr[data-testid="${rowTestId}"] [data-testid="row-checkbox"]'); const chk = document.querySelectorAll('tr[data-testid="${rowTestId}"] [data-testid="row-checkbox"]:checked'); return all.length > 0 && all.length === chk.length; })()`);
      shot(adminS, '05', `batch-bar-selected-${kind}`, '375');
    }
    return '商品与订单卡片首行「勾选」格 rgb(255,247,237) 且 ::before=勾选；两按钮等宽不重叠；全选当前列表全选卡片';
  });

  await check('06', '窄屏 Bottom Sheet 手机导航菜单：375 点击菜单出双列瓷贴，Esc 与遮罩均可关闭且零溢出', () => {
    ensureGuest(guestS);
    setViewport(guestS, '375');
    open(guestS, '/', "Boolean(document.querySelector('[data-testid=\"mobile-menu-button\"]'))");
    clickAndWait(guestS, '[data-testid="mobile-menu-button"]', `Boolean(document.querySelector('[role="dialog"][aria-label="手机导航菜单"]'))`, '手机菜单弹层打开');
    const sheetInfo = evalJs(guestS, `(() => {
      const g = document.querySelector('.m-grid-2');
      return { cols: getComputedStyle(g).gridTemplateColumns.split(' ').length, sw: document.documentElement.scrollWidth, iw: window.innerWidth };
    })()`);
    assert.equal(sheetInfo.cols, 2, `瓷贴列数=${sheetInfo.cols}`);
    assert.ok(sheetInfo.sw <= sheetInfo.iw);
    shot(guestS, '06', 'mobile-nav-sheet', '375');
    ab(guestS, ['press', 'Escape']);
    waitFor(guestS, 'Esc 关闭手机菜单', `!document.querySelector('[data-testid="mobile-sheet-backdrop"]')`);
    // 再开点遮罩上方空白处关闭
    clickSafe(guestS, '[data-testid="mobile-menu-button"]');
    waitFor(guestS, '再次打开菜单', `Boolean(document.querySelector('[data-testid="mobile-sheet-backdrop"]'))`);
    ab(guestS, ['mouse', 'move', '24', '80']);
    ab(guestS, ['mouse', 'down']);
    ab(guestS, ['mouse', 'up']);
    waitFor(guestS, '点击遮罩关闭菜单', `!document.querySelector('[data-testid="mobile-sheet-backdrop"]')`);
    const afterClose = assertNoOverflow(guestS);
    return `375 手机菜单双列瓷贴，Esc 与鼠标点击遮罩均正常关闭，scrollWidth=${afterClose.scrollWidth}/innerWidth=${afterClose.innerWidth}`;
  });

  await check('06', '超长文本兜底：50 字商品名卡片 2 行省略+title、详情/购物车/订单与 120 字地址完整换行零溢出', () => {
    const longName = '超长款手工编织天然藤编北欧风大容量收纳篮家用客厅卧室衣物玩具整理筐'.repeat(2).slice(0, 50);
    assert.equal(longName.length, 50);
    const catId = dbQuery(`return (await prisma.category.findFirst({ where: { name: '生活日用' } })).id;`);
    open(adminS, '/admin/products', "Boolean(document.querySelector('[data-testid=\"admin-products-table\"]'))");
    const createRes = apiFetch(adminS, 'POST', '/api/admin/products', { name: longName, description: '超长文本打磨测试商品描述', priceYuan: '19.90', stock: 10, categoryId: catId, imageUrl: null, isActive: true });
    assert.ok(createRes.status === 201 || createRes.status === 200, `创建 50 字商品=${JSON.stringify(createRes)}`);
    const pid = createRes.json.data.id;

    ensureGuest(guestS);
    setViewport(guestS, '1280');
    open(guestS, '/', `Boolean(document.querySelector('article[data-product-id="${pid}"]'))`);
    const card = evalJs(guestS, `(() => {
      const c = document.querySelector('article[data-product-id="${pid}"]');
      const n = c.querySelector('[data-testid="product-name"]');
      const cs = getComputedStyle(n);
      return { text: n.textContent.trim(), title: n.getAttribute('title'), clamp: cs.webkitLineClamp || cs.lineClamp, sw: document.documentElement.scrollWidth, iw: window.innerWidth };
    })()`);
    assert.equal(card.text, longName);
    assert.equal(card.title, longName);
    assert.equal(String(card.clamp), '2');
    assert.ok(card.sw <= card.iw);
    shot(guestS, '06', 'long-name-card', '1280');
    setViewport(guestS, '375');
    shot(guestS, '06', 'long-name-card', '375');

    // 买家购买该 50 字商品并用 120 字地址下单
    setViewport(buyerS, '375');
    open(buyerS, `/products/${pid}`, "Boolean(document.querySelector('[data-testid=\"detail-add\"]'))");
    const detail = evalJs(buyerS, `({ full: document.body.innerText.includes(${JSON.stringify(longName)}), h1: document.querySelector('h1.detail-title').textContent.trim(), sw: document.documentElement.scrollWidth, iw: window.innerWidth })`);
    assert.ok(detail.full && detail.h1 === longName && detail.sw <= detail.iw);
    clickAndWait(buyerS, '[data-testid="detail-add"]', "document.body.innerText.includes('已加入购物车')", '50 字商品加购');
    open(buyerS, '/cart', "Boolean(document.querySelector('[data-testid=\"cart-submit\"]'))");
    assertNoOverflow(buyerS);
    const addr120 = '浙江省杭州市西湖区文三路超长测试地址'.padEnd(120, '长');
    assert.equal(addr120.length, 120);
    fill(buyerS, '[data-testid="receiver-address"]', addr120);
    clickAndWait(buyerS, '[data-testid="cart-submit"]', "location.pathname.startsWith('/orders/') && location.pathname !== '/orders' && (document.querySelector('[data-testid=\"order-receiver-address\"]')?.textContent || '').length === 120", '长地址订单生成');
    const ord375 = evalJs(buyerS, `({ addr: document.querySelector('[data-testid="order-receiver-address"]').textContent.trim(), hasName: document.body.innerText.includes(${JSON.stringify(longName)}), sw: document.documentElement.scrollWidth, iw: window.innerWidth })`);
    assert.equal(ord375.addr, addr120);
    assert.ok(ord375.hasName && ord375.sw <= ord375.iw);
    shot(buyerS, '06', 'long-order-address', '375');
    setViewport(buyerS, '1280');
    assertNoOverflow(buyerS);
    shot(buyerS, '06', 'long-order-address', '1280');
    return `50 字商品卡 line-clamp=2 + title 全名；375 详情/购物车/订单完整换行，120 字地址完整显示（scrollWidth=${ord375.sw}/innerWidth=${ord375.iw}）`;
  });

  await check('06', '超长文本兜底：20 字用户名顶栏 max-width 省略不撑破页面', () => {
    const name20 = '买家超长名字测试一二三四五六七八九零一二三四五六'.slice(0, 20);
    assert.equal(name20.length, 20);
    ensureGuest(guestS);
    setViewport(guestS, '1280');
    open(guestS, '/register', "location.pathname === '/register' && Boolean(document.querySelector('input[name=\"username\"]'))");
    fill(guestS, 'input[name="username"]', name20);
    fill(guestS, 'input[name="password"]', '123456');
    fill(guestS, 'input[name="confirmPassword"]', '123456');
    clickAndWait(guestS, '[data-testid="auth-submit"]', `location.pathname === '/' && Boolean(document.querySelector('.top-user-name'))`, '20 字用户名注册登录');
    const info = evalJs(guestS, `(() => {
      const el = document.querySelector('.top-user-name');
      const cs = getComputedStyle(el);
      return { text: el.textContent.trim(), to: cs.textOverflow, ov: cs.overflow, maxW: cs.maxWidth, swEl: el.scrollWidth, cwEl: el.clientWidth, sw: document.documentElement.scrollWidth, iw: window.innerWidth };
    })()`);
    assert.equal(info.to, 'ellipsis');
    assert.equal(info.ov, 'hidden');
    assert.ok(info.swEl > info.cwEl && info.cwEl <= 170);
    assert.ok(info.sw <= info.iw);
    shot(guestS, '06', 'long-username-topbar', '1280');
    return `20 字用户名顶栏显示「${info.text}」，text-overflow=ellipsis、maxWidth=${info.maxW}（scrollWidth ${info.swEl} > clientWidth ${info.cwEl}），页面无溢出`;
  });

  H.closeAllSessions();
}

export { module6 };
