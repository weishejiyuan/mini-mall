import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/session';
import { LoginForm } from '@/components/login-form';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (user) redirect('/');

  const params = await searchParams;
  const rawNext = params.next;
  const nextStr = Array.isArray(rawNext) ? rawNext[0] ?? '' : rawNext ?? '';

  return (
    <main className="auth-page">
      <div className="auth-card">
        <Link href="/" className="brand-logo">Mini <span>Mall</span></Link>
        <h1>登录账号</h1>
        <p className="auth-subtitle">欢迎回来，登录后继续选购日常好物</p>
        <LoginForm next={nextStr} />
      </div>
    </main>
  );
}
