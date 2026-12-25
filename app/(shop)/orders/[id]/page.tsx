import Link from 'next/link';
import { requireBuyerPageUser } from '@/lib/auth/guards';
import { getOrderDetailForUser } from '@/lib/dal/order';
import { formatPrice } from '@/lib/format';
import { formatDateTime } from '@/lib/datetime';
import { STATUS_TIMELINE_LABEL } from '@/lib/order-status';
import { OrderStatusBadge } from '@/components/order-status-badge';
import { ProductImage } from '@/components/product-image';
import { ForbiddenCard } from '@/components/forbidden-card';
import { StatusCard } from '@/components/ui/status-card';
import { OrderActions } from '@/components/order-actions';
import styles from '../orders.module.css';

export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const currentPath = '/orders/' + id;
  const user = await requireBuyerPageUser(currentPath);

  const numericId = /^\d+$/.test(id) ? Number(id) : NaN;
  if (!Number.isSafeInteger(numericId) || numericId <= 0) {
    return (
      <main className="page-main">
        <StatusCard
          kind="404"
          code="404"
          title="订单不存在"
          description="该订单不存在或已被移除"
          primaryHref="/orders"
          primaryLabel="返回订单列表"
        />
      </main>
    );
  }

  const result = await getOrderDetailForUser(user.id, numericId);
  if (result.status === 'forbidden') {
    return <ForbiddenCard title="无权查看该订单" reason="该订单不属于当前账号" />;
  }
  if (result.status === 'not_found') {
    return (
      <main className="page-main">
        <StatusCard
          kind="404"
          code="404"
          title="订单不存在"
          description="该订单不存在或已被移除"
          primaryHref="/orders"
          primaryLabel="返回订单列表"
        />
      </main>
    );
  }

  const { order } = result;
  const timeline = [
    { label: STATUS_TIMELINE_LABEL.createdAt, value: order.createdAt },
    ...(order.paidAt ? [{ label: STATUS_TIMELINE_LABEL.paidAt, value: order.paidAt }] : []),
    ...(order.shippedAt ? [{ label: STATUS_TIMELINE_LABEL.shippedAt, value: order.shippedAt }] : []),
    ...(order.completedAt
      ? [{ label: STATUS_TIMELINE_LABEL.completedAt, value: order.completedAt }]
      : []),
    ...(order.cancelledAt
      ? [{ label: STATUS_TIMELINE_LABEL.cancelledAt, value: order.cancelledAt }]
      : []),
  ];

  return (
    <main className="page-main">
      <div className={styles.detailHeader}>
        <h1>订单详情 #{order.id}</h1>
        <OrderStatusBadge status={order.status} />
      </div>

      <div className={styles.detailGrid} data-testid="order-detail-layout">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20, minWidth: 0 }}>
          <section className="card-panel" aria-label="商品明细">
            <h2 className={styles.sectionTitle}>商品明细</h2>
            <div className={styles.itemList}>
              {order.items.map((item) => (
                <div key={item.id} className={styles.itemRow} data-testid="order-item-row">
                  <ProductImage
                    src={item.product.imageUrl}
                    alt={item.productName}
                    className={styles.itemImage}
                    dataTestId="order-detail-thumb"
                  />
                  <div className={styles.itemInfo}>
                    <p className={styles.itemName} data-testid="order-item-name">
                      {item.productName}
                    </p>
                    <p className={styles.itemMeta}>
                      单价 <span className="price-num">{formatPrice(item.priceCents)}</span>
                      {'　'}数量 × {item.quantity}
                    </p>
                  </div>
                  <div className={styles.itemSubtotal} data-testid="order-item-subtotal">
                    {formatPrice(item.priceCents * item.quantity)}
                  </div>
                </div>
              ))}
            </div>

            <hr className={styles.divider} />

            <h2 className={styles.sectionTitle}>收货信息</h2>
            <dl className={styles.receiverList}>
              <div className={styles.receiverRow}>
                <dt>收货人姓名</dt>
                <dd data-testid="order-receiver-name">{order.receiverName}</dd>
              </div>
              <div className={styles.receiverRow}>
                <dt>收货手机号</dt>
                <dd data-testid="order-receiver-phone">{order.receiverPhone}</dd>
              </div>
              <div className={styles.receiverRow}>
                <dt>收货地址</dt>
                <dd data-testid="order-receiver-address">{order.receiverAddress}</dd>
              </div>
            </dl>
          </section>
        </div>

        <aside className="card-panel" aria-label="订单状态与操作" data-testid="order-status-panel">
          <h2 className={styles.sectionTitle}>订单进度</h2>
          <div className={styles.timelineList} data-testid="order-timeline">
            {timeline.map((entry) => (
              <p key={entry.label} className={styles.timelineRow}>
                <span>{entry.label}：</span>
                <time>{formatDateTime(entry.value)}</time>
              </p>
            ))}
          </div>

          <div className={styles.totalBox}>
            <span className={styles.totalLabel}>实付金额</span>
            <span className={styles.totalValue} data-testid="order-detail-total">
              {formatPrice(order.totalCents)}
            </span>
          </div>

          <OrderActions orderId={order.id} status={order.status} totalCents={order.totalCents} />
        </aside>
      </div>

      <div className={styles.backRow}>
        <Link href="/orders" className="btn btn-outline" data-testid="back-to-orders">
          返回订单列表
        </Link>
      </div>
    </main>
  );
}
