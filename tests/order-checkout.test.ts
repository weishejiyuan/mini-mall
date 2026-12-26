import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';

// 接缝一：业务与事务服务层公开边界（lib/services）
// 连独立临时 SQLite 库，通过公开服务函数触发真实事务，断言 DB 业务不变量。

const dbFile = path.join(
  os.tmpdir(),
  `mini-mall-t03-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.db`,
);
const DATABASE_URL = `file:${dbFile.replace(/\\/g, '/')}`;
process.env.DATABASE_URL = DATABASE_URL;

const prismaCli = path.join(process.cwd(), 'node_modules', 'prisma', 'build', 'index.js');
const prisma = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });

let createOrderFromCart: typeof import('../lib/services/order.ts').createOrderFromCart;
let ServiceError: typeof import('../lib/services/errors.ts').ServiceError;

const receiver = {
  receiverName: '张三',
  receiverPhone: '13800138000',
  receiverAddress: '上海市浦东新区测试路 1 号',
};

let categoryId = 0;
let buyerSeq = 0;

async function createBuyerWithCart(rows: Array<{ productId: number; quantity: number }>) {
  buyerSeq += 1;
  const user = await prisma.user.create({
    data: { username: `buyer_${buyerSeq}`, passwordHash: 'salt:hash', role: 'CUSTOMER' },
  });
  for (const row of rows) {
    await prisma.cartItem.create({
      data: { userId: user.id, productId: row.productId, quantity: row.quantity },
    });
  }
  return user;
}

async function makeProduct(data: { name: string; priceCents: number; stock: number; isActive?: boolean }) {
  return prisma.product.create({
    data: {
      name: data.name,
      priceCents: data.priceCents,
      stock: data.stock,
      isActive: data.isActive ?? true,
      categoryId,
    },
  });
}

before(async () => {
  execFileSync(process.execPath, [prismaCli, 'db', 'push', '--skip-generate', '--force-reset'], {
    env: { ...process.env, DATABASE_URL },
    stdio: 'pipe',
  });
  ({ createOrderFromCart } = await import('../lib/services/order.ts'));
  ({ ServiceError } = await import('../lib/services/errors.ts'));
  const category = await prisma.category.create({ data: { name: '测试分类' } });
  categoryId = category.id;
});

beforeEach(async () => {
  await prisma.cartItem.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.product.deleteMany();
});

after(async () => {
  await prisma.$disconnect();
  const { prisma: servicePrisma } = await import('../lib/prisma.ts');
  await servicePrisma.$disconnect();
  for (const suffix of ['', '-journal', '-wal', '-shm']) {
    const target = dbFile + suffix;
    if (!fs.existsSync(target)) continue;
    for (let attempt = 1; attempt <= 6; attempt++) {
      try {
        fs.rmSync(target, { force: true });
        break;
      } catch {
        if (attempt < 6) await new Promise((resolve) => setTimeout(resolve, 300));
        else console.warn(`临时测试库清理未完成：${target}`);
      }
    }
  }
});

test('合法购物车结算：原子扣库存、生成 PENDING_PAYMENT 快照订单并清空本人购物车', async () => {
  const p1 = await makeProduct({ name: '测试耳机', priceCents: 19900, stock: 10 });
  const p2 = await makeProduct({ name: '测试杯子', priceCents: 3990, stock: 20 });
  const buyer = await createBuyerWithCart([
    { productId: p2.id, quantity: 2 },
    { productId: p1.id, quantity: 1 },
  ]);

  const result = await createOrderFromCart({ userId: buyer.id, ...receiver });

  assert.ok(Number.isInteger(result.orderId) && result.orderId > 0);
  const order = await prisma.order.findUnique({
    where: { id: result.orderId },
    include: { items: true },
  });
  assert.ok(order, '应生成新订单');
  assert.equal(order.status, 'PENDING_PAYMENT');
  assert.equal(order.userId, buyer.id);
  assert.equal(order.totalCents, 19900 * 1 + 3990 * 2);
  assert.equal(order.receiverName, receiver.receiverName);
  assert.equal(order.receiverPhone, receiver.receiverPhone);
  assert.equal(order.receiverAddress, receiver.receiverAddress);
  assert.equal(order.items.length, 2);
  const item1 = order.items.find((i) => i.productId === p1.id);
  const item2 = order.items.find((i) => i.productId === p2.id);
  assert.equal(item1?.productName, '测试耳机');
  assert.equal(item1?.priceCents, 19900);
  assert.equal(item1?.quantity, 1);
  assert.equal(item2?.productName, '测试杯子');
  assert.equal(item2?.priceCents, 3990);
  assert.equal(item2?.quantity, 2);

  assert.equal((await prisma.product.findUnique({ where: { id: p1.id } }))?.stock, 9);
  assert.equal((await prisma.product.findUnique({ where: { id: p2.id } }))?.stock, 18);
  assert.equal(await prisma.cartItem.count({ where: { userId: buyer.id } }), 0);
  assert.ok(ServiceError.prototype instanceof Error);
});

