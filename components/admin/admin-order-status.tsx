const STATUS_META: Record<string, { label: string; bg: string }> = {
  PENDING_PAYMENT: { label: '待支付', bg: '#ea580c' },
  PAID: { label: '已支付', bg: '#2563eb' },
  SHIPPED: { label: '已发货', bg: '#7c3aed' },
  COMPLETED: { label: '已完成', bg: '#16a34a' },
  CANCELLED: { label: '已取消', bg: '#6b7280' },
};

export function AdminOrderStatus({ status }: { status: string }) {
  const meta = STATUS_META[status] ?? { label: status, bg: '#6b7280' };
  return (
    <span
      className="admin-order-status-pill"
      data-testid="admin-order-status"
      data-status={status}
      style={{ backgroundColor: meta.bg, color: '#ffffff', fontWeight: 700, fontSize: '12px', borderRadius: '999px' }}
    >
      {meta.label}
    </span>
  );
}
