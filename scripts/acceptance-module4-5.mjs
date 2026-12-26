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

function clickWithNewToast(H, session, btnSel, toastText, isError = false) {
  const { ab, evalJs, waitFor, clickSafe, sleep } = H;
  const countJs = `Array.from(document.querySelectorAll(${JSON.stringify(isError ? '.toast-item.error' : '.toast-item')})).filter(el => el.textContent.includes(${JSON.stringify(toastText)})).length`;
  const before = Number(evalJs(session, countJs) || 0);
  clickSafe(session, btnSel);
  waitFor(session, `新 Toast「${toastText}」出现`, `(${countJs}) > ${before}`, 20000);
  return true;
}

function clickSelectAllBar(H, session) {
  const { clickSafe, waitFor, sleep } = H;
  const start = Date.now();
  while (Date.now() - start < 15000) {
    clickSafe(session, '[data-testid="select-all-bar"]');
    try {
      waitFor(session, '批量栏全选生效', `document.querySelectorAll('tr[data-testid] [data-testid="row-checkbox"]:checked').length > 0`, 2000);
      return;
    } catch {
      sleep(200);
    }
  }
  throw new Error('点击批量栏「全选当前列表」未生效');
}

async function module4(H) {
  const { evalJs, waitFor, clickSafe, clickAndWait, open, setViewport, loginAs, apiFetch, dbQuery, shot, check, sleep } = H;
  const buyerS = 'ab-buyer';
  const adminS = 'ab-admin';
  const guestS = 'ab-guest';
  await H.resetBaseline();
  loginAs(buyerS, 'buyer');
  loginAs(adminS, 'admin');

  const ids = dbQuery(`
    const box = await prisma.product.findFirst({ where: { stock: 0, isActive: true } });
    const tote = await prisma.product.findFirst({ where: { name: '极简帆布袋' } });
    const cable = await prisma.product.findFirst({ where: { name: { contains: '数据线' } } });
    const charger = await prisma.product.findFirst({ where: { name: { contains: '快充充电器' } } });
    return { boxId: box.id, toteId: tote.id, cableId: cable.id, chargerId: charger.id };
  `);

  await check('04', '4.1 第1层 UI：0 库存「已售罄」禁用、已下架帆布袋徽章与禁用按钮、首页仍展示下架商品', () => {
    setViewport(guestS, '1280');
    open(guestS, `/products/${ids.boxId}`, "Boolean(document.querySelector('[data-testid=\"detail-add\"]'))");
    const boxBtn = evalJs(guestS, `({ text: document.querySelector('[data-testid="detail-add"]').textContent.trim(), disabled: document.querySelector('[data-testid="detail-add"]').disabled })`);
    assert.deepEqual(boxBtn, { text: '已售罄', disabled: true });
    shot(guestS, '04', 'detail-soldout', '1280');
    setViewport(guestS, '375');
    shot(guestS, '04', 'detail-soldout', '375');

    setViewport(guestS, '1280');
    open(guestS, `/products/${ids.toteId}`, "Boolean(document.querySelector('[data-testid=\"detail-add\"]'))");
    const toteInfo = evalJs(guestS, `({
      btnText: document.querySelector('[data-testid="detail-add"]').textContent.trim(),
      disabled: document.querySelector('[data-testid="detail-add"]').disabled,
      badge: document.querySelector('[data-testid="detail-status-badge"]')?.textContent.trim(),
      desc: document.querySelector('.detail-desc')?.innerText.trim(),
    })`);
    assert.deepEqual({ btnText: toteInfo.btnText, disabled: toteInfo.disabled, badge: toteInfo.badge }, { btnText: '已下架', disabled: true, badge: '已下架' });
    assert.ok(toteInfo.desc.length > 0, '下架商品正常展示图文描述');
    shot(guestS, '04', 'detail-inactive', '1280');

    open(guestS, '/', `Boolean(document.querySelector('article[data-product-id="${ids.toteId}"]'))`);
    assert.equal(evalJs(guestS, `document.querySelector('article[data-product-id="${ids.toteId}"] [data-testid="card-badge"]')?.textContent.trim()`), '已下架');
    return '收纳盒按钮=「已售罄」disabled；帆布袋「已下架」徽章 + 按钮禁用 + 描述正常；首页未过滤下架商品';
  });

  await check('04', '4.2 第2层：加购超库存拦截数量不变；购物车步进超库存红 Toast 且不出现常驻红横幅', () => {
    setViewport(buyerS, '1280');
    open(buyerS, `/products/${ids.cableId}`, "Boolean(document.querySelector('[data-testid=\"detail-add\"]'))");
    clickWithNewToast(H, buyerS, '[data-testid="detail-add"]', '已加入购物车', false);
    waitFor(buyerS, '第一次加购完成', `!document.querySelector('.load-cover')`);
    clickSafe(buyerS, '[data-testid="qty-plus"]');
    waitFor(buyerS, '详情选择数量变为 2', "document.querySelector('[data-testid=\"qty-value\"]')?.textContent.trim() === '2'");
    clickWithNewToast(H, buyerS, '[data-testid="detail-add"]', '库存不足，当前仅剩 2 件', true);
    shot(buyerS, '04', 'detail-add-stock-toast', '1280');

    open(buyerS, '/cart', `Boolean(document.querySelector('article[data-product-id="${ids.cableId}"]'))`);
    assert.equal(evalJs(buyerS, `document.querySelector('article[data-product-id="${ids.cableId}"] [data-testid="cart-qty"]').textContent.trim()`), '1', '购物车中数据线保持 1 件');

    clickSafe(buyerS, `article[data-product-id="${ids.cableId}"] [data-testid="cart-plus"]`);
    waitFor(buyerS, '数据线数量加到 2 且加载遮罩消失', `document.querySelector('article[data-product-id="${ids.cableId}"] [data-testid="cart-qty"]')?.textContent.trim() === '2' && !document.querySelector('.load-cover')`);
    clickWithNewToast(H, buyerS, `article[data-product-id="${ids.cableId}"] [data-testid="cart-plus"]`, '库存不足，当前仅剩 2 件', true);
    const afterPlus = evalJs(buyerS, `({
      qty: document.querySelector('article[data-product-id="${ids.cableId}"] [data-testid="cart-qty"]').textContent.trim(),
      banner: Boolean(document.querySelector('[data-testid="cart-error-banner"]')),
      submitEnabled: !document.querySelector('[data-testid="cart-submit"]').disabled,
    })`);
    assert.deepEqual(afterPlus, { qty: '2', banner: false, submitEnabled: true });
    shot(buyerS, '04', 'cart-stepper-limit-no-banner', '1280');
    setViewport(buyerS, '375');
    shot(buyerS, '04', 'cart-stepper-limit-no-banner', '375');
    setViewport(buyerS, '1280');
    return '加购 1+2>2 被拦截（仅剩 2 件提示，车仍 1 件）；车中 2→3 步进拦截数量保持 2、无提交上方常驻红横幅';
  });

  await check('04', '4.3 第3层：跨会话库存 2→1 冲突，提交弹浅红常驻横幅 3 秒不消失、整单不生成/库存不负/车不清', () => {
    // 确保 buyer 当前就在 /cart 且数据线为 2，不刷新 buyer 页面
    assert.equal(evalJs(buyerS, 'location.pathname'), '/cart');
    assert.equal(evalJs(buyerS, `document.querySelector('article[data-product-id="${ids.cableId}"] [data-testid="cart-qty"]').textContent.trim()`), '2');
    const orderCountBefore = dbQuery('return await prisma.order.count();');
    const prod = dbQuery(`return await prisma.product.findUnique({ where: { id: ${ids.cableId} } });`);
    assert.equal(prod.stock, 2);

    open(adminS, '/admin/products', "document.querySelectorAll('tr[data-testid=\"admin-product-row\"]').length > 0");
    const patchRes = apiFetch(adminS, 'PATCH', `/api/admin/products/${ids.cableId}`, H.productPayloadFromDb(prod, { stock: 1 }));
    assert.equal(patchRes.status, 200, `管理员 PATCH 库存 1 状态码 ${patchRes.status}`);
    assert.equal(dbQuery(`return (await prisma.product.findUnique({ where: { id: ${ids.cableId} } })).stock;`), 1);

    // 买家不刷新页面直接提交订单
    clickSafe(buyerS, '[data-testid="cart-submit"]');
    waitFor(buyerS, '提交按钮上方常驻库存横幅出现', `Boolean(document.querySelector('[data-testid="cart-error-banner"]'))`);
    const bInfo = evalJs(buyerS, `(() => {
      const b = document.querySelector('[data-testid="cart-error-banner"]');
      const s = document.querySelector('[data-testid="cart-submit"]');
      const br = b.getBoundingClientRect(); const sr = s.getBoundingClientRect();
      return { text: b.innerText, bg: getComputedStyle(b).backgroundColor, color: getComputedStyle(b).color, bottom: br.bottom, submitTop: sr.top };
    })()`);
    assert.ok(bInfo.text.includes('库存不足') && bInfo.text.includes('1') && bInfo.text.includes('数据线'), `横幅文本=${bInfo.text}`);
    assert.equal(bInfo.bg, 'rgb(254, 242, 242)');
    assert.equal(bInfo.color, 'rgb(185, 28, 28)');
    assert.ok(bInfo.bottom <= bInfo.submitTop + 2, `横幅应在按钮正上方 bottom=${bInfo.bottom} top=${bInfo.submitTop}`);

    shot(buyerS, '04', 'cart-stock-banner', '1280');
    setViewport(buyerS, '375');
    waitFor(buyerS, '375 下横幅仍可见', `Boolean(document.querySelector('[data-testid="cart-error-banner"]'))`);
    shot(buyerS, '04', 'cart-stock-banner', '375');
    sleep(3000); // 真实等待 3 秒验证不自动消失
    const stillThere = evalJs(buyerS, `Boolean(document.querySelector('[data-testid="cart-error-banner"]'))`);
    assert.equal(stillThere, true, '等待 3 秒后横幅仍在');

    const orderCountAfter = dbQuery('return await prisma.order.count();');
    const stockAfter = dbQuery(`return (await prisma.product.findUnique({ where: { id: ${ids.cableId} } })).stock;`);
    const cartQtyDb = dbQuery(`const u = await prisma.user.findUnique({ where: { username: 'buyer' } }); return (await prisma.cartItem.findFirst({ where: { userId: u.id, productId: ${ids.cableId} } })).quantity;`);
    assert.equal(orderCountAfter, orderCountBefore, '整单未生成');
    assert.equal(stockAfter, 1, '库存仍为 1 未扣成负数');
    assert.equal(cartQtyDb, 2, '数据库购物车仍为 2 件未清空');
    return `横幅「${bInfo.text.replace(/\s+/g, ' ')}」bg=${bInfo.bg} color=${bInfo.color}，3000ms 后仍在；订单数 ${orderCountBefore}→${orderCountAfter}、库存=1、车数量=2`;
  });

  await check('04', '4.4 减到 1 后重新提交成功扣库存至 0；下架商品在购物车禁用加减、整单拦截、删除恢复', () => {
    setViewport(buyerS, '1280');
    clickSafe(buyerS, `article[data-product-id="${ids.cableId}"] [data-testid="cart-minus"]`);
    waitFor(buyerS, '数据线数量减回 1 且遮罩消失', `document.querySelector('article[data-product-id="${ids.cableId}"] [data-testid="cart-qty"]')?.textContent.trim() === '1' && !document.querySelector('.load-cover')`);
    // 横幅按规则在数量修改成功后清除；若仍显示则可点 × 关闭
    const hasBanner = evalJs(buyerS, `Boolean(document.querySelector('[data-testid="cart-error-banner"]'))`);
    if (hasBanner) {
      clickSafe(buyerS, '[data-testid="cart-banner-close"]');
      waitFor(buyerS, '点击 × 后横幅关闭', `!document.querySelector('[data-testid="cart-error-banner"]')`);
    }
    clickAndWait(buyerS, '[data-testid="cart-submit"]', "location.pathname.startsWith('/orders/') && location.pathname !== '/orders' && Boolean(document.querySelector('[data-testid=\"order-status-badge\"]'))", '调整后提交订单成功');
    assert.equal(dbQuery(`return (await prisma.product.findUnique({ where: { id: ${ids.cableId} } })).stock;`), 0, '数据线库存 1→0');
    assert.equal(dbQuery(`const u = await prisma.user.findUnique({ where: { username: 'buyer' } }); return await prisma.cartItem.count({ where: { userId: u.id } });`), 0, '已结算商品从购物车移除');
    shot(buyerS, '04', 'adjust-to-one-order-success', '1280');

    // 下架拦截：把充电器加入购物车后由管理员下架
    open(buyerS, `/products/${ids.chargerId}`, "Boolean(document.querySelector('[data-testid=\"detail-add\"]'))");
    clickWithNewToast(H, buyerS, '[data-testid="detail-add"]', '已加入购物车', false);
    const chargerProd = dbQuery(`return await prisma.product.findUnique({ where: { id: ${ids.chargerId} } });`);
    const offRes = apiFetch(adminS, 'PATCH', `/api/admin/products/${ids.chargerId}`, H.productPayloadFromDb(chargerProd, { isActive: false }));
    assert.equal(offRes.status, 200);

    open(buyerS, '/cart', `Boolean(document.querySelector('article[data-product-id="${ids.chargerId}"] [data-testid="cart-item-inactive"]'))`);
    const rowState = evalJs(buyerS, `(() => {
      const row = document.querySelector('article[data-product-id="${ids.chargerId}"]');
      return {
        inactiveText: row.querySelector('[data-testid="cart-item-inactive"]')?.textContent,
        minusDis: row.querySelector('[data-testid="cart-minus"]').disabled,
        plusDis: row.querySelector('[data-testid="cart-plus"]').disabled,
        removeDis: row.querySelector('[data-testid="cart-remove"]').disabled,
      };
    })()`);
    assert.ok(rowState.inactiveText.includes('已下架') && rowState.minusDis && rowState.plusDis && !rowState.removeDis, JSON.stringify(rowState));
    const orderCountBefore = dbQuery('return await prisma.order.count();');
    clickSafe(buyerS, '[data-testid="cart-submit"]');
    waitFor(buyerS, '含下架商品提交弹含商品名红横幅', `(() => { const b = document.querySelector('[data-testid="cart-error-banner"]'); return Boolean(b && b.textContent.includes(${JSON.stringify(chargerProd.name)}) && b.textContent.includes('下架')); })()`);
    assert.equal(dbQuery('return await prisma.order.count();'), orderCountBefore, '下架整单拦截不生成订单');
    shot(buyerS, '04', 'cart-inactive-banner', '1280');
    setViewport(buyerS, '375');
    shot(buyerS, '04', 'cart-inactive-banner', '375');

    // 删除下架行恢复干净
    clickSafe(buyerS, `article[data-product-id="${ids.chargerId}"] [data-testid="cart-remove"]`);
    waitFor(buyerS, '删除下架行后购物车清空且无遮罩', `!document.querySelector('article[data-product-id="${ids.chargerId}"]') && document.querySelectorAll('[data-testid="cart-item"]').length === 0 && !document.querySelector('.load-cover')`);
    apiFetch(adminS, 'PATCH', `/api/admin/products/${ids.chargerId}`, H.productPayloadFromDb(chargerProd, { isActive: true }));
    return '数据线减至 1 下单成功库存 1→0、车清空；充电器下架后加减禁用/删除可用/提交被整单拦截并点名商品，删除行后恢复干净';
  });

  H.closeAllSessions();
}

