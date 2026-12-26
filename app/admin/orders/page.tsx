import Link from 'next/link';
import { guardAdminPage } from '@/lib/auth/guards';
import { ForbiddenCard } from '@/components/forbidden-card';
import { formatPrice } from '@/lib/format';
import { ORDER_STATUSES } from '@/lib/constants';
import { listAdminOrders } from '@/lib/dal/admin';
import { AdminOrderStatus } from '@/components/admin/admin-order-status';
import { AdminOrderRowActions } from '@/components/admin/admin-order-row-actions';
import { formatAdminDateTime } from '@/lib/admin-format';
import {
  BatchSelectionProvider,
  BatchRowCheckbox,
  BatchTableRow,
  BatchTableWrapper,
} from '@/components/admin/batch-selection';
import { BatchActionBar, BatchHeaderCheckbox } from '@/components/admin/batch-action-bar';

const STATUS_TABS = [
  { key: 'ALL', label: '全部', href: '/admin/orders' },
  { key: 'PENDING_PAYMENT', label: '待支付', href: '/admin/orders?status=PENDING_PAYMENT' },
  { key: 'PAID', label: '已支付', href: '/admin/orders?status=PAID' },
  { key: 'SHIPPED', label: '已发货', href: '/admin/orders?status=SHIPPED' },
  { key: 'COMPLETED', label: '已完成', href: '/admin/orders?status=COMPLETED' },
  { key: 'CANCELLED', label: '已取消', href: '/admin/orders?status=CANCELLED' },
] as const;

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const access = await guardAdminPage('/admin/orders');
  if (!access.ok) {
    return <ForbiddenCard />;
  }

  const sp = await searchParams;
  const rawStatus = Array.isArray(sp.status) ? sp.status[0] : sp.status;
  const statusParam = typeof rawStatus === 'string' ? rawStatus : null;
  const activeKey =
    statusParam && (ORDER_STATUSES as readonly string[]).includes(statusParam)
      ? statusParam
      : 'ALL';

  const orders = await listAdminOrders(access.user, statusParam);

  return (
    <div className="admin-orders-page" data-testid="admin-orders-page">
      <div className="admin-page-head">
        <div>
          <h1>订单管理</h1>
          <p className="admin-page-sub" data-testid="admin-order-count">共 {orders.length} 笔订单</p>
        </div>
      </div>

      <nav className="admin-status-tabs" aria-label="订单状态筛选" data-testid="order-status-tabs">
        {STATUS_TABS.map((tab) => {
          const active = activeKey === tab.key;
          return (
            <Link
              key={tab.key}
              href={tab.href}
              className={`admin-status-tab${active ? ' is-active' : ''}`}
              aria-current={active ? 'page' : undefined}
              data-status={tab.key}
              data-testid={`order-filter-${tab.key}`}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>

      <BatchSelectionProvider
        viewIds={orders.map((order) => order.id)}
        filterKey={activeKey}
      >
        <BatchActionBar entity="orders" />
        <BatchTableWrapper>
          <table className="admin-table admin-orders-table" data-testid="admin-orders-table">
            <thead>
              <tr>
                <th className="batch-check-cell">
                  <BatchHeaderCheckbox />
                </th>
                <th>订单编号</th>
                <th>下单用户</th>
                <th>金额</th>
                <th>状态</th>
                <th>商品明细</th>
                <th>收货信息</th>
                <th>下单时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <BatchTableRow key={order.id} id={order.id} data-testid="admin-order-row" data-order-id={order.id}>
                  <td data-label="勾选" className="batch-check-cell">
                    <BatchRowCheckbox id={order.id} />
                  </td>
                  <td data-label="订单编号">
                    <span className="admin-order-no">#{order.id}</span>
                  </td>
                  <td data-label="下单用户">
                    <span className="admin-cell-value">{order.user.username}</span>
                  </td>
                  <td data-label="金额">
                    <span className="price-num admin-price">{formatPrice(order.totalCents)}</span>
                  </td>
                  <td data-label="状态">
                    <AdminOrderStatus status={order.status} />
                  </td>
                  <td data-label="商品明细">
                    <div className="admin-order-items" data-testid="order-items-summary">
                      {order.items.map((item) => (
                        <div key={item.id} className="admin-order-item-line">
                          {item.productName} × {item.quantity}
                        </div>
                      ))}
                    </div>
                  </td>
                  <td data-label="收货信息">
                    <div className="admin-order-receiver" data-testid="order-receiver">
                      <div>{order.receiverName} · {order.receiverPhone}</div>
                      <div className="admin-order-receiver-addr">{order.receiverAddress}</div>
                    </div>
                  </td>
                  <td data-label="下单时间">
                    <span className="admin-order-time">{formatAdminDateTime(order.createdAt)}</span>
                  </td>
                  <td data-label="操作">
                    <AdminOrderRowActions orderId={order.id} status={order.status} />
                  </td>
                </BatchTableRow>
              ))}
            </tbody>
          </table>
        </BatchTableWrapper>

        {orders.length === 0 ? <p className="admin-empty-hint">当前筛选条件下暂无订单。</p> : null}
      </BatchSelectionProvider>
    </div>
  );
}
