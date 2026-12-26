import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';

// 接缝一：订单生命周期事务服务与私有订单 DAL 公开边界
// 连接独立临时 SQLite 库，通过公开函数触发真实事务并断言业务不变量。

const dbFile = path.join(
  os.tmpdir(),
  `mini-mall-t04-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.db`,
);
const DATABASE_URL = `file:${dbFile.replace(/\\/g, '/')}`;
process.env.DATABASE_URL = DATABASE_URL;

const prismaCli = path.join(process.cwd(), 'node_modules', 'prisma', 'build', 'index.js');
const prisma = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });

let createOrderFromCart: typeof import('../lib/services/order.ts').createOrderFromCart;
let cancelOrderByUser: typeof import('../lib/services/order.ts').cancelOrderByUser;
let payOrderByUser: typeof import('../lib/services/order.ts').payOrderByUser;
let confirmReceiveByUser: typeof import('../lib/services/order.ts').confirmReceiveByUser;
let getMyOrders: typeof import('../lib/dal/order.ts').getMyOrders;
let getOrderDetailForUser: typeof import('../lib/dal/order.ts').getOrderDetailForUser;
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
    data: { username: `t04buyer_${buyerSeq}`, passwordHash: 'salt:hash', role: 'CUSTOMER' },
  });
  for (const row of rows) {
    await prisma.cartItem.create({
      data: { userId: user.id, productId: row.productId, quantity: row.quantity },
    });
  }
  return user;
}

async function makeProduct(data: { name: string; priceCents: number; stock: number }) {
  return prisma.product.create({
    data: {
      name: data.name,
      priceCents: data.priceCents,
      stock: data.stock,
      isActive: true,
      categoryId,
    },
  });
}

async function placeOrder(
  rows: Array<{ productId: number; quantity: number }>,
  buyer?: { id: number },
) {
  const user = buyer ?? (await createBuyerWithCart(rows));
  if (buyer) {
    for (const row of rows) {
      await prisma.cartItem.create({
        data: { userId: user.id, productId: row.productId, quantity: row.quantity },
      });
    }
  }
  const { orderId } = await createOrderFromCart({ userId: user.id, ...receiver });
  return { user, orderId };
}

before(async () => {
  execFileSync(process.execPath, [prismaCli, 'db', 'push', '--skip-generate', '--force-reset'], {
    env: { ...process.env, DATABASE_URL },
    stdio: 'pipe',
  });
  const orderService = await import('../lib/services/order.ts');
  createOrderFromCart = orderService.createOrderFromCart;
  cancelOrderByUser = orderService.cancelOrderByUser;
  payOrderByUser = orderService.payOrderByUser;
  confirmReceiveByUser = orderService.confirmReceiveByUser;
  ({ getMyOrders, getOrderDetailForUser } = await import('../lib/dal/order.ts'));
  ({ ServiceError } = await import('../lib/services/errors.ts'));
  const category = await prisma.category.create({ data: { name: '生命周期测试分类' } });
  categoryId = category.id;
});

beforeEach(async () => {
  await prisma.cartItem.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.product.deleteMany();
});

