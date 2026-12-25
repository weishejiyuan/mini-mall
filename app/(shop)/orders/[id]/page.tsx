import Link from 'next/link';
import { requireBuyerPageUser } from '@/lib/auth/guards';

export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requireBuyerPageUser('/orders/' + id);
  return (
    <main className="page-main">
      <h1>订单创建成功 #{id}（详情页将在下一票完善）</h1>
      <p style={{ margin: '12px 0 20px', color: 'var(--muted)' }}>
        已生成待支付订单，库存已扣减，可在下一票开放的订单详情中模拟支付或取消。
      </p>
      <Link href="/orders" className="btn btn-primary">
        返回订单列表
      </Link>
    </main>
  );
}
