'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { registerAction, type AuthActionState } from '@/app/actions/auth';
import { LoadingOverlay } from '@/components/ui/loading-overlay';

export function RegisterForm() {
  const [state, formAction, isPending] = useActionState<AuthActionState | null, FormData>(
    registerAction,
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

      <div className="auth-field">
        <label htmlFor="register-username">用户名</label>
        <input
          id="register-username"
          type="text"
          name="username"
          className={`auth-input${fieldErrors?.username ? ' is-error' : ''}`}
          placeholder="3–20 位中文、字母或数字"
          autoComplete="username"
          aria-invalid={Boolean(fieldErrors?.username)}
          data-testid="register-username"
        />
        {fieldErrors?.username ? (
          <p className="auth-field-error" data-testid="field-error-username">
            {fieldErrors.username}
          </p>
        ) : null}
      </div>

      <div className="auth-field">
        <label htmlFor="register-password">密码</label>
        <input
          id="register-password"
          type="password"
          name="password"
          className={`auth-input${fieldErrors?.password ? ' is-error' : ''}`}
          placeholder="至少 6 位密码"
          autoComplete="new-password"
          aria-invalid={Boolean(fieldErrors?.password)}
          data-testid="register-password"
        />
        {fieldErrors?.password ? (
          <p className="auth-field-error" data-testid="field-error-password">
            {fieldErrors.password}
          </p>
        ) : null}
      </div>

      <div className="auth-field">
        <label htmlFor="register-confirm">确认密码</label>
        <input
          id="register-confirm"
          type="password"
          name="confirmPassword"
          className="auth-input"
          placeholder="再次输入密码"
          autoComplete="new-password"
          data-testid="register-confirm-password"
        />
      </div>

      <button
        type="submit"
        className="btn btn-primary auth-submit"
        disabled={isPending}
        aria-busy={isPending}
        data-testid="auth-submit"
      >
        {isPending ? '正在注册…' : '注册'}
      </button>

      <p className="auth-switch">
        已有账号？
        <Link href="/login">去登录</Link>
      </p>
    </form>
  );
}
