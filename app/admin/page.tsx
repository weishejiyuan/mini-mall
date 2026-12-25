import Link from 'next/link';
import { guardAdminPage } from '@/lib/auth/guards';
import { ForbiddenCard } from '@/components/forbidden-card';
import { getAdminOverviewCounts } from '@/lib/dal/admin';

export default async function AdminHomePage() {
  const access = await guardAdminPage('/admin');
  if (!access.ok) {
    return <ForbiddenCard />;
  }

  const counts = await getAdminOverviewCounts(access.user);

  const stats = [
    { label: '商品总数', value: counts.productCount, hint: '含全部已下架商品', testId: 'stat-product-count' },
    { label: '订单总数', value: counts.orderCount, hint: '商城历史全部订单', testId: 'stat-order-count' },
    { label: '待发货', value: counts.pendingShipmentCount, hint: '已支付（PAID）待发货订单', testId: 'stat-pending-count' },
  ];

  const shortcuts = [
    { href: '/admin/products', title: '商品管理', desc: '查看、新建、编辑与下架商品，维护价格与库存' },
    { href: '/admin/categories', title: '分类管理', desc: '维护商城商品分类目录' },
    { href: '/admin/orders', title: '订单管理', desc: '处理已支付订单的发货与状态流转' },
  ];

  return (
    <div className="admin-overview" data-testid="admin-overview">
      <div className="admin-page-head">
        <div>
          <h1>数据概览</h1>
          <p className="admin-page-sub">欢迎回来，{access.user.username}！这里掌握店铺的最新概况。</p>
        </div>
        <Link href="/" className="btn btn-outline" data-testid="overview-back-home">
          返回商城首页
        </Link>
      </div>

      <div className="admin-stats-grid" data-testid="admin-stats">
        {stats.map((s) => (
          <div key={s.label} className="admin-stat-card">
            <div className="admin-stat-label">{s.label}</div>
            <div className="admin-stat-value" data-testid={s.testId}>{s.value}</div>
            <div className="admin-stat-hint">{s.hint}</div>
          </div>
        ))}
      </div>

      <h2 className="admin-section-title">快捷入口</h2>
      <div className="admin-quick-grid">
        {shortcuts.map((item) => (
          <Link key={item.href} href={item.href} className="admin-quick-card" data-testid={`quick-${item.href.split('/')[2]}`}>
            <div className="admin-quick-title">{item.title} →</div>
            <p className="admin-quick-desc">{item.desc}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
