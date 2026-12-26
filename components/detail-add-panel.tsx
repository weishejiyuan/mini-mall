'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { addToCartAction } from '@/app/actions/cart';
import { useToast } from '@/components/ui/toast';
import { LoadingOverlay } from '@/components/ui/loading-overlay';

export function DetailAddPanel({
  productId,
  isActive,
  stock,
  isLoggedIn,
}: {
  productId: number;
  isActive: boolean;
  stock: number;
  isLoggedIn: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [quantity, setQuantity] = useState(1);
  const [isPending, startTransition] = useTransition();

  const buyDisabled = !isActive || stock === 0;
  const buttonLabel = !isActive ? '已下架' : stock === 0 ? '已售罄' : '加入购物车';
  const maxQuantity = isActive && stock > 0 ? stock : undefined;

  function handleAdd() {
    const loginUrl = `/login?next=${encodeURIComponent(`/products/${productId}`)}`;
    if (!isLoggedIn) {
      router.push(loginUrl);
      return;
    }
    startTransition(async () => {
      const result = await addToCartAction({ productId, quantity });
      if (result.ok) {
        toast.success('已加入购物车');
        router.refresh();
        return;
      }
      if (result.reason === 'AUTH') {
        router.push(loginUrl);
        return;
      }
      toast.error(result.message);
    });
  }

  return (
    <>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          flexWrap: 'wrap',
          marginBottom: 22,
        }}
      >
        <span style={{ fontWeight: 700, color: '#7c2d12' }}>数量</span>
        <div className="qty" aria-label="购买数量">
          <button
            type="button"
            aria-label="减少数量"
            disabled={quantity <= 1 || buyDisabled}
            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            data-testid="qty-minus"
          >
            −
          </button>
          <span data-testid="qty-value">{quantity}</span>
          <button
            type="button"
            aria-label="增加数量"
            disabled={
              buyDisabled || (maxQuantity !== undefined ? quantity >= maxQuantity : false)
            }
            onClick={() =>
              setQuantity((q) =>
                maxQuantity !== undefined ? Math.min(maxQuantity, q + 1) : q + 1,
              )
            }
            data-testid="qty-plus"
          >
            +
          </button>
        </div>
      </div>

      <div style={{ position: 'relative', display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', minHeight: isPending ? 88 : undefined, borderRadius: 14 }}>
        {isPending ? <LoadingOverlay /> : null}
        <button
          type="button"
          className="btn btn-primary"
          disabled={buyDisabled || isPending}
          data-testid="detail-add"
          onClick={handleAdd}
        >
          {buttonLabel}
        </button>
      </div>
    </>
  );
}
