import { describe, expect, it } from 'vitest';

import {
  buildParentTree,
  collectSitemapEntries,
  createHeadingIdResolver,
  extractLexicalHeadings,
  extractPageSectionHeadings,
  findActiveTrail,
  isIndexableSitemapHref,
  isSafeNavHref,
  legacyNavToNodes,
  pageSlugFromPath,
  renderHrefTemplate,
  resolveNavSlot,
  slugifyHeading,
  type NavNode,
} from './navigation';

describe('isSafeNavHref', () => {
  it.each([
    ['/about', true],
    ['/', true],
    ['/#stack', true],
    ['#top', true],
    ['https://example.com', true],
    ['http://example.com/path', true],
    ['mailto:vladimir@sawking.tech', true],
    ['tel:+79001234567', true],
    ['javascript:alert(1)', false],
    ['JAVASCRIPT:alert(1)', false],
    ['data:text/html,<script>', false],
    ['vbscript:msgbox(1)', false],
    ['//evil.com/phish', false],
    ['', false],
    ['   ', false],
    ['relative/no-slash', false],
  ])('%s -> %s', (href, expected) => {
    expect(isSafeNavHref(href)).toBe(expected);
  });
});

describe('isIndexableSitemapHref', () => {
  it.each([
    ['/', true],
    ['/about', true],
    ['/shop/tools', true],
    ['/#features', false],
    ['/about#team', false],
    ['https://example.com', false],
    ['//example.com/x', false],
    ['mailto:a@b.ru', false],
  ])('%s -> %s', (href, expected) => {
    expect(isIndexableSitemapHref(href)).toBe(expected);
  });
});

describe('legacyNavToNodes и resolveNavSlot (R10)', () => {
  it('конвертирует mainNav с подпунктами в NavNode с устойчивыми id', () => {
    const nodes = legacyNavToNodes([
      {
        label: 'Услуги',
        href: '/services',
        children: [{ label: 'Сайты', href: '/services/sites', external: true }],
      },
    ]);
    expect(nodes).toEqual([
      {
        id: 'legacy-0-/services',
        label: 'Услуги',
        href: '/services',
        children: [
          {
            id: 'legacy-0-0-/services/sites',
            label: 'Сайты',
            href: '/services/sites',
            external: true,
          },
        ],
      },
    ]);
  });

  it('без вычисленной навигации отдаёт legacy fallback, с вычисленной - приоритет у слота', () => {
    const fallback = [{ label: 'Главная', href: '/' }];
    expect(resolveNavSlot(null, 'header', fallback)).toEqual({
      visible: true,
      items: [{ id: 'legacy-0-/', label: 'Главная', href: '/' }],
    });

    const resolved = {
      header: { visible: false, items: [] },
      drawer: { visible: true, items: [{ id: 'm1', label: 'Меню', href: '/menu' }] },
      footer: { visible: true, items: [] },
    };
    expect(resolveNavSlot(resolved, 'header', fallback)).toEqual({ visible: false, items: [] });
    expect(resolveNavSlot(resolved, 'drawer', fallback).items[0]?.href).toBe('/menu');
  });

  it('legacyNavToNodes отбрасывает небезопасные протоколы и пустые записи', () => {
    const nodes = legacyNavToNodes([
      { label: 'XSS', href: 'javascript:alert(1)' },
      { label: 'Data', href: 'data:text/html,<script>' },
      { label: '   ', href: '/empty' },
      {
        label: 'Меню',
        href: '/ok',
        children: [
          { label: 'Плохая', href: 'javascript:void(0)' },
          { label: 'Хорошая', href: '/ok/child' },
        ],
      },
    ]);
    expect(nodes).toEqual([
      {
        id: 'legacy-3-/ok',
        label: 'Меню',
        href: '/ok',
        children: [{ id: 'legacy-3-1-/ok/child', label: 'Хорошая', href: '/ok/child' }],
      },
    ]);
  });
});

describe('collectSitemapEntries', () => {
  it('исключает внешние, #якоря, include:false, нормализует /home и дедуплицирует', () => {
    const nodes: NavNode[] = [
      { id: '1', label: 'Home', href: '/home', sitemap: { priority: 1 } },
      { id: '2', label: 'Root', href: '/', sitemap: { lastModified: '2026-12-01' } },
      { id: '3', label: 'Anchor', href: '/#features' },
      { id: '4', label: 'External', href: 'https://github.com', external: true },
      { id: '5', label: 'Hidden', href: '/secret', sitemap: { include: false } },
      {
        id: '6',
        label: 'Group',
        children: [
          { id: '7', label: 'About', href: '/about/' },
          { id: '8', label: 'About dup', href: '/about', sitemap: { priority: 0.7 } },
        ],
      },
    ];
    expect(collectSitemapEntries(nodes, 'https://example.com/')).toEqual([
      { url: 'https://example.com/', lastModified: '2026-12-01', priority: 1 },
      { url: 'https://example.com/about', priority: 0.7 },
    ]);
  });

  it('вырезает URL с include:false, даже если такой же URL есть до и после', () => {
    const nodes: NavNode[] = [
      { id: 'before', label: 'Перед', href: '/noindex-page' },
      {
        id: 'flag',
        label: 'Noindex',
        href: '/noindex-page/',
        sitemap: { include: false },
      },
      { id: 'after', label: 'После', href: '/noindex-page' },
      { id: 'ok', label: 'Видимая', href: '/visible' },
    ];
    expect(collectSitemapEntries(nodes, 'https://example.com').map((e) => e.url)).toEqual([
      'https://example.com/visible',
    ]);
  });
});

