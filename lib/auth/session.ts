import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { SESSION_COOKIE_NAME, USER_ROLES, type UserRole } from '@/lib/constants';

export type SafeUser = {
  id: number;
  username: string;
  role: UserRole;
};

export const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

export function sessionCookieOptions(expires: Date) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    expires,
  };
}

// 仅可在 Server Action 或 Route Handler 中调用（会写 Cookie）
export async function createSessionForUser(userId: number): Promise<void> {
  const token = randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);
  await prisma.session.create({
    data: { token, userId, expiresAt },
  });
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, sessionCookieOptions(expiresAt));
}

function toSafeUser(user: { id: number; username: string; role: string }): SafeUser {
  const role = (USER_ROLES as readonly string[]).includes(user.role)
    ? (user.role as UserRole)
    : 'CUSTOMER';
  return { id: user.id, username: user.username, role };
}

export async function getCurrentUser(): Promise<SafeUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const session = await prisma.session.findUnique({
    where: { token },
    include: { user: true },
  });
  if (!session) return null;

  if (session.expiresAt <= new Date()) {
    await prisma.session.deleteMany({ where: { id: session.id } });
    return null;
  }

  return toSafeUser(session.user);
}
