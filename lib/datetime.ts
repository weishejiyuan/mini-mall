export function formatDateTime(date: Date | string): string {
  const value = date instanceof Date ? date : new Date(date);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const year = String(value.getFullYear()).padStart(4, '0');
  return `${year}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())} ${pad2(value.getHours())}:${pad2(value.getMinutes())}:${pad2(value.getSeconds())}`;
}
