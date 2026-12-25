import { requireAdminApi } from '@/lib/auth/api-guard';
import { apiFailure, apiSuccess, adminApiErrorResponse, parsePositiveIntParam } from '@/lib/api-response';
import { updateCategory, deleteCategory } from '@/lib/services/category.ts';

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: RouteContext) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const { id: rawId } = await params;
  const id = parsePositiveIntParam(rawId);
  if (id === null) {
    return apiFailure('分类 ID 不合法，须为正整数', 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiFailure('请求体须为合法 JSON', 400);
  }

  try {
    await updateCategory(auth.user, id, body);
    return apiSuccess(undefined, 200);
  } catch (error) {
    return adminApiErrorResponse(error);
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const { id: rawId } = await params;
  const id = parsePositiveIntParam(rawId);
  if (id === null) {
    return apiFailure('分类 ID 不合法，须为正整数', 400);
  }

  try {
    await deleteCategory(auth.user, id);
    return apiSuccess(undefined, 200);
  } catch (error) {
    return adminApiErrorResponse(error);
  }
}
