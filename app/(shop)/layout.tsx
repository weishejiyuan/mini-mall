import { TopBar } from '@/components/top-bar';
import { getCurrentUser } from '@/lib/auth/session';

export default async function ShopLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  return (
    <>
      <TopBar user={user ? { username: user.username, role: user.role } : null} />
      {children}
    </>
  );
}
