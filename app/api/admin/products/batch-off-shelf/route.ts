import { revalidatePath } from 'next/cache';
import { requireAdminApi } from '@/lib/auth/api-guard';
import { apiFailure, apiSuccess, adminApiErrorResponse } from '@/lib/api-response';
import { batchOffShelfProducts } from '@/lib/services/batch.ts';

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
    const result = await batchOffShelfProducts(auth.user, ids);
    revalidatePath('/');
    revalidatePath('/products', 'layout');
    revalidatePath('/', 'layout');
    return apiSuccess(
      result,
      200,
      `批量下架完成：成功 ${result.succeededCount} 件，跳过 ${result.skippedCount} 件`,
    );
  } catch (error) {
    return adminApiErrorResponse(error);
  }
}
