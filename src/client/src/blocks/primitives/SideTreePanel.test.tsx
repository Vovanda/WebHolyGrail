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
    // Активная ветка (root-a, tools) раскрыта, неактивная (root-b) закрыта
    const openCount = html.match(/<details open=""/g)?.length ?? 0;
    expect(openCount).toBe(2);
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
