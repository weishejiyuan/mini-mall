export function formatPrice(priceCents: number): string {
  const negative = priceCents < 0;
  const abs = Math.abs(Math.trunc(priceCents));
  const yuan = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2, '0');
  return `${negative ? '-' : ''}¥${yuan}.${cents}`;
}

// 分整数 -> 元字符串（预填编辑表单用，避免浮点误差）
export function formatCentsToPriceYuan(priceCents: number): string {
  const cents = Math.trunc(priceCents);
  const yuan = Math.floor(cents / 100);
  const rest = String(cents % 100).padStart(2, '0');
  return `${yuan}.${rest}`;
}
