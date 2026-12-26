import {
  extractLexicalHeadings,
  findActiveTrail,
  resolveDisplay,
  type BlogGlobalSettings,
  type NavNode,
} from 'contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    readonly href: string;
    readonly children?: React.ReactNode;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { TreeNodes } from '../SideTreePanel';
import { ArticleToc } from './ArticleToc';

describe('extractLexicalHeadings — h2/h3/h4 и рекурсия', () => {
  it('собирает дерево h2 -> h3 -> h4, включая вложенные контейнеры и пропуская block-узлы', () => {
    const ast = {
      root: {
        children: [
          { type: 'heading', tag: 'h2', children: [{ text: 'Архитектура' }] },
          { type: 'heading', tag: 'h3', children: [{ text: 'Модули' }] },
          {
            type: 'quote',
            children: [{ type: 'heading', tag: 'h4', children: [{ text: 'Порты и адаптеры' }] }],
          },
          {
            type: 'block',
            fields: { blockType: 'collapsible' },
            children: [{ type: 'heading', tag: 'h2', children: [{ text: 'Внутри блока' }] }],
          },
          { type: 'heading', tag: 'h2', children: [{ text: 'Деплой' }] },
        ],
      },
    };

    const headings = extractLexicalHeadings(ast);
    expect(headings).toHaveLength(2);
    expect(headings[0]?.label).toBe('Архитектура');
    expect(headings[0]?.children?.[0]?.label).toBe('Модули');
    expect(headings[0]?.children?.[0]?.children?.[0]?.label).toBe('Порты и адаптеры');
    expect(headings[1]?.label).toBe('Деплой');
  });
});

describe('ArticleToc', () => {
  it('не рендерится, когда заголовков меньше 2', () => {
    const html = renderToStaticMarkup(
      <ArticleToc headings={[{ id: 'h1', label: 'Один', href: '#odin' }]} />,
    );
    expect(html).toBe('');
  });

  it('рендерит раскрытое оглавление с заголовками и подзаголовками', () => {
    const headings: NavNode[] = [
      {
        id: 'h1',
        label: 'Основы',
        href: '#osnovy',
        children: [{ id: 'h2', label: 'Детали', href: '#detali' }],
      },
      { id: 'h3', label: 'Итоги', href: '#itogi' },
    ];
    const html = renderToStaticMarkup(<ArticleToc headings={headings} />);
    expect(html).toContain('data-part="article-toc"');
    expect(html).toContain('Содержание статьи');
    expect(html).toContain('href="#osnovy"');
    expect(html).toContain('href="#detali"');
    expect(html).toContain('href="#itogi"');
  });

  it.each([
    { global: undefined, override: undefined, expected: false, label: 'дефолт без поля -> false' },
    { global: false, override: undefined, expected: false, label: 'глобально false -> false' },
    { global: true, override: undefined, expected: true, label: 'глобально true -> true' },
    { global: false, override: true, expected: true, label: 'override true перекрывает false' },
    { global: true, override: false, expected: false, label: 'override false перекрывает true' },
    { global: true, override: null, expected: true, label: 'override null наследует global' },
  ])('resolveDisplay.showInlineToc: $label', ({ global, override, expected }) => {
    const globalSettings: BlogGlobalSettings = {
      showAuthor: true,
      showDate: true,
      showReadingTime: true,
      showTags: true,
      ...(global !== undefined ? { showInlineToc: global } : {}),
      postsPerPage: 10,
      defaultSort: 'newest',
    };
    const res = resolveDisplay(
      {
        displayOverrides: override !== undefined ? { showInlineToc: override } : {},
      },
      globalSettings,
    );
    expect(res.showInlineToc).toBe(expected);
  });
});

describe('SideTreePanel TreeNodes — сепарация групп, раскрытие h3 и активный якорь', () => {
  const nodes: NavNode[] = [
    {
      id: 'ctx-headings',
      label: 'Содержание',
      children: [
        {
          id: 'heading:start',
          label: 'Старт',
          href: '#start',
          children: [{ id: 'heading:sub', label: 'Подзаголовок', href: '#sub' }],
        },
      ],
    },
    {
      id: 'ctx-thread',
      label: 'Модули и возможности',
      href: '/blog/thread/modules',
      children: [
        { id: 'a1', label: 'Магазин', href: '/blog/shop' },
        { id: 'a2', label: 'Блог', href: '/blog/blog' },
      ],
    },
  ];

  it('разделяет корневые группы сепаратором, выделяет заголовки, раскрывает h3 и подсвечивает активный якорь', () => {
    const trail = findActiveTrail(nodes, '/blog/shop');
    const html = renderToStaticMarkup(
      <TreeNodes
        nodes={nodes}
        trail={trail}
        activeHref="/blog/shop"
        activeAnchor="#sub"
        partPrefix="context-nav"
        depth={0}
        defaultOpenRoots
      />,
    );

    // 1. Вторая корневая группа отделена мягким разделителем без сломанного /80
    expect(html).toContain('border-t border-border');
    expect(html).not.toContain('border-border/80');
    // 2. Текстовая группа «Содержание» оформлена как заголовок группы
    expect(html).toContain('data-part="context-nav-group"');
    expect(html).toContain('uppercase');
    // 3. Подзаголовок h3 раскрыт и виден сразу
    expect(html).toContain('Подзаголовок');
    // 4. Активный якорь и активная статья выделены фоном и контрастным акцентным текстом
    expect(html).toContain('aria-current="location"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('bg-accent-soft');
    expect(html).toContain('text-accent-ink');
    expect(html).not.toContain('bg-accent-soft/70');
  });
});
