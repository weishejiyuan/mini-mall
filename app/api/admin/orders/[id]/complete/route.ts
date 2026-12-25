import { requireAdminApi } from '@/lib/auth/api-guard';
import { apiFailure, apiSuccess, adminApiErrorResponse, parsePositiveIntParam } from '@/lib/api-response';
import { completeOrderByAdmin } from '@/lib/services/admin-order.ts';

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(_request: Request, { params }: RouteContext) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const { id: rawId } = await params;
  const id = parsePositiveIntParam(rawId);
  if (id === null) {
    return apiFailure('订单 ID 不合法，须为正整数', 400);
  }

  try {
    await completeOrderByAdmin(auth.user, id);
    return apiSuccess(undefined, 200);
  } catch (error) {
    return adminApiErrorResponse(error);
  }
}
