import Link from 'next/link';
import { guardAdminPage } from '@/lib/auth/guards';
import { ForbiddenCard } from '@/components/forbidden-card';
import { ProductImage } from '@/components/product-image';
import { formatPrice } from '@/lib/format';
import { listCategories } from '@/lib/dal/products';
import { listAdminProducts } from '@/lib/dal/admin';
import { DeleteProductButton } from '@/components/admin/delete-product-button';
import { ProductShelfButton } from '@/components/admin/product-shelf-button';
import {
  BatchSelectionProvider,
  BatchRowCheckbox,
  BatchTableRow,
  BatchTableWrapper,
} from '@/components/admin/batch-selection';
import { BatchActionBar, BatchHeaderCheckbox } from '@/components/admin/batch-action-bar';

function firstString(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const access = await guardAdminPage('/admin/products');
  if (!access.ok) {
    return <ForbiddenCard />;
  }

  const sp = await searchParams;
  const q = firstString(sp.q).trim();
  const rawCategory = firstString(sp.category).trim();
  const categoryId = /^\d+$/.test(rawCategory) && Number.isSafeInteger(Number(rawCategory)) && Number(rawCategory) > 0
    ? Number(rawCategory)
    : null;

  const [products, categories] = await Promise.all([
    listAdminProducts(access.user, { q: q || undefined, categoryId }),
    listCategories(),
  ]);

  return (
    <div className="admin-products-page" data-testid="admin-products-page">
      <div className="admin-page-head">
        <div>
          <h1>商品管理</h1>
          <p className="admin-page-sub" data-testid="admin-product-count">共 {products.length} 件商品</p>
        </div>
        <Link href="/admin/products/new" className="btn btn-primary admin-new-btn" data-testid="new-product-link">
          + 新建商品
        </Link>
      </div>

      <form action="/admin/products" method="get" className="admin-filter-bar" data-testid="admin-filter-form">
        <input
          type="text"
          name="q"
          defaultValue={q}
          placeholder="按商品名称关键词筛选"
          className="admin-filter-input"
          data-testid="admin-filter-q"
          aria-label="商品名称关键词"
        />
        <select
          name="category"
          defaultValue={categoryId ? String(categoryId) : ''}
          className="admin-filter-select"
          data-testid="admin-filter-category"
          aria-label="按分类筛选"
        >
          <option value="">全部分类</option>
          {categories.map((cat) => (
            <option key={cat.id} value={String(cat.id)}>
              {cat.name}
            </option>
          ))}
        </select>
        <button type="submit" className="btn btn-primary admin-filter-btn" data-testid="admin-filter-submit">
          筛选
        </button>
        <Link href="/admin/products" className="btn btn-outline admin-filter-reset" data-testid="admin-filter-reset">
          重置
        </Link>
      </form>

      <BatchSelectionProvider
        viewIds={products.map((product) => product.id)}
        filterKey={`${q}|${categoryId ?? ''}`}
      >
        <BatchActionBar entity="products" />
        <BatchTableWrapper>
          <table className="admin-table" data-testid="admin-products-table">
            <thead>
              <tr>
                <th className="batch-check-cell">
                  <BatchHeaderCheckbox />
                </th>
                <th>小图</th>
                <th>名称</th>
                <th>分类</th>
                <th>价格</th>
                <th>库存</th>
                <th>上架状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {products.map((product) => (
                <BatchTableRow key={product.id} id={product.id} data-testid="admin-product-row" data-product-id={product.id}>
                  <td data-label="勾选" className="batch-check-cell">
                    <BatchRowCheckbox id={product.id} />
                  </td>
                  <td data-label="小图">
                    <ProductImage
                      src={product.imageUrl}
                      alt={product.name}
                      className="admin-thumb"
                      loading="eager"
                    />
                  </td>
                  <td data-label="名称">
                    <span className="admin-prod-name">{product.name}</span>
                  </td>
                  <td data-label="分类">{product.category?.name ?? '—'}</td>
                  <td data-label="价格">
                    <span className="price-num admin-price">{formatPrice(product.priceCents)}</span>
                  </td>
                  <td data-label="库存">{product.stock}</td>
                  <td data-label="上架状态">
                    <span className={`admin-status-pill ${product.isActive ? 'is-active' : 'is-inactive'}`}>
                      {product.isActive ? '已上架' : '已下架'}
                    </span>
                  </td>
                  <td data-label="操作">
                    <div className="admin-row-actions">
                      <ProductShelfButton
                        id={product.id}
                        name={product.name}
                        isActive={product.isActive}
                      />
                      <Link
                        href={`/admin/products/${product.id}/edit`}
                        className="admin-btn-sm admin-btn-edit"
                        data-testid="edit-product-link"
                      >
                        编辑
                      </Link>
                      <DeleteProductButton id={product.id} name={product.name} />
                    </div>
                  </td>
                </BatchTableRow>
              ))}
            </tbody>
          </table>
        </BatchTableWrapper>

        {products.length === 0 ? (
          <p className="admin-empty-hint">没有符合条件的商品，试试重置筛选条件。</p>
        ) : null}
      </BatchSelectionProvider>
    </div>
  );
}
