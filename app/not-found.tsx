import { StatusCard } from '@/components/ui/status-card';

export default function RootNotFound() {
  return (
    <main className="page-main">
      <StatusCard
        kind="404"
        code="404"
        title="页面不存在"
        description="你访问的页面不存在或已被移动，请检查链接或返回商城首页继续浏览。"
        primaryHref="/"
        primaryLabel="回商城首页"
      />
    </main>
  );
}
