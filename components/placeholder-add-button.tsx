'use client';

import { useToast } from '@/components/ui/toast';

export function PlaceholderAddButton({
  className,
  label,
  dataTestId,
}: {
  className?: string;
  label: string;
  dataTestId?: string;
}) {
  const { showToast } = useToast();

  return (
    <button
      type="button"
      className={className}
      data-testid={dataTestId}
      onClick={() => showToast('登录与加购功能将在下一票开通', 'info')}
    >
      {label}
    </button>
  );
}
