import type { CollectionConfig } from 'payload';

import { adminsOnly, editorsOnly } from '../lib/access/editors';

const MENU_ROW_LABEL = '/admin/components/MenuItemRowLabel#MenuItemRowLabel';

/**
 * Menus — переиспользуемые меню сайта (ручные ссылки и динамические источники).
 *
 * @remarks
 * Инвариант ядра (`docs/whg/38-invariants.md`). Одно меню свободно смешивает
 * пункты `link` (ручная ссылка с 1 уровнем подпунктов) и `dynamic` (подстановка
 * дерева раздела, серии, тегов, страниц по префиксу или любой публичной коллекции).
 *
 * Меню назначается в слоты `SiteSettings.navigationSlots` или переопределяется
 * на конкретной странице (`Pages.navigation`).
 */
export const Menus: CollectionConfig = {
  slug: 'menus',
  labels: { singular: 'Меню', plural: 'Меню' },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'slug', 'updatedAt'],
    group: 'Контент',
  },
  access: {
    read: () => true,
    create: editorsOnly,
    update: editorsOnly,
    delete: adminsOnly,
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'title',
          label: 'Название',
          type: 'text',
          required: true,
          admin: { width: '60%' },
        },
        {
          name: 'slug',
          label: 'Код',
          type: 'text',
          required: true,
          unique: true,
          index: true,
          admin: {
            width: '40%',
            placeholder: 'main, footer, docs',
            description: 'Короткое имя латиницей.',
          },
        },
      ],
    },
    {
      name: 'items',
      label: 'Пункты',
      type: 'array',
      labels: { singular: 'Пункт', plural: 'Пункты' },
      admin: {
        initCollapsed: true,
        components: { RowLabel: MENU_ROW_LABEL },
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'kind',
              label: 'Вид пункта',
              type: 'select',
              required: true,
              defaultValue: 'link',
              admin: { width: '22%' },
              options: [
                { label: 'Ссылка', value: 'link' },
                { label: 'Из раздела сайта', value: 'dynamic' },
              ],
            },
            {
              name: 'label',
              label: 'Подпись',
              type: 'text',
              admin: {
                width: '34%',
                placeholder: 'Название пункта',
              },
            },
            {
              name: 'href',
              label: 'Ссылка',
              type: 'text',
              admin: {
                width: '32%',
                placeholder: '/path или пусто для группы',
              },
            },
            {
              name: 'external',
              label: 'Новая вкладка',
              type: 'checkbox',
              admin: {
                width: '12%',
                condition: (_, siblingData) => (siblingData?.['kind'] ?? 'link') === 'link',
              },
            },
          ],
        },
        {
          name: 'children',
          label: 'Подпункты',
          type: 'array',
          labels: { singular: 'Подпункт', plural: 'Подпункты' },
          admin: {
            initCollapsed: true,
            components: { RowLabel: MENU_ROW_LABEL },
            condition: (_, siblingData) => (siblingData?.['kind'] ?? 'link') === 'link',
          },
          fields: [
            {
              type: 'row',
              fields: [
                {
                  name: 'label',
                  label: 'Подпись',
                  type: 'text',
                  required: true,
                  admin: { width: '40%', placeholder: 'Название подпункта' },
                },
                {
                  name: 'href',
                  label: 'Ссылка',
                  type: 'text',
                  required: true,
                  admin: { width: '45%', placeholder: '/path' },
                },
                {
                  name: 'external',
                  label: 'Новая вкладка',
                  type: 'checkbox',
                  admin: { width: '15%' },
                },
              ],
            },
          ],
        },
        {
          type: 'row',
          fields: [
            {
              name: 'sourceKey',
              label: 'Откуда брать',
              type: 'select',
              admin: {
                width: '45%',
                condition: (_, siblingData) => siblingData?.['kind'] === 'dynamic',
              },
              options: [
                { label: 'Категории магазина', value: 'shop:sections' },
                { label: 'Серии блога', value: 'blog:threads' },
                { label: 'Теги блога', value: 'blog:tags' },
                { label: 'Страницы по пути', value: 'pages:prefix' },
                { label: 'Города специалистов', value: 'specialists:cities' },
                { label: 'Другая коллекция', value: 'collection' },
              ],
            },
            {
              name: 'mode',
              label: 'Как показать',
              type: 'select',
              defaultValue: 'children',
              admin: {
                width: '35%',
                condition: (_, siblingData) => siblingData?.['kind'] === 'dynamic',
              },
              options: [
                { label: 'Внутри этого пункта', value: 'children' },
                { label: 'В верхнем уровне', value: 'inline' },
              ],
            },
            {
              name: 'limit',
              label: 'Максимум пунктов',
              type: 'number',
              min: 1,
              max: 100,
              defaultValue: 20,
              admin: {
                width: '20%',
                condition: (_, siblingData) => siblingData?.['kind'] === 'dynamic',
              },
            },
          ],
        },
        {
          name: 'prefix',
          label: 'Начало адреса',
          type: 'text',
          admin: {
            placeholder: 'docs/',
            description: 'Опубликованные страницы, адрес которых начинается с этой строки.',
            condition: (_, siblingData) =>
              siblingData?.['kind'] === 'dynamic' && siblingData?.['sourceKey'] === 'pages:prefix',
          },
        },
        {
          type: 'row',
          fields: [
            {
              name: 'collectionSlug',
              label: 'Коллекция',
              type: 'text',
              admin: {
                width: '22%',
                placeholder: 'catalog-sections',
                condition: (_, siblingData) =>
                  siblingData?.['kind'] === 'dynamic' &&
                  siblingData?.['sourceKey'] === 'collection',
              },
            },
            {
              name: 'labelField',
              label: 'Поле названия',
              type: 'text',
              admin: {
                width: '18%',
                placeholder: 'title',
                condition: (_, siblingData) =>
                  siblingData?.['kind'] === 'dynamic' &&
                  siblingData?.['sourceKey'] === 'collection',
              },
            },
            {
              name: 'hrefTemplate',
              label: 'Шаблон ссылки',
              type: 'text',
              admin: {
                width: '24%',
                placeholder: '/shop/{slug}',
                condition: (_, siblingData) =>
                  siblingData?.['kind'] === 'dynamic' &&
                  siblingData?.['sourceKey'] === 'collection',
              },
            },
            {
              name: 'parentField',
              label: 'Поле родителя',
              type: 'text',
              admin: {
                width: '18%',
                placeholder: 'parent',
                condition: (_, siblingData) =>
                  siblingData?.['kind'] === 'dynamic' &&
                  siblingData?.['sourceKey'] === 'collection',
              },
            },
            {
              name: 'sort',
              label: 'Сортировка',
              type: 'text',
              admin: {
                width: '18%',
                placeholder: 'title',
                condition: (_, siblingData) =>
                  siblingData?.['kind'] === 'dynamic' &&
                  siblingData?.['sourceKey'] === 'collection',
              },
            },
          ],
        },
      ],
    },
  ],
};
