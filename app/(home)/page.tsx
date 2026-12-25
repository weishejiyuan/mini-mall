import { listCategories, listHomeProducts } from '@/lib/dal/products';
import { parseHomeFilters, type SearchParamsInput } from '@/lib/home-params';
import { ProductCard } from '@/components/product-card';
import { SearchFilter } from '@/components/search-filter';
import { StatusCard } from '@/components/ui/status-card';

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsInput>;
}) {
  const params = await searchParams;
  const filters = parseHomeFilters(params);
  const [categories, products] = await Promise.all([
    listCategories(),
    listHomeProducts(filters),
  ]);

  return (
    <main className="page-main">
      <section className="hero">
        <div>
          <h1>把日常好物，装进生活里</h1>
          <p>精选数码配件、生活日用与图书文创 · 现货速发</p>
        </div>
        <span className="hero-count">共 {products.length} 件</span>
      </section>

      <SearchFilter
        categories={categories}
        q={filters.q}
        categoryId={filters.categoryId}
        sort={filters.sort}
      />

      <div className="result-bar">
        <span data-testid="product-count">共 {products.length} 件商品</span>
      </div>

      {products.length === 0 ? (
        <StatusCard
          kind="empty"
          title="没找到相关商品"
          description="没有找到同时符合当前关键词和分类条件的商品。可以减少一个筛选条件、换个更短的关键词，或者直接清空筛选查看全部好物。"
          primaryHref="/"
          primaryLabel="清空筛选看全部"
          primaryTestId="empty-clear-all"
        />
      ) : (
        <section className="prod-grid" aria-label="商品列表">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </section>
      )}
    </main>
  );
}
