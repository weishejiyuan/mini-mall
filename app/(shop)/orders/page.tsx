import Link from 'next/link';
import { requireBuyerPageUser } from '@/lib/auth/guards';
import { getMyOrders } from '@/lib/dal/order';
import { formatPrice } from '@/lib/format';
import { formatDateTime } from '@/lib/datetime';
import { OrderStatusBadge } from '@/components/order-status-badge';
import { ProductImage } from '@/components/product-image';
import { StatusCard } from '@/components/ui/status-card';
import styles from './orders.module.css';

function buildSummary(items: Array<{ productName: string; quantity: number }>) {
  const head = items
    .slice(0, 2)
    .map((item) => `${item.productName} ×${item.quantity}`)
    .join('、');
  if (items.length > 2) {
    const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0);
    return `${head} 等 ${totalQuantity} 件`;
  }
  return head;
}

export default async function OrdersPage() {
  const user = await requireBuyerPageUser('/orders');
  const orders = await getMyOrders(user.id);

  return (
    <main className="page-main">
      <div className={styles.pageHeader}>
        <h1 className={styles.pageTitle}>我的订单</h1>
        {orders.length > 0 ? (
          <p className={styles.pageHint}>共 {orders.length} 笔订单，按下单时间倒序排列</p>
        ) : null}
      </div>

      {orders.length === 0 ? (
        <StatusCard
          kind="empty"
          title="你还没有订单"
          description="去商城挑选喜欢的商品，下单后即可在这里跟进订单进度。"
          primaryHref="/"
          primaryLabel="去商城下单"
          primaryTestId="orders-go-shopping"
        />
      ) : (
        <div className={styles.orderList} data-testid="order-list">
          {orders.map((order) => (
            <Link
              key={order.id}
              href={`/orders/${order.id}`}
              className={styles.orderCard}
              data-testid="order-card"
            >
              <div className={styles.cardTop}>
                <div>
                  <span className={styles.orderNo}>#{order.id}</span>{' '}
                  <time className={styles.orderTime} dateTime={order.createdAt.toISOString()}>
                    {formatDateTime(order.createdAt)}
                  </time>
                </div>
                <OrderStatusBadge status={order.status} />
              </div>

              <div className={styles.summaryRow}>
                <div className={styles.thumbStack}>
                  {order.items.slice(0, 3).map((item) => (
                    <ProductImage
                      key={item.id}
                      src={item.product.imageUrl}
                      alt={item.productName}
                      className={styles.thumb}
                      dataTestId="order-thumb"
                    />
                  ))}
                </div>
                <div className={styles.summaryText}>{buildSummary(order.items)}</div>
                <div className={styles.totalText}>{formatPrice(order.totalCents)}</div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
