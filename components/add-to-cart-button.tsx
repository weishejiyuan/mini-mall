'use client';

import { useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { addToCartAction } from '@/app/actions/cart';
import { useToast } from '@/components/ui/toast';

export function AddToCartButton({
  productId,
  isActive,
  stock,
  className,
  dataTestId,
}: {
  productId: number;
  isActive: boolean;
  stock: number;
  className?: string;
  dataTestId?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const [isPending, startTransition] = useTransition();

  if (!isActive) {
    return (
      <button type="button" className={className} disabled data-testid={dataTestId}>
        已下架
      </button>
    );
  }

  if (stock === 0) {
    return (
      <button type="button" className={className} disabled data-testid={dataTestId}>
        售罄
      </button>
    );
  }

  return (
    <button
      type="button"
      className={className}
      disabled={isPending}
      data-testid={dataTestId}
      onClick={() => {
        startTransition(async () => {
          const result = await addToCartAction({ productId, quantity: 1 });
          if (!result.ok) {
            if (result.reason === 'AUTH') {
              router.push(`/login?next=${encodeURIComponent(pathname || '/')}`);
              return;
            }
            toast.error(result.message);
            return;
          }
          toast.success('已加入购物车');
          router.refresh();
        });
      }}
    >
      + 加购
    </button>
  );
}
