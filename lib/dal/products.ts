import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import type { HomeFilters } from '@/lib/home-params';
import type { ProductSort } from '@/lib/constants';

export type ProductWithCategory = Prisma.ProductGetPayload<{
  include: { category: true };
}>;

export type CategoryItem = Prisma.CategoryGetPayload<object>;

function buildOrderBy(sort: ProductSort): Prisma.ProductOrderByWithRelationInput[] {
  switch (sort) {
    case 'price_asc':
      return [{ priceCents: 'asc' }, { id: 'asc' }];
    case 'price_desc':
      return [{ priceCents: 'desc' }, { id: 'asc' }];
    default:
      return [{ id: 'asc' }];
  }
}

export async function listCategories(): Promise<CategoryItem[]> {
  return prisma.category.findMany({ orderBy: { id: 'asc' } });
}

export async function listHomeProducts(
  filters: HomeFilters,
): Promise<ProductWithCategory[]> {
  return prisma.product.findMany({
    where: {
      ...(filters.q ? { name: { contains: filters.q } } : {}),
      ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
    },
    include: { category: true },
    orderBy: buildOrderBy(filters.sort),
  });
}

export async function getProductById(
  id: number,
): Promise<ProductWithCategory | null> {
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return prisma.product.findUnique({
    where: { id },
    include: { category: true },
  });
}
