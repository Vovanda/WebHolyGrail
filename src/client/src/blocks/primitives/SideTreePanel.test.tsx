import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { findActiveTrail, type NavNode } from 'contracts';

import { TreeNodes, SideTreePanel } from './SideTreePanel';

const TREE: NavNode[] = [
  {
    id: 'root-a',
    label: 'Каталог',
    href: '/shop',
    badge: '10',
    children: [
      {
        id: 'tools',
        label: 'Инструмент',
        href: '/shop/tools',
        badge: '5',
        children: [{ id: 'drills', label: 'Дрели', href: '/shop/drills', badge: '2' }],
      },
    ],
  },
  {
    id: 'root-b',
    label: 'Краски',
    href: '/shop/paint',
    badge: '5',
    children: [{ id: 'white', label: 'Белые', href: '/shop/white', badge: '3' }],
  },
];

describe('SideTreePanel (TreeNodes)', () => {
  it('раскрывает только активную ветку, ставит aria-current="page" и показывает badge', () => {
    const activeHref = '/shop/drills';
    const trail = findActiveTrail(TREE, activeHref);
    const html = renderToStaticMarkup(
      <TreeNodes
        nodes={TREE}
        trail={trail}
        activeHref={activeHref}
        partPrefix="catalog"
        depth={0}
      />,
    );

    expect(html).toContain('data-part="catalog-node"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('>10<');
    expect(html).toContain('>5<');
    expect(html).toContain('>2<');
    // Активная ветка (root-a, tools) раскрыта, неактивная (root-b) закрыта; <a> не вложен в <summary>.
    const openCount = html.match(/aria-expanded="true"/g)?.length ?? 0;
    expect(openCount).toBe(2);
    expect(html).not.toContain('<summary');
    // Активный пункт подсвечен чистой плашкой без боковой вертикальной полоски.
    expect(html).toContain('bg-accent-soft font-semibold text-accent-ink');
    expect(html).not.toContain('before:bg-accent');
    expect(html).not.toContain('before:w-0.5');
  });

  it('поддерживает defaultOpenRoots, нативные якоря #... и нормализует /home?q=1#h', () => {
    const html = renderToStaticMarkup(
      <TreeNodes
        nodes={[
          {
            id: 'root',
            label: 'Навигация',
            href: '/home',
            children: [{ id: 'a1', label: 'Раздел', href: '#section-1' }],
          },
        ]}
        trail={new Set()}
        activeHref="/?tab=1#top"
        partPrefix="context-nav"
        depth={0}
        defaultOpenRoots
      />,
    );

    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('href="#section-1"');
  });

  it('рендерится в неконтролируемом режиме без open/onOpenChange', () => {
    const html = renderToStaticMarkup(
      <SideTreePanel
        nodes={TREE}
        activeHref="/shop/drills"
        title="Каталог"
        ariaLabel="Дерево каталога"
        trigger={({ open, isOpen }) => (
          <button type="button" onClick={open} aria-expanded={isOpen}>
            Каталог
          </button>
        )}
      />,
    );

    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('Каталог');
  });

  it.each([
    {
      depth: 0,
      expectPaged: false,
      title: 'на 1-м уровне (depth=0) оставляет все пункты полотном',
    },
    {
      depth: 1,
      expectPaged: true,
      title: 'во вложенном списке (depth=1) режет по 15 с кнопкой «Показать ещё»',
    },
  ])('$title', ({ depth, expectPaged }) => {
    const flatNodes: NavNode[] = Array.from({ length: 22 }, (_, idx) => ({
      id: `item-${idx + 1}`,
      label: `Запись ${idx + 1}`,
      href: `/blog/post-${idx + 1}`,
    }));
    const html = renderToStaticMarkup(
      <TreeNodes
        nodes={flatNodes}
        trail={new Set()}
        activeHref="/blog"
        partPrefix="context-nav"
        depth={depth}
      />,
    );

    expect(html).toContain('Запись 15');
    if (expectPaged) {
      expect(html).not.toContain('Запись 16');
      expect(html).toContain('Показать ещё (7)');
    } else {
      expect(html).toContain('Запись 16');
      expect(html).not.toContain('Показать ещё');
    }
  });
});
