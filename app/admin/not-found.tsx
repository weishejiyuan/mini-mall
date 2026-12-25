import { getCurrentUser } from '@/lib/auth/session';
import { ForbiddenCard } from '@/components/forbidden-card';
import { StatusCard } from '@/components/ui/status-card';

export default async function AdminNotFound() {
  const user = await getCurrentUser();
  if (user && user.role !== 'ADMIN') {
    return <ForbiddenCard />;
  }
  return (
    <div className="admin-notfound">
      <StatusCard
        kind="404"
        code="404"
        title="后台页面不存在"
        description="你访问的后台页面不存在或已被移动，请通过菜单返回数据概览或商城首页。"
        primaryHref="/admin"
        primaryLabel="返回数据概览"
        secondaryHref="/"
        secondaryLabel="返回商城首页"
      />
    </div>
  );
}
