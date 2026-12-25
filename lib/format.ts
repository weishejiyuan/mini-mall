export function formatPrice(priceCents: number): string {
  const negative = priceCents < 0;
  const abs = Math.abs(Math.trunc(priceCents));
  const yuan = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2, '0');
  return `${negative ? '-' : ''}¥${yuan}.${cents}`;
}
