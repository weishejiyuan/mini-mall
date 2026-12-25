'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';
import { LoadingOverlay } from '@/components/ui/loading-overlay';

export function AdminOrderRowActions({ orderId, status }: { orderId: number; status: string }) {
  const router = useRouter();
  const toast = useToast();
  const [pendingAction, setPendingAction] = useState<'ship' | 'complete' | null>(null);

  async function handleAction(action: 'ship' | 'complete') {
    if (pendingAction) return;
    setPendingAction(action);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/${action}`, { method: 'POST' });
      const json = await res.json().catch(() => null);
      if (res.status === 200 && json?.ok) {
        toast.success(action === 'ship' ? '订单已发货' : '订单已标记完成');
      } else {
        toast.error(json?.message || '操作失败，请稍后再试');
      }
    } catch {
      toast.error('网络异常，请稍后再试');
    } finally {
      setPendingAction(null);
      router.refresh();
    }
  }

  if (status === 'PAID') {
    return (
      <div className="admin-row-actions admin-order-actions">
        <button
          type="button"
          className="admin-btn-sm admin-btn-solid"
          onClick={() => handleAction('ship')}
          disabled={Boolean(pendingAction)}
          aria-busy={Boolean(pendingAction)}
          data-testid="order-ship-btn"
        >
          发货
        </button>
        {pendingAction ? <LoadingOverlay text="正在处理…" /> : null}
      </div>
    );
  }

  if (status === 'SHIPPED') {
    return (
      <div className="admin-row-actions admin-order-actions">
        <button
          type="button"
          className="admin-btn-sm admin-btn-solid"
          onClick={() => handleAction('complete')}
          disabled={Boolean(pendingAction)}
          aria-busy={Boolean(pendingAction)}
          data-testid="order-complete-btn"
        >
          标记完成
        </button>
        {pendingAction ? <LoadingOverlay text="正在处理…" /> : null}
      </div>
    );
  }

  if (status === 'PENDING_PAYMENT') {
    return <span className="admin-order-cell-hint" data-testid="order-pending-hint">待买家支付</span>;
  }

  return <span className="admin-order-cell-hint" data-testid="order-no-action">—</span>;
}
