'use client';

import { MAX_QUANTITY, type OfferView } from 'contracts';
import { useEffect, useState } from 'react';

import { cart, useCart } from '@/lib/shop/cart';
import { OFFER_SNAPSHOTS, writeSnapshots } from '@/lib/shop/snapshots';
import { cn } from '@/lib/utils';

import { QuantityStepper } from './QuantityStepper';
import { primaryButton } from './ui';

const subtleButton =
  'inline-flex items-center justify-center rounded-md border border-border-strong bg-surface font-medium text-ink transition-colors hover:border-accent hover:bg-accent hover:text-accent-fg focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50';

const SIZE_CLASS = {
  sm: 'h-8 px-3 text-xs',
  md: 'h-10 px-4 text-sm',
  lg: 'h-11 px-5 text-sm',
} as const;

/**
 * Кнопка «В корзину» на карточке позиции, а после - счётчик количества той же высоты.
 *
 * @remarks
 * Позиция уже в корзине - вместо кнопки появляется единая капсула счётчика `− N +`
 * ровно той же высоты и ширины, поэтому карточка и сетка не дёргаются ни на пиксель.
 * В сетке используется спокойный `tone="subtle"`, чтобы 20 карточек не рябили акцентом,
 * а уже добавленные позиции выделялись акцентным степпером; на странице позиции - `tone="primary"`.
 *
 * Корзина живёт в браузере, на сервере её нет. Пока она не прочитана, кнопка
 * неактивна: иначе нажатие до чтения положило бы вторую штуку незаметно.
 */
export function AddToCart({
  offer,
  snapshot,
  title,
  available,
  cartHref: _cartHref = '/cart',
  label = 'В корзину',
  tone = 'primary',
  size = 'lg',
  className,
}: {
  readonly offer: number;
  /** Карточка как её видит покупатель: корзина покажет строку сразу, не дожидаясь сервера. */
  readonly snapshot?: OfferView;
  /** Название позиции - для подписи кнопок счётчика скринридеру; пусто - берётся из снимка. */
  readonly title?: string;
  /** Сколько можно взять; пусто - без ограничений. */
  readonly available: number | null;
  /** Сохранён для обратной совместимости (R10). */
  readonly cartHref?: string;
  /** Визуальный вес кнопки: `subtle` для сетки карточек, `primary` для одиночного CTA. */
  readonly tone?: 'primary' | 'subtle' | undefined;
  /** Единая высота для кнопки и степпера, чтобы переключение не меняло высоту карточки. */
  readonly size?: 'sm' | 'md' | 'lg' | undefined;
  /** Дополнительные классы для кнопки. */
  readonly className?: string;
  /** Надпись на кнопке: «В корзину» или «Оставить заявку» у позиции по заявке. */
  readonly label?: string;
}) {
  const lines = useCart();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  const inCart = lines.find((l) => l.offer === offer)?.quantity ?? 0;

  if (ready && inCart > 0) {
    return (
      <div data-part="card-action" className="w-full">
        <QuantityStepper
          value={inCart}
          max={available ?? MAX_QUANTITY}
          title={title ?? snapshot?.title ?? 'позиция'}
          size={size}
          variant="accent"
          fullWidth
          onChange={(next) => cart.set(offer, next)}
        />
      </div>
    );
  }
  return (
    <button
      type="button"
      data-part="card-action"
      disabled={!ready}
      className={cn(
        tone === 'subtle' ? subtleButton : primaryButton,
        'w-full',
        SIZE_CLASS[size],
        className,
      )}
      onClick={() => {
        if (snapshot) writeSnapshots(OFFER_SNAPSHOTS, { [String(offer)]: snapshot });
        cart.add(offer);
      }}
    >
      {label}
    </button>
  );
}
