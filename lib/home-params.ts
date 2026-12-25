import { PRODUCT_SORTS, type ProductSort } from './constants';

export type SearchParamsInput = Record<
  string,
  string | string[] | undefined
>;

export type HomeFilters = {
  q: string;
  categoryId: number | null;
  sort: ProductSort;
};

function firstValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

export function parsePositiveInt(value: string | null | undefined): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const num = Number(value);
  if (!Number.isSafeInteger(num) || num <= 0) return null;
  return num;
}

export function parseHomeFilters(searchParams: SearchParamsInput): HomeFilters {
  const q = firstValue(searchParams.q).trim();
  const categoryId = parsePositiveInt(firstValue(searchParams.category));
  const rawSort = firstValue(searchParams.sort) as ProductSort;
  const sort: ProductSort = PRODUCT_SORTS.includes(rawSort)
    ? rawSort
    : 'default';

  return { q, categoryId, sort };
}

export function buildHomeHref(filters: Partial<HomeFilters>): string {
  const params = new URLSearchParams();
  if (filters.q && filters.q.trim()) {
    params.set('q', filters.q.trim());
  }
  if (filters.categoryId && filters.categoryId > 0) {
    params.set('category', String(filters.categoryId));
  }
  if (filters.sort && filters.sort !== 'default') {
    params.set('sort', filters.sort);
  }
  const qs = params.toString();
  return qs ? `/?${qs}` : '/';
}
