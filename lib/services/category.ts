import { Prisma } from '@prisma/client';
import { prisma } from '../prisma.ts';
import { assertAdminRole } from '../auth/admin-role.ts';
import { AdminServiceError } from './admin-error.ts';

export type CategoryActor = { id: number; role: string };

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

function validateCategoryName(input: unknown): string {
  const raw = input && typeof input === 'object' ? (input as Record<string, unknown>).name : undefined;
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  const length = Array.from(trimmed).length;
  if (length < 1 || length > 20) {
    throw new AdminServiceError('VALIDATION', '分类名称须为 1～20 个字', {
      fieldErrors: { name: '分类名称须为 1～20 个字' },
    });
  }
  return trimmed;
}

export async function createCategory(actor: CategoryActor, input: unknown): Promise<{ id: number }> {
  assertAdminRole(actor);
  const name = validateCategoryName(input);
  const duplicate = await prisma.category.findUnique({ where: { name } });
  if (duplicate) {
    throw new AdminServiceError('CONFLICT', '分类名称已存在');
  }
  try {
    const created = await prisma.category.create({ data: { name } });
    return { id: created.id };
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AdminServiceError('CONFLICT', '分类名称已存在');
    }
    throw error;
  }
}

export async function updateCategory(actor: CategoryActor, id: number, input: unknown): Promise<void> {
  assertAdminRole(actor);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new AdminServiceError('NOT_FOUND', '分类不存在');
  }
  const existing = await prisma.category.findUnique({ where: { id } });
  if (!existing) {
    throw new AdminServiceError('NOT_FOUND', '分类不存在');
  }
  const name = validateCategoryName(input);
  const duplicate = await prisma.category.findFirst({ where: { name, id: { not: id } } });
  if (duplicate) {
    throw new AdminServiceError('CONFLICT', '分类名称已存在');
  }
  try {
    await prisma.category.update({ where: { id }, data: { name } });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AdminServiceError('CONFLICT', '分类名称已存在');
    }
    throw error;
  }
}

export async function deleteCategory(actor: CategoryActor, id: number): Promise<void> {
  assertAdminRole(actor);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new AdminServiceError('NOT_FOUND', '分类不存在');
  }
  const existing = await prisma.category.findUnique({ where: { id } });
  if (!existing) {
    throw new AdminServiceError('NOT_FOUND', '分类不存在');
  }
  const productCount = await prisma.product.count({ where: { categoryId: id } });
  if (productCount > 0) {
    throw new AdminServiceError('CONFLICT', '该分类下还有商品，不能删除');
  }
  try {
    await prisma.category.delete({ where: { id } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
      throw new AdminServiceError('CONFLICT', '该分类下还有商品，不能删除');
    }
    throw error;
  }
}
