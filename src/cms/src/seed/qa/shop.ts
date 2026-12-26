import type { Payload } from 'payload';

import { MICROS_PER_RUB, QA_SLUGS } from './constants.js';
import { buildRichDoc, upsertByKey } from './helpers.js';
import type { QaMediaSet } from './media.js';

export interface QaShopResult {
  created: number;
  offerIds: Array<number | string>;
}

/** Наполняет магазин: иерархия разделов с характеристиками + 4 позиции с разными режимами цены/покупки. */
export async function seedQaShop(payload: Payload, media: QaMediaSet): Promise<QaShopResult> {
  let created = 0;

  const rootSection = await upsertByKey(
    payload,
    'catalog-sections',
    'slug',
    QA_SLUGS.sections.root,
    {
      title: 'QA Комплекты',
      slug: QA_SLUGS.sections.root,
      description: 'Родительский раздел каталога для проверки фасетов и иерархии.',
      image: media.site1Id,
      characteristics: [
        {
          title: 'Стек',
          key: 'stack',
          kind: 'enum',
          filter: 'checks',
          inCard: true,
          quick: true,
        },
        {
          title: 'Вес пакета',
          key: 'weight',
          unit: 'МБ',
          kind: 'number',
          filter: 'range',
          inCard: true,
          quick: false,
        },
        {
          title: 'Готов к запуску',
          key: 'ready',
          kind: 'bool',
          filter: 'checks',
          inCard: true,
          quick: true,
        },
      ],
    },
  );
  if (rootSection.created) created += 1;

  const childSection = await upsertByKey(
    payload,
    'catalog-sections',
    'slug',
    QA_SLUGS.sections.child,
    {
      title: 'QA Модули',
      slug: QA_SLUGS.sections.child,
      description: 'Дочерний раздел каталога (позиции видны и в родительском разделе).',
      parent: rootSection.id,
      image: media.site2Id,
      characteristics: [
        {
          title: 'Стек',
          key: 'stack',
          kind: 'enum',
          filter: 'checks',
          inCard: true,
          quick: true,
        },
      ],
    },
  );
  if (childSection.created) created += 1;

  const offerSpecs = [
    {
      slug: QA_SLUGS.offers.standard,
      data: {
        title: 'QA Стартовый комплект',
        slug: QA_SLUGS.offers.standard,
        sku: 'QA-KIT-001',
        hasPage: true,
        section: rootSection.id,
        image: media.site1Id,
        gallery: [media.site2Id, media.site3Id],
        summary: 'Базовая позиция в наличии для проверки корзины и заказа.',
        description: buildRichDoc([
          {
            kind: 'p',
            text: 'Стандартная позиция с остатком 10 для проверки покупки через корзину.',
          },
        ]),
        priceMicros: 1500 * MICROS_PER_RUB,
        stock: 10,
        howToBuy: 'cart',
        keywords: 'старт, комплект, база',
        tags: ['qa', 'starter'],
        specs: { stack: 'Next JS', weight: 120, ready: true },
      },
    },
    {
      slug: QA_SLUGS.offers.promo,
      data: {
        title: 'QA Пакет со скидкой',
        slug: QA_SLUGS.offers.promo,
        sku: 'QA-KIT-002',
        hasPage: true,
        section: childSection.id,
        image: media.site2Id,
        summary: 'Позиция с акционной ценой и зачёркнутой базовой ценой.',
        description: buildRichDoc([
          { kind: 'p', text: 'Проверяет отображение promoPriceMicros и расчёт скидки в корзине.' },
        ]),
        priceMicros: 3000 * MICROS_PER_RUB,
        promoPriceMicros: 2100 * MICROS_PER_RUB,
        stock: 5,
        howToBuy: 'cart',
        keywords: 'акция, скидка, модуль',
        tags: ['qa', 'promo'],
        specs: { stack: 'Payload' },
      },
    },
    {
      slug: QA_SLUGS.offers.single,
      data: {
        title: 'QA Штучная позиция (остаток 1)',
        slug: QA_SLUGS.offers.single,
        sku: 'QA-ONE-003',
        hasPage: true,
        section: rootSection.id,
        image: media.site3Id,
        summary: 'Позиция в единственном экземпляре для проверки резервирования остатка.',
        description: buildRichDoc([
          { kind: 'p', text: 'После оформления заказа остаток обнуляется.' },
        ]),
        priceMicros: 4500 * MICROS_PER_RUB,
        stock: 1,
        howToBuy: 'cart',
        keywords: 'штучный, уникальный',
        tags: ['qa', 'unique'],
        specs: { stack: 'TypeScript', weight: 45, ready: true },
      },
    },
    {
      slug: QA_SLUGS.offers.request,
      data: {
        title: 'QA Индивидуальная сборка (по запросу)',
        slug: QA_SLUGS.offers.request,
        sku: 'QA-REQ-004',
        hasPage: true,
        section: childSection.id,
        image: media.site4Id,
        summary: 'Позиция без цены с оформлением по заявке.',
        description: buildRichDoc([
          { kind: 'p', text: 'Проверяет отображение «цена по запросу» и режим howToBuy=request.' },
        ]),
        priceMicros: 0,
        howToBuy: 'request',
        keywords: 'запрос, индивидуально',
        tags: ['qa', 'request'],
        specs: { stack: 'Next JS' },
      },
    },
  ];

  const offerIds: Array<number | string> = [];
  for (const offer of offerSpecs) {
    // force: true возвращает остатки (например stock=1 у qa-single-item) после checkout-тестов.
    const res = await upsertByKey(payload, 'offers', 'slug', offer.slug, offer.data, {
      force: true,
    });
    offerIds.push(res.id);
    if (res.created) created += 1;
  }

  return { created, offerIds };
}