after(async () => {
  const { prisma: servicePrisma } = await import('../lib/prisma.ts');
  await servicePrisma.$disconnect();
  await prisma.$disconnect();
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

test('并发重复取消同一待支付订单：3 路并发恰好 1 成功 2 拒绝，库存 20->18->20 只退回一次', async () => {
  const product = await makeProduct({ name: '并发取消商品', priceCents: 1500, stock: 20 });
  const { user, orderId } = await placeOrder([{ productId: product.id, quantity: 2 }]);
  assert.equal((await prisma.product.findUnique({ where: { id: product.id } }))?.stock, 18);

  const settled = await Promise.allSettled([
    cancelOrderByUser(user.id, orderId),
    cancelOrderByUser(user.id, orderId),
    cancelOrderByUser(user.id, orderId),
  ]);
  assert.equal(settled.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(settled.filter((r) => r.status === 'rejected').length, 2);
  for (const r of settled) {
    if (r.status === 'rejected') {
      assert.ok(r.reason instanceof ServiceError);
      assert.equal(r.reason.code, 'CONFLICT');
      assert.equal(r.reason.message, '订单状态已变化，无法取消');
    }
  }

  const order = await prisma.order.findUnique({ where: { id: orderId } });
  assert.equal(order?.status, 'CANCELLED');
  assert.ok(order?.cancelledAt instanceof Date);
  assert.equal((await prisma.product.findUnique({ where: { id: product.id } }))?.stock, 20);
});

test('模拟支付：仅本人待支付可转为 PAID 写 paidAt 且不重复扣库存，重复支付拒绝且时间不变', async () => {
  const product = await makeProduct({ name: '支付测试商品', priceCents: 2600, stock: 10 });
  const { user, orderId } = await placeOrder([{ productId: product.id, quantity: 3 }]);
  assert.equal((await prisma.product.findUnique({ where: { id: product.id } }))?.stock, 7);

  const stranger = await createBuyerWithCart([]);
  await assert.rejects(
    payOrderByUser(stranger.id, orderId),
    (err: unknown) => err instanceof ServiceError && err.code === 'CONFLICT',
  );
  assert.equal((await prisma.order.findUnique({ where: { id: orderId } }))?.status, 'PENDING_PAYMENT');

  await payOrderByUser(user.id, orderId);
  const paid = await prisma.order.findUnique({ where: { id: orderId } });
  assert.equal(paid?.status, 'PAID');
  assert.ok(paid?.paidAt instanceof Date);
  assert.equal(paid?.cancelledAt, null);
  assert.equal((await prisma.product.findUnique({ where: { id: product.id } }))?.stock, 7, '支付不得重复扣库存');

  await assert.rejects(
    payOrderByUser(user.id, orderId),
    (err: unknown) =>
      err instanceof ServiceError &&
      err.code === 'CONFLICT' &&
      err.message === '订单状态已变化或无法支付',
  );
  const afterSecondPay = await prisma.order.findUnique({ where: { id: orderId } });
  assert.equal(afterSecondPay?.paidAt?.toISOString(), paid?.paidAt?.toISOString());
  assert.equal((await prisma.product.findUnique({ where: { id: product.id } }))?.stock, 7);
});

test('非待支付订单（PAID/CANCELLED/SHIPPED）与他人订单取消均拒绝，状态、时间戳和库存不变', async () => {
  const product = await makeProduct({ name: '状态边界商品', priceCents: 1200, stock: 30 });
  const buyer = await createBuyerWithCart([]);
  const stranger = await createBuyerWithCart([]);

  const pendingOther = await placeOrder([{ productId: product.id, quantity: 2 }], buyer);
  await assert.rejects(cancelOrderByUser(stranger.id, pendingOther.orderId), (err: unknown) => {
    assert.ok(err instanceof ServiceError && err.code === 'CONFLICT');
    return true;
  });
  assert.equal((await prisma.order.findUnique({ where: { id: pendingOther.orderId } }))?.status, 'PENDING_PAYMENT');
  assert.equal((await prisma.product.findUnique({ where: { id: product.id } }))?.stock, 28);

  const paidOrder = await placeOrder([{ productId: product.id, quantity: 4 }], buyer);
  await payOrderByUser(buyer.id, paidOrder.orderId);
  const paidBefore = await prisma.order.findUnique({ where: { id: paidOrder.orderId } });
  const stockAfterPaidOrder = (await prisma.product.findUnique({ where: { id: product.id } }))!.stock;

  const cancelledOrder = await placeOrder([{ productId: product.id, quantity: 1 }], buyer);
  await cancelOrderByUser(buyer.id, cancelledOrder.orderId);
  const stockAfterFirstCancel = (await prisma.product.findUnique({ where: { id: product.id } }))!.stock;
  const cancelledBefore = await prisma.order.findUnique({ where: { id: cancelledOrder.orderId } });

  const shippedOrder = await placeOrder([{ productId: product.id, quantity: 3 }], buyer);
  await payOrderByUser(buyer.id, shippedOrder.orderId);
  const shippedAt = new Date();
  await prisma.order.update({
    where: { id: shippedOrder.orderId },
    data: { status: 'SHIPPED', shippedAt },
  });
  const stockAfterShippedOrder = (await prisma.product.findUnique({ where: { id: product.id } }))!.stock;

  for (const orderId of [paidOrder.orderId, cancelledOrder.orderId, shippedOrder.orderId]) {
    await assert.rejects(
      cancelOrderByUser(buyer.id, orderId),
      (err: unknown) => err instanceof ServiceError && err.code === 'CONFLICT',
    );
  }
  // 已取消订单重复取消，库存也不得二次退回
  await assert.rejects(cancelOrderByUser(buyer.id, cancelledOrder.orderId));

  assert.deepEqual(await prisma.order.findUnique({ where: { id: paidOrder.orderId } }), paidBefore);
  assert.deepEqual(await prisma.order.findUnique({ where: { id: cancelledOrder.orderId } }), cancelledBefore);
  assert.equal((await prisma.order.findUnique({ where: { id: shippedOrder.orderId } }))?.status, 'SHIPPED');
  assert.equal(stockAfterPaidOrder, 24);
  assert.equal(stockAfterFirstCancel, 24);
  assert.equal(stockAfterShippedOrder, 21);
  assert.equal((await prisma.product.findUnique({ where: { id: product.id } }))?.stock, 21);
});

test('确认收货严格只允许 SHIPPED -> COMPLETED，非 SHIPPED 与他人确认均拒绝且不改时间戳', async () => {
  const product = await makeProduct({ name: '确认收货商品', priceCents: 5000, stock: 40 });
  const buyer = await createBuyerWithCart([]);
  const stranger = await createBuyerWithCart([]);

  const pending = await placeOrder([{ productId: product.id, quantity: 1 }], buyer);
  await assert.rejects(confirmReceiveByUser(buyer.id, pending.orderId));
  assert.equal((await prisma.order.findUnique({ where: { id: pending.orderId } }))?.status, 'PENDING_PAYMENT');

  await payOrderByUser(buyer.id, pending.orderId);
  const paidSnapshot = await prisma.order.findUnique({ where: { id: pending.orderId } });
  await assert.rejects(confirmReceiveByUser(buyer.id, pending.orderId));
  assert.deepEqual(await prisma.order.findUnique({ where: { id: pending.orderId } }), paidSnapshot, 'PAID 不可跳级直接完成');

  const shippedAt = new Date(Date.now() - 60_000);
  await prisma.order.update({
    where: { id: pending.orderId },
    data: { status: 'SHIPPED', shippedAt },
  });
  await assert.rejects(confirmReceiveByUser(stranger.id, pending.orderId));
  assert.equal((await prisma.order.findUnique({ where: { id: pending.orderId } }))?.status, 'SHIPPED');

  await confirmReceiveByUser(buyer.id, pending.orderId);
  const completed = await prisma.order.findUnique({ where: { id: pending.orderId } });
  assert.equal(completed?.status, 'COMPLETED');
  assert.ok(completed?.completedAt instanceof Date);
  assert.equal(completed?.shippedAt?.toISOString(), shippedAt.toISOString());

  await assert.rejects(
    confirmReceiveByUser(buyer.id, pending.orderId),
    (err: unknown) =>
      err instanceof ServiceError &&
      err.code === 'CONFLICT' &&
      err.message === '订单状态已变化，无法确认收货',
  );
  const completedAgain = await prisma.order.findUnique({ where: { id: pending.orderId } });
  assert.equal(completedAgain?.completedAt?.toISOString(), completed?.completedAt?.toISOString());
});

test('非法用户或订单 ID 在支付、取消、确认收货均抛 VALIDATION，DAL 非法 ID 安全返回空', async () => {
  for (const [uid, oid] of [
    [0, 1],
    [-1, 1],
    [1.5, 1],
    [1, 0],
    [1, Number.NaN],
  ]) {
    for (const fn of [payOrderByUser, cancelOrderByUser, confirmReceiveByUser]) {
      await assert.rejects(
        fn(uid, oid),
        (err: unknown) => err instanceof ServiceError && err.code === 'VALIDATION',
      );
    }
    assert.deepEqual(await getMyOrders(uid), []);
    assert.deepEqual(await getOrderDetailForUser(uid, oid), { status: 'not_found' });
  }
});

test('私有 DAL 与快照隔离：改价/改名/下架后金额和快照名不变，他人返回 forbidden、不存在返回 not_found', async () => {
  const p1 = await makeProduct({ name: '原始快照耳机', priceCents: 19900, stock: 50 });
  const p2 = await makeProduct({ name: '原始快照杯子', priceCents: 3990, stock: 50 });
  const buyer = await createBuyerWithCart([]);
  const otherBuyer = await createBuyerWithCart([]);

  const first = await placeOrder(
    [
      { productId: p1.id, quantity: 1 },
      { productId: p2.id, quantity: 2 },
    ],
    buyer,
  );
  const second = await placeOrder([{ productId: p1.id, quantity: 2 }], buyer);
  await prisma.order.update({
    where: { id: first.orderId },
    data: { createdAt: new Date('2026-12-01T08:00:00.000Z') },
  });
  // 强制相同 createdAt，验证平局 id desc
  const sameTime = new Date('2026-12-02T08:00:00.000Z');
  await prisma.order.updateMany({ where: { id: { in: [first.orderId, second.orderId] } }, data: { createdAt: sameTime } });

  await prisma.product.update({
    where: { id: p1.id },
    data: { name: '事后改名商品', priceCents: 1, isActive: false },
  });

  const detail = await getOrderDetailForUser(buyer.id, first.orderId);
  assert.equal(detail.status, 'found');
  if (detail.status === 'found') {
    assert.equal(detail.order.totalCents, 19900 + 3990 * 2);
    const item1 = detail.order.items.find((i) => i.productId === p1.id)!;
    const item2 = detail.order.items.find((i) => i.productId === p2.id)!;
    assert.equal(item1.productName, '原始快照耳机');
    assert.equal(item1.priceCents, 19900);
    assert.equal(item2.productName, '原始快照杯子');
    assert.equal(item2.priceCents, 3990);
  }

  const mine = await getMyOrders(buyer.id);
  assert.deepEqual(mine.map((o) => o.id), [second.orderId, first.orderId], 'createdAt 相同时 id 大者在前');
  assert.equal(mine.length, 2);
  assert.ok(mine.every((o) => o.userId === buyer.id));
  assert.equal(mine[1].totalCents, 19900 + 3990 * 2);
  assert.equal(mine[1].items.find((i) => i.productId === p1.id)?.priceCents, 19900);

  const foreign = await getOrderDetailForUser(otherBuyer.id, first.orderId);
  assert.deepEqual(foreign, { status: 'forbidden' });
  assert.deepEqual(await getMyOrders(otherBuyer.id), []);
  assert.deepEqual(await getOrderDetailForUser(buyer.id, 999999), { status: 'not_found' });
});
