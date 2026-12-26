'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  removeCartItemAction,
  updateCartQuantityAction,
  createOrderAction,
} from '@/app/actions/cart';
import { formatPrice } from '@/lib/format';
import { ProductImage } from '@/components/product-image';
import { useToast } from '@/components/ui/toast';
import { LoadingOverlay } from '@/components/ui/loading-overlay';
import styles from './cart.module.css';

export type CartClientRow = {
  id: number;
  productId: number;
  quantity: number;
  subtotalCents: number;
  product: {
    id: number;
    name: string;
    priceCents: number;
    stock: number;
    isActive: boolean;
    imageUrl: string | null;
  };
};

type ReceiverForm = {
  receiverName: string;
  receiverPhone: string;
  receiverAddress: string;
};

function validateReceiver(form: ReceiverForm): {
  fieldErrors: Record<string, string>;
  message: string;
} {
  const fieldErrors: Record<string, string> = {};
  const messages: string[] = [];

  const nameLen = form.receiverName.trim().length;
  if (nameLen < 1 || nameLen > 30) {
    fieldErrors.receiverName = '收货人姓名须为 1–30 个字（去首尾空格后非空）';
    messages.push(fieldErrors.receiverName);
  }
  const phoneLen = form.receiverPhone.trim().length;
  if (phoneLen < 1 || phoneLen > 20) {
    fieldErrors.receiverPhone = '手机号须为 1–20 个字（去首尾空格后非空）';
    messages.push(fieldErrors.receiverPhone);
  }
  const addrLen = form.receiverAddress.trim().length;
  if (addrLen < 1 || addrLen > 120) {
    fieldErrors.receiverAddress = '收货地址须为 1–120 个字（去首尾空格后非空）';
    messages.push(fieldErrors.receiverAddress);
  }

  return { fieldErrors, message: messages.join('；') };
}