async function module5(H) {
  const { ab, evalJs, waitFor, clickSafe, clickAndWait, open, setViewport, loginAs, ensureGuest, apiFetch, dbQuery, shot, check } = H;
  const adminS = 'ab-admin';
  const buyerS = 'ab-buyer';
  const guestS = 'ab-guest';

  const selectRows = (s, ids) => {
    for (const id of ids) {
      clickSafe(s, `tr[data-testid][data-order-id="${id}"] [data-testid="row-checkbox"], tr[data-testid][data-product-id="${id}"] [data-testid="row-checkbox"]`);
    }
  };
  const clickAndWaitTab = (s, testId, readyJs) => {
    clickAndWait(s, `[data-testid="${testId}"]`, readyJs, `点击筛选标签 ${testId}`);
  };
  const clickAndCloseModalOk = (s) => {
    clickSafe(s, '[data-testid="batch-modal-ok"]');
    waitFor(s, '点击知道了后弹窗关闭', `!document.querySelector('[data-testid="batch-result-modal"]')`);
  };
  const nextPair = () => {
    const row = H.dbQuery(`
      const paid = await prisma.order.findFirst({ where: { status: 'PAID' }, orderBy: { id: 'asc' } });
      const pending = await prisma.order.findFirst({ where: { status: 'PENDING_PAYMENT' }, orderBy: { id: 'asc' } });
      return { shippable: paid?.id, skipped: pending?.id };
    `);
    if (!row.shippable || !row.skipped) throw new Error('剩余可发货或非 PAID 测试订单不足');
    return row;
  };

  await H.resetBaseline();
  loginAs(adminS, 'admin');
  loginAs(buyerS, 'buyer');

  // 精确准备订单状态分布：2 待支付、6 已支付、2 已发货、1 已完成、1 已取消
  const seeded = H.seedExactOrders(['PENDING_PAYMENT', 'PENDING_PAYMENT', 'PAID', 'PAID', 'PAID', 'PAID', 'PAID', 'PAID', 'SHIPPED', 'SHIPPED', 'COMPLETED', 'CANCELLED']);
  const orderIds = seeded.map((x) => x.id);

  await check('05', '5.1 未勾选批量按钮禁用透明度 0.45；勾选 2 行亮起显示已选与清空；切订单筛选标签清空勾选', () => {
    setViewport(adminS, '1280');
    open(adminS, '/admin/orders', `document.querySelectorAll('tr[data-testid="admin-order-row"]').length === ${orderIds.length}`);
    const checkBtns = (s, ids) => evalJs(s, `(() => {
      const btns = Array.from(document.querySelectorAll('[data-testid="batch-action-bar"] .batch-action-btn'));
      return btns.map(b => ({ id: b.dataset.testid, disabled: b.disabled, opacity: getComputedStyle(b).opacity }));
    })()`);
    const initBtns = checkBtns(adminS);
    assert.ok(initBtns.length === 2 && initBtns.every((b) => b.disabled && b.opacity === '0.45'), JSON.stringify(initBtns));

    clickSafe(adminS, `tr[data-order-id="${orderIds[0]}"] [data-testid="row-checkbox"]`);
    clickSafe(adminS, `tr[data-order-id="${orderIds[2]}"] [data-testid="row-checkbox"]`);
    waitFor(adminS, '已选 2 笔且按钮可用', `document.querySelector('[data-testid="batch-selected-count"]')?.textContent.trim() === '已选 2 笔' && !document.querySelector('[data-testid="batch-ship-btn"]').disabled && Boolean(document.querySelector('[data-testid="batch-clear-btn"]'))`);
    shot(adminS, '05', 'orders-batch-selected', '1280');

    open(adminS, '/admin/products', `document.querySelectorAll('tr[data-testid="admin-product-row"]').length === 12`);
    const prodBtns = checkBtns(adminS);
    assert.ok(prodBtns.every((b) => b.disabled && b.opacity === '0.45'), '商品未选按钮禁用');
    clickSafe(adminS, 'tr[data-testid="admin-product-row"] [data-testid="row-checkbox"]');
    clickSafe(adminS, `tr[data-product-id="2"] [data-testid="row-checkbox"]`);
    waitFor(adminS, '商品已选 2 件', `document.querySelector('[data-testid="batch-selected-count"]')?.textContent.trim() === '已选 2 件'`);
    shot(adminS, '05', 'products-batch-selected', '1280');

    open(adminS, '/admin/orders', `document.querySelectorAll('tr[data-testid="admin-order-row"]').length === ${orderIds.length}`);
    clickSafe(adminS, `tr[data-order-id="${orderIds[0]}"] [data-testid="row-checkbox"]`);
    clickSafe(adminS, `tr[data-order-id="${orderIds[2]}"] [data-testid="row-checkbox"]`);
    waitFor(adminS, '勾选 2 行待切筛选', `document.querySelector('[data-testid="batch-selected-count"]')?.textContent.trim() === '已选 2 笔'`);
    clickAndWaitTab(adminS, 'order-filter-PAID', "location.search.includes('status=PAID')");
    waitFor(adminS, '切筛选标签后自动清空勾选', `document.querySelector('[data-testid="batch-selected-count"]')?.textContent.trim() === '已选 0 笔' && document.querySelector('[data-testid="batch-ship-btn"]').disabled && !document.querySelector('[data-testid="batch-clear-btn"]')`);
    return '订单/商品未选按钮 disabled 且 opacity=0.45；选 2 行显示「已选 2 笔/件」；切「已支付」筛选后勾选自动清空按钮重禁用';
  });

  await check('05', '5.2 订单批量发货：部分成功 Bottom Sheet 明细并清空勾选，且支持知道了 / Esc / 遮罩关闭', () => {
    clickAndWaitTab(adminS, 'order-filter-ALL', `document.querySelectorAll('tr[data-testid="admin-order-row"]').length === ${orderIds.length} && !location.search.includes('status=')`);
    setViewport(adminS, '1280');

    // 部分成功 1（1280 截图 + 知道了）
    const pair1 = nextPair();
    selectRows(adminS, [pair1.shippable, pair1.skipped]);
    waitFor(adminS, '混选 2 行已选', `document.querySelector('[data-testid="batch-selected-count"]').textContent.trim() === '已选 2 笔'`);
    clickSafe(adminS, '[data-testid="batch-ship-btn"]');
    waitFor(adminS, '部分成功明细弹窗出现', `document.querySelector('[data-testid="batch-modal-eyebrow"]')?.textContent.trim() === '部分成功明细'`);
    const m1 = evalJs(adminS, `({
      role: document.querySelector('[data-testid="batch-result-modal"]').getAttribute('role'),
      title: document.querySelector('[data-testid="batch-modal-title"]').textContent.trim(),
      items: Array.from(document.querySelectorAll('[data-testid="batch-modal-item"]')).map(li => ({ id: Number(li.dataset.itemId), text: li.innerText.replace(/\\s+/g, ' ') })),
      selCount: document.querySelector('[data-testid="batch-selected-count"]').textContent.trim(),
    })`);
    assert.equal(m1.role, 'dialog');
    assert.equal(m1.title, '成功 1 项，跳过 1 项');
    assert.equal(m1.items.length, 1);
    assert.equal(m1.items[0].id, pair1.skipped);
    assert.ok(m1.items[0].text.includes(`#${pair1.skipped}`) && m1.items[0].text.includes('当前状态为「待支付」，需要「已支付」才能执行发货'), `明细=${m1.items[0].text}`);
    assert.equal(m1.selCount, '已选 0 笔', '部分成功弹窗时勾选已清空');
    const db1 = dbQuery(`const a = await prisma.order.findUnique({ where: { id: ${pair1.shippable} } }); const b = await prisma.order.findUnique({ where: { id: ${pair1.skipped} } }); return { a: a.status, b: b.status };`);
    assert.deepEqual(db1, { a: 'SHIPPED', b: 'PENDING_PAYMENT' });
    shot(adminS, '05', 'orders-batch-partial-modal', '1280');
    clickAndCloseModalOk(adminS);

    // 部分成功 2（Esc 关闭）
    const pair2 = nextPair();
    selectRows(adminS, [pair2.shippable, pair2.skipped]);
    waitFor(adminS, '第二次混选 2 行', `document.querySelector('[data-testid="batch-selected-count"]').textContent.trim() === '已选 2 笔'`);
    clickSafe(adminS, '[data-testid="batch-ship-btn"]');
    waitFor(adminS, '第二次部分成功弹窗', `Boolean(document.querySelector('[data-testid="batch-result-modal"]'))`);
    ab(adminS, ['press', 'Escape']);
    waitFor(adminS, 'Esc 关闭弹窗且勾选已清', `!document.querySelector('[data-testid="batch-result-modal"]') && document.querySelector('[data-testid="batch-selected-count"]').textContent.trim() === '已选 0 笔'`);

    // 部分成功 3（375 截图 + 遮罩关闭）
    setViewport(adminS, '375');
    open(adminS, '/admin/orders', `document.querySelectorAll('tr[data-testid="admin-order-row"]').length === ${orderIds.length}`);
    const pair3 = nextPair();
    selectRows(adminS, [pair3.shippable, pair3.skipped]);
    waitFor(adminS, '375 混选 2 行', `document.querySelector('[data-testid="batch-selected-count"]').textContent.trim() === '已选 2 笔'`);
    clickSafe(adminS, '[data-testid="batch-ship-btn"]');
    waitFor(adminS, '375 部分成功弹窗', `Boolean(document.querySelector('[data-testid="batch-result-modal"]'))`);
    shot(adminS, '05', 'orders-batch-partial-modal', '375');
    evalJs(adminS, `document.querySelector('[data-testid="batch-modal-backdrop"]').click()`);
    waitFor(adminS, '点击遮罩关闭弹窗', `!document.querySelector('[data-testid="batch-result-modal"]')`);
    setViewport(adminS, '1280');
    return '三次部分成功均「成功 1 项，跳过 1 项」、列出 #跳过ID 与精确原因；PAID 已转 SHIPPED、PENDING 未动；知道了 / Esc / 遮罩均可关闭且清勾选';
  });

  await check('05', '5.3 订单批量发货：全部跳过弹「全部跳过明细」+ 保留勾选提示，关闭后勾选仍在且 DB 未变', () => {
    const pendingCount = dbQuery(`return await prisma.order.count({ where: { status: 'PENDING_PAYMENT' } });`);
    assert.ok(pendingCount >= 2, `待支付订单数=${pendingCount}`);
    open(adminS, '/admin/orders?status=PENDING_PAYMENT', `location.search.includes('status=PENDING_PAYMENT') && document.querySelectorAll('tr[data-testid="admin-order-row"]').length === ${pendingCount}`);
    clickSelectAllBar(H, adminS);
    waitFor(adminS, '全选待支付行已选 N 笔', `document.querySelector('[data-testid="batch-selected-count"]').textContent.trim() === '已选 ${pendingCount} 笔'`);
    clickSafe(adminS, '[data-testid="batch-ship-btn"]');
    waitFor(adminS, '全部跳过明细弹窗出现', `document.querySelector('[data-testid="batch-modal-eyebrow"]')?.textContent.trim() === '全部跳过明细'`);
    const keep = evalJs(adminS, `({
      title: document.querySelector('[data-testid="batch-modal-title"]').textContent.trim(),
      hint: document.querySelector('[data-testid="batch-modal-keep-hint"]')?.textContent.trim(),
    })`);
    assert.equal(keep.title, `成功 0 项，跳过 ${pendingCount} 项`);
    assert.ok(keep.hint.includes('保留') && keep.hint.includes('勾选'), `提示=${keep.hint}`);
    shot(adminS, '05', 'orders-batch-all-skipped', '1280');
    setViewport(adminS, '375');
    shot(adminS, '05', 'orders-batch-all-skipped', '375');
    setViewport(adminS, '1280');

    clickAndCloseModalOk(adminS);
    const afterClose = evalJs(adminS, `({
      checked: document.querySelectorAll('tr[data-testid="admin-order-row"] [data-testid="row-checkbox"]:checked').length,
      total: document.querySelectorAll('tr[data-testid="admin-order-row"]').length,
      countText: document.querySelector('[data-testid="batch-selected-count"]').textContent.trim(),
    })`);
    assert.equal(afterClose.checked, pendingCount, '关闭后勾选框仍全选');
    assert.equal(afterClose.countText, `已选 ${pendingCount} 笔`);
    const stillPending = dbQuery(`return await prisma.order.count({ where: { status: 'PENDING_PAYMENT', shippedAt: null } });`);
    assert.equal(stillPending, pendingCount, '订单仍为待支付且 shippedAt 为空');

    // 再次触发并用 Esc 关闭，仍保留勾选
    clickSafe(adminS, '[data-testid="batch-ship-btn"]');
    waitFor(adminS, '再次弹出全部跳过', `Boolean(document.querySelector('[data-testid="batch-result-modal"]'))`);
    ab(adminS, ['press', 'Escape']);
    waitFor(adminS, 'Esc 关闭后勾选仍保留', `!document.querySelector('[data-testid="batch-result-modal"]') && document.querySelectorAll('tr[data-testid="admin-order-row"] [data-testid="row-checkbox"]:checked').length === ${pendingCount}`);
    return `全选 ${pendingCount} 笔待支付批量发货 → 全部跳过（成功 0 项，跳过 ${pendingCount} 项）+「${keep.hint.slice(0, 24)}…」；知道了/Esc 关闭后 ${afterClose.checked} 行仍勾选，DB 全为 PENDING_PAYMENT`;
  });

  await check('05', '5.4 订单批量发货：全选已支付全部成功 → 仅绿 Toast 精确文案无弹窗、勾选清空、待发货角标归零', () => {
    open(adminS, '/admin/orders?status=PAID', `location.search.includes('status=PAID') && document.querySelectorAll('tr[data-testid="admin-order-row"]').length > 0 && document.querySelector('[data-testid="batch-selected-count"]').textContent.trim() === '已选 0 笔'`);
    const paidRows = evalJs(adminS, `document.querySelectorAll('tr[data-testid="admin-order-row"]').length`);
    assert.ok(paidRows >= 1, `已支付行数=${paidRows}`);
    clickSelectAllBar(H, adminS);
    waitFor(adminS, '全选已支付行', `document.querySelector('[data-testid="batch-selected-count"]').textContent.trim() === '已选 ${paidRows} 笔'`);
    clickWithNewToast(H, adminS, '[data-testid="batch-ship-btn"]', `批量发货成功：已处理 ${paidRows} 笔订单`, false);
    waitFor(adminS, '无弹窗、勾选清空、侧栏待发货角标为 0', `!document.querySelector('[data-testid="batch-result-modal"]') && document.querySelector('[data-testid="batch-selected-count"]').textContent.trim() === '已选 0 笔' && document.querySelector('[data-testid="sidebar-pending-badge"]')?.textContent.trim() === '0'`);
    const dbPaidLeft = dbQuery(`return await prisma.order.count({ where: { status: 'PAID' } });`);
    assert.equal(dbPaidLeft, 0);
    shot(adminS, '05', 'orders-batch-all-success-toast', '1280');
    setViewport(adminS, '375');
    shot(adminS, '05', 'orders-batch-all-success-toast', '375');
    setViewport(adminS, '1280');
    return `全选 ${paidRows} 笔 PAID 全成功：绿 Toast「批量发货成功：已处理 ${paidRows} 笔订单」，无 batch-result-modal，角标=0`;
  });

  await check('05', '5.5 订单批量标记完成：只处理 SHIPPED→COMPLETED，不碰 PENDING_PAYMENT；纯已发货全成功绿 Toast', () => {
    const shippedRow = dbQuery(`return await prisma.order.findFirst({ where: { status: 'SHIPPED' } });`);
    const pendingRow = dbQuery(`return await prisma.order.findFirst({ where: { status: 'PENDING_PAYMENT' } });`);
    assert.ok(shippedRow && pendingRow, '有 SHIPPED 与 PENDING_PAYMENT 可混选');
    open(adminS, '/admin/orders', `document.querySelectorAll('tr[data-testid="admin-order-row"]').length === ${orderIds.length}`);
    selectRows(adminS, [shippedRow.id, pendingRow.id]);
    waitFor(adminS, '混选 1 已发货 + 1 待支付', `document.querySelector('[data-testid="batch-selected-count"]').textContent.trim() === '已选 2 笔'`);
    clickSafe(adminS, '[data-testid="batch-complete-btn"]');
    waitFor(adminS, '批量完成部分成功弹窗', `document.querySelector('[data-testid="batch-modal-eyebrow"]')?.textContent.trim() === '部分成功明细'`);
    const m = evalJs(adminS, `({ title: document.querySelector('[data-testid="batch-modal-title"]').textContent.trim(), itemText: document.querySelector('[data-testid="batch-modal-item"]').innerText.replace(/\\s+/g, ' ') })`);
    assert.equal(m.title, '成功 1 项，跳过 1 项');
    assert.ok(m.itemText.includes('需要「已发货」才能执行标记完成'), `完成跳过原因=${m.itemText}`);
    const stAfter = dbQuery(`const a = await prisma.order.findUnique({ where: { id: ${shippedRow.id} } }); const b = await prisma.order.findUnique({ where: { id: ${pendingRow.id} } }); return { a: a.status, b: b.status, bCancel: b.cancelledAt };`);
    assert.equal(stAfter.a, 'COMPLETED');
    assert.equal(stAfter.b, 'PENDING_PAYMENT');
    assert.equal(stAfter.bCancel, null, '待支付未被取消');
    shot(adminS, '05', 'orders-batch-complete-partial', '1280');
    clickAndCloseModalOk(adminS);

    // 纯 SHIPPED 全选批量完成
    const remainShipped = dbQuery(`return await prisma.order.count({ where: { status: 'SHIPPED' } });`);
    assert.ok(remainShipped >= 1);
    open(adminS, '/admin/orders?status=SHIPPED', `location.search.includes('status=SHIPPED') && document.querySelectorAll('tr[data-testid="admin-order-row"]').length === ${remainShipped}`);
    clickSelectAllBar(H, adminS);
    clickWithNewToast(H, adminS, '[data-testid="batch-complete-btn"]', `批量标记完成成功：已处理 ${remainShipped} 笔订单`, false);
    waitFor(adminS, '无弹窗且角标不受影响', `!document.querySelector('[data-testid="batch-result-modal"]')`);
    assert.equal(dbQuery(`return await prisma.order.count({ where: { status: 'SHIPPED' } });`), 0);
    shot(adminS, '05', 'orders-batch-complete-toast', '1280');
    return `混选 SHIPPED+PENDING：成功 1 跳过 1，PENDING 未取消；纯 SHIPPED ${remainShipped} 笔全成功绿 Toast「批量标记完成成功：已处理 ${remainShipped} 笔订单」无弹窗`;
  });

  await check('05', '5.6 商品批量下架/上架：幂等绿 Toast 无弹窗、前台已下架徽章与详情禁用联动并恢复可买', () => {
    const prodIds = dbQuery(`const c = await prisma.product.findFirst({ where: { name: { contains: '数据线' } } }); const t = await prisma.product.findFirst({ where: { name: '极简帆布袋' } }); return { cableId: c.id, toteId: t.id };`);
    const selTwo = () => {
      selectRows(adminS, [prodIds.cableId, prodIds.toteId]);
      waitFor(adminS, '选中 2 件商品', `document.querySelector('[data-testid="batch-selected-count"]').textContent.trim() === '已选 2 件'`);
    };
    open(adminS, '/admin/products', `document.querySelectorAll('tr[data-testid="admin-product-row"]').length === 12`);
    selTwo();
    clickWithNewToast(H, adminS, '[data-testid="batch-off-shelf-btn"]', '批量下架成功：已处理 2 件商品', false);
    waitFor(adminS, '下架绿 Toast 后勾选清空无弹窗', `!document.querySelector('[data-testid="batch-result-modal"]') && document.querySelector('[data-testid="batch-selected-count"]').textContent.trim() === '已选 0 件'`);
    shot(adminS, '05', 'products-batch-off-shelf-toast', '1280');

    // 前台验证
    setViewport(buyerS, '1280');
    open(buyerS, '/', `Boolean(document.querySelector('article[data-product-id="${prodIds.cableId}"]'))`);
    assert.equal(evalJs(buyerS, `document.querySelector('article[data-product-id="${prodIds.cableId}"] [data-testid="card-badge"]').textContent.trim()`), '已下架');
    open(buyerS, `/products/${prodIds.cableId}`, `document.querySelector('[data-testid="detail-add"]')?.disabled === true && document.querySelector('[data-testid="detail-add"]').textContent.trim() === '已下架'`);
    shot(buyerS, '05', 'storefront-batch-off-shelf', '1280');

    // 第二次下架测幂等
    open(adminS, '/admin/products', `document.querySelectorAll('tr[data-testid="admin-product-row"]').length === 12`);
    selTwo();
    clickWithNewToast(H, adminS, '[data-testid="batch-off-shelf-btn"]', '批量下架成功：已处理 2 件商品', false);
    // 再选并批量上架恢复
    selTwo();
    clickWithNewToast(H, adminS, '[data-testid="batch-on-shelf-btn"]', '批量上架成功：已处理 2 件商品', false);
    shot(adminS, '05', 'products-batch-on-shelf-toast', '1280');

    open(buyerS, `/products/${prodIds.cableId}`, `!document.querySelector('[data-testid="detail-add"]')?.disabled && document.querySelector('[data-testid="detail-add"]')?.textContent.trim() === '加入购物车'`);
    return '数据线+帆布袋重复下架两次均「批量下架成功：已处理 2 件商品」（幂等计入成功）无弹窗；前台出现已下架且详情禁用；再上架恢复可买';
  });

  await check('05', '5.7 4 个批量接口参数边界 400 不写库、去重+不存在跳过明细、买家 403 与游客 401 不写库', () => {
    open(adminS, '/admin', "document.readyState !== 'loading' && Boolean(document.body.innerText.trim())");
    const beforeInvalid = H.dbSnapshot();
    for (const u of BATCH_URLS) {
      for (const bad of [{ ids: [] }, { ids: Array.from({ length: 201 }, (_, i) => i + 1) }, { ids: [0, -1, 1.5] }]) {
        const r = apiFetch(adminS, 'POST', u, bad);
        assert.equal(r.status, 400, `${u} 非法参数应 400，实际 ${r.status} ${JSON.stringify(r.json)}`);
      }
    }
    assert.deepEqual(H.dbSnapshot(), beforeInvalid, '400 参数拒绝不写库');

    // 去重与不存在的商品跳过
    const activeProd = dbQuery(`return await prisma.product.findFirst({ where: { isActive: true, name: { contains: '马克杯' } } });`);
    const dedupeRes = apiFetch(adminS, 'POST', '/api/admin/products/batch-off-shelf', { ids: [activeProd.id, activeProd.id, 999999] });
    assert.equal(dedupeRes.status, 200);
    assert.equal(dedupeRes.json.data.succeededCount, 1);
    assert.equal(dedupeRes.json.data.skippedCount, 1);
    assert.equal(dedupeRes.json.data.failed[0].reason, '商品不存在（可能已被删除）');
    apiFetch(adminS, 'POST', '/api/admin/products/batch-on-shelf', { ids: [activeProd.id] });

    const nonExistOrder = apiFetch(adminS, 'POST', '/api/admin/orders/batch-ship', { ids: [999999] });
    assert.equal(nonExistOrder.status, 200);
    assert.equal(nonExistOrder.json.data.succeededCount, 0);
    assert.equal(nonExistOrder.json.data.skippedCount, 1);
    assert.equal(nonExistOrder.json.data.failed[0].reason, '订单不存在（可能已被删除）');

    // 买家 403 与游客 401 不写库
    open(buyerS, '/', `Boolean(document.querySelector('[data-testid="product-card"]'))`);
    ensureGuest(guestS);
    const beforeAuth = H.dbSnapshot();
    for (const u of BATCH_URLS) {
      const r403 = apiFetch(buyerS, 'POST', u, { ids: [1] });
      assert.equal(r403.status, 403, `${u} 买家应 403`);
      const r401 = apiFetch(guestS, 'POST', u, { ids: [1] });
      assert.equal(r401.status, 401, `${u} 游客应 401`);
    }
    assert.deepEqual(H.dbSnapshot(), beforeAuth, '403/401 批量请求不写库');
    return '空数组/201 条/非正整数小数全部 HTTP 400 不改库；重复 ID 去重后 succeeded=1 skipped=1（商品/订单不存在原因精确）；买家 403、游客 401 不改库';
  });

  H.closeAllSessions();
}

export { module4, module5 };
