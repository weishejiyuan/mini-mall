import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dbFile = path.join(rootDir, 'prisma', `test-t05-${process.pid}-${Date.now()}.db`);
const dbUrl = 'file:' + dbFile.replace(/\\/g, '/');

// 必须在动态导入任何 Prisma / service 模块之前设置 DATABASE_URL
process.env.DATABASE_URL = dbUrl;

type AnyMod = Record<string, any>;
let prisma: AnyMod;
let PrismaClientCtor: any;
let parsePriceYuanToCents: AnyMod['parsePriceYuanToCents'];
let AdminServiceError: any;
let createProduct: AnyMod['createProduct'];
let updateProduct: AnyMod['updateProduct'];
let deleteProduct: AnyMod['deleteProduct'];
let listAdminProducts: AnyMod['listAdminProducts'];
let getAdminProductById: AnyMod['getAdminProductById'];
let getAdminOverviewCounts: AnyMod['getAdminOverviewCounts'];

let catDigital: { id: number };
let catLife: { id: number };
let adminUser: { id: number; username: string; role: string };
let buyer1: { id: number; username: string; role: string };
let buyer2: { id: number; username: string; role: string };
let prodA: { id: number; name: string };
let prodC: { id: number; name: string };
let prodInactive: { id: number; name: string };
let seededOrderId: number;

const validInput = () => ({
  name: '测试商品',
  description: '描述文本',
  priceYuan: '19.90',
  stock: 10,
  categoryId: 0, // 在 before 中替换为真实分类 ID
  imageUrl: '',
});