test('并发抢库存：3 个买家各买 2 件库存仅 3 件的商品并附带其他商品，总成交不超库存且失败者整单回滚', async () => {
  const contested = await makeProduct({ name: '秒杀商品', priceCents: 5000, stock: 3 });
  const filler = await makeProduct({ name: '普通陪跑商品', priceCents: 1200, stock: 100 });
  const buyers = await Promise.all([
    createBuyerWithCart([
      { productId: contested.id, quantity: 2 },
      { productId: filler.id, quantity: 1 },
    ]),
    createBuyerWithCart([
      { productId: filler.id, quantity: 1 },
      { productId: contested.id, quantity: 2 },
    ]),
    createBuyerWithCart([
      { productId: contested.id, quantity: 2 },
      { productId: filler.id, quantity: 1 },
    ]),
  ]);

  const settled = await Promise.allSettled(
    buyers.map((b) => createOrderFromCart({ userId: b.id, ...receiver })),
  );

  const fulfilled = settled.filter(
    (r): r is PromiseFulfilledResult<{ orderId: number }> => r.status === 'fulfilled',
  );
  const rejected = settled.filter((r) => r.status === 'rejected');
  const succeededCount = fulfilled.length;
  const succeededQuantity = succeededCount * 2;

  const finalContested = (await prisma.product.findUnique({ where: { id: contested.id } }))!;
  const finalFiller = (await prisma.product.findUnique({ where: { id: filler.id } }))!;

  assert.ok(succeededQuantity <= 3, `成交件数 ${succeededQuantity} 不得超过库存 3`);
  assert.ok(finalContested.stock >= 0, '库存绝不为负');
  assert.equal(3 - finalContested.stock, succeededQuantity, '扣减库存必须等于成功订单件数');
  assert.equal(finalFiller.stock, 100 - succeededCount, '陪跑商品库存只能被成功订单扣减（失败订单整单回滚）');

  const orders = await prisma.order.findMany({ include: { items: true } });
  assert.equal(orders.length, succeededCount, '生成的订单数必须等于成功事务数');
  const orderedContested = orders
    .flatMap((o) => o.items)
    .filter((i) => i.productId === contested.id)
    .reduce((sum, i) => sum + i.quantity, 0);
  assert.equal(orderedContested, succeededQuantity);

  for (let i = 0; i < settled.length; i += 1) {
    const cartRows = await prisma.cartItem.findMany({ where: { userId: buyers[i].id } });
    const outcome = settled[i];
    if (outcome.status === 'fulfilled') {
      assert.equal(cartRows.length, 0, '成功买家购物车应被清空');
    } else {
      assert.equal(cartRows.length, 2, '失败买家购物车两行都必须保留');
      assert.ok(outcome.reason instanceof ServiceError, '失败应以 ServiceError 抛出');
      assert.equal(outcome.reason.code, 'STOCK');
    }
  }

  console.log(
    `  [并发实测] 库存 3，3 买家并发各买 2 件：成功 ${succeededCount} 笔（成交 ${succeededQuantity} 件），失败 ${rejected.length} 笔，剩余库存 ${finalContested.stock}，陪跑商品剩余 ${finalFiller.stock}`,
  );
});

test('更大规模并发混合数量抢库存：8 个买家并发下单，总成交件数不超过初始库存且库存账实一致', async () => {
  const p = await makeProduct({ name: '混批抢购品', priceCents: 880, stock: 10 });
  const quantities = [3, 3, 2, 2, 4, 1, 3, 2];
  const buyers = await Promise.all(
    quantities.map((q) => createBuyerWithCart([{ productId: p.id, quantity: q }])),
  );

  const settled = await Promise.allSettled(
    buyers.map((b) => createOrderFromCart({ userId: b.id, ...receiver })),
  );
  let sold = 0;
  for (let i = 0; i < settled.length; i += 1) {
    if (settled[i].status === 'fulfilled') sold += quantities[i];
  }
  const finalStock = (await prisma.product.findUnique({ where: { id: p.id } }))!.stock;
  assert.ok(sold <= 10, `成交总件数 ${sold} 不得超过初始库存 10`);
  assert.ok(finalStock >= 0);
  assert.equal(10 - finalStock, sold, '库存减少量必须精确等于成交总件数');
  console.log(`  [并发实测] 库存 10，8 买家混合数量并发：成交总件数 ${sold}，剩余库存 ${finalStock}`);
});

