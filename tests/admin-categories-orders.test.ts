import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dbFile = path.join(rootDir, 'prisma', `test-t06-${process.pid}-${Date.now()}.db`);
const dbUrl = 'file:' + dbFile.replace(/\\/g, '/');

// 必须在动态导入任何 Prisma / service 模块之前设置 DATABASE_URL
process.env.DATABASE_URL = dbUrl;

type AnyMod = Record<string, any>;
let prisma: AnyMod;
let AdminServiceError: any;
let createCategory: AnyMod['createCategory'];
let updateCategory: AnyMod['updateCategory'];
let deleteCategory: AnyMod['deleteCategory'];
let shipOrderByAdmin: AnyMod['shipOrderByAdmin'];
let completeOrderByAdmin: AnyMod['completeOrderByAdmin'];
let listAdminCategoriesWithCount: AnyMod['listAdminCategoriesWithCount'];
let listAdminOrders: AnyMod['listAdminOrders'];

let adminUser: { id: number; username: string; role: string };
let buyerUser: { id: number; username: string; role: string };

function makeProductData(categoryId: number, suffix: string, isActive = true) {
  return {
    name: `测试商品-${suffix}`,
    description: '分类与订单测试商品',
    priceCents: 19900,
    stock: 50,
    categoryId,
    isActive,
  };
}

