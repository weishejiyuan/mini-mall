import { prisma } from '../prisma.ts';
import { ServiceError } from './errors.ts';
import { TX_OPTIONS } from './tx-options.ts';

export type AddToCartInput = {
  userId: number;
  productId: unknown;
  quantity: unknown;
};

export type UpdateCartQuantityInput = {
  userId: number;
  productId: unknown;
  quantity: unknown;
};

export type RemoveCartItemInput = {
  userId: number;
  productId: unknown;
};

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export async function addToCart(input: AddToCartInput): Promise<void> {
  const productId = input?.productId;
  const quantity = input?.quantity;
  if (!isPositiveInt(productId)) {
    throw new ServiceError('VALIDATION', '商品 ID 不合法');
  }
  if (!isPositiveInt(quantity)) {
    throw new ServiceError('VALIDATION', '加购数量须为不小于 1 的整数');
  }
  const { userId } = input;

  await prisma.$transaction(async (tx) => {
    const product = await tx.product.findUnique({ where: { id: productId } });
    if (!product || !product.isActive) {
      throw new ServiceError('INACTIVE', '商品不存在或已下架');
    }

    const existing = await tx.cartItem.findUnique({
      where: { userId_productId: { userId, productId } },
    });
    const nextQuantity = (existing?.quantity ?? 0) + quantity;
    if (nextQuantity > product.stock) {
      throw new ServiceError('STOCK', `库存不足，当前仅剩 ${product.stock} 件`);
    }

    await tx.cartItem.upsert({
      where: { userId_productId: { userId, productId } },
      update: { quantity: nextQuantity },
      create: { userId, productId, quantity },
    });
  }, TX_OPTIONS);
}

export async function updateCartQuantity(input: UpdateCartQuantityInput): Promise<void> {
  const productId = input?.productId;
  const quantity = input?.quantity;
  if (!isPositiveInt(productId)) {
    throw new ServiceError('VALIDATION', '商品 ID 不合法');
  }
  if (!isPositiveInt(quantity)) {
    throw new ServiceError('VALIDATION', '数量至少为 1');
  }
  const { userId } = input;

  await prisma.$transaction(async (tx) => {
    const existing = await tx.cartItem.findUnique({
      where: { userId_productId: { userId, productId } },
      include: { product: true },
    });
    if (!existing) {
      throw new ServiceError('CONFLICT', '购物车中不存在该商品');
    }
    if (!existing.product.isActive) {
      throw new ServiceError('INACTIVE', '商品已下架');
    }
    if (quantity > existing.product.stock) {
      throw new ServiceError(
        'STOCK',
        `库存不足，当前仅剩 ${existing.product.stock} 件`,
      );
    }

    await tx.cartItem.update({
      where: { id: existing.id },
      data: { quantity },
    });
  }, TX_OPTIONS);
}

export async function removeCartItem(input: RemoveCartItemInput): Promise<void> {
  const productId = input?.productId;
  if (!isPositiveInt(productId)) {
    throw new ServiceError('VALIDATION', '商品 ID 不合法');
  }
  const { userId } = input;

  await prisma.cartItem.deleteMany({
    where: { userId, productId },
  });
}
