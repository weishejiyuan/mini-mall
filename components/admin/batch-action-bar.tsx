'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';
import { BatchResultModal, type BatchModalData } from './batch-result-modal';
import { useBatchSelection } from './batch-selection';

function useIndeterminate(allSelected: boolean, someSelected: boolean) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.indeterminate = someSelected && !allSelected;
    }
  }, [allSelected, someSelected]);
  return ref;
}

export function BatchHeaderCheckbox() {
  const { viewIds, allSelected, someSelected, isPending, setMany } = useBatchSelection();
  const ref = useIndeterminate(allSelected, someSelected);
  return (
    <input
      ref={ref}
      type="checkbox"
      className="batch-checkbox batch-header-checkbox"
      data-testid="select-all-header"
      aria-label="全选当前列表"
      checked={allSelected}
      disabled={isPending || viewIds.length === 0}
      onChange={() => setMany(viewIds, !allSelected)}
    />
  );
}

type BatchEntity = 'orders' | 'products';

type ActionConfig = {
  key: string;
  label: string;
  endpoint: string;
  buttonTestId: string;
  variant: 'primary' | 'outline';
  successToast: (count: number) => string;
};

const ACTIONS: Record<BatchEntity, ActionConfig[]> = {
  orders: [
    {
      key: 'batch-ship',
      label: '批量发货',
      endpoint: '/api/admin/orders/batch-ship',
      buttonTestId: 'batch-ship-btn',
      variant: 'primary',
      successToast: (n) => `批量发货成功：已处理 ${n} 笔订单`,
    },
    {
      key: 'batch-complete',
      label: '批量标记完成',
      endpoint: '/api/admin/orders/batch-complete',
      buttonTestId: 'batch-complete-btn',
      variant: 'outline',
      successToast: (n) => `批量标记完成成功：已处理 ${n} 笔订单`,
    },
  ],
  products: [
    {
      key: 'batch-on-shelf',
      label: '批量上架',
      endpoint: '/api/admin/products/batch-on-shelf',
      buttonTestId: 'batch-on-shelf-btn',
      variant: 'primary',
      successToast: (n) => `批量上架成功：已处理 ${n} 件商品`,
    },
    {
      key: 'batch-off-shelf',
      label: '批量下架',
      endpoint: '/api/admin/products/batch-off-shelf',
      buttonTestId: 'batch-off-shelf-btn',
      variant: 'outline',
      successToast: (n) => `批量下架成功：已处理 ${n} 件商品`,
    },
  ],
};

export function BatchActionBar({ entity }: { entity: BatchEntity }) {
  const router = useRouter();
  const toast = useToast();
  const {
    viewIds,
    selectedIds,
    selectedInViewCount,
    allSelected,
    someSelected,
    isPending,
    setIsPending,
    setMany,
    clearSelection,
  } = useBatchSelection();
  const barSelectAllRef = useIndeterminate(allSelected, someSelected);
  const [modal, setModal] = useState<BatchModalData | null>(null);
  const closeModal = useCallback(() => setModal(null), []);

  const unit = entity === 'orders' ? '笔' : '件';
  const actions = ACTIONS[entity];
  const buttonsDisabled = selectedInViewCount === 0 || isPending;

  async function handleRunAction(action: ActionConfig) {
    if (buttonsDisabled) return;
    const ids = viewIds.filter((id) => selectedIds.has(id));
    if (ids.length === 0) return;

    setIsPending(true);
    try {
      const res = await fetch(action.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });
      const json = await res.json().catch(() => null);
      if (res.status === 200 && json?.ok && json.data) {
        const { succeededCount, skippedCount, failed } = json.data as {
          succeededCount: number;
          skippedCount: number;
          failed: Array<{ id: number; name?: string; reason: string }>;
        };
        if (skippedCount === 0 && succeededCount > 0) {
          clearSelection();
          toast.success(action.successToast(succeededCount));
          router.refresh();
        } else if (succeededCount > 0 && skippedCount > 0) {
          clearSelection();
          setModal({ kind: 'partial', succeededCount, skippedCount, failed });
          router.refresh();
        } else if (succeededCount === 0 && skippedCount > 0) {
          // 全部跳过：保留当前勾选状态，同时刷新服务端列表
          setModal({ kind: 'all-skipped', succeededCount, skippedCount, failed });
          router.refresh();
        } else {
          clearSelection();
          router.refresh();
        }
      } else {
        toast.error(json?.message || '批量操作失败，请稍后再试');
      }
    } catch {
      toast.error('网络异常，请稍后再试');
    } finally {
      setIsPending(false);
    }
  }

  return (
    <>
      <div className="batch-action-bar" data-testid="batch-action-bar" data-entity={entity}>
        <div className="batch-bar-top">
          <div className="batch-bar-left">
            <label className="batch-select-all-label">
              <input
                ref={barSelectAllRef}
                type="checkbox"
                className="batch-checkbox batch-bar-select-all"
                data-testid="select-all-bar"
                checked={allSelected}
                disabled={isPending || viewIds.length === 0}
                onChange={() => setMany(viewIds, !allSelected)}
              />
              <span>全选当前列表</span>
            </label>
            <span className="batch-selected-count" data-testid="batch-selected-count">
              已选 {selectedInViewCount} {unit}
            </span>
            {selectedInViewCount > 0 ? (
              <button
                type="button"
                className="batch-clear-btn"
                data-testid="batch-clear-btn"
                onClick={clearSelection}
                disabled={isPending}
              >
                清空选择
              </button>
            ) : null}
          </div>
        </div>
        <div className="batch-bar-actions">
          {actions.map((action) => (
            <button
              key={action.key}
              type="button"
              className={`btn batch-action-btn ${action.variant === 'primary' ? 'btn-primary' : 'btn-outline'}`}
              data-testid={action.buttonTestId}
              data-action={action.key}
              disabled={buttonsDisabled}
              aria-busy={isPending}
              onClick={() => handleRunAction(action)}
            >
              {action.label}
            </button>
          ))}
        </div>
      </div>
      <p className="batch-rule-hint" data-testid="batch-rule-hint">
        {entity === 'orders'
          ? '规则说明：批量发货只处理「已支付」订单；批量标记完成只处理「已发货」订单。不符合状态或不存在的记录会跳过并列出原因。'
          : '规则说明：批量上架/下架只修改上下架状态，不改价格与库存。已是目标状态的商品也算成功，仅不存在的商品会跳过。'}
      </p>
      <BatchResultModal modal={modal} onClose={closeModal} />
    </>
  );
}
