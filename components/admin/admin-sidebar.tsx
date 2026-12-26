'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { logoutAction } from '@/app/actions/auth';

export function AdminSidebar({
  username,
  productCount,
  pendingShipmentCount,
}: {
  username: string;
  productCount: number;
  pendingShipmentCount: number;
}) {
  const pathname = usePathname();

  const items = [
    { href: '/admin', label: '数据概览', active: pathname === '/admin' },
    {
      href: '/admin/products',
      label: '商品管理',
      active: pathname.startsWith('/admin/products'),
      badge: productCount,
      badgeTestId: 'sidebar-product-badge',
    },
    {
      href: '/admin/categories',
      label: '分类管理',
      active: pathname.startsWith('/admin/categories'),
    },
    {
      href: '/admin/orders',
      label: '订单管理',
      active: pathname.startsWith('/admin/orders'),
      badge: pendingShipmentCount,
      badgeTestId: 'sidebar-pending-badge',
    },
  ];

  return (
    <aside className="admin-sidebar" data-testid="admin-sidebar">
      <div className="admin-brand-row">
        <Link href="/admin" className="admin-brand">
          Mini Mall <span>后台</span>
        </Link>
        <div className="admin-nav-subtitle">运营后台</div>
      </div>

      <nav className="admin-nav" aria-label="后台管理菜单">
        {items.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={`admin-nav-link${item.active ? ' is-active' : ''}`}
            aria-current={item.active ? 'page' : undefined}
            data-testid={`admin-menu-${item.href === '/admin' ? 'overview' : item.href.split('/')[2]}`}
          >
            <span className="admin-nav-label">{item.label}</span>
            {item.badge !== undefined ? (
              <span className="admin-nav-badge" data-testid={item.badgeTestId}>
                {item.badge}
              </span>
            ) : null}
          </Link>
        ))}
        <Link href="/" className="admin-nav-link admin-back-link" data-testid="admin-menu-storefront">
          <span className="admin-nav-label">返回商城前台</span>
        </Link>
      </nav>

      <div className="admin-user-card" data-testid="admin-user-card">
        <div className="admin-avatar" aria-hidden="true">管</div>
        <div className="admin-user-meta">
          <div className="admin-user-name">{username}</div>
          <div className="admin-user-role">管理员</div>
        </div>
        <form action={logoutAction} className="admin-user-logout-form">
          <button
            type="submit"
            className="admin-logout-btn"
            data-testid="admin-logout-button"
            title="退出管理员登录"
          >
            退出
          </button>
        </form>
      </div>
    </aside>
  );
}
