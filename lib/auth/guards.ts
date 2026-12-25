import { redirect } from 'next/navigation';
import { getCurrentUser, type SafeUser } from './session';

export function buildLoginRedirectUrl(currentPath: string): string {
  return `/login?next=${encodeURIComponent(currentPath)}`;
}

// 买家受保护页面首行调用：未登录重定向到 /login?next=<encodeURIComponent(currentPath)>
export async function requireBuyerPageUser(currentPath: string): Promise<SafeUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect(buildLoginRedirectUrl(currentPath));
  }
  return user;
}

export type AdminPageAccess =
  | { ok: true; user: SafeUser }
  | { ok: false };

// 后台每个 page.tsx 首行调用：未登录 redirect，CUSTOMER 返回 { ok: false }，ADMIN 返回 { ok: true, user }
export async function guardAdminPage(currentPath: string): Promise<AdminPageAccess> {
  const user = await getCurrentUser();
  if (!user) {
    redirect(buildLoginRedirectUrl(currentPath));
  }
  if (user.role !== 'ADMIN') {
    return { ok: false };
  }
  return { ok: true, user };
}

export class AdminAccessError extends Error {
  readonly code = 'FORBIDDEN' as const;
  constructor(message = '无权限执行此操作') {
    super(message);
    this.name = 'AdminAccessError';
  }
}

// 后台 DAL / Service 纯函数首行角色断言兜底（不依赖 next/headers）
export function assertAdminRole(
  user: SafeUser | null | undefined,
): asserts user is SafeUser & { role: 'ADMIN' } {
  if (!user || user.role !== 'ADMIN') {
    throw new AdminAccessError();
  }
}

// 供后台 Server Action 调用：返回统一结构，不跳转
export async function checkAdminForAction(): Promise<
  { ok: true; user: SafeUser } | { ok: false; message: string }
> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: '请先登录后再操作' };
  if (user.role !== 'ADMIN') return { ok: false, message: '无权限执行此操作' };
  return { ok: true, user };
}
