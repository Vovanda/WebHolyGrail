import { describe, expect, it } from 'vitest';

import {
  classifyBlockTone,
  extractSmartBlockPreview,
  findBlockTitleField,
  fitVisibleChipCount,
  formatPluralRu,
  formatSmartRowLabel,
  summarizeArrayPreview,
} from './smart-row-label';

describe('smart-row-label', () => {
  it.each([
    [1, ['пункт', 'пункта', 'пунктов'] as const, '1 пункт'],
    [2, ['пункт', 'пункта', 'пунктов'] as const, '2 пункта'],
    [4, ['пункт', 'пункта', 'пунктов'] as const, '4 пункта'],
    [5, ['пункт', 'пункта', 'пунктов'] as const, '5 пунктов'],
    [11, ['пункт', 'пункта', 'пунктов'] as const, '11 пунктов'],
    [14, ['пункт', 'пункта', 'пунктов'] as const, '14 пунктов'],
    [21, ['пункт', 'пункта', 'пунктов'] as const, '21 пункт'],
    [0, ['пункт', 'пункта', 'пунктов'] as const, '0 пунктов'],
  ])('formatPluralRu(%i) -> %s', (count, forms, expected) => {
    expect(formatPluralRu(count, forms)).toBe(expected);
  });

  it.each([
    [null, 0, undefined, 'Элемент 01'],
    [undefined, 3, 'Шаг', 'Шаг 04'],
    [{}, 1, undefined, 'Элемент 02'],
    [{ title: '  Быстрый   старт  ' }, 0, undefined, 'Быстрый старт'],
    [{ heading: 'Сетка фич', subtitle: '6 модулей' }, 0, undefined, 'Сетка фич · 6 модулей'],
    [{ icon: '🎯', title: 'Фокус', sub: 'без лишнего' }, 0, undefined, '🎯 Фокус · без лишнего'],
    [{ icon: 'zap', title: 'Скорость' }, 0, undefined, 'Скорость'],
    [{ icon: '🎯', title: '🎯 Уже с иконкой' }, 0, undefined, '🎯 Уже с иконкой'],
    [{ label: 'Каталог', children: [{ a: 1 }, { a: 2 }, { a: 3 }] }, 0, undefined, 'Каталог (3)'],
    [{ title: 12345, name: 'Фолбэк имя' }, 0, undefined, 'Фолбэк имя'],
    [
      {
        label:
          'Очень длинный заголовок строки который явно превышает шестьдесят четыре символа и должен аккуратно обрезаться',
      },
      0,
      undefined,
      'Очень длинный заголовок строки который явно превышает шестьдеся…',
    ],
    [{ label: '', items: [{}, {}] }, 2, 'Секция', 'Секция 03 (2)'],
  ])('formatSmartRowLabel(%j, %i, %s) -> %s', (data, rowNumber, prefix, expected) => {
    expect(
      formatSmartRowLabel(data as Record<string, unknown> | null | undefined, rowNumber, prefix),
    ).toBe(expected);
  });

  it.each([
    [null, null],
    [{}, null],
    [{ blockType: 'wave-divider' }, null],
    [{ blockName: 'Верхний баннер', heading: 'Игнорировать' }, 'Верхний баннер'],
    [{ heading: 'Что уже решено за вас', items: [1, 2, 3, 4, 5, 6] }, 'Что уже решено за вас · 6'],
    [{ title: 'О проекте' }, 'О проекте'],
    [{ items: [1, 2, 3] }, '3 элемента'],
    [{ quote: 'Отличный шаблон' }, 'Отличный шаблон'],
  ])('extractSmartBlockPreview(%j) -> %j', (data, expected) => {
    expect(extractSmartBlockPreview(data as Record<string, unknown> | null | undefined)).toBe(
      expected,
    );
  });

  it('summarizeArrayPreview возвращает пустую сводку для пустого массива', () => {
    expect(summarizeArrayPreview([])).toEqual({ count: 0, chips: [], overflow: 0 });
  });

  it('summarizeArrayPreview берёт до 3 реальных чипов и считает overflow', () => {
    const summary = summarizeArrayPreview([
      { label: 'Self-hosted' },
      { icon: '⚡', label: 'Быстро' },
      { label: 'Очень длинная подпись для одного чипа' },
      { label: 'Четвёртый' },
      { label: 'Пятый' },
    ]);
    expect(summary).toEqual({
      count: 5,
      chips: ['Self-hosted', '⚡ Быстро', 'Очень длинная подпись д…'],
      overflow: 2,
    });
  });

  it('summarizeArrayPreview пропускает пустые строки, но учитывает их в count и overflow', () => {
    expect(summarizeArrayPreview([{}, { label: 'Один' }, null])).toEqual({
      count: 3,
      chips: ['Один'],
      overflow: 2,
    });
  });

  it.each([
    ['divider', 'utility'],
    ['wave-divider', 'utility'],
    ['spacer', 'utility'],
    ['hero-split', 'hero'],
    ['cta', 'hero'],
    ['gallery', 'media'],
    ['whg-showcase', 'media'],
    ['feature-grid', 'grid'],
    ['tech-stack', 'grid'],
    ['project-types', 'grid'],
    ['showcase-sites', 'grid'],
    ['quote', 'content'],
    ['comparison', 'content'],
    ['rich-text', 'content'],
    ['terminal', 'interactive'],
    ['custom-markup', 'interactive'],
    ['form', 'interactive'],
    ['', 'content'],
  ] as const)('classifyBlockTone(%s) -> %s', (slug, expected) => {
    expect(classifyBlockTone(slug)).toBe(expected);
  });

  it('classifyBlockTone возвращает стабильный не-utility тон для неизвестного слага', () => {
    const first = classifyBlockTone('custom-niche-block');
    const second = classifyBlockTone('custom-niche-block');
    expect(first).toBe(second);
    expect(first).not.toBe('utility');
  });

  it.each([
    { widths: [], available: 200, total: 0, expected: 0 },
    { widths: [60, 60, 60], available: 300, total: 3, expected: 3 },
    { widths: [60, 60, 60], available: 225, total: 5, expected: 3 },
    { widths: [70, 72, 68], available: 145, total: 7, expected: 1 },
    { widths: [70, 72, 68], available: 200, total: 7, expected: 2 },
    { widths: [150, 120, 100], available: 110, total: 4, expected: 1 },
    { widths: [150, 120, 100], available: 60, total: 4, expected: 0 },
  ])(
    'fitVisibleChipCount($widths, $available, total=$total) -> $expected',
    ({ widths, available, total, expected }) => {
      expect(fitVisibleChipCount(widths, available, total)).toBe(expected);
    },
  );

  it.each([
    {
      name: 'heading приоритетнее title',
      fields: [
        { type: 'text', name: 'title', label: 'Название' },
        { type: 'text', name: 'heading', label: 'Заголовок' },
      ],
      expected: { name: 'heading', label: 'Заголовок' },
    },
    {
      name: 'находит title внутри row',
      fields: [
        { type: 'row', fields: [{ type: 'text', name: 'title', label: 'Заголовок секции' }] },
      ],
      expected: { name: 'title', label: 'Заголовок секции' },
    },
    {
      name: 'игнорирует title внутри array и именованной group',
      fields: [
        { type: 'array', name: 'items', fields: [{ type: 'text', name: 'title' }] },
        { type: 'group', name: 'meta', fields: [{ type: 'text', name: 'heading' }] },
      ],
      expected: null,
    },
    {
      name: 'игнорирует readOnly и hidden поля',
      fields: [
        { type: 'text', name: 'heading', admin: { readOnly: true } },
        { type: 'text', name: 'title', admin: { hidden: true } },
      ],
      expected: null,
    },
    {
      name: 'пустой список полей -> null',
      fields: [],
      expected: null,
    },
  ])('findBlockTitleField: $name', ({ fields, expected }) => {
    expect(findBlockTitleField(fields)).toEqual(expected);
  });
});
