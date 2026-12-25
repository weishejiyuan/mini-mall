import { requireBuyerPageUser } from '@/lib/auth/guards';

export default async function OrdersPage() {
  await requireBuyerPageUser('/orders');
  return (
    <main className="page-main">
      <h1>我的订单</h1>
    </main>
  );
}
