import type { Prisma } from '@prisma/client';
import { prisma } from '../prisma.ts';

const orderInclude = {
  items: {
    orderBy: { id: 'asc' },
    include: { product: { select: { imageUrl: true } } },
  },
} satisfies Prisma.OrderInclude;

export type MyOrderItem = Prisma.OrderItemGetPayload<{
  include: { product: { select: { imageUrl: true } } };
}>;

export type MyOrderSummary = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

export type OrderDetailResult =
  | { status: 'found'; order: MyOrderSummary }
  | { status: 'forbidden' }
  | { status: 'not_found' };

export async function getMyOrders(userId: number): Promise<MyOrderSummary[]> {
  if (!Number.isSafeInteger(userId) || userId <= 0) return [];
  return prisma.order.findMany({
    where: { userId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    include: orderInclude,
  });
}

export async function getOrderDetailForUser(
  userId: number,
  orderId: number,
): Promise<OrderDetailResult> {
  if (!Number.isSafeInteger(userId) || userId <= 0 || !Number.isSafeInteger(orderId) || orderId <= 0) {
    return { status: 'not_found' };
  }
  const order = await prisma.order.findFirst({
    where: { id: orderId, userId },
    include: orderInclude,
  });
  if (order) {
    return { status: 'found', order };
  }
  const count = await prisma.order.count({ where: { id: orderId } });
  return count > 0 ? { status: 'forbidden' } : { status: 'not_found' };
}
