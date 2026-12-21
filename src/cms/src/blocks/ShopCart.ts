import type { Block } from 'payload';

/**
 * Корзина и оформление заказа (docs/whg/43-shop.md).
 *
 * @remarks
 * Корзина живёт в браузере посетителя; блок показывает её и форму заказа.
 * Ставится на свою страницу - её адрес указывается в витрине.
 */
export const ShopCartBlock: Block = {
  slug: 'shop-cart',
  labels: { singular: 'Корзина', plural: 'Корзины' },
  fields: [
    { name: 'heading', label: 'Заголовок', type: 'text', defaultValue: 'Корзина' },
    {
      name: 'emptyText',
      label: 'Текст пустой корзины',
      type: 'text',
      defaultValue: 'В корзине пока пусто.',
    },
    {
      name: 'policyHref',
      label: 'Адрес политики обработки данных',
      type: 'text',
      defaultValue: '/privacy',
    },
    {
      name: 'checkoutNotice',
      label: 'Пояснение перед формой заказа',
      type: 'textarea',
      admin: {
        description:
          'Показывается заметной плашкой над формой оформления (например предупреждение для демо-режима). Пусто — плашка не рисуется.',
      },
    },
  ],
};
