import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getProductById } from '@/lib/dal/products';
import { parsePositiveInt } from '@/lib/home-params';
import { formatPrice } from '@/lib/format';
import { ProductImage } from '@/components/product-image';
import { QuantityStepper } from '@/components/quantity-stepper';
import { PlaceholderAddButton } from '@/components/placeholder-add-button';

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const productId = parsePositiveInt(id);
  if (!productId) {
    notFound();
  }

  const product = await getProductById(productId);
  if (!product) {
    notFound();
  }

  const buyDisabled = !product.isActive || product.stock === 0;
  const buttonLabel = !product.isActive
    ? '已下架'
    : product.stock === 0
      ? '已售罄'
      : '加入购物车';

  return (
    <main className="page-main">
      <nav className="crumb" aria-label="面包屑">
        <Link href="/">首页</Link>
        <span> / </span>
        <Link href={`/?category=${product.category.id}`}>{product.category.name}</Link>
        <span> / 商品详情</span>
      </nav>

      <div className="detail-grid">
        <section className="detail-image-card">
          <div className="detail-image-box">
            <ProductImage
              src={product.imageUrl}
              alt={product.name}
              className="p-img"
              loading="eager"
              dataTestId="detail-image"
            />
          </div>
        </section>

        <section className="detail-info">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="tag">{product.category.name}</span>
            {!product.isActive ? (
              <span className="tag" data-testid="detail-status-badge">已下架</span>
            ) : product.stock === 0 ? (
              <span className="badge-red">已售罄</span>
            ) : product.stock <= 3 ? (
              <span className="badge-amber">仅剩 {product.stock} 件</span>
            ) : null}
          </div>

          <h1 className="detail-title">{product.name}</h1>
          <div className="detail-price">{formatPrice(product.priceCents)}</div>
          <p style={{ color: 'var(--muted)', margin: '4px 0' }}>库存数量：{product.stock} 件</p>

          <div className="detail-desc">
            <strong style={{ display: 'block', marginBottom: 6, color: '#7c2d12' }}>商品描述</strong>
            {product.description || '暂无商品描述'}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', marginBottom: 22 }}>
            <span style={{ fontWeight: 700, color: '#7c2d12' }}>数量</span>
            <QuantityStepper
              initialQuantity={1}
              maxQuantity={product.isActive && product.stock > 0 ? product.stock : undefined}
            />
          </div>

          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            {buyDisabled ? (
              <button type="button" className="btn btn-primary" disabled data-testid="detail-add">
                {buttonLabel}
              </button>
            ) : (
              <PlaceholderAddButton
                className="btn btn-primary"
                label={buttonLabel}
                dataTestId="detail-add"
              />
            )}
            <Link href="/" className="btn btn-outline">
              返回商城首页
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
