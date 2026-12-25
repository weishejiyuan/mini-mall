import { requireAdminApi } from '@/lib/auth/api-guard';
import { apiFailure, apiSuccess, adminApiErrorResponse } from '@/lib/api-response';
import { createProduct } from '@/lib/services/product.ts';

export async function POST(request: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiFailure('请求体须为合法 JSON', 400);
  }

  try {
    const { id } = await createProduct(auth.user, body);
    return apiSuccess({ id }, 201);
  } catch (error) {
    return adminApiErrorResponse(error);
  }
}
