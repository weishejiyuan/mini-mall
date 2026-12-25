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

// 纯函数已抽取到 ./admin-role.ts，此处保持原有导出不变
export { AdminAccessError, assertAdminRole } from './admin-role';

// 供后台 Server Action 调用：返回统一结构，不跳转
export async function checkAdminForAction(): Promise<
  { ok: true; user: SafeUser } | { ok: false; message: string }
> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: '请先登录后再操作' };
  if (user.role !== 'ADMIN') return { ok: false, message: '无权限执行此操作' };
  return { ok: true, user };
}
