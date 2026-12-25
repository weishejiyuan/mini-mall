// 纯角色断言（无 next/* 依赖，可供 lib/services 与 node --test 直接导入）
export class AdminAccessError extends Error {
  readonly code = 'FORBIDDEN' as const;
  constructor(message = '无权限执行此操作') {
    super(message);
    this.name = 'AdminAccessError';
  }
}

export function assertAdminRole(
  user: { role: string } | null | undefined,
): asserts user is { role: string } & { role: 'ADMIN' } {
  if (!user || user.role !== 'ADMIN') {
    throw new AdminAccessError();
  }
}
