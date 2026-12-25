'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth/session';
import { createOrderFromCart } from '@/lib/services/order';
import { ServiceError } from '@/lib/services/errors';

export type CartActionReason =
  | 'STOCK'
  | 'INACTIVE'
  | 'VALIDATION'
  | 'AUTH'
  | 'CONFLICT';

export type CartActionResult<TData = undefined> =
  | { ok: true; data?: TData }
  | {
      ok: false;
      message: string;
      fieldErrors?: Record<string, string>;
      reason?: CartActionReason;
    };

const TX_OPTIONS = { maxWait: 15000, timeout: 20000 };

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function mapServiceError(err: unknown): CartActionResult<never> {
  if (err instanceof ServiceError) {
    const reasonMap: Record<string, CartActionReason> = {
      STOCK: 'STOCK',
      INACTIVE: 'INACTIVE',
      VALIDATION: 'VALIDATION',
      CONFLICT: 'CONFLICT',
      NOT_FOUND: 'CONFLICT',
    };
    return {
      ok: false,
      message: err.message,
      reason: reasonMap[err.code] ?? 'CONFLICT',
      ...(err.fieldErrors ? { fieldErrors: err.fieldErrors } : {}),
    };
  }
  console.error('购物车操作服务异常：', err);
  return { ok: false, message: '操作暂时失败，请稍后重试' };
}

export async function addToCartAction(input: {
  productId: number;
  quantity: number;
}): Promise<CartActionResult> {
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, reason: 'AUTH', message: '请先登录后再操作' };
  }
  const productId = input?.productId;
  const quantity = input?.quantity;
  if (!isPositiveInt(productId)) {
    return { ok: false, reason: 'VALIDATION', message: '商品 ID 不合法' };
  }
  if (!isPositiveInt(quantity)) {
    return { ok: false, reason: 'VALIDATION', message: '加购数量须为不小于 1 的整数' };
  }

  try {
    await prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({ where: { id: productId } });
      if (!product || !product.isActive) {
        throw new ServiceError('INACTIVE', '商品不存在或已下架');
      }

      const existing = await tx.cartItem.findUnique({
        where: { userId_productId: { userId: user.id, productId } },
      });
      const nextQuantity = (existing?.quantity ?? 0) + quantity;
      if (nextQuantity > product.stock) {
        throw new ServiceError('STOCK', `库存不足，当前仅剩 ${product.stock} 件`);
      }

      await tx.cartItem.upsert({
        where: { userId_productId: { userId: user.id, productId } },
        update: { quantity: nextQuantity },
        create: { userId: user.id, productId, quantity },
      });
    }, TX_OPTIONS);

    revalidatePath('/', 'layout');
    revalidatePath('/cart');
    return { ok: true };
  } catch (err) {
    return mapServiceError(err);
  }
}

export async function updateCartQuantityAction(input: {
  productId: number;
  quantity: number;
}): Promise<CartActionResult> {
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, reason: 'AUTH', message: '请先登录后再操作' };
  }
  const productId = input?.productId;
  const quantity = input?.quantity;
  if (!isPositiveInt(productId)) {
    return { ok: false, reason: 'VALIDATION', message: '商品 ID 不合法' };
  }
  if (!isPositiveInt(quantity)) {
    return { ok: false, reason: 'VALIDATION', message: '数量至少为 1' };
  }

  try {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.cartItem.findUnique({
        where: { userId_productId: { userId: user.id, productId } },
        include: { product: true },
      });
      if (!existing) {
        throw new ServiceError('CONFLICT', '购物车中不存在该商品');
      }
      if (!existing.product.isActive) {
        throw new ServiceError('INACTIVE', '商品已下架');
      }
      if (quantity > existing.product.stock) {
        throw new ServiceError(
          'STOCK',
          `库存不足，当前仅剩 ${existing.product.stock} 件`,
        );
      }

      await tx.cartItem.update({
        where: { id: existing.id },
        data: { quantity },
      });
    }, TX_OPTIONS);

    revalidatePath('/', 'layout');
    revalidatePath('/cart');
    return { ok: true };
  } catch (err) {
    return mapServiceError(err);
  }
}

export async function removeCartItemAction(input: {
  productId: number;
}): Promise<CartActionResult> {
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, reason: 'AUTH', message: '请先登录后再操作' };
  }
  const productId = input?.productId;
  if (!isPositiveInt(productId)) {
    return { ok: false, reason: 'VALIDATION', message: '商品 ID 不合法' };
  }

  try {
    await prisma.cartItem.deleteMany({
      where: { userId: user.id, productId },
    });
    revalidatePath('/', 'layout');
    revalidatePath('/cart');
    return { ok: true };
  } catch (err) {
    return mapServiceError(err);
  }
}

export async function createOrderAction(input: {
  receiverName: string;
  receiverPhone: string;
  receiverAddress: string;
}): Promise<CartActionResult<{ orderId: number }>> {
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, reason: 'AUTH', message: '请先登录后再操作' };
  }

  try {
    const result = await createOrderFromCart({
      userId: user.id,
      receiverName: String(input?.receiverName ?? ''),
      receiverPhone: String(input?.receiverPhone ?? ''),
      receiverAddress: String(input?.receiverAddress ?? ''),
    });
    revalidatePath('/', 'layout');
    revalidatePath('/cart');
    revalidatePath('/orders');
    return { ok: true, data: { orderId: result.orderId } };
  } catch (err) {
    return mapServiceError(err);
  }
}
