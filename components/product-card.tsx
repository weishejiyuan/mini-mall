import Link from 'next/link';
import type { ProductWithCategory } from '@/lib/dal/products';
import { formatPrice } from '@/lib/format';
import { ProductImage } from '@/components/product-image';
import { PlaceholderAddButton } from '@/components/placeholder-add-button';

export function ProductCard({ product }: { product: ProductWithCategory }) {
  const detailHref = `/products/${product.id}`;
  const badgeText = !product.isActive
    ? '已下架'
    : product.stock === 0
      ? '已售罄'
      : product.category.name;

  return (
    <article className="p-card" data-testid="product-card" data-product-id={product.id}>
      <div className="p-pic">
        <Link href={detailHref} className="p-pic-link" aria-label={`查看${product.name}详情`}>
          <ProductImage src={product.imageUrl} alt={product.name} className="p-img" />
        </Link>
        <span
          className={`p-overlay-tl ${!product.isActive ? 'is-off' : ''}`}
          data-testid="card-badge"
        >
          {badgeText}
        </span>
        <span className="p-overlay-price" data-testid="card-price">
          {formatPrice(product.priceCents)}
        </span>
        {!product.isActive ? (
          <button
            type="button"
            className="p-overlay-add"
            disabled
            data-testid="card-add"
          >
            已下架
          </button>
        ) : product.stock === 0 ? (
          <button
            type="button"
            className="p-overlay-add"
            disabled
            data-testid="card-add"
          >
            售罄
          </button>
        ) : (
          <PlaceholderAddButton
            className="p-overlay-add"
            label="+ 加购"
            dataTestId="card-add"
          />
        )}
      </div>
      <div className="p-body">
        <div className="p-meta">
          <span>{product.category.name}</span>
          {!product.isActive ? (
            <span className="stock-zero">已下架 · 暂不可买</span>
          ) : product.stock === 0 ? (
            <span className="stock-zero">库存 0 · 已售罄</span>
          ) : product.stock <= 3 ? (
            <span className="stock-low">仅剩 {product.stock} 件</span>
          ) : (
            <span>库存 {product.stock}</span>
          )}
        </div>
        <Link href={detailHref} className="p-name" title={product.name} data-testid="product-name">
          {product.name}
        </Link>
      </div>
    </article>
  );
}
