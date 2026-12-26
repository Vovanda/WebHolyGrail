import { describe, expect, it } from 'vitest';
import type { NavNode } from 'contracts';

import {
  countTreeNodes,
  filterTreeNodes,
  isMenuHrefActive,
  sliceSubmenuItems,
  SUBMENU_MAX_ITEMS,
  toSamePageHashHref,
} from './menu-limits';

function makeItems(count: number): NavNode[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `item-${idx + 1}`,
    label: `Категория ${idx + 1}`,
    href: `/shop/cat-${idx + 1}`,
  }));
}

describe('menu-limits', () => {
  it.each([
    { total: 5, current: '/shop/cat-2', expectedLen: 5, expectedOverflow: 0 },
    { total: 12, current: '/shop/cat-12', expectedLen: 12, expectedOverflow: 0 },
    { total: 20, current: '/shop/cat-3', expectedLen: SUBMENU_MAX_ITEMS, expectedOverflow: 8 },
    { total: 100, current: '/shop/cat-77', expectedLen: SUBMENU_MAX_ITEMS, expectedOverflow: 88 },
  ])(
    'sliceSubmenuItems(total=$total, current=$current): соблюдает лимит и сохраняет активный пункт',
    ({ total, current, expectedLen, expectedOverflow }) => {
      const items = makeItems(total);
      const res = sliceSubmenuItems(items, current);
      expect(res.visible).toHaveLength(expectedLen);
      expect(res.overflowCount).toBe(expectedOverflow);
      expect(res.visible.some((item) => isMenuHrefActive(item.href, current))).toBe(true);
    },
  );

  it('countTreeNodes рекурсивно считает все уровни вложенности', () => {
    const tree: NavNode[] = [
      {
        id: 'g1',
        label: 'Группа 1',
        children: [
          { id: 'c1', label: 'A', href: '/a' },
          { id: 'c2', label: 'B', href: '/b', children: [{ id: 'c21', label: 'B1', href: '/b1' }] },
        ],
      },
      { id: 'g2', label: 'Группа 2', href: '/g2' },
    ];
    expect(countTreeNodes(tree)).toBe(5);
  });

  it('filterTreeNodes фильтрует листья с сохранением предков и оставляет ветку при совпадении родителя', () => {
    const tree: NavNode[] = [
      {
        id: 'tools',
        label: 'Электроинструмент',
        children: [
          { id: 'drills', label: 'Дрели и шуруповёрты', href: '/shop/drills' },
          { id: 'saws', label: 'Пилы циркулярные', href: '/shop/saws' },
        ],
      },
      {
        id: 'garden',
        label: 'Садовая техника',
        children: [{ id: 'mowers', label: 'Газонокосилки', href: '/shop/mowers' }],
      },
    ];

    const byLeaf = filterTreeNodes(tree, 'шуруп');
    expect(byLeaf).toHaveLength(1);
    expect(byLeaf[0]!.id).toBe('tools');
    expect(byLeaf[0]!.children?.map((c) => c.id)).toEqual(['drills']);

    const byParent = filterTreeNodes(tree, 'садовая');
    expect(byParent).toHaveLength(1);
    expect(byParent[0]!.children?.map((c) => c.id)).toEqual(['mowers']);

    expect(filterTreeNodes(tree, 'несуществующее')).toEqual([]);
  });

  it('isMenuHrefActive не подсвечивает якорные ссылки /#section как активную страницу /', () => {
    expect(isMenuHrefActive('/', '/')).toBe(true);
    expect(isMenuHrefActive('/blog', '/blog/')).toBe(true);
    expect(isMenuHrefActive('/#features', '/')).toBe(false);
    expect(isMenuHrefActive('/#stack', '/')).toBe(false);
    expect(isMenuHrefActive('#intro', '/')).toBe(false);
  });

  it.each([
    { href: '#growth', current: '/', expected: '#growth' },
    { href: '/#growth', current: '/', expected: '#growth' },
    { href: '/home#growth', current: '/', expected: '#growth' },
    { href: '/docs#api', current: '/docs/', expected: '#api' },
    { href: '/#growth', current: '/docs', expected: null },
    { href: '/docs?tab=1#api', current: '/docs', expected: null },
    { href: '/blog', current: '/blog', expected: null },
    { href: '#', current: '/', expected: null },
  ])('toSamePageHashHref($href на $current) -> $expected', ({ href, current, expected }) => {
    expect(toSamePageHashHref(href, current)).toBe(expected);
  });
});
