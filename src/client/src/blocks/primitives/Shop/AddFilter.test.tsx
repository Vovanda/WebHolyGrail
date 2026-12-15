import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Facet } from 'contracts';

import { AddFilter } from './AddFilter';
import type { FilterPlace } from './facet-parts';

const BASE_PLACE: FilterPlace = {
  basePath: '/shop',
  query: '',
  sort: 'popular',
  state: {},
  characteristics: [
    {
      key: 'in-stock',
      title: 'В наличии',
      kind: 'bool',
      filter: 'checks',
      quick: true,
      inCard: false,
    },
    {
      key: 'price',
      title: 'Цена',
      unit: '₽',
      kind: 'number',
      filter: 'range',
      quick: false,
      inCard: false,
    },
  ],
};

const PRICE_FACET: Facet = {
  key: 'price',
  kind: 'number',
  title: 'Цена',
  unit: '₽',
  group: null,
  view: 'range',
  bounds: { min: 500, max: 5000 },
  selected: {},
};

const WEIGHT_FACET: Facet = {
  key: 'weight',
  kind: 'number',
  title: 'Вес',
  unit: 'г',
  group: null,
  view: 'range',
  bounds: { min: 95, max: 340 },
  selected: {},
};

describe('AddFilter', () => {
  it('когда скрытый фасет один (Цена на /shop), показывает прямой чипс «Цена, ₽» вместо «+ Свойство»', () => {
    const html = renderToStaticMarkup(<AddFilter place={BASE_PLACE} facets={[PRICE_FACET]} />);
    expect(html).toContain('Цена, ₽');
    expect(html).not.toContain('+ Свойство');
    expect(html).toContain('Применить');
  });

  it('когда скрытых фасетов >= 2, группирует их в меню «+ Свойство»', () => {
    const html = renderToStaticMarkup(
      <AddFilter place={BASE_PLACE} facets={[PRICE_FACET, WEIGHT_FACET]} />,
    );
    expect(html).toContain('+ Свойство');
    expect(html).toContain('Цена');
    expect(html).toContain('Вес');
  });
});
