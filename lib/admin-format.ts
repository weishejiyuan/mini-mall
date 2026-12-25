// 后台展示层本地时间格式化：YYYY-MM-DD HH:mm:ss（精确到秒、本地时区），纯函数无 Next 依赖
export function formatAdminDateTime(input: Date | string | number): string {
  const date = input instanceof Date ? input : new Date(input);
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const hh = pad(date.getHours());
  const mm = pad(date.getMinutes());
  const ss = pad(date.getSeconds());
  return `${y}-${m}-${d} ${hh}:${mm}:${ss}`;
}
