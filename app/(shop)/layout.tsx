import { TopBar } from '@/components/top-bar';
import { getCurrentUser } from '@/lib/auth/session';
import { getCartCountForUser } from '@/lib/dal/cart';

export default async function ShopLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  const cartCount = user ? await getCartCountForUser(user.id) : undefined;
  return (
    <>
      <TopBar
        user={user ? { username: user.username, role: user.role } : null}
        cartCount={cartCount}
      />
      {children}
    </>
  );
}