describe('buildParentTree', () => {
  it('защищает от циклов A <-> B и ограничивает maxDepth', () => {
    const rows = [
      { id: 'a', parent: 'b', title: 'A' },
      { id: 'b', parent: 'a', title: 'B' },
      { id: 'r1', parent: null, title: 'Root' },
      { id: 'c1', parent: 'r1', title: 'L2' },
      { id: 'c2', parent: 'c1', title: 'L3' },
      { id: 'c3', parent: 'c2', title: 'L4' },
    ];
    const tree = buildParentTree(rows, {
      idOf: (r) => r.id,
      parentIdOf: (r) => r.parent,
      toNode: (r) => ({ id: r.id, label: r.title, href: `/${r.id}` }),
      maxDepth: 2,
    });
    // Циклические узлы не порождают бесконечную рекурсию
    expect(tree.map((n) => n.id)).toEqual(['r1']);
    expect(tree[0]?.children?.map((n) => n.id)).toEqual(['c1']);
    expect(tree[0]?.children?.[0]?.children).toBeUndefined();
  });
});

describe('renderHrefTemplate', () => {
  it.each([
    [
      '/shop/{slug}',
      { slug: 'краски & лаки' },
      '/shop/%D0%BA%D1%80%D0%B0%D1%81%D0%BA%D0%B8%20%26%20%D0%BB%D0%B0%D0%BA%D0%B8',
    ],
    ['/p/{meta.slug}', { meta: { slug: 'hello' } }, '/p/hello'],
    ['/p/{missing}', { slug: 'x' }, null],
    ['/p/{toString}', { slug: 'x' }, null],
    ['/p/{constructor}', { slug: 'x' }, null],
    ['/p/{nested}', { nested: { id: 1 } }, null],
    ['/p/{arr}', { arr: ['a'] }, null],
    ['/p/{flag}', { flag: true }, null],
    ['javascript:{x}', { x: 'alert(1)' }, null],
    ['//{host}/a', { host: 'evil.com' }, null],
  ])('%s -> %s', (tpl, doc, expected) => {
    expect(renderHrefTemplate(tpl, doc)).toBe(expected);
  });
});

describe('findActiveTrail', () => {
  it('возвращает id активного узла и всех его предков', () => {
    const tree: NavNode[] = [
      {
        id: 'cat',
        label: 'Каталог',
        href: '/shop',
        children: [
          {
            id: 'tools',
            label: 'Инструмент',
            href: '/shop/tools',
            children: [{ id: 'drills', label: 'Дрели', href: '/shop/drills' }],
          },
          { id: 'paint', label: 'Краски', href: '/shop/paint' },
        ],
      },
    ];
    expect(Array.from(findActiveTrail(tree, '/shop/drills/'))).toEqual(['drills', 'tools', 'cat']);
    expect(Array.from(findActiveTrail(tree, '/unknown'))).toEqual([]);
  });
});

describe('pageSlugFromPath', () => {
  it.each([
    ['/', 'home'],
    ['/about', 'about'],
    ['/about/', 'about'],
    ['/docs/intro?tab=1#top', 'docs/intro'],
    ['/shop', null],
    ['/shop/tools', null],
    ['/blog/my-post', null],
    ['/api/pages', null],
    ['/internal/video/key/1', null],
    ['/admin', null],
    ['/channel/demo', null],
    ['/cart', null],
    ['/order/abc', null],
    ['/orders', null],
    ['/specialists', null],
    ['/specialists/ivan', null],
    ['/i/token', null],
    ['', null],
    [null, null],
  ])('%s -> %s', (input, expected) => {
    expect(pageSlugFromPath(input)).toBe(expected);
  });
});

describe('slugifyHeading и createHeadingIdResolver', () => {
  it.each([
    ['Введение и обзор', 'vvedenie-i-obzor'],
    ['Щучьи истории: часть 1!', 'shchuchi-istorii-chast-1'],
    ['Подъезд и объект', 'podezd-i-obekt'],
    ['Hello   World---', 'hello-world'],
    ['   ', 'section'],
    ['!!!', 'section'],
  ])('%s -> %s', (input, expected) => {
    expect(slugifyHeading(input)).toBe(expected);
  });

  it('дедуплицирует одинаковые заголовки суффиксом -2, -3', () => {
    const resolve = createHeadingIdResolver();
    expect([resolve('Обзор'), resolve('Обзор'), resolve('обзор!'), resolve('Итоги')]).toEqual([
      'obzor',
      'obzor-2',
      'obzor-3',
      'itogi',
    ]);
  });
});

