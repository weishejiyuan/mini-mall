'use client';

import { useState } from 'react';

export function QuantityStepper({
  initialQuantity = 1,
  maxQuantity,
}: {
  initialQuantity?: number;
  maxQuantity?: number;
}) {
  const [quantity, setQuantity] = useState(initialQuantity);
  const upperLimit = maxQuantity && maxQuantity > 0 ? maxQuantity : undefined;

  return (
    <div className="qty" aria-label="购买数量">
      <button
        type="button"
        aria-label="减少数量"
        disabled={quantity <= 1}
        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
        data-testid="qty-minus"
      >
        −
      </button>
      <span data-testid="qty-value">{quantity}</span>
      <button
        type="button"
        aria-label="增加数量"
        disabled={upperLimit !== undefined ? quantity >= upperLimit : false}
        onClick={() =>
          setQuantity((q) => (upperLimit !== undefined ? Math.min(upperLimit, q + 1) : q + 1))
        }
        data-testid="qty-plus"
      >
        +
      </button>
    </div>
  );
}
