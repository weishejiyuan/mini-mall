'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

function resolveLabel(pathname: string): string {
  if (pathname === '/admin') return '数据概览';
  if (pathname === '/admin/products') return '商品管理';
  if (pathname === '/admin/products/new') return '新建商品';
  if (pathname === '/admin/categories') return '分类管理';
  if (pathname === '/admin/orders') return '订单管理';
  if (/^\/admin\/products\/[^/]+\/edit$/.test(pathname)) return '编辑商品';
  return '后台管理';
}

export function AdminTopbar({ username }: { username: string }) {
  const pathname = usePathname();
  const label = resolveLabel(pathname);
  return (
    <header className="admin-topbar" data-testid="admin-topbar">
      <div className="admin-crumb" aria-label="当前位置">
        <Link href="/admin">后台管理</Link>
        <span className="admin-crumb-sep">/</span>
        <strong>{label}</strong>
      </div>
      <div className="admin-topbar-user">管理员：{username}</div>
    </header>
  );
}
