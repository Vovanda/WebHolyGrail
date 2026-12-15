import { type Characteristic, type Facet } from 'contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    prefetch,
    scroll: _scroll,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    prefetch?: boolean;
    scroll?: boolean;
    [k: string]: unknown;
  }) => (
    <a href={href} data-prefetch={prefetch === false ? 'false' : undefined} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('next/form', () => ({
  default: ({
    action,
    scroll: _scroll,
    children,
    ...rest
  }: {
    action: string;
    scroll?: boolean;
    children: React.ReactNode;
  }) => (
    <form action={action} {...rest}>
      {children}
    </form>
  ),
}));

vi.mock('../SidePanel', () => ({
  SidePanel: ({
    trigger,
    children,
  }: {
    trigger: (p: { open: () => void; isOpen: boolean }) => React.ReactNode;
    children: React.ReactNode;
  }) => (
    <div>
      {trigger({ open: () => undefined, isOpen: false })}
      <div data-mock-panel>{children}</div>
    </div>
  ),
}));

const { AddFilter } = await import('./AddFilter');
const { CatalogFilters } = await import('./CatalogFilters');
const { FacetPanel } = await import('./FacetPanel');
const { QuickFilters } = await import('./QuickFilters');
const { RangeForm } = await import('./RangeForm');
const { ShopSearchBar } = await import('./ShopSearchBar');

const CHARS: readonly Characteristic[] = [
  {
    key: 'in-stock',
    title: 'В наличии',
    unit: null,
    kind: 'bool',
    group: null,
    filter: 'checks',
    inCard: false,
    quick: true,
  },
  {
    key: 'sale',
    title: 'Со скидкой',
    unit: null,
    kind: 'bool',
    group: null,
    filter: 'checks',
    inCard: false,
    quick: true,
  },
  {
    key: 'price',
    title: 'Цена',
    unit: null,
    kind: 'number',
    group: null,
    filter: 'range',
    inCard: false,
    quick: false,
  },
  {
    key: 'temp',
    title: 'Температура',
    unit: '°C',
    kind: 'number',
    group: null,
    filter: 'range',
    inCard: true,
    quick: false,
  },
];

const PLACE = {
  basePath: '/shop',
  state: {},
  characteristics: CHARS,
  query: '',
  sort: 'default',
};

describe('фильтры магазина (стабилизация F1–F9)', () => {
  it('CatalogFilters: непрозрачная нижняя панель, число товаров и спокойная кнопка при 0', () => {
    const withItems = renderToStaticMarkup(
      <CatalogFilters found={25} selected={1} resetHref="/shop">
        <div>поля</div>
      </CatalogFilters>,
    );
    expect(withItems).toContain('bg-[var(--side-panel-bg,var(--color-bg))]');
    expect(withItems).not.toContain('bg-[inherit]');
    expect(withItems).toContain('Показать 25');
    expect(withItems).toContain('data-prefetch="false"');
    expect(withItems).toContain('bg-accent');

    const empty = renderToStaticMarkup(
      <CatalogFilters found={0} selected={1} resetHref="/shop">
        <div>поля</div>
      </CatalogFilters>,
    );
    expect(empty).toContain('Ничего не найдено');
    expect(empty).not.toContain('filter-show" class="bg-accent');
    expect(empty).toContain('border-border-strong bg-surface');
  });

  it('QuickFilters: булева кнопка приглушается при 0 вместо исчезновения и без prefetch', () => {
    const facets: Facet[] = [
      {
        key: 'in-stock',
        kind: 'bool',
        title: 'В наличии',
        unit: null,
        group: null,
        view: 'checks',
        options: [
          { value: 'да', count: 0, selected: false },
          { value: 'нет', count: 5, selected: false },
        ],
      },
    ];
    const html = renderToStaticMarkup(<QuickFilters place={PLACE} facets={facets} />);
    expect(html).toContain('В наличии');
    expect(html).toContain('opacity-50');
    expect(html).toContain('data-prefetch="false"');
  });

  it('RangeForm: контролируемые значения и ограничение min=0 только для неотрицательных шкал', () => {
    const priceFacet: Facet = {
      key: 'price',
      kind: 'number',
      title: 'Цена',
      unit: null,
      group: null,
      view: 'range',
      bounds: { min: 100, max: 5000 },
      selected: { min: 200, max: 900 },
    };
    const priceHtml = renderToStaticMarkup(<RangeForm place={PLACE} facet={priceFacet} />);
    expect(priceHtml).toContain('value="200"');
    expect(priceHtml).toContain('value="900"');
    expect(priceHtml).toContain('min="0"');

    const tempFacet: Facet = {
      key: 'temp',
      kind: 'number',
      title: 'Температура',
      unit: '°C',
      group: null,
      view: 'range',
      bounds: { min: -40, max: 80 },
      selected: {},
    };
    const tempHtml = renderToStaticMarkup(<RangeForm place={PLACE} facet={tempFacet} />);
    expect(tempHtml).not.toContain('min="0"');
    expect(tempHtml).toContain('Применить');

    const panelHtml = renderToStaticMarkup(
      <FacetPanel place={PLACE} facets={[priceFacet, tempFacet]} />,
    );
    expect(panelHtml).not.toContain('Применить');
    expect(panelHtml).toContain('data-facet-key="price"');
    expect(panelHtml).toContain('data-facet-key="temp"');
  });

  it('AddFilter ограничивает ширину выпадающей панели экраном', () => {
    const facets: Facet[] = [
      {
        key: 'price',
        kind: 'number',
        title: 'Цена',
        unit: null,
        group: null,
        view: 'range',
        bounds: { min: 100, max: 5000 },
        selected: {},
      },
    ];
    const html = renderToStaticMarkup(<AddFilter place={PLACE} facets={facets} />);
    expect(html).toContain('max-w-[calc(100vw-2rem)]');
  });

  it('ShopSearchBar использует компактный placeholder на странице раздела', () => {
    const html = renderToStaticMarkup(
      <ShopSearchBar
        query=""
        scope={{ slug: 'test-paint', title: 'Очень длинное название раздела красок' }}
      />,
    );
    expect(html).toContain('placeholder="Поиск в разделе"');
  });
});
