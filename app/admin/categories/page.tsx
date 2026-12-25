import { guardAdminPage } from '@/lib/auth/guards';
import { ForbiddenCard } from '@/components/forbidden-card';
import { listAdminCategoriesWithCount } from '@/lib/dal/admin';
import { CategoryCreateForm } from '@/components/admin/category-create-form';
import { CategoryRow } from '@/components/admin/category-row';

export default async function AdminCategoriesPage() {
  const access = await guardAdminPage('/admin/categories');
  if (!access.ok) {
    return <ForbiddenCard />;
  }

  const categories = await listAdminCategoriesWithCount(access.user);

  return (
    <div className="admin-categories-page" data-testid="admin-categories-page">
      <div className="admin-page-head">
        <div>
          <h1>分类管理</h1>
          <p className="admin-page-sub" data-testid="admin-category-count">
            共 {categories.length} 个分类；改名后前台筛选胶囊同步更新，带分类 ID 的旧链接不受影响
          </p>
        </div>
      </div>

      <CategoryCreateForm />

      <table className="admin-table admin-category-table" data-testid="admin-categories-table">
        <thead>
          <tr>
            <th>分类名</th>
            <th>商品数量</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          {categories.map((category) => (
            <CategoryRow key={category.id} category={category} />
          ))}
        </tbody>
      </table>

      {categories.length === 0 ? <p className="admin-empty-hint">暂无分类，可在上方新增。</p> : null}
    </div>
  );
}
