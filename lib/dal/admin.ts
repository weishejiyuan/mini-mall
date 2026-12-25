import type { Prisma } from '@prisma/client';
import { prisma } from '../prisma.ts';
import { assertAdminRole } from '../auth/admin-role.ts';
import type { SafeUser } from '../auth/session.ts';
import { ORDER_STATUSES } from '../constants.ts';

export type AdminOverviewCounts = {
  productCount: number;
  categoryCount: number;
  orderCount: number;
  pendingShipmentCount: number;
};

export type AdminProductItem = Prisma.ProductGetPayload<{
  include: { category: true };
}>;

type ActorLike = SafeUser | { id: number; role: string } | null | undefined;

// 后台读 DAL：第一行强制角色断言，防越权直调（纯 DB 查询，不依赖 next/headers）
export async function getAdminOverviewCounts(user: ActorLike): Promise<AdminOverviewCounts> {
  assertAdminRole(user);
  const [productCount, categoryCount, orderCount, pendingShipmentCount] = await Promise.all([
    prisma.product.count(),
    prisma.category.count(),
    prisma.order.count(),
    prisma.order.count({ where: { status: 'PAID' } }),
  ]);
  return { productCount, categoryCount, orderCount, pendingShipmentCount };
}

export async function listAdminProducts(
  user: ActorLike,
  filters?: { q?: string; categoryId?: number | null },
): Promise<AdminProductItem[]> {
  assertAdminRole(user);
  const q = typeof filters?.q === 'string' ? filters.q.trim() : '';
  const categoryId =
    typeof filters?.categoryId === 'number' &&
    Number.isSafeInteger(filters.categoryId) &&
    filters.categoryId > 0
      ? filters.categoryId
      : null;

  return prisma.product.findMany({
    where: {
      ...(q ? { name: { contains: q } } : {}),
      ...(categoryId ? { categoryId } : {}),
    },
    include: { category: true },
    orderBy: [{ id: 'asc' }],
  });
}

export async function getAdminProductById(
  user: ActorLike,
  id: number,
): Promise<AdminProductItem | null> {
  assertAdminRole(user);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return prisma.product.findUnique({
    where: { id },
    include: { category: true },
  });
}

export async function listAdminCategories(user: ActorLike) {
  assertAdminRole(user);
  return prisma.category.findMany({ orderBy: { id: 'asc' } });
}

export type AdminCategoryWithCount = {
  id: number;
  name: string;
  productCount: number;
};

export const ADMIN_ORDER_STATUS_FILTERS = ORDER_STATUSES;

export type AdminOrderListItem = Prisma.OrderGetPayload<{
  include: {
    user: { select: { username: true } };
    items: {
      orderBy: { id: 'asc' };
      select: { id: true; productName: true; priceCents: true; quantity: true; productId: true };
    };
  };
}>;

// 分类列表（含商品数 productCount）：productCount 为分类下全部商品数（含已下架商品），按 id 升序
export async function listAdminCategoriesWithCount(
  user: ActorLike,
): Promise<AdminCategoryWithCount[]> {
  assertAdminRole(user);
  const rows = await prisma.category.findMany({
    orderBy: { id: 'asc' },
    include: { _count: { select: { products: true } } },
  });
  return rows.map((row) => ({ id: row.id, name: row.name, productCount: row._count.products }));
}

// 后台订单列表：仅接受 5 个合法订单状态之一作为筛选，非法/ALL/缺省均视为全部；按 createdAt desc, id desc 排序
export async function listAdminOrders(
  user: ActorLike,
  status?: string | null,
): Promise<AdminOrderListItem[]> {
  assertAdminRole(user);
  const statusFilter =
    typeof status === 'string' && (ORDER_STATUSES as readonly string[]).includes(status)
      ? status
      : undefined;
  return prisma.order.findMany({
    where: statusFilter ? { status: statusFilter } : {},
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    include: {
      user: { select: { username: true } },
      items: {
        orderBy: { id: 'asc' },
        select: { id: true, productName: true, priceCents: true, quantity: true, productId: true },
      },
    },
  });
}
