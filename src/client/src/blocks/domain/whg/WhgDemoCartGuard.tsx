import type { ReactNode } from 'react';

/**
 * Предупреждение над формой корзины `/cart` витрины WHG: не оферта,
 * без ввода реальных персональных данных + переход на заказ под ключ.
 */
export function WhgDemoCartGuard({ children }: { readonly children: ReactNode }) {
  return (
    <>
      <div className="bg-bg pt-6 md:pt-8">
        <div className="mx-auto max-w-wide px-4 md:px-6">
          <div
            data-part="demo-cart-notice"
            role="note"
            className="rounded-lg border border-accent/40 bg-accent-soft px-4 py-3 text-sm leading-relaxed text-ink"
          >
            <p className="font-semibold text-ink">
              Демо-режим: оформление заказа носит ознакомительный характер
            </p>
            <p className="mt-1 text-muted">
              Товары, цены и остатки вымышленные — предложение не является публичной офертой (ст.
              437 ГК РФ). Не вводите реальные персональные данные: для проверки формы укажите
              вымышленные имя, телефон и почту.{' '}
              <a
                href="https://sawking.tech/sites"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-ink underline underline-offset-4 hover:opacity-80"
              >
                Заказать такой магазин под ключ
              </a>
              .
            </p>
          </div>
        </div>
      </div>
      {children}
    </>
  );
}
