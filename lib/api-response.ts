import { NextResponse } from 'next/server';
import { AdminServiceError } from './services/admin-error.ts';
import { AdminAccessError } from './auth/admin-role.ts';

export function apiSuccess<T = unknown>(data?: T, status = 200, message?: string) {
  return NextResponse.json(
    {
      ok: true,
      ...(message !== undefined ? { message } : {}),
      ...(data !== undefined ? { data } : {}),
    },
    { status },
  );
}

export function apiFailure(
  message: string,
  status: number,
  fieldErrors?: Record<string, string>,
) {
  return NextResponse.json(
    {
      ok: false,
      message,
      ...(fieldErrors ? { fieldErrors } : {}),
    },
    { status },
  );
}

export function parsePositiveIntParam(raw: string | number): number | null {
  if (typeof raw === 'number') {
    return Number.isSafeInteger(raw) && raw > 0 ? raw : null;
  }
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return null;
  const num = Number(raw);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

// 将 Service 抛出的业务错误映射为 spec 第 6/7 节 HTTP 状态码，未知错误统一 500 不泄露堆栈
export function adminApiErrorResponse(error: unknown) {
  if (error instanceof AdminServiceError) {
    const status =
      error.code === 'VALIDATION' ? 400 : error.code === 'NOT_FOUND' ? 404 : 409;
    return apiFailure(error.message, status, error.fieldErrors);
  }
  if (error instanceof AdminAccessError || (error && typeof error === 'object' && (error as { code?: string }).code === 'FORBIDDEN')) {
    return apiFailure('无权限执行此操作', 403);
  }
  console.error('[admin-api] 未预期的服务器错误:', error);
  return apiFailure('服务器内部错误，请稍后再试', 500);
}
