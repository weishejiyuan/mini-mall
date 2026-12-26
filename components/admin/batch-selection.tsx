'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { LoadingOverlay } from '@/components/ui/loading-overlay';

type BatchSelectionContextValue = {
  viewIds: number[];
  selectedIds: ReadonlySet<number>;
  selectedInViewCount: number;
  allSelected: boolean;
  someSelected: boolean;
  isPending: boolean;
  setIsPending: (pending: boolean) => void;
  toggleOne: (id: number, checked?: boolean) => void;
  setMany: (ids: number[], checked: boolean) => void;
  clearSelection: () => void;
};

const BatchSelectionContext = createContext<BatchSelectionContextValue | null>(null);

export function BatchSelectionProvider({
  viewIds,
  filterKey,
  children,
}: {
  viewIds: number[];
  filterKey: string;
  children: ReactNode;
}) {
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<number>>(() => new Set<number>());
  const [isPending, setIsPending] = useState(false);

  const prevFilterKeyRef = useRef(filterKey);
  // 仅在切换筛选条件（filterKey 前后值不同）时清空勾选；
  // 初次挂载不清空（避免 hydration 后 effect 擦掉极早的勾选），相同 URL 的 router.refresh() 也不清空
  useEffect(() => {
    if (prevFilterKeyRef.current !== filterKey) {
      prevFilterKeyRef.current = filterKey;
      setSelectedIds(new Set());
    }
  }, [filterKey]);

  const toggleOne = useCallback((id: number, checked?: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const target = checked ?? !prev.has(id);
      if (target) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const setMany = useCallback((ids: number[], checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedIds((prev) => (prev.size === 0 ? prev : new Set()));
  }, []);

  const value = useMemo<BatchSelectionContextValue>(() => {
    const selectedInViewCount = viewIds.reduce(
      (count, id) => count + (selectedIds.has(id) ? 1 : 0),
      0,
    );
    const allSelected = viewIds.length > 0 && selectedInViewCount === viewIds.length;
    return {
      viewIds,
      selectedIds,
      selectedInViewCount,
      allSelected,
      someSelected: selectedInViewCount > 0 && !allSelected,
      isPending,
      setIsPending,
      toggleOne,
      setMany,
      clearSelection,
    };
  }, [viewIds, selectedIds, isPending, toggleOne, setMany, clearSelection]);

  return (
    <BatchSelectionContext.Provider value={value}>
      {children}
    </BatchSelectionContext.Provider>
  );
}

export function useBatchSelection(): BatchSelectionContextValue {
  const ctx = useContext(BatchSelectionContext);
  if (!ctx) {
    throw new Error('批量勾选相关组件必须放在 BatchSelectionProvider 内使用');
  }
  return ctx;
}

export function BatchRowCheckbox({ id }: { id: number }) {
  const { selectedIds, isPending, toggleOne } = useBatchSelection();
  return (
    <input
      type="checkbox"
      className="batch-checkbox"
      data-testid="row-checkbox"
      data-row-id={id}
      checked={selectedIds.has(id)}
      disabled={isPending}
      aria-label={`勾选记录 ${id}`}
      onChange={(event) => toggleOne(id, event.target.checked)}
    />
  );
}

export function BatchTableRow({
  id,
  className,
  children,
  ...rest
}: {
  id: number;
  className?: string;
  children: ReactNode;
  'data-testid'?: string;
  'data-product-id'?: number;
  'data-order-id'?: number;
}) {
  const { selectedIds } = useBatchSelection();
  const isSelected = selectedIds.has(id);
  const cls = `${className ? `${className} ` : ''}${isSelected ? 'is-selected' : ''}`.trim();
  return (
    <tr {...rest} className={cls || undefined} data-selected={isSelected ? 'true' : undefined}>
      {children}
    </tr>
  );
}

// 表格/卡片列表包裹层：请求 pending 期间覆盖 LoadingOverlay 防连点，内部滚动容器防桌面宽表撑破文档宽度
export function BatchTableWrapper({ children }: { children: ReactNode }) {
  const { isPending } = useBatchSelection();
  return (
    <div className="batch-list-wrap" data-testid="batch-list-wrap" aria-busy={isPending}>
      <div className="batch-table-scroll">
        {children}
      </div>
      {isPending ? <LoadingOverlay text="正在处理批量操作，请稍候…" /> : null}
    </div>
  );
}
