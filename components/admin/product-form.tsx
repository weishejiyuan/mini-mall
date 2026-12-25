'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { LoadingOverlay } from '@/components/ui/loading-overlay';
import { formatCentsToPriceYuan } from '@/lib/services/pricing.ts';

export type ProductFormInitialValues = {
  name: string;
  description: string;
  priceCents: number;
  stock: number;
  categoryId: number;
  imageUrl: string | null;
  isActive: boolean;
};

export function ProductForm({
  mode,
  productId,
  categories,
  initialValues,
}: {
  mode: 'new' | 'edit';
  productId?: number;
  categories: Array<{ id: number; name: string }>;
  initialValues?: ProductFormInitialValues;
}) {
  const router = useRouter();
  const [name, setName] = useState(initialValues?.name ?? '');
  const [description, setDescription] = useState(initialValues?.description ?? '');
  const [priceYuan, setPriceYuan] = useState(
    initialValues ? formatCentsToPriceYuan(initialValues.priceCents) : '',
  );
  const [stock, setStock] = useState(initialValues ? String(initialValues.stock) : '');
  const [categoryId, setCategoryId] = useState(() => {
    if (initialValues) return String(initialValues.categoryId);
    return categories[0] ? String(categories[0].id) : '';
  });
  const [imageUrl, setImageUrl] = useState(initialValues?.imageUrl ?? '');
  const [isActive, setIsActive] = useState(initialValues?.isActive ?? true);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [warning, setWarning] = useState('');
  const [isPending, setIsPending] = useState(false);

  function clearFieldError(key: string) {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending) return;
    setFieldErrors({});
    setWarning('');
    setIsPending(true);

    try {
      const url = mode === 'edit' && productId ? `/api/admin/products/${productId}` : '/api/admin/products';
      const res = await fetch(url, {
        method: mode === 'edit' ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          description,
          priceYuan,
          stock: stock.trim() === '' ? null : Number(stock),
          categoryId: categoryId.trim() === '' ? null : Number(categoryId),
          imageUrl: imageUrl.trim() === '' ? null : imageUrl,
          isActive,
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok) {
        router.push('/admin/products');
        router.refresh();
        return;
      }
      const errors = json?.fieldErrors && typeof json.fieldErrors === 'object' ? json.fieldErrors : {};
      setFieldErrors(errors);
      setWarning(json?.message || (Object.keys(errors).length > 0 ? '请检查以下表单字段后重新提交' : '保存失败，请稍后再试'));
    } catch {
      setWarning('网络异常，请稍后再试');
    } finally {
      setIsPending(false);
    }
  }

  return (
    <div className="admin-form-wrap">
      <div className="admin-breadcrumb">
        <Link href="/admin">后台</Link>
        <span>/</span>
        <Link href="/admin/products" data-testid="breadcrumb-products">商品管理</Link>
        <span>/</span>
        <strong>{mode === 'new' ? '新建商品' : '编辑商品'}</strong>
      </div>

      <div className="admin-form-card" data-testid="product-form-card">
        {isPending ? <LoadingOverlay text="正在保存，请稍候…" /> : null}

        <div className="admin-form-head">
          <h1>{mode === 'new' ? '新建商品' : '编辑商品'}</h1>
          <Link href="/admin/products" className="admin-back-list-link" data-testid="back-to-products-link">
            返回列表
          </Link>
        </div>

        <form onSubmit={handleSubmit} noValidate className="admin-form" data-testid="product-form">
          {warning ? (
            <div className="admin-form-warning" role="alert" data-testid="product-form-warning">
              {warning}
            </div>
          ) : null}

          <div className="admin-field">
            <label htmlFor="product-name">商品名称</label>
            <input
              id="product-name"
              name="name"
              type="text"
              className={`admin-input${fieldErrors.name ? ' is-error' : ''}`}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                clearFieldError('name');
              }}
              placeholder="请输入商品名称（1～50 字）"
              aria-invalid={Boolean(fieldErrors.name)}
              data-testid="product-name-input"
            />
            {fieldErrors.name ? (
              <p className="admin-field-error" data-testid="error-name">{fieldErrors.name}</p>
            ) : null}
          </div>

          <div className="admin-field">
            <label htmlFor="product-description">商品描述（选填）</label>
            <textarea
              id="product-description"
              name="description"
              rows={4}
              className={`admin-input${fieldErrors.description ? ' is-error' : ''}`}
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                clearFieldError('description');
              }}
              placeholder="不超过 1000 字，可留空"
              aria-invalid={Boolean(fieldErrors.description)}
              data-testid="product-description-input"
            />
            {fieldErrors.description ? (
              <p className="admin-field-error" data-testid="error-description">{fieldErrors.description}</p>
            ) : null}
          </div>

          <div className="admin-field-grid">
            <div className="admin-field">
              <label htmlFor="product-price">价格（元）</label>
              <input
                id="product-price"
                name="priceYuan"
                type="text"
                inputMode="decimal"
                className={`admin-input${fieldErrors.priceYuan ? ' is-error' : ''}`}
                value={priceYuan}
                onChange={(e) => {
                  setPriceYuan(e.target.value);
                  clearFieldError('priceYuan');
                }}
                placeholder="如 19.90，0～1,000,000 元"
                aria-invalid={Boolean(fieldErrors.priceYuan)}
                data-testid="product-price-input"
              />
              {fieldErrors.priceYuan ? (
                <p className="admin-field-error" data-testid="error-priceYuan">{fieldErrors.priceYuan}</p>
              ) : null}
            </div>

            <div className="admin-field">
              <label htmlFor="product-stock">库存</label>
              <input
                id="product-stock"
                name="stock"
                type="text"
                inputMode="numeric"
                className={`admin-input${fieldErrors.stock ? ' is-error' : ''}`}
                value={stock}
                onChange={(e) => {
                  setStock(e.target.value);
                  clearFieldError('stock');
                }}
                placeholder="0～1,000,000 整数"
                aria-invalid={Boolean(fieldErrors.stock)}
                data-testid="product-stock-input"
              />
              {fieldErrors.stock ? (
                <p className="admin-field-error" data-testid="error-stock">{fieldErrors.stock}</p>
              ) : null}
            </div>
          </div>

          <div className="admin-field">
            <label htmlFor="product-category">所属分类</label>
            <select
              id="product-category"
              name="categoryId"
              className={`admin-input${fieldErrors.categoryId ? ' is-error' : ''}`}
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                clearFieldError('categoryId');
              }}
              aria-invalid={Boolean(fieldErrors.categoryId)}
              data-testid="product-category-select"
            >
              <option value="">请选择分类</option>
              {categories.map((cat) => (
                <option key={cat.id} value={String(cat.id)}>
                  {cat.name}
                </option>
              ))}
            </select>
            {fieldErrors.categoryId ? (
              <p className="admin-field-error" data-testid="error-categoryId">{fieldErrors.categoryId}</p>
            ) : null}
          </div>

          <div className="admin-field">
            <label htmlFor="product-image">图片 URL</label>
            <input
              id="product-image"
              name="imageUrl"
              type="text"
              className={`admin-input${fieldErrors.imageUrl ? ' is-error' : ''}`}
              value={imageUrl}
              onChange={(e) => {
                setImageUrl(e.target.value);
                clearFieldError('imageUrl');
              }}
              placeholder="如 /images/example.svg 或 https://..."
              aria-invalid={Boolean(fieldErrors.imageUrl)}
              data-testid="product-image-input"
            />
            <p className="admin-field-hint">留空使用默认插画；非空须以 /、http:// 或 https:// 开头</p>
            {fieldErrors.imageUrl ? (
              <p className="admin-field-error" data-testid="error-imageUrl">{fieldErrors.imageUrl}</p>
            ) : null}
          </div>

          <div className="admin-field admin-switch-row">
            <label htmlFor="product-is-active" className="admin-switch-label">
              <input
                id="product-is-active"
                name="isActive"
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                data-testid="product-active-checkbox"
              />
              <span>立即上架销售</span>
            </label>
            <span className="admin-field-hint">关闭后前台标记「已下架」且不可加购</span>
            {fieldErrors.isActive ? (
              <p className="admin-field-error" data-testid="error-isActive">{fieldErrors.isActive}</p>
            ) : null}
          </div>

          <div className="admin-form-actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isPending}
              data-testid="product-submit"
            >
              {isPending ? '正在保存…' : mode === 'edit' ? '保存' : '创建商品'}
            </button>
            <Link href="/admin/products" className="btn btn-outline">
              取消 / 返回
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
