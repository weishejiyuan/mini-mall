import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

export type CartItemWithProduct = Prisma.CartItemGetPayload<{
  include: { product: true };
}>;

export type CartRow = {
  id: number;
  productId: number;
  quantity: number;
  subtotalCents: number;
  product: CartItemWithProduct['product'];
};

export type CartSummary = {
  items: CartRow[];
  totalCents: number;
  totalQuantity: number;
};

export async function getCartCountForUser(userId: number): Promise<number> {
  if (!Number.isSafeInteger(userId) || userId <= 0) return 0;
  const result = await prisma.cartItem.aggregate({
    where: { userId },
    _sum: { quantity: true },
  });
  return result._sum.quantity ?? 0;
}

export async function getCartForUser(userId: number): Promise<CartSummary> {
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    return { items: [], totalCents: 0, totalQuantity: 0 };
  }
  const rows = await prisma.cartItem.findMany({
    where: { userId },
    include: { product: true },
    orderBy: { id: 'asc' },
  });

  const items: CartRow[] = rows.map((row) => ({
    id: row.id,
    productId: row.productId,
    quantity: row.quantity,
    subtotalCents: row.product.priceCents * row.quantity,
    product: row.product,
  }));

  const totalCents = items.reduce((sum, item) => sum + item.subtotalCents, 0);
  const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0);

  return { items, totalCents, totalQuantity };
}
