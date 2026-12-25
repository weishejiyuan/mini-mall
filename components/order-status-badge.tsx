import { getOrderStatusMeta } from '@/lib/order-status';

export function OrderStatusBadge({ status }: { status: string }) {
  const meta = getOrderStatusMeta(status);
  return (
    <span
      data-testid="order-status-badge"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        backgroundColor: meta.color,
        color: '#fff',
        fontWeight: 700,
        fontSize: 12,
        borderRadius: 999,
        padding: '4px 10px',
        lineHeight: 1.4,
        whiteSpace: 'nowrap',
        flexShrink: 0,
      }}
    >
      {meta.label}
    </span>
  );
}
