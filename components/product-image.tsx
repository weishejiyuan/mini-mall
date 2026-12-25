'use client';

import { useEffect, useState } from 'react';
import { DEFAULT_PRODUCT_IMAGE } from '@/lib/constants';

export function ProductImage({
  src,
  alt,
  className,
  loading = 'lazy',
  dataTestId,
}: {
  src?: string | null;
  alt: string;
  className?: string;
  loading?: 'lazy' | 'eager';
  dataTestId?: string;
}) {
  const fallback = DEFAULT_PRODUCT_IMAGE;
  const initial = src && src.trim() ? src : fallback;
  const [currentSrc, setCurrentSrc] = useState(initial);

  useEffect(() => {
    setCurrentSrc(src && src.trim() ? src : fallback);
  }, [src]);

  return (
    // 本地静态 SVG 使用原生 <img> 即可离线加载，配合 onError 回退默认图
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={currentSrc}
      alt={alt}
      className={className}
      data-testid={dataTestId}
      loading={loading}
      onError={() => {
        if (currentSrc !== fallback) {
          setCurrentSrc(fallback);
        }
      }}
    />
  );
}