test('含已下架商品整单回滚：报错含下架商品名，订单为 0、两商品库存不变、所有购物车行保留', async () => {
  const active = await makeProduct({ name: '在售键盘', priceCents: 29900, stock: 10 });
  const inactive = await makeProduct({ name: '绝版帆布袋测试', priceCents: 1990, stock: 10, isActive: false });
  const buyer = await createBuyerWithCart([
    { productId: active.id, quantity: 2 },
    { productId: inactive.id, quantity: 1 },
  ]);

  await assert.rejects(
    createOrderFromCart({ userId: buyer.id, ...receiver }),
    (err: unknown) => {
      assert.ok(err instanceof ServiceError);
      assert.equal(err.code, 'INACTIVE');
      assert.ok(err.message.includes('绝版帆布袋测试'), `错误消息应包含下架商品名：${err.message}`);
      return true;
    },
  );

  assert.equal(await prisma.order.count(), 0);
  assert.equal((await prisma.product.findUnique({ where: { id: active.id } }))?.stock, 10);
  assert.equal((await prisma.product.findUnique({ where: { id: inactive.id } }))?.stock, 10);
  assert.equal(await prisma.cartItem.count({ where: { userId: buyer.id } }), 2);
});

test('多条同时缺货：只报 id 最小首条商品名，两商品库存均不变、订单为 0、购物车保留', async () => {
  const pA = await makeProduct({ name: '甲缺货商品', priceCents: 1000, stock: 1 });
  const pB = await makeProduct({ name: '乙缺货商品', priceCents: 2000, stock: 2 });
  assert.ok(pA.id < pB.id);
  const buyer = await createBuyerWithCart([
    { productId: pB.id, quantity: 5 },
    { productId: pA.id, quantity: 3 },
  ]);

  await assert.rejects(
    createOrderFromCart({ userId: buyer.id, ...receiver }),
    (err: unknown) => {
      assert.ok(err instanceof ServiceError);
      assert.equal(err.code, 'STOCK');
      assert.equal(err.message, '商品「甲缺货商品」库存不足，当前仅剩 1 件');
      assert.ok(!err.message.includes('乙缺货商品'), '不应一次混入第二件缺货商品');
      return true;
    },
  );

  assert.equal((await prisma.product.findUnique({ where: { id: pA.id } }))?.stock, 1);
  assert.equal((await prisma.product.findUnique({ where: { id: pB.id } }))?.stock, 2);
  assert.equal(await prisma.order.count(), 0);
  assert.equal(await prisma.cartItem.count({ where: { userId: buyer.id } }), 2);
});

test('空购物车或非法 userId 拒绝下单且不生成订单', async () => {
  const user = await createBuyerWithCart([]);
  for (const userId of [user.id, 0, -3, 1.5]) {
    await assert.rejects(
      createOrderFromCart({ userId, ...receiver }),
      (err: unknown) => {
        assert.ok(err instanceof ServiceError);
        assert.ok(err.code === 'VALIDATION' || err.code === 'STOCK');
        return true;
      },
    );
  }
  assert.equal(await prisma.order.count(), 0);
});

