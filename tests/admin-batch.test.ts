import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dbFile = path.join(rootDir, 'prisma', `test-t07-${process.pid}-${Date.now()}.db`);
const dbUrl = 'file:' + dbFile.replace(/\\/g, '/');

// 必须在动态导入任何 Prisma / service 模块之前设置 DATABASE_URL
process.env.DATABASE_URL = dbUrl;

type AnyMod = Record<string, any>;
let prisma: AnyMod;
let AdminServiceError: any;
let batchMod: AnyMod;

let adminActor: { id: number; role: string };
let customerActor: { id: number; role: string };
let categoryId: number;
let prodA: { id: number };
let prodB: { id: number };

function makeOrderData(status: string, suffix: string | number) {
  const now = new Date(Date.now() - 60_000);
  return {
    userId: customerActor.id,
    status,
    totalCents: 19900,
    receiverName: `收货${suffix}`,
    receiverPhone: '13800138000',
    receiverAddress: '北京市海淀区测试路 88 号',
    paidAt: status === 'PENDING_PAYMENT' || status === 'CANCELLED' ? null : now,
    shippedAt: status === 'SHIPPED' || status === 'COMPLETED' ? new Date(now.getTime() - 10_000) : null,
    completedAt: status === 'COMPLETED' ? now : null,
    cancelledAt: status === 'CANCELLED' ? now : null,
    items: {
      create: [
        { productId: prodA.id, productName: '批量测试商品A', priceCents: 19900, quantity: 1 },
      ],
    },
  };
}

async function createOrderWithStatus(status: string) {
  return prisma.order.create({ data: makeOrderData(status, Math.random()) });
}

async function captureDbSnapshot() {
  const [orders, products] = await Promise.all([
    prisma.order.findMany({
      select: {
        id: true,
        status: true,
        shippedAt: true,
        completedAt: true,
        cancelledAt: true,
      },
      orderBy: { id: 'asc' },
    }),
    prisma.product.findMany({
      select: { id: true, isActive: true, priceCents: true, stock: true },
      orderBy: { id: 'asc' },
    }),
  ]);
  return JSON.stringify({ orders, products });
}

before(async () => {
  const prismaCli = path.join(rootDir, 'node_modules', 'prisma', 'build', 'index.js');
  execFileSync(
    process.execPath,
    [prismaCli, 'db', 'push', '--skip-generate', '--force-reset'],
    { cwd: rootDir, env: { ...process.env, DATABASE_URL: dbUrl }, stdio: 'pipe' },
  );

  const { PrismaClient } = await import('@prisma/client');
  prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });

  const adminUser = await prisma.user.create({
    data: { username: 't07_admin', passwordHash: 'salt:hash', role: 'ADMIN' },
  });
  const buyerUser = await prisma.user.create({
    data: { username: 't07_buyer', passwordHash: 'salt:hash', role: 'CUSTOMER' },
  });
  adminActor = { id: adminUser.id, role: 'ADMIN' };
  customerActor = { id: buyerUser.id, role: 'CUSTOMER' };

  const cat = await prisma.category.create({ data: { name: '批量测试分类' } });
  categoryId = cat.id;
  prodA = await prisma.product.create({
    data: { name: '批量测试商品A', description: '', priceCents: 19900, stock: 40, categoryId, isActive: true },
  });
  prodB = await prisma.product.create({
    data: { name: '批量测试下架商品B', description: '', priceCents: 3990, stock: 17, categoryId, isActive: false },
  });

  const errMod = await import('../lib/services/admin-error.ts');
  AdminServiceError = errMod.AdminServiceError;
  batchMod = await import('../lib/services/batch.ts');
});

