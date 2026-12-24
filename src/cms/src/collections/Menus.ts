import type { CollectionConfig } from 'payload';

import { adminsOnly, editorsOnly } from '../lib/access/editors';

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
      name: 'title',
      label: 'Название',
      type: 'text',
      required: true,
    },
    {
      name: 'slug',
      label: 'Код (slug)',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      admin: {
        description: 'Уникальный идентификатор меню латиницей (например: main, footer, docs-nav).',
      },
    },
    {
      name: 'items',
      label: 'Пункты меню',
      type: 'array',
      labels: { singular: 'Пункт', plural: 'Пункты' },
      fields: [
        {
          name: 'kind',
          label: 'Тип пункта',
          type: 'select',
          required: true,
          defaultValue: 'link',
          options: [
            { label: 'Ручная ссылка', value: 'link' },
            { label: 'Динамический источник', value: 'dynamic' },
          ],
        },
        {
          name: 'label',
          label: 'Подпись',
          type: 'text',
          admin: {
            description:
              'Для ручной ссылки — текст пункта. Для динамического источника в режиме «подпункты» — заголовок группы.',
          },
        },
        {
          name: 'href',
          label: 'Ссылка',
          type: 'text',
          admin: {
            description:
              'Необязательно: пункт без ссылки работает как заголовок группы (dropdown в шапке, заголовок колонки в подвале).',
          },
        },
        {
          name: 'external',
          label: 'Открывать в новой вкладке',
          type: 'checkbox',
          admin: {
            condition: (_, siblingData) => (siblingData?.['kind'] ?? 'link') === 'link',
          },
        },
        {
          name: 'children',
          label: 'Подпункты',
          type: 'array',
          labels: { singular: 'Подпункт', plural: 'Подпункты' },
          admin: {
            condition: (_, siblingData) => (siblingData?.['kind'] ?? 'link') === 'link',
          },
          fields: [
            { name: 'label', label: 'Подпись', type: 'text', required: true },
            { name: 'href', label: 'Ссылка', type: 'text', required: true },
            { name: 'external', label: 'Открывать в новой вкладке', type: 'checkbox' },
          ],
        },
        {
          name: 'sourceKey',
          label: 'Источник',
          type: 'select',
          admin: {
            condition: (_, siblingData) => siblingData?.['kind'] === 'dynamic',
          },
          options: [
            { label: 'Категории магазина', value: 'shop:sections' },
            { label: 'Серии блога', value: 'blog:threads' },
            { label: 'Теги блога', value: 'blog:tags' },
            { label: 'Страницы по префиксу', value: 'pages:prefix' },
            { label: 'Города специалистов', value: 'specialists:cities' },
            { label: 'Произвольная коллекция', value: 'collection' },
          ],
        },
        {
          name: 'mode',
          label: 'Как вставлять',
          type: 'select',
          defaultValue: 'children',
          admin: {
            condition: (_, siblingData) => siblingData?.['kind'] === 'dynamic',
          },
          options: [
            { label: 'Подпунктами внутри этого пункта', value: 'children' },
            { label: 'Развернуть прямо в верхний уровень', value: 'inline' },
          ],
        },
        {
          name: 'prefix',
          label: 'Префикс адреса',
          type: 'text',
          admin: {
            placeholder: 'docs/',
            description: 'Отбирать опубликованные страницы, чей slug начинается с этого префикса.',
            condition: (_, siblingData) =>
              siblingData?.['kind'] === 'dynamic' && siblingData?.['sourceKey'] === 'pages:prefix',
          },
        },
        {
          name: 'limit',
          label: 'Лимит пунктов',
          type: 'number',
          min: 1,
          max: 100,
          defaultValue: 20,
          admin: {
            condition: (_, siblingData) => siblingData?.['kind'] === 'dynamic',
          },
        },
        {
          name: 'collectionSlug',
          label: 'Коллекция (slug)',
          type: 'text',
          admin: {
            placeholder: 'catalog-sections',
            condition: (_, siblingData) =>
              siblingData?.['kind'] === 'dynamic' && siblingData?.['sourceKey'] === 'collection',
          },
        },
        {
          name: 'labelField',
          label: 'Поле подписи',
          type: 'text',
          admin: {
            placeholder: 'title',
            condition: (_, siblingData) =>
              siblingData?.['kind'] === 'dynamic' && siblingData?.['sourceKey'] === 'collection',
          },
        },
        {
          name: 'hrefTemplate',
          label: 'Шаблон ссылки',
          type: 'text',
          admin: {
            placeholder: '/shop/{slug}',
            condition: (_, siblingData) =>
              siblingData?.['kind'] === 'dynamic' && siblingData?.['sourceKey'] === 'collection',
          },
        },
        {
          name: 'parentField',
          label: 'Поле родителя (для дерева)',
          type: 'text',
          admin: {
            placeholder: 'parent',
            condition: (_, siblingData) =>
              siblingData?.['kind'] === 'dynamic' && siblingData?.['sourceKey'] === 'collection',
          },
        },
        {
          name: 'sort',
          label: 'Сортировка',
          type: 'text',
          admin: {
            placeholder: 'title',
            condition: (_, siblingData) =>
              siblingData?.['kind'] === 'dynamic' && siblingData?.['sourceKey'] === 'collection',
          },
        },
      ],
    },
  ],
};
