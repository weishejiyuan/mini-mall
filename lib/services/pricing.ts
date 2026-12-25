import { AdminServiceError } from './admin-error.ts';

export const MAX_PRICE_YUAN = 1_000_000;
export const MAX_PRICE_CENTS = 100_000_000;

const PRICE_MESSAGE = '价格须为 0～1,000,000 元之间的数值，最多两位小数（以元字符串传入）';

// 元字符串 -> 分整数：仅拆字符串做整数运算，严禁浮点乘法
export function parsePriceYuanToCents(input: unknown): number {
  if (typeof input !== 'string') {
    throw new AdminServiceError('VALIDATION', '价格须以元字符串传入', {
      fieldErrors: { priceYuan: '价格须以元字符串传入' },
    });
  }
  const trimmed = input.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    throw new AdminServiceError('VALIDATION', PRICE_MESSAGE, {
      fieldErrors: { priceYuan: PRICE_MESSAGE },
    });
  }

  const [yuanStr, fracRaw = ''] = trimmed.split('.');
  const yuan = Number(yuanStr);
  if (!Number.isSafeInteger(yuan) || yuan > MAX_PRICE_YUAN) {
    throw new AdminServiceError('VALIDATION', PRICE_MESSAGE, {
      fieldErrors: { priceYuan: PRICE_MESSAGE },
    });
  }
  const fracStr = fracRaw.padEnd(2, '0');
  const cents = yuan * 100 + (fracStr ? Number(fracStr) : 0);
  if (cents > MAX_PRICE_CENTS) {
    throw new AdminServiceError('VALIDATION', PRICE_MESSAGE, {
      fieldErrors: { priceYuan: PRICE_MESSAGE },
    });
  }
  return cents;
}

// 分整数 -> 元字符串（预填编辑表单用，避免浮点误差）
export function formatCentsToPriceYuan(priceCents: number): string {
  const cents = Math.trunc(priceCents);
  const yuan = Math.floor(cents / 100);
  const rest = String(cents % 100).padStart(2, '0');
  return `${yuan}.${rest}`;
}
