// 本地时间格式化：YYYY-MM-DD HH:mm:ss（精确到秒、本地时区），纯函数无 Next 依赖
export function formatDateTime(input: Date | string | number): string {
  const value = input instanceof Date ? input : new Date(input);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const year = String(value.getFullYear()).padStart(4, '0');
  return `${year}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())} ${pad2(value.getHours())}:${pad2(value.getMinutes())}:${pad2(value.getSeconds())}`;
}
