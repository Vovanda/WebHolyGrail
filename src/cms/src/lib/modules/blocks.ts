import type { Block, BlocksField } from 'payload';

import { disabledBlocks, moduleOfBlock, MODULES } from 'contracts';

import { readToggles } from '../toggles/source';

/**
 * Какие блоки можно поставить: без блоков выключенных модулей.
 *
 * @remarks
 * Payload пересчитывает `filterOptions` при каждом запросе состояния формы,
 * поэтому выключенный модуль убирает свои блоки из выбора без перезапуска.
 * Уже стоящий на странице блок такого модуля в списке остаётся: Payload
 * отклоняет сохранение документа с блоком вне `filterOptions`, и владелец не
 * смог бы поправить страницу, не удалив блок. Данные остаются, а сайт рисует
 * на месте такого блока заглушку того же размера.
 */
export function moduleBlockFilter(
  field: string,
  blocks: readonly Block[],
): NonNullable<BlocksField['filterOptions']> {
  return async ({ req, siblingData }) => {
    const off = new Set(disabledBlocks(await readToggles(req.payload)));
    if (off.size === 0) return true;
    const rows = (siblingData as Record<string, unknown> | undefined)?.[field];
    const present = new Set(
      (Array.isArray(rows) ? rows : []).map((r) =>
        String((r as { blockType?: unknown }).blockType),
      ),
    );
    return blocks.map((b) => b.slug).filter((slug) => !off.has(slug) || present.has(slug));
  };
}

/**
 * Категории стандартных блоков и порядок внутри каждой категории по частоте
 * использования на реальных сайтах (наиболее частые — выше).
 */
export const CORE_BLOCK_CATEGORIES: readonly {
  readonly group: string;
  readonly slugs: readonly string[];
}[] = [
  {
    group: 'Экраны и акции',
    slugs: [
      'hero-split',
      'hero',
      'hero-cinematic',
      'banner-slider',
      'cta-banner',
      'achievement-banner',
    ],
  },
  {
    group: 'Текст и структура',
    slugs: [
      'rich-text',
      'prose',
      'feature-grid',
      'faq-accordion',
      'quote',
      'comparison-table',
      'timeline',
      'collapsible',
      'document-list',
      'certified-notice',
    ],
  },
  {
    group: 'Медиа и галереи',
    slugs: ['gallery', 'carousel', 'video', 'video-set'],
  },
  {
    group: 'Повтор и оформление',
    slugs: [
      'wave-divider',
      'reusable-ref',
      'page-ref',
      'custom-markup',
      'install-snippet',
      'stack-transparency',
      'built-with',
    ],
  },
];

function coreCategoryOf(
  slug: string,
): { group: string; groupRank: number; itemRank: number } | null {
  for (let g = 0; g < CORE_BLOCK_CATEGORIES.length; g += 1) {
    const cat = CORE_BLOCK_CATEGORIES[g]!;
    const idx = cat.slugs.indexOf(slug);
    if (idx !== -1) return { group: cat.group, groupRank: g, itemRank: idx };
  }
  return null;
}

/**
 * Группирует и сортирует блоки для окна «Добавить блок»:
 * 1) стандартные категории по частоте использования (`Экраны и акции`, `Текст и структура`,
 *    `Медиа и галереи`, `Повтор и оформление`),
 * 2) модульные группы в порядке `MODULES`,
 * 3) доменные блоки сайта со своей группой или в группе `Дополнительные`.
 */
export function groupedByModule(blocks: readonly Block[]): Block[] {
  const coreCount = CORE_BLOCK_CATEGORIES.length;

  const meta = (b: Block, index: number) => {
    const modKey = moduleOfBlock(b.slug);
    if (modKey) {
      const modIdx = MODULES.findIndex((m) => m.key === modKey);
      return {
        groupRank: coreCount + Math.max(0, modIdx),
        itemRank: index,
        defaultGroup: MODULES[modIdx]?.title ?? 'Модули',
      };
    }

    const core = coreCategoryOf(b.slug);
    if (core) {
      return {
        groupRank: core.groupRank,
        itemRank: core.itemRank,
        defaultGroup: core.group,
      };
    }

    return {
      groupRank: coreCount + MODULES.length + (b.admin?.group ? 0 : 1),
      itemRank: index,
      defaultGroup: 'Дополнительные',
    };
  };

  return blocks
    .map((b, i) => ({ b, i, ...meta(b, i) }))
    .sort((x, y) => x.groupRank - y.groupRank || x.itemRank - y.itemRank || x.i - y.i)
    .map(({ b, defaultGroup }) => {
      if (b.admin?.group) return b;
      return { ...b, admin: { ...b.admin, group: defaultGroup } };
    });
}
