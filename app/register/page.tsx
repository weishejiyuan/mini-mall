import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/session';
import { RegisterForm } from '@/components/register-form';

export default async function RegisterPage() {
  const user = await getCurrentUser();
  if (user) redirect('/');

  return (
    <main className="auth-page">
      <div className="auth-card">
        <Link href="/" className="brand-logo">Mini <span>Mall</span></Link>
        <h1>注册账号</h1>
        <p className="auth-subtitle">创建普通买家账号，开启好物之旅</p>
        <RegisterForm />
      </div>
    </main>
  );
}
