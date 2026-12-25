'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { SESSION_COOKIE_NAME } from '@/lib/constants';
import { hashPassword, verifyPassword } from '@/lib/auth/password';
import { createSessionForUser } from '@/lib/auth/session';
import { safeNext } from '@/lib/auth/next';

export type AuthActionState =
  | { ok: true }
  | {
      ok: false;
      message: string;
      fieldErrors?: Record<string, string>;
      reason?: 'VALIDATION' | 'AUTH' | 'CONFLICT';
    };

const DUMMY_PASSWORD_HASH =
  'f6a2c828c8eee59a4994d699802a1c7f:1a2693f4a44645d2e0e2124ba8b51eb7965d093341eaa9592d5f0cbfc1520246990b1ea3eb0133d00f3dbdc9a7189ac106daf084a8c69b6c66a6b35598cd1b3b';

export async function loginAction(
  _prevState: AuthActionState | null,
  formData: FormData,
): Promise<AuthActionState> {
  let redirectTo: string | null = null;
  try {
    const username = String(formData.get('username') ?? '').trim();
    const password = String(formData.get('password') ?? '');
    if (!username || !password) {
      return { ok: false, message: '请输入用户名和密码', reason: 'VALIDATION' };
    }

    const user = await prisma.user.findUnique({ where: { username } });
    const valid = await verifyPassword(
      password,
      user ? user.passwordHash : DUMMY_PASSWORD_HASH,
    );
    if (!user || !valid) {
      return { ok: false, message: '用户名或密码错误', reason: 'AUTH' };
    }

    await createSessionForUser(user.id);
    redirectTo = safeNext(String(formData.get('next') ?? ''));
  } catch {
    return { ok: false, message: '登录服务暂时出错，请稍后重试' };
  }

  if (redirectTo) redirect(redirectTo);
  return { ok: false, message: '登录服务暂时出错，请稍后重试' };
}

const USERNAME_PATTERN = /^[\u4e00-\u9fa5A-Za-z0-9]{3,20}$/;

export async function registerAction(
  _prevState: AuthActionState | null,
  formData: FormData,
): Promise<AuthActionState> {
  let redirectTo: string | null = null;
  try {
    const username = String(formData.get('username') ?? '').trim();
    const password = String(formData.get('password') ?? '');
    const confirmPassword = String(formData.get('confirmPassword') ?? '');

    const fieldErrors: Record<string, string> = {};
    if (!USERNAME_PATTERN.test(username)) {
      fieldErrors.username = '用户名须为 3–20 位中文、字母或数字，且不能包含空格';
    }
    if (password.length < 6) {
      fieldErrors.password = '密码至少 6 位';
    }
    if (Object.keys(fieldErrors).length > 0) {
      return { ok: false, message: '请检查标红的表单字段', fieldErrors, reason: 'VALIDATION' };
    }
    if (password !== confirmPassword) {
      return { ok: false, message: '两次输入的密码不一致', reason: 'VALIDATION' };
    }

    const existing = await prisma.user.findUnique({
      where: { username },
      select: { id: true },
    });
    if (existing) {
      return { ok: false, message: '该用户名已被注册', reason: 'CONFLICT' };
    }

    const passwordHash = await hashPassword(password);
    const created = await prisma.user.create({
      data: { username, passwordHash, role: 'CUSTOMER' },
    });
    await createSessionForUser(created.id);
    redirectTo = '/';
  } catch (err) {
    if ((err as { code?: string } | null)?.code === 'P2002') {
      return { ok: false, message: '该用户名已被注册', reason: 'CONFLICT' };
    }
    return { ok: false, message: '注册服务暂时出错，请稍后重试' };
  }

  if (redirectTo) redirect(redirectTo);
  return { ok: false, message: '注册服务暂时出错，请稍后重试' };
}

export async function logoutAction(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  try {
    if (token) {
      await prisma.session.deleteMany({ where: { token } });
    }
  } finally {
    cookieStore.delete(SESSION_COOKIE_NAME);
  }
  redirect('/');
}
