import type { Prisma } from '@prisma/client';
import { prisma } from '../prisma.ts';
import { assertAdminRole } from '../auth/admin-role.ts';
import type { SafeUser } from '../auth/session.ts';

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
