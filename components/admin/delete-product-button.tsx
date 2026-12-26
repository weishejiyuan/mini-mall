'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';
import { LoadingOverlay } from '@/components/ui/loading-overlay';

export function DeleteProductButton({ id, name }: { id: number; name: string }) {
  const router = useRouter();
  const toast = useToast();
  const [isPending, setIsPending] = useState(false);

  async function handleDelete() {
    if (isPending) return;
    const confirmed = window.confirm(`确定要删除商品「${name}」吗？此操作不可恢复。`);
    if (!confirmed) return;

    setIsPending(true);
    try {
      const res = await fetch(`/api/admin/products/${id}`, { method: 'DELETE' });
      const json = await res.json().catch(() => null);
      if (res.status === 200 && json?.ok) {
        toast.success('商品已删除');
        router.refresh();
      } else {
        toast.error(json?.message || '删除失败，请稍后再试');
      }
    } catch {
      toast.error('网络异常，请稍后再试');
    } finally {
      setIsPending(false);
    }
  }

  return (
    <span className={`delete-product-anchor${isPending ? ' is-pending' : ''}`}>
      {isPending ? <LoadingOverlay /> : null}
      <button
        type="button"
        className="admin-btn-sm admin-btn-danger"
        onClick={handleDelete}
        disabled={isPending}
        data-testid="delete-product-btn"
        aria-busy={isPending}
      >
        {isPending ? '删除中…' : '删除'}
      </button>
    </span>
  );
}
