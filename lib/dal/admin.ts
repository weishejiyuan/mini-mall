import { prisma } from '@/lib/prisma';
import { assertAdminRole } from '@/lib/auth/guards';
import type { SafeUser } from '@/lib/auth/session';

export type AdminOverviewCounts = {
  productCount: number;
  categoryCount: number;
  pendingShipmentCount: number;
};

// 后台读 DAL 示例：第一行强制角色断言，防越权直调
export async function getAdminOverviewCounts(
  user: SafeUser | null | undefined,
): Promise<AdminOverviewCounts> {
  assertAdminRole(user);
  const [productCount, categoryCount, pendingShipmentCount] = await Promise.all([
    prisma.product.count(),
    prisma.category.count(),
    prisma.order.count({ where: { status: 'PAID' } }),
  ]);
  return { productCount, categoryCount, pendingShipmentCount };
}
