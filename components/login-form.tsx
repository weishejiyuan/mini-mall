'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { loginAction, type AuthActionState } from '@/app/actions/auth';
import { LoadingOverlay } from '@/components/ui/loading-overlay';

export function LoginForm({ next }: { next: string }) {
  const [state, formAction, isPending] = useActionState<AuthActionState | null, FormData>(
    loginAction,
    null,
  );
  const fieldErrors = state && !state.ok ? state.fieldErrors : undefined;
  const warningMessage = state && !state.ok && !fieldErrors ? state.message : '';

  return (
    <form action={formAction} className="auth-form" noValidate>
      {isPending ? <LoadingOverlay /> : null}
      {warningMessage ? (
        <div className="auth-warning" role="alert" data-testid="auth-warning">
          {warningMessage}
        </div>
      ) : null}

      <input type="hidden" name="next" value={next} />

      <div className="auth-field">
        <label htmlFor="login-username">用户名</label>
        <input
          id="login-username"
          type="text"
          name="username"
          className={`auth-input${fieldErrors?.username ? ' is-error' : ''}`}
          placeholder="请输入用户名"
          autoComplete="username"
          aria-invalid={Boolean(fieldErrors?.username)}
          data-testid="login-username"
        />
        {fieldErrors?.username ? (
          <p className="auth-field-error">{fieldErrors.username}</p>
        ) : null}
      </div>

      <div className="auth-field">
        <label htmlFor="login-password">密码</label>
        <input
          id="login-password"
          type="password"
          name="password"
          className={`auth-input${fieldErrors?.password ? ' is-error' : ''}`}
          placeholder="请输入密码"
          autoComplete="current-password"
          aria-invalid={Boolean(fieldErrors?.password)}
          data-testid="login-password"
        />
        {fieldErrors?.password ? (
          <p className="auth-field-error">{fieldErrors.password}</p>
        ) : null}
      </div>

      <button
        type="submit"
        className="btn btn-primary auth-submit"
        disabled={isPending}
        aria-busy={isPending}
        data-testid="auth-submit"
      >
        {isPending ? '正在登录…' : '登录'}
      </button>

      <p className="auth-switch">
        还没有账号？
        <Link href="/register">
          立即注册
        </Link>
      </p>
    </form>
  );
}
