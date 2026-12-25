import type { CollectionConfig, GlobalConfig } from 'payload';
import { describe, expect, it } from 'vitest';

import {
  COLLAPSIBLE_ARRAY_FIELD_PATH,
  COMPACT_CODE_FIELD_PATH,
  COMPACT_RICHTEXT_FIELD_PATH,
  COMPACT_UPLOAD_MANY_FIELD_PATH,
  FIELD_HELP_DESCRIPTION_PATH,
  SMART_BLOCK_LABEL_PATH,
  SMART_ROW_LABEL_PATH,
  withAdminPolish,
  withAdminPolishGlobal,
} from './admin-polish';

describe('admin-polish', () => {
  it('проставляет hideAPIURL, SmartRowLabel на верхнем уровне и CollapsibleArrayField на вложенных', () => {
    const col: CollectionConfig = {
      slug: 'demo',
      fields: [
        {
          name: 'topArray',
          type: 'array',
          fields: [
            { name: 'label', type: 'text' },
            {
              name: 'children',
              type: 'array',
              fields: [{ name: 'title', type: 'text' }],
            },
          ],
        },
        {
          name: 'layout',
          type: 'blocks',
          blocks: [
            {
              slug: 'hero',
              labels: { singular: 'Главный экран', plural: 'Главные экраны' },
              fields: [
                {
                  name: 'badges',
                  type: 'array',
                  fields: [{ name: 'label', type: 'text' }],
                },
              ],
            },
          ],
        },
        { name: 'gallery', type: 'upload', relationTo: 'media', hasMany: true },
        { name: 'cover', type: 'upload', relationTo: 'media' },
        { name: 'html', type: 'code' },
      ],
    };

    const polished = withAdminPolish(col);
    expect(polished.admin?.hideAPIURL).toBe(true);

    const topArray = polished.fields[0] as {
      admin?: { components?: Record<string, unknown> };
      fields: Array<{ admin?: { components?: Record<string, unknown> } }>;
    };
    expect(topArray.admin?.components?.RowLabel).toBe(SMART_ROW_LABEL_PATH);
    expect(topArray.admin?.components?.Field).toBeUndefined();

    const childArray = topArray.fields[1];
    expect(childArray?.admin?.components?.RowLabel).toBe(SMART_ROW_LABEL_PATH);
    expect(childArray?.admin?.components?.Field).toBe(COLLAPSIBLE_ARRAY_FIELD_PATH);

    const blocks = polished.fields[1] as {
      blocks: Array<{
        admin?: { components?: Record<string, unknown> };
        fields: Array<{ admin?: { components?: Record<string, unknown> } }>;
      }>;
    };
    expect(blocks.blocks[0]?.admin?.components?.Label).toEqual({
      path: SMART_BLOCK_LABEL_PATH,
      clientProps: { blockLabel: 'Главный экран' },
    });
    expect(blocks.blocks[0]?.fields[0]?.admin?.components?.Field).toBe(
      COLLAPSIBLE_ARRAY_FIELD_PATH,
    );

    const galleryField = polished.fields[2] as { admin?: { components?: Record<string, unknown> } };
    const coverField = polished.fields[3] as { admin?: { components?: Record<string, unknown> } };
    const codeField = polished.fields[4] as { admin?: { components?: Record<string, unknown> } };
    expect(galleryField.admin?.components?.Field).toBe(COMPACT_UPLOAD_MANY_FIELD_PATH);
    expect(coverField.admin?.components?.Field).toBeUndefined();
    expect(codeField.admin?.components?.Field).toBe(COMPACT_CODE_FIELD_PATH);
  });

  it('не перезаписывает явно заданные компоненты и hideAPIURL=false', () => {
    const col: CollectionConfig = {
      slug: 'custom',
      admin: { hideAPIURL: false },
      fields: [
        {
          name: 'items',
          type: 'blocks',
          blocks: [
            {
              slug: 'gallery',
              admin: {
                components: {
                  Block: '/custom/GalleryPreview',
                  Label: '/custom/GalleryLabel',
                },
              },
              fields: [
                {
                  name: 'slides',
                  type: 'array',
                  admin: {
                    components: {
                      RowLabel: '/custom/SlideLabel',
                      Field: '/custom/SlideField',
                    },
                  },
                  fields: [{ name: 'caption', type: 'text' }],
                },
              ],
            },
          ],
        },
      ],
    };

    const polished = withAdminPolish(col);
    expect(polished.admin?.hideAPIURL).toBe(false);

    const blocks = polished.fields[0] as {
      blocks: Array<{
        admin?: { components?: Record<string, unknown> };
        fields: Array<{ admin?: { components?: Record<string, unknown> } }>;
      }>;
    };
    expect(blocks.blocks[0]?.admin?.components?.Block).toBe('/custom/GalleryPreview');
    expect(blocks.blocks[0]?.admin?.components?.Label).toBe('/custom/GalleryLabel');
    expect(blocks.blocks[0]?.fields[0]?.admin?.components?.RowLabel).toBe('/custom/SlideLabel');
    expect(blocks.blocks[0]?.fields[0]?.admin?.components?.Field).toBe('/custom/SlideField');
  });

  it('обрабатывает глобалы, включая массивы внутри табов', () => {
    const global: GlobalConfig = {
      slug: 'settings',
      fields: [
        {
          type: 'tabs',
          tabs: [
            {
              label: 'Основное',
              fields: [
                {
                  name: 'links',
                  type: 'array',
                  fields: [{ name: 'title', type: 'text' }],
                },
              ],
            },
          ],
        },
      ],
    };

    const polished = withAdminPolishGlobal(global);
    expect(polished.admin?.hideAPIURL).toBe(true);
    const tabs = polished.fields[0] as {
      tabs: Array<{ fields: Array<{ admin?: { components?: Record<string, unknown> } }> }>;
    };
    expect(tabs.tabs[0]?.fields[0]?.admin?.components?.RowLabel).toBe(SMART_ROW_LABEL_PATH);
    expect(tabs.tabs[0]?.fields[0]?.admin?.components?.Field).toBe(COLLAPSIBLE_ARRAY_FIELD_PATH);
  });

  it('переносит description под FieldHelpDescription без дублей на кастомных полях', () => {
    const col: CollectionConfig = {
      slug: 'help-demo',
      fields: [
        { name: 'withDesc', type: 'text', admin: { description: 'Короткая подсказка' } },
        { name: 'noDesc', type: 'text' },
        {
          name: 'localizedDesc',
          type: 'select',
          options: ['a'],
          admin: { description: { ru: 'Подсказка RU' } },
        },
        {
          name: 'explicitDesc',
          type: 'text',
          admin: {
            description: 'Не перетирать',
            components: { Description: '/custom/Help' },
          },
        },
        {
          name: 'customField',
          type: 'text',
          admin: {
            description: 'У AppearanceField уже есть свой ?',
            components: { Field: '/custom/Appearance' },
          },
        },
        {
          name: 'gallery',
          type: 'upload',
          relationTo: 'media',
          hasMany: true,
          admin: { description: 'Подсказка для галереи' },
        },
      ],
    };

    const polished = withAdminPolish(col);
    const getDesc = (idx: number) =>
      (polished.fields[idx] as { admin?: { components?: { Description?: string } } }).admin
        ?.components?.Description;

    expect(getDesc(0)).toBe(FIELD_HELP_DESCRIPTION_PATH);
    expect(getDesc(1)).toBeUndefined();
    expect(getDesc(2)).toBe(FIELD_HELP_DESCRIPTION_PATH);
    expect(getDesc(3)).toBe('/custom/Help');
    expect(getDesc(4)).toBeUndefined();
    expect(getDesc(5)).toBe(FIELD_HELP_DESCRIPTION_PATH);
  });

  it('оборачивает richText в CompactRichTextField только внутри блоков (depth > 0), оставляя верхний уровень штатным', () => {
    const col: CollectionConfig = {
      slug: 'articles-and-blocks',
      fields: [
        { name: 'body', type: 'richText' },
        {
          name: 'blocks',
          type: 'blocks',
          blocks: [
            {
              slug: 'rich-text',
              fields: [{ name: 'content', type: 'richText' }],
            },
          ],
        },
      ],
    };

    const polished = withAdminPolish(col);
    const topRich = polished.fields[0] as { admin?: { components?: Record<string, unknown> } };
    const blockField = (
      polished.fields[1] as {
        blocks: Array<{ fields: Array<{ admin?: { components?: Record<string, unknown> } }> }>;
      }
    ).blocks[0]?.fields[0];

    expect(topRich.admin?.components?.Field).toBeUndefined();
    expect(blockField?.admin?.components?.Field).toBe(COMPACT_RICHTEXT_FIELD_PATH);
  });
});
