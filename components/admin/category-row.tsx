'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';
import { LoadingOverlay } from '@/components/ui/loading-overlay';
import type { AdminCategoryWithCount } from '@/lib/dal/admin';

export function CategoryRow({ category }: { category: AdminCategoryWithCount }) {
  const router = useRouter();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [editValue, setEditValue] = useState(category.name);
  const [isPending, setIsPending] = useState(false);

  function startEdit() {
    if (isPending) return;
    setEditValue(category.name);
    setEditing(true);
  }

  function cancelEdit() {
    if (isPending) return;
    setEditValue(category.name);
    setEditing(false);
  }

  async function saveEdit() {
    if (isPending) return;
    setIsPending(true);
    try {
      const res = await fetch(`/api/admin/categories/${category.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: editValue }),
      });
      const json = await res.json().catch(() => null);
      if (res.status === 200 && json?.ok) {
        setEditing(false);
        toast.success('分类已改名');
        router.refresh();
      } else {
        toast.error(json?.message || '改名失败，请稍后再试');
      }
    } catch {
      toast.error('网络异常，请稍后再试');
    } finally {
      setIsPending(false);
    }
  }

  async function handleDelete() {
    if (isPending) return;
    const confirmed = window.confirm(`确定要删除分类「${category.name}」吗？`);
    if (!confirmed) return;

    setIsPending(true);
    try {
      const res = await fetch(`/api/admin/categories/${category.id}`, { method: 'DELETE' });
      const json = await res.json().catch(() => null);
      if (res.status === 200 && json?.ok) {
        toast.success('分类已删除');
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
    <tr
      data-testid="category-row"
      data-category-id={category.id}
      data-editing={editing ? 'true' : 'false'}
    >
      <td data-label="分类名">
        {editing ? (
          <input
            type="text"
            className="admin-input category-edit-input"
            value={editValue}
            onChange={(e) => setEditValue(e.target.value)}
            disabled={isPending}
            aria-label={`编辑分类名称 ${category.name}`}
            data-testid="category-edit-input"
          />
        ) : (
          <span className="category-name-text admin-prod-name" data-testid="category-name">
            {category.name}
          </span>
        )}
      </td>
      <td data-label="商品数量">
        <span data-testid="category-product-count">{category.productCount}</span>
      </td>
      <td data-label="操作">
        <div className={`category-row-action-anchor${isPending ? ' is-pending' : ''}`}>
        {isPending ? <LoadingOverlay /> : null}
        {editing ? (
          <div className="admin-row-actions">
            <button
              type="button"
              className="admin-btn-sm admin-btn-solid"
              onClick={saveEdit}
              disabled={isPending}
              aria-busy={isPending}
              data-testid="category-save-btn"
            >
              保存
            </button>
            <button
              type="button"
              className="admin-btn-sm"
              onClick={cancelEdit}
              disabled={isPending}
              data-testid="category-cancel-btn"
            >
              取消
            </button>
          </div>
        ) : (
          <div className="admin-row-actions">
            <button
              type="button"
              className="admin-btn-sm"
              onClick={startEdit}
              disabled={isPending}
              data-testid="category-edit-btn"
            >
              编辑
            </button>
            <button
              type="button"
              className="admin-btn-sm admin-btn-danger"
              onClick={handleDelete}
              disabled={isPending}
              aria-busy={isPending}
              data-testid="category-delete-btn"
            >
              删除
            </button>
          </div>
        )}
        </div>
      </td>
    </tr>
  );
}
