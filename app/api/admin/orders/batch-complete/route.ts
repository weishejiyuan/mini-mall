import { requireAdminApi } from '@/lib/auth/api-guard';
import { apiFailure, apiSuccess, adminApiErrorResponse } from '@/lib/api-response';
import { batchCompleteOrders } from '@/lib/services/batch.ts';

export async function POST(request: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiFailure('请求体须为合法 JSON', 400);
  }
  const ids = body && typeof body === 'object'
    ? (body as Record<string, unknown>).ids
    : undefined;

  try {
    const result = await batchCompleteOrders(auth.user, ids);
    return apiSuccess(
      result,
      200,
      `批量标记完成：成功 ${result.succeededCount} 笔，跳过 ${result.skippedCount} 笔`,
    );
  } catch (error) {
    return adminApiErrorResponse(error);
  }
}