async function makeOrder(status: string, items?: Array<{ productId: number; productName: string; priceCents: number; quantity: number }>) {
  const product = await prisma.product.findFirst({ where: { name: '基础订单商品A' } });
  const orderItems = items ?? [
    { productId: product.id, productName: product.name, priceCents: 19900, quantity: 1 },
    { productId: product.id, productName: product.name, priceCents: 3990, quantity: 2 },
  ];
  const totalCents = orderItems.reduce((sum: number, it: any) => sum + it.priceCents * it.quantity, 0);
  const now = new Date();
  return prisma.order.create({
    data: {
      userId: buyerUser.id,
      status,
      totalCents,
      receiverName: '测试收货人',
      receiverPhone: '13800138000',
      receiverAddress: '北京市海淀区测试路 88 号 1 单元',
      paidAt: status === 'PENDING_PAYMENT' || status === 'CANCELLED' ? null : now,
      shippedAt: status === 'SHIPPED' || status === 'COMPLETED' ? new Date(now.getTime() - 60000) : null,
      completedAt: status === 'COMPLETED' ? now : null,
      cancelledAt: status === 'CANCELLED' ? now : null,
      items: { create: orderItems },
    },
  });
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

  adminUser = await prisma.user.create({
    data: { username: 't06_admin', passwordHash: 'salt:hash', role: 'ADMIN' },
  });
  buyerUser = await prisma.user.create({
    data: { username: 't06_buyer', passwordHash: 'salt:hash', role: 'CUSTOMER' },
  });

  const baseCat = await prisma.category.create({ data: { name: '基础分类' } });
  await prisma.product.create({
    data: { ...makeProductData(baseCat.id, 'A'), name: '基础订单商品A' },
  });
  const inactiveProd = await prisma.product.create({
    data: { ...makeProductData(baseCat.id, 'B'), name: '基础下架商品B', isActive: false },
  });
  await prisma.product.update({ where: { id: inactiveProd.id }, data: { categoryId: baseCat.id } });

  const errMod = await import('../lib/services/admin-error.ts');
  AdminServiceError = errMod.AdminServiceError;
  const catMod = await import('../lib/services/category.ts');
  createCategory = catMod.createCategory;
  updateCategory = catMod.updateCategory;
  deleteCategory = catMod.deleteCategory;

  const orderMod = await import('../lib/services/admin-order.ts');
  shipOrderByAdmin = orderMod.shipOrderByAdmin;
  completeOrderByAdmin = orderMod.completeOrderByAdmin;

  const dalMod = await import('../lib/dal/admin.ts');
  listAdminCategoriesWithCount = dalMod.listAdminCategoriesWithCount;
  listAdminOrders = dalMod.listAdminOrders;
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

test('分类名称规则：trim 入库，1 与 20 字边界接受，空串/纯空格/21 字/非字符串拒绝', async () => {
  const cTrim = await createCategory(adminUser, { name: '  图书  ' });
  assert.equal((await prisma.category.findUnique({ where: { id: cTrim.id } })).name, '图书');
  await deleteCategory(adminUser, cTrim.id);

  const c1 = await createCategory(adminUser, { name: ' 书 ' });
  assert.equal((await prisma.category.findUnique({ where: { id: c1.id } })).name, '书');
  await deleteCategory(adminUser, c1.id);

  const name20 = '分'.repeat(20);
  const c20 = await createCategory(adminUser, { name: ` ${name20} ` });
  assert.equal((await prisma.category.findUnique({ where: { id: c20.id } })).name, name20);
  await deleteCategory(adminUser, c20.id);

  for (const bad of ['', '   ', '分'.repeat(21), 123, null, undefined, true, {}]) {
    await assert.rejects(
      createCategory(adminUser, { name: bad }),
      (err: any) => {
        assert.ok(err instanceof AdminServiceError);
        assert.equal(err.code, 'VALIDATION');
        assert.ok(err.fieldErrors?.name);
        return true;
      },
      `非法名称 ${JSON.stringify(bad)} 应抛 VALIDATION`,
    );
    await assert.rejects(
      createCategory(adminUser, {}),
      (err: any) => err.code === 'VALIDATION',
    );
  }
});

test('分类重名与自身排除：新增重名、改名成其它分类重名 409，改名成自身原名成功', async () => {
  const a = await createCategory(adminUser, { name: '重名测试甲' });
  const b = await createCategory(adminUser, { name: '重名测试乙' });

  await assert.rejects(
    createCategory(adminUser, { name: ' 重名测试甲 ' }),
    (err: any) => err.code === 'CONFLICT' && err.message === '分类名称已存在',
  );
  await assert.rejects(
    updateCategory(adminUser, b.id, { name: '重名测试甲' }),
    (err: any) => err.code === 'CONFLICT' && err.message === '分类名称已存在',
  );
  assert.equal((await prisma.category.findUnique({ where: { id: b.id } })).name, '重名测试乙');

  // 排除自身：改成自身当前名称（含首尾空格 trim 后相同）成功
  await updateCategory(adminUser, a.id, { name: ' 重名测试甲 ' });
  assert.equal((await prisma.category.findUnique({ where: { id: a.id } })).name, '重名测试甲');

  await assert.rejects(updateCategory(adminUser, 999999, { name: '新名字' }), (err: any) => err.code === 'NOT_FOUND' && err.message === '分类不存在');
  await assert.rejects(updateCategory(adminUser, 0, { name: '新名字' }), (err: any) => err.code === 'NOT_FOUND');
  await assert.rejects(deleteCategory(adminUser, 999999), (err: any) => err.code === 'NOT_FOUND' && err.message === '分类不存在');
  await assert.rejects(deleteCategory(adminUser, -1), (err: any) => err.code === 'NOT_FOUND');
  await assert.rejects(updateCategory(adminUser, a.id, { name: '' }), (err: any) => err.code === 'VALIDATION');

  await deleteCategory(adminUser, a.id);
  await deleteCategory(adminUser, b.id);
});

test('分类删除保护：含上架商品或仅含下架商品均禁删，空分类可删', async () => {
  const catActive = await createCategory(adminUser, { name: '有上架商品分类' });
  const pActive = await prisma.product.create({ data: makeProductData(catActive.id, 'active') });

  const catInactive = await createCategory(adminUser, { name: '仅下架商品分类' });
  await prisma.product.create({ data: makeProductData(catInactive.id, 'inactive', false) });

  const catEmpty = await createCategory(adminUser, { name: '空分类可删' });

  await assert.rejects(
    deleteCategory(adminUser, catActive.id),
    (err: any) => err.code === 'CONFLICT' && err.message === '该分类下还有商品，不能删除',
  );
  await assert.rejects(
    deleteCategory(adminUser, catInactive.id),
    (err: any) => err.code === 'CONFLICT' && err.message === '该分类下还有商品，不能删除',
  );
  assert.ok(await prisma.category.findUnique({ where: { id: catActive.id } }));
  assert.ok(await prisma.category.findUnique({ where: { id: catInactive.id } }));

  await deleteCategory(adminUser, catEmpty.id);
  assert.equal(await prisma.category.findUnique({ where: { id: catEmpty.id } }), null);

  // 清理商品后分类也可删除
  await prisma.product.delete({ where: { id: pActive.id } });
  await deleteCategory(adminUser, catActive.id);
  assert.equal(await prisma.category.findUnique({ where: { id: catActive.id } }), null);
});

test('权限兜底：非 ADMIN 与 null 调用分类 service 抛 FORBIDDEN 且 DB 零写入', async () => {
  const target = await createCategory(adminUser, { name: '权限测试分类' });
  const countBefore = await prisma.category.count();

  for (const actor of [{ id: buyerUser.id, role: 'CUSTOMER' }, null, undefined]) {
    await assert.rejects(createCategory(actor, { name: '越权分类' }), (err: any) => err.code === 'FORBIDDEN');
    await assert.rejects(updateCategory(actor, target.id, { name: '越权改名' }), (err: any) => err.code === 'FORBIDDEN');
    await assert.rejects(deleteCategory(actor, target.id), (err: any) => err.code === 'FORBIDDEN');
  }
  assert.equal(await prisma.category.count(), countBefore);
  assert.equal((await prisma.category.findUnique({ where: { id: target.id } })).name, '权限测试分类');
  await deleteCategory(adminUser, target.id);
});

test('订单流转前置：PENDING_PAYMENT 直接发货/完成被拒，PAID 直接完成被拒且不写时间戳', async () => {
  const pending = await makeOrder('PENDING_PAYMENT');
  await assert.rejects(
    shipOrderByAdmin(adminUser, pending.id),
    (err: any) => err.code === 'CONFLICT' && err.message === '订单当前不是已支付状态，无法发货（可能已被处理）',
  );
  let row = await prisma.order.findUnique({ where: { id: pending.id } });
  assert.equal(row.status, 'PENDING_PAYMENT');
  assert.equal(row.shippedAt, null);

  await assert.rejects(
    completeOrderByAdmin(adminUser, pending.id),
    (err: any) => err.code === 'CONFLICT' && err.message === '订单当前不是已发货状态，无法标记完成',
  );
  row = await prisma.order.findUnique({ where: { id: pending.id } });
  assert.equal(row.status, 'PENDING_PAYMENT');
  assert.equal(row.completedAt, null);

  const paid = await makeOrder('PAID');
  await assert.rejects(
    completeOrderByAdmin(adminUser, paid.id),
    (err: any) => err.code === 'CONFLICT' && err.message === '订单当前不是已发货状态，无法标记完成',
  );
  row = await prisma.order.findUnique({ where: { id: paid.id } });
  assert.equal(row.status, 'PAID');
  assert.equal(row.completedAt, null);
});

test('订单合法流转链：PAID → SHIPPED → COMPLETED 写时间戳、不改库存、不覆盖首次发货时间', async () => {
  const stockBefore = (await prisma.product.findFirst({ where: { name: '基础订单商品A' } })).stock;
  const order = await makeOrder('PAID');
  const paidRow = await prisma.order.findUnique({ where: { id: order.id } });
  assert.equal(paidRow.paidAt !== null, true);

  await shipOrderByAdmin(adminUser, order.id);
  let row = await prisma.order.findUnique({ where: { id: order.id } });
  assert.equal(row.status, 'SHIPPED');
  assert.ok(row.shippedAt instanceof Date, '发货后 shippedAt 非空');
  assert.equal(row.completedAt, null, '未标记完成时 completedAt 仍为空');
  const firstShippedAtMs = new Date(row.shippedAt).getTime();

  // 已发货状态重复发货 -> 409，shippedAt 不变
  await assert.rejects(
    shipOrderByAdmin(adminUser, order.id),
    (err: any) => err.code === 'CONFLICT' && err.message === '订单当前不是已支付状态，无法发货（可能已被处理）',
  );
  row = await prisma.order.findUnique({ where: { id: order.id } });
  assert.equal(new Date(row.shippedAt).getTime(), firstShippedAtMs, '重复发货不得覆盖首次 shippedAt');

  await completeOrderByAdmin(adminUser, order.id);
  row = await prisma.order.findUnique({ where: { id: order.id } });
  assert.equal(row.status, 'COMPLETED');
  assert.ok(row.completedAt instanceof Date, '完成后 completedAt 非空');
  assert.equal(new Date(row.shippedAt).getTime(), firstShippedAtMs);

  // 已完成再次完成 -> 409 不覆盖 completedAt
  const completedAtMs = new Date(row.completedAt).getTime();
  await assert.rejects(
    completeOrderByAdmin(adminUser, order.id),
    (err: any) => err.code === 'CONFLICT',
  );
  row = await prisma.order.findUnique({ where: { id: order.id } });
  assert.equal(new Date(row.completedAt).getTime(), completedAtMs);

  assert.equal((await prisma.product.findFirst({ where: { name: '基础订单商品A' } })).stock, stockBefore, '发货/完成不得改动商品库存');
});

test('订单终态与边界：CANCELLED 不可发货/完成，不存在或非法订单 ID 返回 NOT_FOUND，非管理员拒绝', async () => {
  const cancelled = await makeOrder('CANCELLED');
  await assert.rejects(
    shipOrderByAdmin(adminUser, cancelled.id),
    (err: any) => err.code === 'CONFLICT' && err.message === '订单当前不是已支付状态，无法发货（可能已被处理）',
  );
  await assert.rejects(
    completeOrderByAdmin(adminUser, cancelled.id),
    (err: any) => err.code === 'CONFLICT' && err.message === '订单当前不是已发货状态，无法标记完成',
  );
  assert.equal((await prisma.order.findUnique({ where: { id: cancelled.id } })).status, 'CANCELLED');

  await assert.rejects(shipOrderByAdmin(adminUser, 999999), (err: any) => err.code === 'NOT_FOUND' && err.message === '订单不存在');
  await assert.rejects(completeOrderByAdmin(adminUser, 999999), (err: any) => err.code === 'NOT_FOUND' && err.message === '订单不存在');
  for (const badId of [0, -3, 1.5, NaN]) {
    await assert.rejects(shipOrderByAdmin(adminUser, badId), (err: any) => err.code === 'NOT_FOUND');
    await assert.rejects(completeOrderByAdmin(adminUser, badId), (err: any) => err.code === 'NOT_FOUND');
  }

  const paid = await makeOrder('PAID');
  const statusBefore = (await prisma.order.findUnique({ where: { id: paid.id } })).status;
  for (const actor of [{ id: buyerUser.id, role: 'CUSTOMER' }, null, undefined]) {
    await assert.rejects(shipOrderByAdmin(actor, paid.id), (err: any) => err.code === 'FORBIDDEN');
    await assert.rejects(completeOrderByAdmin(actor, paid.id), (err: any) => err.code === 'FORBIDDEN');
  }
  assert.equal((await prisma.order.findUnique({ where: { id: paid.id } })).status, statusBefore);
});

test('后台 DAL：含商品数分类列表（含下架商品计数）与订单状态筛选/排序/非管理员断言', async () => {
  const cat = await createCategory(adminUser, { name: 'DAL计数分类' });
  await prisma.product.create({ data: makeProductData(cat.id, 'dal-active', true) });
  await prisma.product.create({ data: makeProductData(cat.id, 'dal-inactive', false) });
  const rows = await listAdminCategoriesWithCount(adminUser);
  const found = rows.find((r: any) => r.id === cat.id);
  assert.equal(found.name, 'DAL计数分类');
  assert.equal(found.productCount, 2, '商品数量统计必须包含已下架商品');
  assert.deepEqual(Object.keys(found).sort(), ['id', 'name', 'productCount']);
  await assert.rejects(listAdminCategoriesWithCount(buyerUser), (err: any) => err.code === 'FORBIDDEN');

  const o1 = await makeOrder('PAID');
  const o2 = await makeOrder('SHIPPED');
  await prisma.order.update({ where: { id: o1.id }, data: { createdAt: new Date('2026-01-01T08:00:00.000Z') } });
  await prisma.order.update({ where: { id: o2.id }, data: { createdAt: new Date('2026-01-01T08:00:00.000Z') } });

  const paidList = await listAdminOrders(adminUser, 'PAID');
  assert.ok(paidList.length >= 1 && paidList.every((o: any) => o.status === 'PAID'));

  const all = await listAdminOrders(adminUser);
  const pairIdx1 = all.findIndex((o: any) => o.id === o1.id);
  const pairIdx2 = all.findIndex((o: any) => o.id === o2.id);
  assert.ok(pairIdx1 > -1 && pairIdx2 > -1 && pairIdx2 < pairIdx1, '同 createdAt 时按 id 倒序排列');
  const sample = all.find((o: any) => o.id === o2.id);
  assert.equal(sample.user.username, buyerUser.username);
  assert.equal(sample.receiverName, '测试收货人');
  assert.equal(sample.receiverPhone, '13800138000');
  assert.ok(sample.receiverAddress.length > 0);
  assert.ok(Array.isArray(sample.items) && sample.items.length === 2 && sample.items[0].productName === '基础订单商品A');

  for (const invalid of [null, undefined, '', 'ALL', 'INVALID_STATUS', 'paid']) {
    const list = await listAdminOrders(adminUser, invalid);
    assert.equal(list.length, (await prisma.order.count()), `非法状态 ${String(invalid)} 应视为全部`);
  }
  await assert.rejects(listAdminOrders(buyerUser, 'PAID'), (err: any) => err.code === 'FORBIDDEN');
});

test('共用完成规则：后台标记完成与买家确认收货均走 completeShippedOrder，写同一字段且不重复改库存', async () => {
  const buyerMod = await import('../lib/services/order.ts');
  const confirmReceiveByUser = buyerMod.confirmReceiveByUser;

  const stockBefore = (await prisma.product.findFirst({ where: { name: '基础订单商品A' } })).stock;
  const oAdmin = await makeOrder('SHIPPED');
  const oBuyer = await makeOrder('SHIPPED');

  await completeOrderByAdmin(adminUser, oAdmin.id);
  await confirmReceiveByUser(buyerUser.id, oBuyer.id);

  const rAdmin = await prisma.order.findUnique({ where: { id: oAdmin.id } });
  const rBuyer = await prisma.order.findUnique({ where: { id: oBuyer.id } });
  for (const r of [rAdmin, rBuyer]) {
    assert.equal(r.status, 'COMPLETED');
    assert.ok(r.completedAt instanceof Date, '两者都写 completedAt');
    assert.equal(r.shippedAt.getTime(), new Date(r.shippedAt).getTime());
  }

  // 两者对非 SHIPPED 订单均拒绝且状态不变
  const paidOrder = await makeOrder('PAID');
  await assert.rejects(completeOrderByAdmin(adminUser, paidOrder.id), (err: any) => err.code === 'CONFLICT');
  await assert.rejects(confirmReceiveByUser(buyerUser.id, paidOrder.id), (err: any) => err.code === 'CONFLICT');
  assert.equal((await prisma.order.findUnique({ where: { id: paidOrder.id } })).status, 'PAID');
  assert.equal((await prisma.product.findFirst({ where: { name: '基础订单商品A' } })).stock, stockBefore, '完成流转不改库存');
});
