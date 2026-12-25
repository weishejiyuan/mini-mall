import { NextResponse } from 'next/server';
import { getCurrentUser, type SafeUser } from './session';

export type AdminApiAccess =
  | { ok: true; user: SafeUser }
  | { ok: false; response: NextResponse };

// Route Handler 鉴权首行调用：不写 Cookie，401/403 均在任何业务写库前返回
// 用法：const auth = await requireAdminApi(); if (!auth.ok) return auth.response;
export async function requireAdminApi(): Promise<AdminApiAccess> {
  const user = await getCurrentUser();
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, message: '请先登录后再操作' },
        { status: 401 },
      ),
    };
  }
  if (user.role !== 'ADMIN') {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, message: '无权限执行此操作' },
        { status: 403 },
      ),
    };
  }
  return { ok: true, user };
}
