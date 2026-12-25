import { guardAdminPage } from '@/lib/auth/guards';
import { ForbiddenCard } from '@/components/forbidden-card';

export default async function AdminCategoriesPage() {
  const access = await guardAdminPage('/admin/categories');
  if (!access.ok) {
    return <ForbiddenCard />;
  }

  return (
    <div>
      <div className="admin-page-head">
        <h1>分类管理</h1>
      </div>
      <div className="card-panel">
        <p style={{ margin: 0 }}>分类管理（06 票完善）</p>
      </div>
    </div>
  );
}
