import type { OrderStatus } from './constants.ts';

export type OrderStatusMeta = {
  label: string;
  color: string;
};

export const ORDER_STATUS_META: Record<OrderStatus, OrderStatusMeta> = {
  PENDING_PAYMENT: { label: '待支付', color: '#ea580c' },
  PAID: { label: '已支付', color: '#2563eb' },
  SHIPPED: { label: '已发货', color: '#7c3aed' },
  COMPLETED: { label: '已完成', color: '#16a34a' },
  CANCELLED: { label: '已取消', color: '#6b7280' },
};

export const STATUS_TIMELINE_LABEL = {
  createdAt: '下单时间',
  paidAt: '支付时间',
  shippedAt: '发货时间',
  completedAt: '完成时间',
  cancelledAt: '取消时间',
} as const;

export function getOrderStatusMeta(status: string): OrderStatusMeta {
  return ORDER_STATUS_META[status as OrderStatus] ?? { label: status, color: '#6b7280' };
}
