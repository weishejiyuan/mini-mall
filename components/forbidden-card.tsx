import { StatusCard } from '@/components/ui/status-card';

export function ForbiddenCard({
  reason = '当前账号是普通买家，后台仅限管理员访问',
  title = '无权访问该页面',
}: {
  reason?: string;
  title?: string;
}) {
  return (
    <main className="page-main">
      <StatusCard
        kind="403"
        code="403"
        title={title}
        description={reason}
        primaryHref="/"
        primaryLabel="返回商城首页"
        primaryTestId="forbidden-home-link"
      />
    </main>
  );
}
