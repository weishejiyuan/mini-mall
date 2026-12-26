'use server';

import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/lib/auth/session';
import {
  addToCart,
  removeCartItem,
  updateCartQuantity,
} from '@/lib/services/cart';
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

  try {
    await addToCart({
      userId: user.id,
      productId: input?.productId,
      quantity: input?.quantity,
    });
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

  try {
    await updateCartQuantity({
      userId: user.id,
      productId: input?.productId,
      quantity: input?.quantity,
    });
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

  try {
    await removeCartItem({
      userId: user.id,
      productId: input?.productId,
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