describe('extractLexicalHeadings', () => {
  it('собирает дерево h2 -> h3 и пропускает h1/пустые/незаголовочные узлы', () => {
    const value = {
      root: {
        type: 'root',
        children: [
          { type: 'heading', tag: 'h1', children: [{ type: 'text', text: 'Главный' }] },
          { type: 'heading', tag: 'h3', children: [{ type: 'text', text: 'Вступление' }] },
          { type: 'heading', tag: 'h2', children: [{ type: 'text', text: 'Архитектура' }] },
          { type: 'paragraph', children: [{ type: 'text', text: 'Абзац' }] },
          {
            type: 'heading',
            tag: 'h3',
            children: [
              { type: 'text', text: 'Слой ' },
              { type: 'text', text: 'данных' },
            ],
          },
          { type: 'heading', tag: 'h3', children: [{ type: 'text', text: 'Слой данных' }] },
          { type: 'heading', tag: 'h2', children: [{ type: 'text', text: '   ' }] },
        ],
      },
    };

    expect(extractLexicalHeadings(value)).toEqual([
      {
        id: 'heading:vstuplenie',
        label: 'Вступление',
        href: '#vstuplenie',
        sitemap: { include: false },
      },
      {
        id: 'heading:arhitektura',
        label: 'Архитектура',
        href: '#arhitektura',
        sitemap: { include: false },
        children: [
          {
            id: 'heading:sloy-dannyh',
            label: 'Слой данных',
            href: '#sloy-dannyh',
            sitemap: { include: false },
          },
          {
            id: 'heading:sloy-dannyh-2',
            label: 'Слой данных',
            href: '#sloy-dannyh-2',
            sitemap: { include: false },
          },
        ],
      },
    ]);
  });

  it('возвращает пустой список для пустого/невалидного входа', () => {
    expect(extractLexicalHeadings(null)).toEqual([]);
    expect(extractLexicalHeadings({})).toEqual([]);
    expect(extractLexicalHeadings({ root: { children: [] } })).toEqual([]);
  });
});

describe('extractPageSectionHeadings', () => {
  it('извлекает явные якоря, генерирует авто-якоря по заголовку с дедупликацией и пропускает декоративные блоки', () => {
    const blocks = [
      { blockType: 'hero', blockName: 'top', heading: 'Начало' },
      { blockType: 'hero-split', heading: 'Хиро без ручного якоря не попадает' },
      { blockType: 'features', anchor: 'features', title: 'Возможности' },
      { blockType: 'prose', blockName: 'features', title: 'Дубль явного' },
      { blockType: 'prose', blockName: 'Русское имя', title: 'Сайты, которые уже работают' },
      { blockType: 'prose', heading: 'Сайты, которые уже работают' },
      { blockType: 'prose', heading: '5 причин выбрать нас' },
      { blockType: 'prose', heading: 'Stack' },
      { blockType: 'request-form', blockName: 'contact', title: 'Форма' },
      { blockType: 'separator', title: 'Разделитель' },
      { blockType: 'prose', blockName: 'stack', eyebrow: 'Технологии' },
      { blockType: 'prose', blockName: 'growth' },
    ];

    expect(extractPageSectionHeadings(blocks)).toEqual([
      { id: 'section:top', label: 'Начало', href: '#top', sitemap: { include: false } },
      {
        id: 'section:features',
        label: 'Возможности',
        href: '#features',
        sitemap: { include: false },
      },
      {
        id: 'section:sayty-kotorye-uzhe-rabotayut',
        label: 'Сайты, которые уже работают',
        href: '#sayty-kotorye-uzhe-rabotayut',
        sitemap: { include: false },
      },
      {
        id: 'section:sayty-kotorye-uzhe-rabotayut-2',
        label: 'Сайты, которые уже работают',
        href: '#sayty-kotorye-uzhe-rabotayut-2',
        sitemap: { include: false },
      },
      {
        id: 'section:s-5-prichin-vybrat-nas',
        label: '5 причин выбрать нас',
        href: '#s-5-prichin-vybrat-nas',
        sitemap: { include: false },
      },
      {
        id: 'section:stack-2',
        label: 'Stack',
        href: '#stack-2',
        sitemap: { include: false },
      },
      { id: 'section:stack', label: 'Технологии', href: '#stack', sitemap: { include: false } },
      { id: 'section:growth', label: 'growth', href: '#growth', sitemap: { include: false } },
    ]);
  });

  it('пропускает wave-divider и блоки выключенных модулей при переданных toggles', () => {
    const blocks = [
      { blockType: 'wave-divider', heading: 'Волна' },
      { blockType: 'shop-showcase', anchor: 'catalog', heading: 'Каталог' },
      { blockType: 'articles-section', heading: 'Блог' },
      { blockType: 'prose', heading: 'О проекте' },
    ];
    expect(
      extractPageSectionHeadings(blocks, { 'module.shop': false, 'module.blog': true }).map(
        (n) => n.href,
      ),
    ).toEqual(['#blog', '#o-proekte']);
  });
});
