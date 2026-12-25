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
});
