import { requireBuyerPageUser } from '@/lib/auth/guards';

export default async function CartPage() {
  await requireBuyerPageUser('/cart');
  return (
    <main className="page-main">
      <h1>购物车（下一票开放）</h1>
    </main>
  );
}
