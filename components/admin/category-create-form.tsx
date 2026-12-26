'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';
import { LoadingOverlay } from '@/components/ui/loading-overlay';

export function CategoryCreateForm() {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState('');
  const [isPending, setIsPending] = useState(false);
  const [errorText, setErrorText] = useState('');

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isPending) return;
    setIsPending(true);
    setErrorText('');
    try {
      const res = await fetch('/api/admin/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const json = await res.json().catch(() => null);
      if (res.status === 201 && json?.ok) {
        setName('');
        toast.success('分类已添加');
        router.refresh();
      } else {
        const msg = json?.message || '新增分类失败，请稍后再试';
        setErrorText(msg);
        toast.error(msg);
      }
    } catch {
      setErrorText('网络异常，请稍后再试');
      toast.error('网络异常，请稍后再试');
    } finally {
      setIsPending(false);
    }
  }

  return (
    <section className="card-panel category-create-card" data-testid="category-create-card">
      {isPending ? <LoadingOverlay /> : null}
      <form className="category-create-form" onSubmit={handleSubmit}>
        <div className="category-create-field">
          <label htmlFor="new-category-name" className="category-create-label">新增分类</label>
          <input
            id="new-category-name"
            type="text"
            className={`admin-input category-create-input${errorText ? ' is-error' : ''}`}
            placeholder="输入分类名称（1～20 字）"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (errorText) setErrorText('');
            }}
            disabled={isPending}
            aria-label="分类名称"
            aria-invalid={Boolean(errorText)}
            data-testid="category-create-input"
          />
        </div>
        <button
          type="submit"
          className="btn btn-primary category-create-btn"
          disabled={isPending}
          aria-busy={isPending}
          data-testid="category-create-btn"
        >
          新增分类
        </button>
      </form>
      {errorText ? (
        <p className="admin-field-error category-create-error" role="alert" data-testid="category-create-error">
          {errorText}
        </p>
      ) : null}
    </section>
  );
}
