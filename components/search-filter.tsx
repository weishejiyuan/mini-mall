'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { CategoryItem } from '@/lib/dal/products';
import { buildHomeHref } from '@/lib/home-params';
import { PRODUCT_SORTS, type ProductSort } from '@/lib/constants';

export function SearchFilter({
  categories,
  q,
  categoryId,
  sort,
}: {
  categories: CategoryItem[];
  q: string;
  categoryId: number | null;
  sort: ProductSort;
}) {
  const router = useRouter();
  const [keyword, setKeyword] = useState(q);

  useEffect(() => {
    setKeyword(q);
  }, [q]);

  function pushWith(overrides: Partial<{ q: string; categoryId: number | null; sort: ProductSort }>) {
    const next = {
      // 以输入框当前内容为准：清空关键词后点分类/排序/「全部」时不会把旧的 q 带回来
      q: overrides.q !== undefined ? overrides.q : keyword.trim(),
      categoryId: overrides.categoryId !== undefined ? overrides.categoryId : categoryId,
      sort: overrides.sort !== undefined ? overrides.sort : sort,
    };
    router.push(buildHomeHref(next));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    pushWith({ q: keyword.trim() });
  }

  return (
    <section className="filter-card" aria-label="商品筛选">
      <div className="filter-grid">
        <form className="search-form" role="search" onSubmit={handleSubmit}>
          <input
            type="search"
            className="search-input"
            placeholder="搜索商品名称，如：耳机、马克杯…"
            aria-label="搜索商品关键词"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            data-testid="search-input"
          />
          <button
            type="submit"
            className="btn btn-primary"
            data-testid="search-submit"
          >
            搜索
          </button>
        </form>

        <select
          className="filter-select"
          aria-label="排序方式"
          value={sort}
          onChange={(event) => {
            const value = event.target.value as ProductSort;
            if (PRODUCT_SORTS.includes(value)) {
              pushWith({ sort: value });
            }
          }}
          data-testid="sort-select"
        >
          <option value="default">默认排序</option>
          <option value="price_asc">价格从低到高</option>
          <option value="price_desc">价格从高到低</option>
        </select>
      </div>

      <div className="filter-meta">
        <div className="seg-track" role="group" aria-label="按分类筛选">
          <button
            type="button"
            className={`seg-pill ${categoryId === null ? 'active' : ''}`}
            data-testid="category-pill"
            data-category-id="all"
            onClick={() => pushWith({ categoryId: null })}
          >
            全部
          </button>
          {categories.map((category) => (
            <button
              key={category.id}
              type="button"
              className={`seg-pill ${categoryId === category.id ? 'active' : ''}`}
              data-testid="category-pill"
              data-category-id={category.id}
              onClick={() => pushWith({ categoryId: category.id })}
            >
              {category.name}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="clear-link"
          onClick={() => router.push('/')}
          data-testid="clear-filters"
        >
          清空筛选
        </button>
      </div>
    </section>
  );
}