after(async () => {
  if (prisma) await prisma.$disconnect();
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

test('ids 校验边界：空数组/201 个/非数组/0/负数/非整数/字符串全部抛 VALIDATION 且零写入；200 个允许；先去重再处理', async () => {
  const svcNames = [
    'batchShipOrders',
    'batchCompleteOrders',
    'batchOnShelfProducts',
    'batchOffShelfProducts',
  ] as const;
  const badInputs: unknown[] = [
    [],
    Array.from({ length: 201 }, (_, i) => i + 1),
    undefined,
    null,
    '1',
    123,
    {},
    [0],
    [-1],
    [1.5],
    ['1'],
    [NaN],
    [Infinity],
    [1e20],
    [Number.MAX_SAFE_INTEGER + 1],
    [prodA.id, -5],
    Array.from({ length: 201 }, (_, i) => 10000 + i),
  ];

  for (const fnName of svcNames) {
    for (const input of badInputs) {
      const beforeSnap = await captureDbSnapshot();
      await assert.rejects(
        batchMod[fnName](adminActor, input),
        (err: any) => {
          assert.ok(err instanceof AdminServiceError, `${fnName} 非法入参应抛 AdminServiceError`);
          assert.equal(err.code, 'VALIDATION');
          return true;
        },
        `${fnName} 应拒绝入参 ${JSON.stringify(input)?.slice(0, 60)}`,
      );
      const afterSnap = await captureDbSnapshot();
      assert.equal(afterSnap, beforeSnap, `${fnName} 非法入参不得产生任何数据库写入`);
    }
  }

  // 直接校验 validateBatchIds 明确拒绝超出安全整数范围的 ID（避免进入 Prisma 变 500）
  for (const unsafe of [[1e20], [Number.MAX_SAFE_INTEGER + 1]]) {
    assert.throws(
      () => batchMod.validateBatchIds(unsafe),
      (err: any) => err instanceof AdminServiceError && err.code === 'VALIDATION',
    );
  }

  // 闭区间上限 200 个原始 ID（全为不同 ID，含大量不存在 ID）允许执行
  const twoHundredIds = Array.from({ length: 200 }, (_, i) => 900000 + i);
  const boundaryResult = await batchMod.batchOnShelfProducts(adminActor, twoHundredIds);
  assert.equal(boundaryResult.succeededCount + boundaryResult.skippedCount, 200);
  assert.equal(boundaryResult.succeededCount, 0);
  assert.equal(boundaryResult.skippedCount, 200);

  // 201 个原始 ID 去重后即使 <= 200 也拒绝（按原始长度判上限）
  await assert.rejects(
    batchMod.batchOnShelfProducts(adminActor, [prodA.id, ...new Array(200).fill(888888)]),
    (err: any) => err instanceof AdminServiceError && err.code === 'VALIDATION',
  );

  // 去重：重复 ID 只处理一次，不重复计入成功或失败
  const pC = await prisma.product.create({
    data: { name: '去重测试商品C', description: '', priceCents: 1000, stock: 5, categoryId, isActive: true },
  });
  const dedupeRes = await batchMod.batchOffShelfProducts(
    adminActor,
    [pC.id, pC.id, 999991, 999991],
  );
  assert.equal(dedupeRes.succeededCount, 1);
  assert.equal(dedupeRes.skippedCount, 1);
  assert.equal(dedupeRes.failed.length, 1);
  assert.equal(dedupeRes.failed[0].id, 999991);
  assert.equal(dedupeRes.failed[0].reason, '商品不存在（可能已被删除）');
  assert.equal((await prisma.product.findUnique({ where: { id: pC.id } })).isActive, false);
});

test('订单批量发货/标记完成：混选状态只走合法边、保留原时间戳、不代取消不跨边、不存在 ID 原因准确', async () => {
  const oPending = await createOrderWithStatus('PENDING_PAYMENT');
  const oPaid1 = await createOrderWithStatus('PAID');
  const oPaid2 = await createOrderWithStatus('PAID');
  const oShipped = await createOrderWithStatus('SHIPPED');
  const oCompleted = await createOrderWithStatus('COMPLETED');
  const oCancelled = await createOrderWithStatus('CANCELLED');
  const missingId = 987654321;
  const originalShippedAtMs = new Date(
    (await prisma.order.findUnique({ where: { id: oShipped.id } })).shippedAt,
  ).getTime();

  const shipRes = await batchMod.batchShipOrders(adminActor, [
    oPending.id,
    oPaid1.id,
    oShipped.id,
    oPaid2.id,
    oCompleted.id,
    oCancelled.id,
    missingId,
  ]);

  assert.equal(shipRes.succeededCount, 2);
  assert.equal(shipRes.skippedCount, 5);
  assert.equal(shipRes.failed.length, 5);
  assert.equal(shipRes.succeededCount + shipRes.skippedCount, 7);

  const failedById = new Map(shipRes.failed.map((f: any) => [f.id, f.reason]));
  assert.equal(failedById.get(oPending.id), '当前状态为「待支付」，需要「已支付」才能执行发货');
  assert.equal(failedById.get(oShipped.id), '当前状态为「已发货」，需要「已支付」才能执行发货');
  assert.equal(failedById.get(oCompleted.id), '当前状态为「已完成」，需要「已支付」才能执行发货');
  assert.equal(failedById.get(oCancelled.id), '当前状态为「已取消」，需要「已支付」才能执行发货');
  assert.equal(failedById.get(missingId), '订单不存在（可能已被删除）');

  const rPaid1 = await prisma.order.findUnique({ where: { id: oPaid1.id } });
  const rPaid2 = await prisma.order.findUnique({ where: { id: oPaid2.id } });
  assert.equal(rPaid1.status, 'SHIPPED');
  assert.ok(rPaid1.shippedAt instanceof Date);
  assert.equal(rPaid2.status, 'SHIPPED');
  assert.ok(rPaid2.shippedAt instanceof Date);

  // 已发货订单保留原 shippedAt 不被覆盖；待支付不代取消；其余状态不变
  assert.equal(rPaid1.shippedAt.getTime(), rPaid2.shippedAt.getTime(), '同批发货写入统一时间戳');
  const afterShipped = await prisma.order.findUnique({ where: { id: oShipped.id } });
  assert.equal(afterShipped.status, 'SHIPPED');
  assert.equal(new Date(afterShipped.shippedAt).getTime(), originalShippedAtMs);

  const afterPending = await prisma.order.findUnique({ where: { id: oPending.id } });
  assert.equal(afterPending.status, 'PENDING_PAYMENT');
  assert.equal(afterPending.shippedAt, null);
  assert.equal(afterPending.cancelledAt, null, '批量发货绝不代取消待支付订单');
  assert.equal((await prisma.order.findUnique({ where: { id: oCompleted.id } })).status, 'COMPLETED');
  assert.equal((await prisma.order.findUnique({ where: { id: oCancelled.id } })).status, 'CANCELLED');

  // 批量标记完成：PAID 不得直接跳 COMPLETED，只有 SHIPPED 才能转 COMPLETED + completedAt
  const cPending = await createOrderWithStatus('PENDING_PAYMENT');
  const cPaid = await createOrderWithStatus('PAID');
  const cShipped1 = await createOrderWithStatus('SHIPPED');
  const cShipped2 = await createOrderWithStatus('SHIPPED');
  const cCancelled = await createOrderWithStatus('CANCELLED');
  const origCShippedAt = new Date(
    (await prisma.order.findUnique({ where: { id: cShipped1.id } })).shippedAt,
  ).getTime();

  const completeRes = await batchMod.batchCompleteOrders(adminActor, [
    cPending.id,
    cPaid.id,
    cShipped1.id,
    999888777,
    cShipped2.id,
    cCancelled.id,
  ]);
  assert.equal(completeRes.succeededCount, 2);
  assert.equal(completeRes.skippedCount, 4);
  assert.equal(completeRes.failed.length, 4);
  const compFailedById = new Map(completeRes.failed.map((f: any) => [f.id, f.reason]));
  assert.equal(compFailedById.get(cPaid.id), '当前状态为「已支付」，需要「已发货」才能执行标记完成');
  assert.ok(String(compFailedById.get(cPending.id)).includes('待支付'));
  assert.ok(String(compFailedById.get(cPending.id)).includes('已发货'));
  assert.equal(compFailedById.get(999888777), '订单不存在（可能已被删除）');

  for (const id of [cShipped1.id, cShipped2.id]) {
    const row = await prisma.order.findUnique({ where: { id } });
    assert.equal(row.status, 'COMPLETED');
    assert.ok(row.completedAt instanceof Date);
  }
  assert.equal(
    new Date((await prisma.order.findUnique({ where: { id: cShipped1.id } })).shippedAt).getTime(),
    origCShippedAt,
    '标记完成不得改写原发货时间',
  );
  const afterCPaid = await prisma.order.findUnique({ where: { id: cPaid.id } });
  assert.equal(afterCPaid.status, 'PAID', 'PAID 不得跨边跳到 COMPLETED');
  assert.equal(afterCPaid.completedAt, null);
  const afterCPending = await prisma.order.findUnique({ where: { id: cPending.id } });
  assert.equal(afterCPending.status, 'PENDING_PAYMENT');
  assert.equal(afterCPending.cancelledAt, null, '批量标记完成绝不代取消待支付订单');
});

test('商品批量上下架幂等：重复执行已是目标状态仍计入 succeededCount，不改价格与库存，仅不存在 ID 跳过', async () => {
  const p1 = await prisma.product.create({
    data: { name: '幂等商品1', description: '', priceCents: 12990, stock: 23, categoryId, isActive: true },
  });
  const p2 = await prisma.product.create({
    data: { name: '幂等商品2', description: '', priceCents: 8880, stock: 0, categoryId, isActive: false },
  });
  const missing = 777777;
  const beforePrices = new Map<number, number>([[p1.id, 12990], [p2.id, 8880]]);
  const beforeStocks = new Map<number, number>([[p1.id, 23], [p2.id, 0]]);

  async function assertFieldsUnchanged(ids: number[]) {
    for (const id of ids) {
      const row = await prisma.product.findUnique({ where: { id } });
      assert.equal(row.priceCents, beforePrices.get(id), `商品 ${id} 价格不得变化`);
      assert.equal(row.stock, beforeStocks.get(id), `商品 ${id} 库存不得变化`);
    }
  }

  // 第一次下架：p1 true->false，p2 已 false（幂等也算成功）-> 2 成功 1 跳过
  const off1 = await batchMod.batchOffShelfProducts(adminActor, [p1.id, p2.id, missing]);
  assert.equal(off1.succeededCount, 2);
  assert.equal(off1.skippedCount, 1);
  assert.equal(off1.failed.length, 1);
  assert.equal(off1.failed[0].id, missing);
  assert.equal(off1.failed[0].reason, '商品不存在（可能已被删除）');
  assert.equal('name' in off1.failed[0], false, '不存在的商品省略 name 字段');
  assert.equal((await prisma.product.findUnique({ where: { id: p1.id } })).isActive, false);
  assert.equal((await prisma.product.findUnique({ where: { id: p2.id } })).isActive, false);
  await assertFieldsUnchanged([p1.id, p2.id]);

  // 第二次重复下架：p1、p2 都已下架仍全部计入成功，0 跳过
  const off2 = await batchMod.batchOffShelfProducts(adminActor, [p1.id, p2.id]);
  assert.deepEqual(off2, { succeededCount: 2, skippedCount: 0, failed: [] });
  await assertFieldsUnchanged([p1.id, p2.id]);

  // 第一次上架：p1 false->true，p2 保持 false 但传 p1 与另一个已上架商品 -> 幂等验证
  const p3 = await prisma.product.create({
    data: { name: '幂等商品3', description: '', priceCents: 5500, stock: 12, categoryId, isActive: true },
  });
  beforePrices.set(p3.id, 5500);
  beforeStocks.set(p3.id, 12);
  const on1 = await batchMod.batchOnShelfProducts(adminActor, [p1.id, p3.id]);
  assert.deepEqual(on1, { succeededCount: 2, skippedCount: 0, failed: [] });
  const on2 = await batchMod.batchOnShelfProducts(adminActor, [p1.id, p3.id]);
  assert.deepEqual(on2, { succeededCount: 2, skippedCount: 0, failed: [] }, '重复上架已上架商品仍算成功');
  assert.equal((await prisma.product.findUnique({ where: { id: p1.id } })).isActive, true);
  assert.equal((await prisma.product.findUnique({ where: { id: p3.id } })).isActive, true);
  await assertFieldsUnchanged([p1.id, p3.id]);
});

test('并发批量发货：两个并发请求对同一批 PAID 订单只有一个真正改写 shippedAt，另一方全部跳过且不覆盖时间戳', async () => {
  const N = 5;
  const orders: Array<{ id: number }> = [];
  for (let i = 0; i < N; i++) {
    orders.push(await createOrderWithStatus('PAID'));
  }
  const ids = orders.map((o) => o.id);

  const settled = await Promise.allSettled([
    batchMod.batchShipOrders(adminActor, ids),
    batchMod.batchShipOrders(adminActor, ids),
  ]);

  assert.ok(settled.every((r) => r.status === 'fulfilled'), '两个并发批量发货均正常返回结果而非数据库 busy 异常');
  const results = settled.map((r: any) => r.value);
  const winLike = results.filter((r) => r.succeededCount === N && r.skippedCount === 0);
  const skipLike = results.filter((r) => r.succeededCount === 0 && r.skippedCount === N);
  assert.equal(winLike.length, 1, `应恰好一方成功 ${N} 笔，实际 ${JSON.stringify(results)}`);
  assert.equal(skipLike.length, 1, `应恰好另一方跳过 ${N} 笔，实际 ${JSON.stringify(results)}`);
  assert.equal(winLike[0].failed.length, 0);
  assert.equal(skipLike[0].failed.length, N);
  for (const f of skipLike[0].failed) {
    assert.ok(ids.includes(f.id));
    assert.equal(f.reason, '当前状态为「已发货」，需要「已支付」才能执行发货');
  }

  const finalOrders = await Promise.all(
    ids.map((id) => prisma.order.findUnique({ where: { id } })),
  );
  const shippedMsList = finalOrders.map((o: any) => {
    assert.equal(o.status, 'SHIPPED');
    assert.ok(o.shippedAt instanceof Date, '发货时间非空');
    return o.shippedAt.getTime();
  });
  // 赢家的单次 updateMany 写入同一 now 时间戳；输家全部跳过不重写，故全部时间戳完全一致
  assert.equal(new Set(shippedMsList).size, 1, '仅赢家一次写入时间戳，第二请求未覆盖 shippedAt');

  // 再次对已完成发货的同一批请求批量发货：全部跳过且时间戳仍不变
  const retry = await batchMod.batchShipOrders(adminActor, ids);
  assert.equal(retry.succeededCount, 0);
  assert.equal(retry.skippedCount, N);
  for (const id of ids) {
    const row = await prisma.order.findUnique({ where: { id } });
    assert.equal(row.shippedAt.getTime(), shippedMsList[0]);
  }
});

test('权限兜底：CUSTOMER / null / undefined 调用 4 个批量服务均抛 FORBIDDEN 且零写入', async () => {
  const p = await prisma.product.create({
    data: { name: '权限批量测试商品', description: '', priceCents: 9990, stock: 7, categoryId, isActive: true },
  });
  const o = await createOrderWithStatus('PAID');
  const beforeSnap = await captureDbSnapshot();

  for (const actor of [customerActor, null, undefined]) {
    for (const fn of [
      batchMod.batchShipOrders,
      batchMod.batchCompleteOrders,
      batchMod.batchOnShelfProducts,
      batchMod.batchOffShelfProducts,
    ]) {
      await assert.rejects(
        fn(actor, [o.id, p.id]),
        (err: any) => err?.code === 'FORBIDDEN',
      );
      await assert.rejects(
        fn(actor, []), // 即使参数非法也应先过权限断言
        (err: any) => err?.code === 'FORBIDDEN',
      );
    }
  }
  assert.equal(await captureDbSnapshot(), beforeSnap, '非管理员调用不得产生任何写入');
});