test('收货信息校验边界：trim 后非空，姓名 1/30 通过 0/31 拒绝，电话 1/20 通过 0/21 拒绝，地址 1/120 通过 0/121 拒绝', async () => {
  const p = await makeProduct({ name: '边界测试商品', priceCents: 1234, stock: 100 });
  const validBase = { receiverName: '李四', receiverPhone: '13900000000', receiverAddress: '广州市天河区 1 号' };

  const invalidCases: Array<{ label: string; patch: Partial<typeof validBase> }> = [
    { label: '姓名纯空格', patch: { receiverName: '   ' } },
    { label: '姓名为空', patch: { receiverName: '' } },
    { label: '姓名 31 字', patch: { receiverName: '张'.repeat(31) } },
    { label: '电话纯空格', patch: { receiverPhone: '   ' } },
    { label: '电话 21 字', patch: { receiverPhone: '1'.repeat(21) } },
    { label: '地址纯空格', patch: { receiverAddress: '   ' } },
    { label: '地址 121 字', patch: { receiverAddress: '路'.repeat(121) } },
  ];

  for (const c of invalidCases) {
    const buyer = await createBuyerWithCart([{ productId: p.id, quantity: 1 }]);
    await assert.rejects(
      createOrderFromCart({ userId: buyer.id, ...validBase, ...c.patch }),
      (err: unknown) => {
        assert.ok(err instanceof ServiceError, `${c.label} 应抛 ServiceError`);
        assert.equal(err.code, 'VALIDATION');
        return true;
      },
    );
    assert.equal(await prisma.cartItem.count({ where: { userId: buyer.id } }), 1, `${c.label} 失败不得清车`);
  }
  assert.equal(await prisma.order.count(), 0, '所有非法用例均不得生成订单');
  assert.equal((await prisma.product.findUnique({ where: { id: p.id } }))?.stock, 100, '非法用例库存不误扣');

  const validCases: Array<Partial<typeof validBase>> = [
    { receiverName: '王', receiverPhone: '1', receiverAddress: '省' },
    { receiverName: '  张三  ', receiverPhone: ' 13800000000 ', receiverAddress: ' 北京市朝阳区建国路 1 号 ' },
    { receiverName: '张'.repeat(30), receiverPhone: '1'.repeat(20), receiverAddress: '路'.repeat(120) },
  ];

  let expectedOrderCount = 0;
  for (const patch of validCases) {
    const buyer = await createBuyerWithCart([{ productId: p.id, quantity: 2 }]);
    const beforeOrders = await prisma.order.count();
    const { orderId } = await createOrderFromCart({ userId: buyer.id, ...validBase, ...patch });
    expectedOrderCount += 1;
    assert.equal(await prisma.order.count(), beforeOrders + 1);
    const order = await prisma.order.findUnique({ where: { id: orderId } });
    assert.equal(order?.receiverName, (patch.receiverName ?? validBase.receiverName).trim(), '落库姓名应为 trim 后值');
    assert.equal(order?.receiverPhone, (patch.receiverPhone ?? validBase.receiverPhone).trim());
    assert.equal(order?.receiverAddress, (patch.receiverAddress ?? validBase.receiverAddress).trim());
    assert.equal(await prisma.cartItem.count({ where: { userId: buyer.id } }), 0, '成功后该买家购物车应清空');
  }
  assert.equal(expectedOrderCount, 3);
  assert.equal((await prisma.product.findUnique({ where: { id: p.id } }))?.stock, 100 - 3 * 2);
});

test('价格与名称快照：下单按当时商品价/名落快照，之后改价改名不影响订单快照', async () => {
  const p = await makeProduct({ name: '原始商品名', priceCents: 1990, stock: 20 });
  const buyer = await createBuyerWithCart([{ productId: p.id, quantity: 3 }]);

  // 加购后管理员改价改名 -> 下单按最新当前值快照
  await prisma.product.update({
    where: { id: p.id },
    data: { name: '结算时商品名', priceCents: 2550 },
  });
  const { orderId } = await createOrderFromCart({ userId: buyer.id, ...receiver });
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: { items: true } });
  assert.equal(order?.totalCents, 2550 * 3);
  assert.equal(order?.items[0].productName, '结算时商品名');
  assert.equal(order?.items[0].priceCents, 2550);

  // 下单后再次改价改名 -> 历史快照不变
  await prisma.product.update({
    where: { id: p.id },
    data: { name: '事后改名', priceCents: 9900 },
  });
  const after = await prisma.order.findUnique({ where: { id: orderId }, include: { items: true } });
  assert.equal(after?.totalCents, 7650);
  assert.equal(after?.items[0].productName, '结算时商品名');
  assert.equal(after?.items[0].priceCents, 2550);
});

