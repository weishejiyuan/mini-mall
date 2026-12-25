import { Prisma } from '@prisma/client';
import { prisma } from '../prisma.ts';
import { assertAdminRole } from '../auth/admin-role.ts';
import { AdminServiceError } from './admin-error.ts';
import { parsePriceYuanToCents } from './pricing.ts';

export type AdminActor = { id: number; role: string };

export type ProductInput = {
  name: string;
  description?: string;
  priceYuan: string;
  stock: number;
  categoryId: number;
  imageUrl?: string | null;
  isActive?: boolean;
};

const MAX_STOCK = 1_000_000;
const MAX_IMAGE_URL_LEN = 1000;

function validationError(message: string, field: string, fieldMessage = message): AdminServiceError {
  return new AdminServiceError('VALIDATION', message, {
    fieldErrors: { [field]: fieldMessage },
  });
}

function parseCategoryId(raw: unknown): number | null {
  let value: number;
  if (typeof raw === 'number') {
    value = raw;
  } else if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    value = Number(raw.trim());
  } else {
    return null;
  }
  if (!Number.isSafeInteger(value) || value <= 0) return null;
  return value;
}

function validateImageUrl(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') {
    throw validationError('图片地址格式不正确', 'imageUrl', '图片地址须以 /、http:// 或 https:// 开头');
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  const okPrefix = trimmed.startsWith('/') || lower.startsWith('http://') || lower.startsWith('https://');
  if (!okPrefix || lower.startsWith('javascript:') || trimmed.length > MAX_IMAGE_URL_LEN) {
    throw validationError('图片地址不合法', 'imageUrl', '图片地址须以 /、http:// 或 https:// 开头');
  }
  return trimmed;
}

async function normalizeProductFields(input: unknown, defaultIsActive: boolean) {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const fieldErrors: Record<string, string> = {};

  let name = '';
  if (typeof raw.name !== 'string' || raw.name.trim().length < 1 || raw.name.trim().length > 50) {
    fieldErrors.name = '商品名称须为 1～50 个字';
  } else {
    name = raw.name.trim();
  }

  let description = '';
  if (raw.description !== undefined) {
    if (typeof raw.description !== 'string' || raw.description.length > 1000) {
      fieldErrors.description = '商品描述不能超过 1000 字';
    } else {
      description = raw.description;
    }
  }

  let priceCents = 0;
  try {
    priceCents = parsePriceYuanToCents(raw.priceYuan);
  } catch (error) {
    if (error instanceof AdminServiceError) {
      fieldErrors.priceYuan = error.fieldErrors?.priceYuan ?? error.message;
    } else {
      throw error;
    }
  }

  if (typeof raw.stock !== 'number' || !Number.isInteger(raw.stock) || raw.stock < 0 || raw.stock > MAX_STOCK) {
    fieldErrors.stock = '库存须为 0～1,000,000 之间的整数';
  }
  const stock = typeof raw.stock === 'number' ? raw.stock : 0;

  const categoryId = parseCategoryId(raw.categoryId);
  if (!categoryId) {
    fieldErrors.categoryId = '请选择有效的商品分类';
  } else {
    const category = await prisma.category.findUnique({ where: { id: categoryId } });
    if (!category) {
      fieldErrors.categoryId = '所选分类不存在';
    }
  }

  let imageUrl: string | null = null;
  try {
    imageUrl = validateImageUrl(raw.imageUrl);
  } catch (error) {
    if (error instanceof AdminServiceError) {
      fieldErrors.imageUrl = error.fieldErrors?.imageUrl ?? error.message;
    } else {
      throw error;
    }
  }

  let isActive = defaultIsActive;
  if (raw.isActive !== undefined) {
    if (typeof raw.isActive !== 'boolean') {
      fieldErrors.isActive = '上下架状态须为布尔值';
    } else {
      isActive = raw.isActive;
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    const summary = fieldErrors.name
      ? '商品信息校验未通过：请检查名称及其他标红字段'
      : Object.values(fieldErrors)[0] || '请检查表单中的错误项';
    throw new AdminServiceError('VALIDATION', summary, { fieldErrors });
  }

  return { name, description, priceCents, stock, categoryId: categoryId!, imageUrl, isActive };
}

export async function createProduct(actor: AdminActor, input: unknown): Promise<{ id: number }> {
  assertAdminRole(actor);
  const data = await normalizeProductFields(input, true);
  const product = await prisma.product.create({ data });
  return { id: product.id };
}

export async function updateProduct(actor: AdminActor, id: number, input: unknown): Promise<void> {
  assertAdminRole(actor);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new AdminServiceError('NOT_FOUND', '商品不存在');
  }
  const existing = await prisma.product.findUnique({ where: { id } });
  if (!existing) {
    throw new AdminServiceError('NOT_FOUND', '商品不存在');
  }
  const data = await normalizeProductFields(input, existing.isActive);
  await prisma.product.update({
    where: { id },
    data: {
      name: data.name,
      description: data.description,
      priceCents: data.priceCents,
      stock: data.stock,
      categoryId: data.categoryId,
      imageUrl: data.imageUrl,
      isActive: data.isActive,
    },
  });
}

export async function deleteProduct(actor: AdminActor, id: number): Promise<void> {
  assertAdminRole(actor);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new AdminServiceError('NOT_FOUND', '商品不存在');
  }
  const existing = await prisma.product.findUnique({ where: { id } });
  if (!existing) {
    throw new AdminServiceError('NOT_FOUND', '商品不存在');
  }
  const referenceCount = await prisma.orderItem.count({ where: { productId: id } });
  if (referenceCount > 0) {
    throw new AdminServiceError('CONFLICT', '该商品已被订单引用，禁止删除');
  }
  try {
    await prisma.product.delete({ where: { id } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
      throw new AdminServiceError('CONFLICT', '该商品已被订单引用，禁止删除');
    }
    throw error;
  }
}
