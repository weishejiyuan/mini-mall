import { getCurrentUser } from '@/lib/auth/session';
import { getAdminOverviewCounts } from '@/lib/dal/admin';
import { AdminSidebar } from '@/components/admin/admin-sidebar';
import { AdminTopbar } from '@/components/admin/admin-topbar';
import './admin.css';

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();

  // 非 ADMIN（含游客与普通买家）不渲染侧边栏、菜单、角标或身份卡，也不执行任何角标统计查询
  if (!user || user.role !== 'ADMIN') {
    return <>{children}</>;
  }

  const counts = await getAdminOverviewCounts(user);

  return (
    <div className="admin-shell">
      <AdminSidebar
        username={user.username}
        productCount={counts.productCount}
        pendingShipmentCount={counts.pendingShipmentCount}
      />
      <div className="admin-main-wrap">
        <AdminTopbar username={user.username} />
        <main className="admin-main">{children}</main>
      </div>
    </div>
  );
}
