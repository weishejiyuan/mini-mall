import { StatusCard } from '@/components/ui/status-card';

export default function ProductNotFound() {
  return (
    <main className="page-main">
      <StatusCard
        kind="404"
        code="404"
        title="商品不存在"
        description="你要找的商品不存在或已被删除，链接可能有误。欢迎回到商城首页挑选其他好物。"
        primaryHref="/"
        primaryLabel="回商城首页"
      />
    </main>
  );
}
