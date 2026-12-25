import { guardAdminPage } from '@/lib/auth/guards';
import { ForbiddenCard } from '@/components/forbidden-card';

export default async function AdminOrdersPage() {
  const access = await guardAdminPage('/admin/orders');
  if (!access.ok) {
    return <ForbiddenCard />;
  }

  return (
    <div>
      <div className="admin-page-head">
        <h1>订单管理</h1>
      </div>
      <div className="card-panel">
        <p style={{ margin: 0 }}>订单管理（06 票完善）</p>
      </div>
    </div>
  );
}
