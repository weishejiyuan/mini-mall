'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';
import { LoadingOverlay } from '@/components/ui/loading-overlay';

export function ProductShelfButton({
  id,
  name,
  isActive,
}: {
  id: number;
  name: string;
  isActive: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [isPending, setIsPending] = useState(false);

  async function handleToggle() {
    if (isPending) return;
    setIsPending(true);
    const targetActive = !isActive;
    try {
      const endpoint = targetActive
        ? '/api/admin/products/batch-on-shelf'
        : '/api/admin/products/batch-off-shelf';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [id] }),
      });
      const json = await res.json().catch(() => null);
      if (res.status === 200 && json?.ok && json.data?.succeededCount === 1) {
        toast.success(targetActive ? '商品已上架' : '商品已下架');
      } else {
        toast.error(json?.message || '操作失败，请稍后再试');
      }
    } catch {
      toast.error('网络异常，请稍后再试');
    } finally {
      setIsPending(false);
      router.refresh();
    }
  }

  return (
    <span className={`product-shelf-anchor${isPending ? ' is-pending' : ''}`}>
      {isPending ? <LoadingOverlay /> : null}
      <button
        type="button"
        className={`admin-btn-sm${isActive ? '' : ' admin-btn-solid'}`}
        onClick={handleToggle}
        disabled={isPending}
        aria-busy={isPending}
        aria-label={isActive ? `下架商品「${name}」` : `上架商品「${name}」`}
        data-testid="product-shelf-btn"
      >
        {isActive ? '下架' : '上架'}
      </button>
    </span>
  );
}
