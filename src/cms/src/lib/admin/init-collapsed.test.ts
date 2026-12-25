import type { CollectionConfig, Field, GlobalConfig } from 'payload';
import { describe, expect, it } from 'vitest';

import {
  collapseFieldsByDefault,
  withInitCollapsed,
  withInitCollapsedGlobal,
} from './init-collapsed';

describe('collapseFieldsByDefault', () => {
  it('сворачивает array, blocks и collapsible рекурсивно, не трогая явное initCollapsed: false и не мутируя исходник', () => {
    const source: Field[] = [
      {
        name: 'items',
        type: 'array',
        fields: [
          {
            name: 'nested',
            type: 'array',
            fields: [{ name: 'title', type: 'text' }],
          },
        ],
      },
      {
        name: 'explicitOpen',
        type: 'array',
        admin: { initCollapsed: false },
        fields: [{ name: 'title', type: 'text' }],
      },
      {
        type: 'tabs',
        tabs: [
          {
            label: 'Вкладка',
            fields: [
              {
                type: 'row',
                fields: [
                  {
                    type: 'collapsible',
                    label: 'Секция',
                    fields: [{ name: 'note', type: 'text' }],
                  },
                ],
              },
              {
                name: 'layout',
                type: 'blocks',
                blocks: [
                  {
                    slug: 'hero',
                    fields: [
                      {
                        name: 'links',
                        type: 'array',
                        fields: [{ name: 'href', type: 'text' }],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ];

    const result = collapseFieldsByDefault(source);

    // Исходник не мутирован.
    expect((source[0] as { admin?: { initCollapsed?: boolean } }).admin).toBeUndefined();

    const itemsField = result[0] as { admin?: { initCollapsed?: boolean }; fields: Field[] };
    expect(itemsField.admin?.initCollapsed).toBe(true);
    expect(
      (itemsField.fields[0] as { admin?: { initCollapsed?: boolean } }).admin?.initCollapsed,
    ).toBe(true);

    const explicitOpen = result[1] as { admin?: { initCollapsed?: boolean } };
    expect(explicitOpen.admin?.initCollapsed).toBe(false);

    const tabsField = result[2] as { tabs: Array<{ fields: Field[] }> };
    const rowField = tabsField.tabs[0]!.fields[0] as { fields: Field[] };
    expect(
      (rowField.fields[0] as { admin?: { initCollapsed?: boolean } }).admin?.initCollapsed,
    ).toBe(true);

    const blocksField = tabsField.tabs[0]!.fields[1] as {
      admin?: { initCollapsed?: boolean };
      blocks: Array<{ fields: Field[] }>;
    };
    expect(blocksField.admin?.initCollapsed).toBe(true);
    expect(
      (blocksField.blocks[0]!.fields[0] as { admin?: { initCollapsed?: boolean } }).admin
        ?.initCollapsed,
    ).toBe(true);
  });

  it('withInitCollapsed и withInitCollapsedGlobal оборачивают коллекции и глобалы', () => {
    const col: CollectionConfig = {
      slug: 'test',
      fields: [{ name: 'list', type: 'array', fields: [{ name: 'x', type: 'text' }] }],
    };
    const glob: GlobalConfig = {
      slug: 'test-global',
      fields: [{ name: 'list', type: 'array', fields: [{ name: 'x', type: 'text' }] }],
    };

    expect(
      (withInitCollapsed(col).fields[0] as { admin?: { initCollapsed?: boolean } }).admin
        ?.initCollapsed,
    ).toBe(true);
    expect(
      (withInitCollapsedGlobal(glob).fields[0] as { admin?: { initCollapsed?: boolean } }).admin
        ?.initCollapsed,
    ).toBe(true);
  });
});
