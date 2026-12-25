import { prisma } from '../prisma.ts';
import { assertAdminRole } from '../auth/admin-role.ts';
import { AdminServiceError } from './admin-error.ts';
import { completeShippedOrder } from './order.ts';

export type AdminOrderActor = { id: number; role: string };

// 仅处理合法边 PAID → SHIPPED 与 SHIPPED → COMPLETED；不提供任何管理员代取消入口。
// 完成流转直接复用与买家确认收货（confirmReceiveByUser）相同的 completeShippedOrder：
// 前置条件 status === 'SHIPPED'，只写 completedAt，不回写已发货时间、不扣库存。
export async function shipOrderByAdmin(actor: AdminOrderActor, orderId: number): Promise<void> {
  assertAdminRole(actor);
  if (!Number.isSafeInteger(orderId) || orderId <= 0) {
    throw new AdminServiceError('NOT_FOUND', '订单不存在');
  }
  const res = await prisma.order.updateMany({
    where: { id: orderId, status: 'PAID' },
    data: { status: 'SHIPPED', shippedAt: new Date() },
  });
  if (res.count !== 1) {
    const existing = await prisma.order.findUnique({ where: { id: orderId }, select: { id: true } });
    if (!existing) {
      throw new AdminServiceError('NOT_FOUND', '订单不存在');
    }
    throw new AdminServiceError('CONFLICT', '订单当前不是已支付状态，无法发货（可能已被处理）');
  }
}

export async function completeOrderByAdmin(actor: AdminOrderActor, orderId: number): Promise<void> {
  assertAdminRole(actor);
  if (!Number.isSafeInteger(orderId) || orderId <= 0) {
    throw new AdminServiceError('NOT_FOUND', '订单不存在');
  }
  const ok = await completeShippedOrder({ id: orderId });
  if (!ok) {
    const existing = await prisma.order.findUnique({ where: { id: orderId }, select: { id: true } });
    if (!existing) {
      throw new AdminServiceError('NOT_FOUND', '订单不存在');
    }
    throw new AdminServiceError('CONFLICT', '订单当前不是已发货状态，无法标记完成');
  }
}