before(async () => {
  const prismaCli = path.join(rootDir, 'node_modules', 'prisma', 'build', 'index.js');
  execFileSync(
    process.execPath,
    [prismaCli, 'db', 'push', '--skip-generate', '--force-reset'],
    { cwd: rootDir, env: { ...process.env, DATABASE_URL: dbUrl }, stdio: 'pipe' },
  );

  const { PrismaClient } = await import('@prisma/client');
  PrismaClientCtor = PrismaClient;
  prisma = new PrismaClientCtor({ datasources: { db: { url: dbUrl } } });

  catDigital = await prisma.category.create({ data: { name: '数码配件' } });
  catLife = await prisma.category.create({ data: { name: '生活日用' } });

  adminUser = await prisma.user.create({
    data: { username: 't05_admin', passwordHash: 'salt:hash', role: 'ADMIN' },
  });
  buyer1 = await prisma.user.create({
    data: { username: 't05_buyer1', passwordHash: 'salt:hash', role: 'CUSTOMER' },
  });
  buyer2 = await prisma.user.create({
    data: { username: 't05_buyer2', passwordHash: 'salt:hash', role: 'CUSTOMER' },
  });

  prodA = await prisma.product.create({
    data: {
      name: '无线蓝牙耳机',
      description: '测试耳机',
      priceCents: 19900,
      stock: 50,
      categoryId: catDigital.id,
      imageUrl: '/images/wireless-earbuds.svg',
      isActive: true,
    },
  });
  const prodMug = await prisma.product.create({
    data: {
      name: '北欧陶瓷马克杯',
      priceCents: 3990,
      stock: 38,
      categoryId: catLife.id,
      isActive: true,
    },
  });
  prodInactive = await prisma.product.create({
    data: {
      name: '极简帆布袋',
      priceCents: 1990,
      stock: 10,
      categoryId: catLife.id,
      isActive: false,
    },
  });

  const order = await prisma.order.create({
    data: {
      userId: buyer1.id,
      status: 'PAID',
      totalCents: 27880,
      receiverName: '测试买家',
      receiverPhone: '13800138000',
      receiverAddress: '北京市海淀区测试路 88 号',
      paidAt: new Date(),
      items: {
        create: [
          { productId: prodA.id, productName: prodA.name, priceCents: 19900, quantity: 1 },
          { productId: prodMug.id, productName: '北欧陶瓷马克杯', priceCents: 3990, quantity: 2 },
        ],
      },
    },
  });
  seededOrderId = order.id;

  const pricingMod = await import('../lib/services/pricing.ts');
  parsePriceYuanToCents = pricingMod.parsePriceYuanToCents;
  const errMod = await import('../lib/services/admin-error.ts');
  AdminServiceError = errMod.AdminServiceError;
  const svcMod = await import('../lib/services/product.ts');
  createProduct = svcMod.createProduct;
  updateProduct = svcMod.updateProduct;
  deleteProduct = svcMod.deleteProduct;

  const dalMod = await import('../lib/dal/admin.ts');
  listAdminProducts = dalMod.listAdminProducts;
  getAdminProductById = dalMod.getAdminProductById;
  getAdminOverviewCounts = dalMod.getAdminOverviewCounts;

  prodC = await prisma.product.create({
    data: {
      name: '购物车级联测试商品',
      priceCents: 1990,
      stock: 10,
      categoryId: catDigital.id,
      isActive: true,
    },
  });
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

test('价格元转分：合法字符串精确转分，允许 0 元与 1000000 元闭区间端点', () => {
  assert.equal(parsePriceYuanToCents('19.90'), 1990);
  assert.equal(parsePriceYuanToCents('19.9'), 1990);
  assert.equal(parsePriceYuanToCents('0'), 0);
  assert.equal(parsePriceYuanToCents('0.00'), 0);
  assert.equal(parsePriceYuanToCents('0.5'), 50);
  assert.equal(parsePriceYuanToCents('0.05'), 5);
  assert.equal(parsePriceYuanToCents('1000000'), 100000000);
  assert.equal(parsePriceYuanToCents('1000000.00'), 100000000);
  assert.equal(parsePriceYuanToCents(' 19.90 '), 1990);
});

test('价格元转分：非字符串、非法格式与超范围全部抛 VALIDATION', () => {
  const badInputs: unknown[] = [
    '19.999', '-1', '-0.01', '1000000.01', '', '   ', 'abc', '1,000',
    '.5', '1.', '1e2', '+10', '1000001', null, undefined, true, false, 19.9, NaN, 0,
  ];
  for (const bad of badInputs) {
    assert.throws(
      () => parsePriceYuanToCents(bad),
      (err: unknown) => {
        assert.ok(err instanceof AdminServiceError, `应抛 AdminServiceError，实际 ${String(err)}`);
        assert.equal((err as Error & { code: string }).code, 'VALIDATION');
        return true;
      },
      `输入 ${JSON.stringify(bad)} 应被拒绝`,
    );
  }
});

test('字段边界：名称 trim 1–50、描述 ≤1000、库存闭区间整数、价格 0 元入库', async () => {
  const catId = catDigital.id;
  // 名称 0 字 / 51 字拒绝
  for (const badName of ['', '   ', 'n'.repeat(51)]) {
    await assert.rejects(
      createProduct(adminUser, { ...validInput(), categoryId: catId, name: badName }),
      (err: any) => err.code === 'VALIDATION' && Boolean(err.fieldErrors?.name),
    );
  }
  // 名称 trim 后存库，1 字与 50 字接受
  const p1 = await createProduct(adminUser, {
    ...validInput(), categoryId: catId, name: '  一  ', description: undefined, priceYuan: '0', stock: 0,
  });
  const row1 = await prisma.product.findUnique({ where: { id: p1.id } });
  assert.equal(row1.name, '一');
  assert.equal(row1.description, '');
  assert.equal(row1.priceCents, 0);
  assert.equal(row1.stock, 0);
  assert.equal(row1.isActive, true);
  assert.equal(row1.imageUrl, null);

  const p50 = await createProduct(adminUser, { ...validInput(), categoryId: catId, name: 'n'.repeat(50) });
  assert.ok(p50.id > 0);
  await deleteProduct(adminUser, p50.id);
  await deleteProduct(adminUser, row1.id);

  // 描述 1000 通过 / 1001 拒绝
  const pDesc = await createProduct(adminUser, {
    ...validInput(), categoryId: catId, description: 'd'.repeat(1000),
  });
  assert.equal((await prisma.product.findUnique({ where: { id: pDesc.id } })).description.length, 1000);
  await deleteProduct(adminUser, pDesc.id);
  await assert.rejects(
    createProduct(adminUser, { ...validInput(), categoryId: catId, description: 'd'.repeat(1001) }),
    (err: any) => err.code === 'VALIDATION' && Boolean(err.fieldErrors?.description),
  );

  // 库存 0 与 1,000,000 通过；-1、1,000,001、1.5、字符串拒绝
  const pStockMax = await createProduct(adminUser, { ...validInput(), categoryId: catId, stock: 1_000_000 });
  await deleteProduct(adminUser, pStockMax.id);
  for (const badStock of [-1, 1_000_001, 1.5, '10', NaN, null]) {
    await assert.rejects(
      createProduct(adminUser, { ...validInput(), categoryId: catId, stock: badStock }),
      (err: any) => err.code === 'VALIDATION' && Boolean(err.fieldErrors?.stock),
    );
  }
});

test('图片 URL 与分类校验：空存 null，拦截伪协议，限制前缀，分类必须存在', async () => {
  const catId = catDigital.id;
  for (const badUrl of ['javascript:alert(1)', '  javascript:alert(1) ', 'data:text/html,<h1>x</h1>', 'ftp://x/a.png', 'not-a-url']) {
    await assert.rejects(
      createProduct(adminUser, { ...validInput(), categoryId: catId, imageUrl: badUrl }),
      (err: any) => err.code === 'VALIDATION' && Boolean(err.fieldErrors?.imageUrl),
    );
  }
  for (const okUrl of ['/images/a.svg', 'https://cdn.example.com/a.png', 'http://example.com/a.png']) {
    const r = await createProduct(adminUser, { ...validInput(), categoryId: catId, imageUrl: okUrl });
    assert.equal((await prisma.product.findUnique({ where: { id: r.id } })).imageUrl, okUrl);
    await deleteProduct(adminUser, r.id);
  }
  for (const emptyUrl of ['', '   ', null, undefined]) {
    const r = await createProduct(adminUser, { ...validInput(), categoryId: catId, imageUrl: emptyUrl });
    assert.equal((await prisma.product.findUnique({ where: { id: r.id } })).imageUrl, null);
    await deleteProduct(adminUser, r.id);
  }

  for (const badCat of [999999, 0, -1, 1.5, 'abc']) {
    await assert.rejects(
      createProduct(adminUser, { ...validInput(), categoryId: badCat }),
      (err: any) => err.code === 'VALIDATION' && Boolean(err.fieldErrors?.categoryId),
    );
  }
  await assert.rejects(
    createProduct(adminUser, { ...validInput(), categoryId: catId, isActive: 'false' }),
    (err: any) => err.code === 'VALIDATION' && Boolean(err.fieldErrors?.isActive),
  );
});

test('权限兜底：非 ADMIN 直接调用商品 service 与后台 DAL 抛 FORBIDDEN 且 DB 不变', async () => {
  const countBefore = await prisma.product.count();
  const customerActor = { id: buyer1.id, username: buyer1.username, role: 'CUSTOMER' };

  for (const actor of [customerActor, null, undefined]) {
    await assert.rejects(
      createProduct(actor, { ...validInput(), categoryId: catDigital.id }),
      (err: any) => err.code === 'FORBIDDEN',
    );
    await assert.rejects(
      updateProduct(actor, prodA.id, { ...validInput(), categoryId: catDigital.id }),
      (err: any) => err.code === 'FORBIDDEN',
    );
    await assert.rejects(
      deleteProduct(actor, prodC.id),
      (err: any) => err.code === 'FORBIDDEN',
    );
    await assert.rejects(listAdminProducts(actor), (err: any) => err.code === 'FORBIDDEN');
    await assert.rejects(getAdminProductById(actor, prodA.id), (err: any) => err.code === 'FORBIDDEN');
    await assert.rejects(getAdminOverviewCounts(actor), (err: any) => err.code === 'FORBIDDEN');
  }
  assert.equal(await prisma.product.count(), countBefore);
  assert.equal((await prisma.product.findUnique({ where: { id: prodA.id } })).priceCents, 19900);
});

test('商品 service CRUD 校验（id 非法/不存在）、PATCH 省略 isActive 保留原状态', async () => {
  await assert.rejects(
    updateProduct(adminUser, 999999, { ...validInput(), categoryId: catDigital.id }),
    (err: any) => err.code === 'NOT_FOUND' && err.message === '商品不存在',
  );
  for (const badId of [0, -1, 1.5]) {
    await assert.rejects(deleteProduct(adminUser, badId), (err: any) => err.code === 'NOT_FOUND');
  }
  await assert.rejects(deleteProduct(adminUser, 999999), (err: any) => err.code === 'NOT_FOUND');

  // 下架 prodC 后省略 isActive 更新，应保持下架；显式 isActive:true 恢复
  await updateProduct(adminUser, prodC.id, { ...validInput(), categoryId: catDigital.id, name: prodC.name, isActive: false });
  await updateProduct(adminUser, prodC.id, { ...validInput(), categoryId: catDigital.id, name: prodC.name });
  assert.equal((await prisma.product.findUnique({ where: { id: prodC.id } })).isActive, false);
  await updateProduct(adminUser, prodC.id, { ...validInput(), categoryId: catDigital.id, name: prodC.name, isActive: true });
  assert.equal((await prisma.product.findUnique({ where: { id: prodC.id } })).isActive, true);
});

test('改价/改名不影响历史 OrderItem 快照与订单总额', async () => {
  const newName = '改名后的无线耳机 Pro';
  await updateProduct(adminUser, prodA.id, {
    ...validInput(),
    categoryId: catDigital.id,
    name: newName,
    priceYuan: '299.00',
    stock: 5,
    isActive: false,
  });
  const updated = await prisma.product.findUnique({ where: { id: prodA.id } });
  assert.equal(updated.name, newName);
  assert.equal(updated.priceCents, 29900);
  assert.equal(updated.isActive, false);

  const item = await prisma.orderItem.findFirst({ where: { orderId: seededOrderId, productId: prodA.id } });
  assert.equal(item.productName, '无线蓝牙耳机');
  assert.equal(item.priceCents, 19900);
  const order = await prisma.order.findUnique({ where: { id: seededOrderId } });
  assert.equal(order.totalCents, 27880);

  // 恢复原价与上架，便于后续用例与概览统计
  await updateProduct(adminUser, prodA.id, {
    ...validInput(), categoryId: catDigital.id, name: '无线蓝牙耳机', priceYuan: '199.00', stock: 49, isActive: true,
  });
});

test('禁删保护与购物车级联：有订单引用抛 CONFLICT，未引用商品删除并清理多用户购物车', async () => {
  await assert.rejects(
    deleteProduct(adminUser, prodA.id),
    (err: any) => err.code === 'CONFLICT' && err.message === '该商品已被订单引用，禁止删除',
  );
  assert.ok(await prisma.product.findUnique({ where: { id: prodA.id } }), '被引用商品必须保留');

  // 两个买家的购物车都放入 prodC
  await prisma.cartItem.create({ data: { userId: buyer1.id, productId: prodC.id, quantity: 2 } });
  await prisma.cartItem.create({ data: { userId: buyer2.id, productId: prodC.id, quantity: 3 } });
  assert.equal(await prisma.cartItem.count({ where: { productId: prodC.id } }), 2);

  await deleteProduct(adminUser, prodC.id);
  assert.equal(await prisma.product.findUnique({ where: { id: prodC.id } }), null);
  assert.equal(await prisma.cartItem.count({ where: { productId: prodC.id } }), 0);
  assert.equal(await prisma.cartItem.count({ where: { userId: buyer1.id } }), 0);
  assert.equal(await prisma.cartItem.count({ where: { userId: buyer2.id } }), 0);
});

test('后台 DAL：列表默认 id 升序（含下架）、名称与分类筛选、概览四项计数', async () => {
  const all = await listAdminProducts(adminUser);
  assert.ok(all.length >= 3);
  const ids = all.map((p: any) => p.id);
  assert.deepEqual(ids, [...ids].sort((a: number, b: number) => a - b));
  assert.ok(all.some((p: any) => p.isActive === false), '列表应包含已下架商品');
  assert.ok(all[0].category?.name, '列表应 include category');

  const filteredByQ = await listAdminProducts(adminUser, { q: '蓝牙' });
  assert.ok(filteredByQ.length >= 1 && filteredByQ.every((p: any) => p.name.includes('蓝牙')));

  const filteredByCat = await listAdminProducts(adminUser, { categoryId: catLife.id });
  assert.ok(filteredByCat.every((p: any) => p.categoryId === catLife.id));

  const single = await getAdminProductById(adminUser, prodInactive.id);
  assert.equal(single.name, '极简帆布袋');
  assert.equal(await getAdminProductById(adminUser, 0), null);

  const counts = await getAdminOverviewCounts(adminUser);
  assert.equal(counts.productCount, await prisma.product.count());
  assert.equal(counts.categoryCount, await prisma.category.count());
  assert.equal(counts.orderCount, await prisma.order.count());
  assert.equal(counts.pendingShipmentCount, await prisma.order.count({ where: { status: 'PAID' } }));
  assert.equal(counts.pendingShipmentCount, 1);
});
