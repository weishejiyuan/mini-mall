'use client';

import { useEffect } from 'react';
import { createPortal } from 'react-dom';

export type BatchModalData = {
  kind: 'partial' | 'all-skipped';
  succeededCount: number;
  skippedCount: number;
  failed: Array<{ id: number; name?: string; reason: string }>;
};

export function BatchResultModal({
  modal,
  onClose,
}: {
  modal: BatchModalData | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!modal) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [modal, onClose]);

  if (!modal || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="batch-sheet-overlay"
      data-testid="batch-modal-backdrop"
      onClick={onClose}
    >
      <div
        className="batch-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="batch-result-modal-title"
        data-testid="batch-result-modal"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="batch-sheet-handle" aria-hidden="true" data-testid="batch-modal-handle" />
        <div className="batch-modal-eyebrow" data-testid="batch-modal-eyebrow">
          {modal.kind === 'partial' ? '部分成功明细' : '全部跳过明细'}
        </div>
        <h3 className="batch-modal-title" id="batch-result-modal-title" data-testid="batch-modal-title">
          成功 {modal.succeededCount} 项，跳过 {modal.skippedCount} 项
        </h3>
        {modal.kind === 'all-skipped' ? (
          <p className="batch-modal-keep-hint" data-testid="batch-modal-keep-hint">
            本次没有记录被处理，已为您保留当前勾选状态，方便核对后改点其他操作。
          </p>
        ) : null}
        <ul className="batch-modal-list" data-testid="batch-modal-list">
          {modal.failed.map((item) => (
            <li
              key={item.id}
              className="batch-modal-item"
              data-testid="batch-modal-item"
              data-item-id={item.id}
            >
              <div className="batch-modal-item-head">
                <span className="batch-modal-item-id">#{item.id}</span>
                {item.name ? <span className="batch-modal-item-name">{item.name}</span> : null}
              </div>
              <div className="batch-modal-item-reason">{item.reason}</div>
            </li>
          ))}
        </ul>
        <div className="batch-modal-footer">
          <button
            type="button"
            className="btn btn-primary batch-modal-ok-btn"
            data-testid="batch-modal-ok"
            onClick={onClose}
          >
            知道了
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