test('购物车服务纯业务边界：非法 ID/数量文案、累加库存拦截、下架拦截与删除行', async () => {
  const cartMod = await import('../lib/services/cart.ts');
  const active = await makeProduct({ name: '加购测试商品', priceCents: 1990, stock: 3 });
  const inactive = await makeProduct({ name: '加购下架商品', priceCents: 990, stock: 5, isActive: false });
  const buyer = await createBuyerWithCart([]);
  const stranger = await createBuyerWithCart([]);

  await assert.rejects(
    cartMod.addToCart({ userId: buyer.id, productId: 0, quantity: 1 }),
    (err: unknown) =>
      err instanceof ServiceError && err.code === 'VALIDATION' && err.message === '商品 ID 不合法',
  );
  await assert.rejects(
    cartMod.addToCart({ userId: buyer.id, productId: active.id, quantity: 0 }),
    (err: unknown) =>
      err instanceof ServiceError &&
      err.code === 'VALIDATION' &&
      err.message === '加购数量须为不小于 1 的整数',
  );
  await assert.rejects(
    cartMod.updateCartQuantity({ userId: buyer.id, productId: active.id, quantity: 0 }),
    (err: unknown) =>
      err instanceof ServiceError && err.code === 'VALIDATION' && err.message === '数量至少为 1',
  );
  await assert.rejects(
    cartMod.removeCartItem({ userId: buyer.id, productId: -1 }),
    (err: unknown) =>
      err instanceof ServiceError && err.code === 'VALIDATION' && err.message === '商品 ID 不合法',
  );
  await assert.rejects(
    cartMod.addToCart({ userId: buyer.id, productId: inactive.id, quantity: 1 }),
    (err: unknown) => err instanceof ServiceError && err.code === 'INACTIVE',
  );

  await cartMod.addToCart({ userId: buyer.id, productId: active.id, quantity: 2 });
  await cartMod.addToCart({ userId: buyer.id, productId: active.id, quantity: 1 });
  assert.equal(
    (await prisma.cartItem.findUnique({ where: { userId_productId: { userId: buyer.id, productId: active.id } } }))?.quantity,
    3,
  );
  await assert.rejects(
    cartMod.addToCart({ userId: buyer.id, productId: active.id, quantity: 1 }),
    (err: unknown) => err instanceof ServiceError && err.code === 'STOCK' && err.message === '库存不足，当前仅剩 3 件',
  );
  await assert.rejects(
    cartMod.updateCartQuantity({ userId: buyer.id, productId: active.id, quantity: 4 }),
    (err: unknown) => err instanceof ServiceError && err.code === 'STOCK',
  );
  await assert.rejects(
    cartMod.updateCartQuantity({ userId: stranger.id, productId: active.id, quantity: 1 }),
    (err: unknown) => err instanceof ServiceError && err.code === 'CONFLICT' && err.message === '购物车中不存在该商品',
  );

  await cartMod.updateCartQuantity({ userId: buyer.id, productId: active.id, quantity: 2 });
  assert.equal(
    (await prisma.cartItem.findUnique({ where: { userId_productId: { userId: buyer.id, productId: active.id } } }))?.quantity,
    2,
  );
  await prisma.product.update({ where: { id: active.id }, data: { isActive: false } });
  await assert.rejects(
    cartMod.updateCartQuantity({ userId: buyer.id, productId: active.id, quantity: 1 }),
    (err: unknown) => err instanceof ServiceError && err.code === 'INACTIVE',
  );

  await cartMod.removeCartItem({ userId: buyer.id, productId: active.id });
  assert.equal(await prisma.cartItem.count({ where: { userId: buyer.id } }), 0);
});

test('跨用户隔离：结算只清本人本次结算商品购物车行，不动其他买家购物车', async () => {
  const p1 = await makeProduct({ name: '共享商品A', priceCents: 1000, stock: 50 });
  const p2 = await makeProduct({ name: '共享商品B', priceCents: 2000, stock: 50 });
  const buyerA = await createBuyerWithCart([
    { productId: p1.id, quantity: 1 },
    { productId: p2.id, quantity: 1 },
  ]);
  const buyerB = await createBuyerWithCart([
    { productId: p1.id, quantity: 2 },
    { productId: p2.id, quantity: 3 },
  ]);

  await createOrderFromCart({ userId: buyerA.id, ...receiver });

  assert.equal(await prisma.cartItem.count({ where: { userId: buyerA.id } }), 0);
  const bRows = await prisma.cartItem.findMany({ where: { userId: buyerB.id } });
  assert.equal(bRows.length, 2, '买家 B 购物车完全不受买家 A 结算影响');
  assert.equal(bRows.find((r) => r.productId === p1.id)?.quantity, 2);
  assert.equal(bRows.find((r) => r.productId === p2.id)?.quantity, 3);
});
