import { requireBuyerPageUser } from '@/lib/auth/guards';
import { getCartForUser } from '@/lib/dal/cart';
import { DEFAULT_RECEIVER } from '@/lib/constants';
import { StatusCard } from '@/components/ui/status-card';
import { CartClient } from './cart-client';
import styles from './cart.module.css';

export default async function CartPage() {
  const user = await requireBuyerPageUser('/cart');
  const cart = await getCartForUser(user.id);

  return (
    <main className="page-main">
      <div className={styles.pageHeader}>
        <h1 className={styles.pageTitle}>购物车</h1>
        {cart.items.length > 0 ? (
          <p className={styles.pageHint}>共 {cart.totalQuantity} 件商品 · 库存充足可一键结算</p>
        ) : null}
      </div>

      {cart.items.length === 0 ? (
        <StatusCard
          kind="empty"
          title="购物车空空如也"
          description="购物车里还没有商品，去首页挑选几件日常好物吧。"
          primaryHref="/"
          primaryLabel="去逛逛"
          primaryTestId="cart-go-shopping"
        />
      ) : (
        <CartClient
          items={cart.items.map((item) => ({
            id: item.id,
            productId: item.productId,
            quantity: item.quantity,
            subtotalCents: item.subtotalCents,
            product: {
              id: item.product.id,
              name: item.product.name,
              priceCents: item.product.priceCents,
              stock: item.product.stock,
              isActive: item.product.isActive,
              imageUrl: item.product.imageUrl,
            },
          }))}
          totalCents={cart.totalCents}
          defaultReceiver={{
            receiverName: DEFAULT_RECEIVER.receiverName,
            receiverPhone: DEFAULT_RECEIVER.receiverPhone,
            receiverAddress: DEFAULT_RECEIVER.receiverAddress,
          }}
        />
      )}
    </main>
  );
}
