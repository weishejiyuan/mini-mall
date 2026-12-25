'use server';

import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/lib/auth/session';
import {
  cancelOrderByUser,
  confirmReceiveByUser,
  payOrderByUser,
} from '@/lib/services/order';
import { ServiceError } from '@/lib/services/errors';

export type OrderActionResult =
  | { ok: true }
  | {
      ok: false;
      message: string;
      fieldErrors?: Record<string, string>;
      reason?: 'STOCK' | 'INACTIVE' | 'VALIDATION' | 'AUTH' | 'CONFLICT';
    };

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

async function runOrderAction(
  input: { orderId: number },
  serviceFn: (userId: number, orderId: number) => Promise<void>,
): Promise<OrderActionResult> {
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, reason: 'AUTH', message: '请先登录后再操作' };
  }
  const orderId = input?.orderId;
  if (!isPositiveInt(orderId)) {
    return { ok: false, reason: 'VALIDATION', message: '订单 ID 不合法' };
  }

  try {
    await serviceFn(user.id, orderId);
    revalidatePath('/orders');
    revalidatePath('/orders/' + orderId);
    return { ok: true };
  } catch (err) {
    if (err instanceof ServiceError) {
      return {
        ok: false,
        message: err.message,
        reason: err.code === 'VALIDATION' ? 'VALIDATION' : 'CONFLICT',
        ...(err.fieldErrors ? { fieldErrors: err.fieldErrors } : {}),
      };
    }
    console.error('订单操作服务异常：', err);
    return { ok: false, reason: 'CONFLICT', message: '操作暂时失败，请稍后重试' };
  }
}

export async function payOrderAction(input: { orderId: number }): Promise<OrderActionResult> {
  return runOrderAction(input, payOrderByUser);
}

export async function cancelOrderAction(input: { orderId: number }): Promise<OrderActionResult> {
  return runOrderAction(input, cancelOrderByUser);
}

export async function confirmReceiveAction(input: {
  orderId: number;
}): Promise<OrderActionResult> {
  return runOrderAction(input, confirmReceiveByUser);
}