export function CartClient({
  items,
  totalCents,
  defaultReceiver,
}: {
  items: CartClientRow[];
  totalCents: number;
  defaultReceiver: ReceiverForm;
}) {
  const router = useRouter();
  const toast = useToast();
  const [isPending, startTransition] = useTransition();
  const [banner, setBanner] = useState<string | null>(null);
  const [form, setForm] = useState<ReceiverForm>(defaultReceiver);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  function changeQuantity(productId: number, quantity: number) {
    startTransition(async () => {
      const result = await updateCartQuantityAction({ productId, quantity });
      if (result.ok) {
        setBanner(null);
        router.refresh();
      } else {
        toast.error(result.message);
      }
    });
  }

  function removeItem(productId: number) {
    startTransition(async () => {
      const result = await removeCartItemAction({ productId });
      if (result.ok) {
        router.refresh();
      } else {
        toast.error(result.message);
      }
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending) return;

    const validation = validateReceiver(form);
    setFieldErrors(validation.fieldErrors);
    if (validation.message) {
      setBanner(validation.message);
      return;
    }

    setBanner(null);
    startTransition(async () => {
      const result = await createOrderAction({
        receiverName: form.receiverName,
        receiverPhone: form.receiverPhone,
        receiverAddress: form.receiverAddress,
      });
      if (result.ok && result.data) {
        setBanner(null);
        router.push(`/orders/${result.data.orderId}`);
        return;
      }
      if (!result.ok) {
        setFieldErrors(result.fieldErrors ?? {});
        setBanner(result.message);
      }
    });
  }

  return (
    <div className={styles.layout} data-testid="cart-layout">
      {isPending ? <LoadingOverlay /> : null}
      <section className={styles.list} aria-label="购物车商品列表">
        {items.map((item) => {
          const inactive = !item.product.isActive;
          return (
            <article
              key={item.id}
              className={`${styles.row}${inactive ? ` ${styles.rowInactive}` : ''}`}
              data-testid="cart-item"
              data-product-id={item.productId}
            >
              <div className={styles.pic}>
                <ProductImage
                  src={item.product.imageUrl}
                  alt={item.product.name}
                  className={styles.img}
                />
              </div>

              <div className={styles.info}>
                <h2 className={styles.name}>{item.product.name}</h2>
                <div className={styles.meta}>
                  <span>
                    单价：<span className={styles.price}>{formatPrice(item.product.priceCents)}</span>
                  </span>
                  {inactive ? (
                    <span className={styles.inactiveNotice} data-testid="cart-item-inactive">
                      已下架 · 不可加减或结算
                    </span>
                  ) : (
                    <span>库存 {item.product.stock} 件</span>
                  )}
                </div>
              </div>

              <div className={styles.rowActions}>
                <div className={styles.stepper} aria-label={`${item.product.name} 数量`}>
                  <button
                    type="button"
                    className={styles.stepBtn}
                    aria-label={`减少${item.product.name}数量`}
                    disabled={inactive || item.quantity <= 1 || isPending}
                    data-testid="cart-minus"
                    onClick={() => changeQuantity(item.productId, item.quantity - 1)}
                  >
                    −
                  </button>
                  <span className={styles.qtyValue} data-testid="cart-qty">
                    {item.quantity}
                  </span>
                  <button
                    type="button"
                    className={styles.stepBtn}
                    aria-label={`增加${item.product.name}数量`}
                    disabled={inactive || isPending}
                    data-testid="cart-plus"
                    onClick={() => changeQuantity(item.productId, item.quantity + 1)}
                  >
                    +
                  </button>
                </div>

                <span className={styles.subtotal} data-testid="cart-subtotal">
                  {formatPrice(item.subtotalCents)}
                </span>

                <button
                  type="button"
                  className={styles.removeBtn}
                  disabled={isPending}
                  data-testid="cart-remove"
                  onClick={() => removeItem(item.productId)}
                >
                  删除
                </button>
              </div>
            </article>
          );
        })}
      </section>

      <aside className={styles.summary} data-testid="cart-summary">
        <h2 className={styles.summaryTitle}>结算信息</h2>
        <div className={styles.totalRow}>
          <span>商品金额合计</span>
          <span className={styles.totalAmount} data-testid="cart-total">
            {formatPrice(totalCents)}
          </span>
        </div>

        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="receiver-name">
              收货人姓名（1–30 字）
            </label>
            <input
              id="receiver-name"
              name="receiverName"
              type="text"
              className={`${styles.input}${fieldErrors.receiverName ? ` ${styles.inputError}` : ''}`}
              value={form.receiverName}
              aria-invalid={Boolean(fieldErrors.receiverName)}
              data-testid="receiver-name"
              onChange={(e) =>
                setForm((prev) => ({ ...prev, receiverName: e.target.value }))
              }
            />
            {fieldErrors.receiverName ? (
              <p className={styles.fieldError} data-testid="receiver-name-error">
                {fieldErrors.receiverName}
              </p>
            ) : null}
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="receiver-phone">
              手机号（1–20 字）
            </label>
            <input
              id="receiver-phone"
              name="receiverPhone"
              type="text"
              className={`${styles.input}${fieldErrors.receiverPhone ? ` ${styles.inputError}` : ''}`}
              value={form.receiverPhone}
              aria-invalid={Boolean(fieldErrors.receiverPhone)}
              data-testid="receiver-phone"
              onChange={(e) =>
                setForm((prev) => ({ ...prev, receiverPhone: e.target.value }))
              }
            />
            {fieldErrors.receiverPhone ? (
              <p className={styles.fieldError} data-testid="receiver-phone-error">
                {fieldErrors.receiverPhone}
              </p>
            ) : null}
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="receiver-address">
              收货地址（1–120 字）
            </label>
            <input
              id="receiver-address"
              name="receiverAddress"
              type="text"
              className={`${styles.input}${fieldErrors.receiverAddress ? ` ${styles.inputError}` : ''}`}
              value={form.receiverAddress}
              aria-invalid={Boolean(fieldErrors.receiverAddress)}
              data-testid="receiver-address"
              onChange={(e) =>
                setForm((prev) => ({ ...prev, receiverAddress: e.target.value }))
              }
            />
            {fieldErrors.receiverAddress ? (
              <p className={styles.fieldError} data-testid="receiver-address-error">
                {fieldErrors.receiverAddress}
              </p>
            ) : null}
          </div>

          <div className={styles.bannerWrap}>
            {banner ? (
              <div className={styles.banner} role="alert" data-testid="cart-error-banner">
                <span>{banner}</span>
                <button
                  type="button"
                  className={styles.bannerClose}
                  aria-label="关闭提示"
                  data-testid="cart-banner-close"
                  onClick={() => setBanner(null)}
                >
                  ×
                </button>
              </div>
            ) : null}
            <button
              type="submit"
              className={`btn btn-primary ${styles.submit}`}
              disabled={isPending}
              data-testid="cart-submit"
            >
              提交订单
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
