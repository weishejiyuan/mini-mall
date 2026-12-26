'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  cancelOrderAction,
  confirmReceiveAction,
  payOrderAction,
} from '@/app/actions/order';
import { useToast } from '@/components/ui/toast';
import { LoadingOverlay } from '@/components/ui/loading-overlay';
import { formatPrice } from '@/lib/format';

export function OrderActions({
  orderId,
  status,
  totalCents,
}: {
  orderId: number;
  status: string;
  totalCents: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const [isPending, startTransition] = useTransition();

  function runAction(
    action: () => Promise<{ ok: true } | { ok: false; message: string }>,
    successMessage: string,
  ) {
    if (isPending) return;
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        toast.success(successMessage);
        router.refresh();
      } else {
        toast.error(result.message);
      }
    });
  }

  if (status === 'PENDING_PAYMENT') {
    return (
      <div
        data-testid="order-actions"
        style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 12, marginTop: 20, minHeight: isPending ? 120 : undefined, borderRadius: 14 }}
      >
        {isPending ? <LoadingOverlay /> : null}
        <button
          type="button"
          className="btn btn-primary"
          data-testid="order-pay"
          disabled={isPending}
          onClick={() =>
            runAction(() => payOrderAction({ orderId }), '支付成功')
          }
          style={{ width: '100%' }}
        >
          模拟支付（{formatPrice(totalCents)}）
        </button>
        <button
          type="button"
          className="btn btn-outline"
          data-testid="order-cancel"
          disabled={isPending}
          onClick={() => {
            if (!window.confirm('确定要取消该订单吗？取消后已占用的库存将退回。')) {
              return;
            }
            runAction(() => cancelOrderAction({ orderId }), '订单已取消，库存已退回');
          }}
          style={{ width: '100%', color: '#dc2626' }}
        >
          取消订单
        </button>
      </div>
    );
  }

  if (status === 'PAID') {
    return (
      <p
        data-testid="order-waiting-ship"
        style={{
          margin: '20px 0 0',
          padding: '12px 14px',
          borderRadius: 14,
          background: '#eff6ff',
          color: '#1d4ed8',
          fontWeight: 700,
          textAlign: 'center',
        }}
      >
        等待卖家发货
      </p>
    );
  }

  if (status === 'SHIPPED') {
    return (
      <div data-testid="order-actions" style={{ position: 'relative', marginTop: 20, minHeight: isPending ? 100 : undefined, borderRadius: 14 }}>
        {isPending ? <LoadingOverlay /> : null}
        <button
          type="button"
          className="btn btn-primary"
          data-testid="order-confirm-receive"
          disabled={isPending}
          onClick={() =>
            runAction(() => confirmReceiveAction({ orderId }), '已确认收货')
          }
          style={{ width: '100%' }}
        >
          确认收货
        </button>
      </div>
    );
  }

  return null;
}
