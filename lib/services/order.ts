import type { Prisma, PrismaClient } from '@prisma/client';
import { prisma } from '../prisma.ts';
import { ServiceError } from './errors.ts';
import { TX_OPTIONS } from './tx-options.ts';

export type CreateOrderInput = {
  userId: number;
  receiverName: string;
  receiverPhone: string;
  receiverAddress: string;
};

export type CreateOrderResult = {
  orderId: number;
};

function normalizeReceiver(input: CreateOrderInput) {
  const receiverName = String(input.receiverName ?? '').trim();
  const receiverPhone = String(input.receiverPhone ?? '').trim();
  const receiverAddress = String(input.receiverAddress ?? '').trim();
  const fieldErrors: Record<string, string> = {};

  if (receiverName.length < 1 || receiverName.length > 30) {
    fieldErrors.receiverName = '收货人姓名须为 1–30 个字';
  }
  if (receiverPhone.length < 1 || receiverPhone.length > 20) {
    fieldErrors.receiverPhone = '手机号须为 1–20 个字';
  }
  if (receiverAddress.length < 1 || receiverAddress.length > 120) {
    fieldErrors.receiverAddress = '收货地址须为 1–120 个字';
  }
  if (Object.keys(fieldErrors).length > 0) {
    throw new ServiceError('VALIDATION', Object.values(fieldErrors).join('；'), {
      fieldErrors,
    });
  }

  return { receiverName, receiverPhone, receiverAddress };
}

export async function createOrderFromCart(
  input: CreateOrderInput,
): Promise<CreateOrderResult> {
  if (!Number.isSafeInteger(input?.userId) || input.userId <= 0) {
    throw new ServiceError('VALIDATION', '用户 ID 不合法');
  }
  const { userId } = input;
  const receiver = normalizeReceiver(input);

  const orderId = await prisma.$transaction(async (tx) => {
    const items = await tx.cartItem.findMany({
      where: { userId },
      include: { product: true },
    });

    if (items.length === 0) {
      throw new ServiceError('VALIDATION', '购物车为空，无法提交订单');
    }

    const inactiveItems = items.filter((item) => !item.product.isActive);
    if (inactiveItems.length > 0) {
      const label = inactiveItems.map((item) => `商品「${item.product.name}」`).join('、');
      throw new ServiceError(
        'INACTIVE',
        `${label}已下架，无法结算，请先从购物车移除`,
      );
    }

    const sortedItems = [...items].sort((a, b) => a.productId - b.productId);
    for (const item of sortedItems) {
      if (!Number.isInteger(item.quantity) || item.quantity < 1) {
        throw new ServiceError('VALIDATION', '购物车商品数量须为不小于 1 的整数');
      }
    }

    for (const item of sortedItems) {
      const res = await tx.product.updateMany({
        where: {
          id: item.productId,
          stock: { gte: item.quantity },
          isActive: true,
        },
        data: { stock: { decrement: item.quantity } },
      });
      if (res.count !== 1) {
        const current = await tx.product.findUnique({
          where: { id: item.productId },
          select: { stock: true },
        });
        throw new ServiceError(
          'STOCK',
          `商品「${item.product.name}」库存不足，当前仅剩 ${current?.stock ?? 0} 件`,
        );
      }
    }

    const totalCents = sortedItems.reduce(
      (sum, item) => sum + item.product.priceCents * item.quantity,
      0,
    );

    const order = await tx.order.create({
      data: {
        userId,
        totalCents,
        status: 'PENDING_PAYMENT',
        ...receiver,
        items: {
          create: sortedItems.map((item) => ({
            productId: item.productId,
            productName: item.product.name,
            priceCents: item.product.priceCents,
            quantity: item.quantity,
          })),
        },
      },
    });

    await tx.cartItem.deleteMany({
      where: { userId, productId: { in: sortedItems.map((item) => item.productId) } },
    });

    return order.id;
  }, TX_OPTIONS);

  return { orderId };
}

function assertPositiveIds(userId: number, orderId: number) {
  if (
    !Number.isSafeInteger(userId) ||
    userId <= 0 ||
    !Number.isSafeInteger(orderId) ||
    orderId <= 0
  ) {
    throw new ServiceError('VALIDATION', '用户 ID 或订单 ID 不合法');
  }
}

export async function payOrderByUser(userId: number, orderId: number): Promise<void> {
  assertPositiveIds(userId, orderId);
  await prisma.$transaction(async (tx) => {
    const res = await tx.order.updateMany({
      where: { id: orderId, userId, status: 'PENDING_PAYMENT' },
      data: { status: 'PAID', paidAt: new Date() },
    });
    if (res.count !== 1) {
      throw new ServiceError('CONFLICT', '订单状态已变化或无法支付');
    }
  }, TX_OPTIONS);
}

export async function completeShippedOrder(
  where: { id: number; userId?: number },
  client: PrismaClient | Prisma.TransactionClient = prisma,
): Promise<boolean> {
  const res = await client.order.updateMany({
    where: { ...where, status: 'SHIPPED' },
    data: { status: 'COMPLETED', completedAt: new Date() },
  });
  return res.count === 1;
}

export async function confirmReceiveByUser(userId: number, orderId: number): Promise<void> {
  assertPositiveIds(userId, orderId);
  await prisma.$transaction(async (tx) => {
    const ok = await completeShippedOrder({ id: orderId, userId }, tx);
    if (!ok) {
      throw new ServiceError('CONFLICT', '订单状态已变化，无法确认收货');
    }
  }, TX_OPTIONS);
}

export async function cancelOrderByUser(userId: number, orderId: number): Promise<void> {
  assertPositiveIds(userId, orderId);
  await prisma.$transaction(async (tx) => {
    const res = await tx.order.updateMany({
      where: { id: orderId, userId, status: 'PENDING_PAYMENT' },
      data: { status: 'CANCELLED', cancelledAt: new Date() },
    });
    if (res.count !== 1) {
      throw new ServiceError('CONFLICT', '订单状态已变化，无法取消');
    }

    const items = await tx.orderItem.findMany({ where: { orderId } });
    const sortedItems = [...items].sort((a, b) => a.productId - b.productId);
    for (const item of sortedItems) {
      const updated = await tx.product.updateMany({
        where: { id: item.productId },
        data: { stock: { increment: item.quantity } },
      });
      if (updated.count !== 1) {
        throw new ServiceError('CONFLICT', '商品不存在，无法取消订单');
      }
    }
  }, TX_OPTIONS);
}
