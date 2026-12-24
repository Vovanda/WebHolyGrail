import { reservedRoute } from 'contracts';
import type { CollectionConfig } from 'payload';
import { text } from 'payload/shared';

import { PAGE_BLOCKS } from '../blocks';
import { BLOCK_ROW_LABELS } from '../blocks/engine';
import { previewPath } from '../lib/preview';
import { editorsOnly, adminsOnly } from '../lib/access/editors';
import { groupedByModule, moduleBlockFilter } from '../lib/modules/blocks';

/**
 * Pages — страницы сайта из блоков.
 *
 * @remarks
 * Инвариант (см. memo `HolyGrail/38`). Страница = `slug` + дерево блоков + SEO.
 * Поле `blocks` сейчас пустое (`blocks: []`) — конкретные блоки заводятся в
 * Шаге 4 (Hero, RichText, Gallery, CTA, Form, Contacts, ...). Тогда же
 * добавится drag-n-drop их порядка прямо в админке.
 *
 * Slug пустой (`''`) допускается и означает главную страницу.
 */
export const Pages: CollectionConfig = {
  slug: 'pages',
  labels: { singular: 'Страница', plural: 'Страницы' },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'slug', '_status', 'updatedAt'],
    group: 'Контент',
    // Предпросмотр открывает страницу такой, какой её увидит посетитель.
    preview: (doc) => previewPath('', doc?.['slug']),
  },
  versions: {
    drafts: {
      autosave: { interval: 800 },
    },
    maxPerDoc: 20,
  },
  fields: [
    {
      name: 'title',
      label: 'Заголовок',
      type: 'text',
      required: true,
    },
    {
      name: 'slug',
      label: 'URL (slug)',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      // Адрес модуля перекрыл бы страницу: она отвечала бы 404.
      // Своя проверка заменяет штатную: required проверяет штатный text, затем резерв.
      validate: (value: string | null | undefined, options: Parameters<typeof text>[1]) => {
        const base = text(value, options);
        if (base !== true) return base;
        const taken = typeof value === 'string' ? reservedRoute(value) : null;
        return taken === null || `Адрес «${taken}/…» занят разделом сайта - выберите другой.`;
      },
      admin: {
        description: 'Часть URL после домена. Главная — пустая строка. Без ведущего слэша.',
      },
    },
    {
      name: 'blocks',
      label: 'Блоки страницы',
      type: 'blocks',
      labels: BLOCK_ROW_LABELS,
      blocks: groupedByModule(PAGE_BLOCKS),
      filterOptions: moduleBlockFilter('blocks', PAGE_BLOCKS),
      admin: {
        description:
          'Перетаскивайте блоки для смены порядка. Можно добавить несколько одинаковых блоков (например 2 цитаты подряд).',
      },
    },
    {
      name: 'seo',
      label: 'SEO',
      type: 'group',
      fields: [
        { name: 'title', label: 'Title (переопределить)', type: 'text' },
        { name: 'description', label: 'Description', type: 'textarea' },
        {
          name: 'ogImage',
          label: 'OG-image (для соцсетей)',
          type: 'upload',
          relationTo: 'media',
        },
        { name: 'canonical', label: 'Canonical URL', type: 'text' },
        {
          name: 'noindex',
          label: 'Скрыть от поисковиков (noindex, nofollow)',
          type: 'checkbox',
        },
      ],
    },
    {
      name: 'navigation',
      label: 'Меню на странице',
      type: 'group',
      admin: {
        description:
          'Переопределение глобальных слотов меню только для этой страницы (или скрытие слота на лендинге).',
      },
      fields: [
        {
          name: 'headerMode',
          label: 'Шапка',
          type: 'select',
          defaultValue: 'inherit',
          options: [
            { label: 'Как на сайте', value: 'inherit' },
            { label: 'Своё меню', value: 'custom' },
            { label: 'Скрыть', value: 'hide' },
          ],
        },
        {
          name: 'headerMenu',
          label: 'Меню шапки для страницы',
          type: 'relationship',
          relationTo: 'menus',
          admin: {
            condition: (_, siblingData) => siblingData?.['headerMode'] === 'custom',
          },
        },
        {
          name: 'drawerMode',
          label: 'Боковое меню',
          type: 'select',
          defaultValue: 'inherit',
          options: [
            { label: 'Как на сайте', value: 'inherit' },
            { label: 'Своё меню', value: 'custom' },
            { label: 'Скрыть', value: 'hide' },
          ],
        },
        {
          name: 'drawerMenu',
          label: 'Боковое меню для страницы',
          type: 'relationship',
          relationTo: 'menus',
          admin: {
            condition: (_, siblingData) => siblingData?.['drawerMode'] === 'custom',
          },
        },
        {
          name: 'footerMode',
          label: 'Подвал',
          type: 'select',
          defaultValue: 'inherit',
          options: [
            { label: 'Как на сайте', value: 'inherit' },
            { label: 'Своё меню', value: 'custom' },
            { label: 'Скрыть', value: 'hide' },
          ],
        },
        {
          name: 'footerMenu',
          label: 'Меню подвала для страницы',
          type: 'relationship',
          relationTo: 'menus',
          admin: {
            condition: (_, siblingData) => siblingData?.['footerMode'] === 'custom',
          },
        },
      ],
    },
  ],
  access: {
    read: ({ req: { user } }) => {
      // Авторизованные видят drafts, публика — только published.
      if (user) return true;
      return { _status: { equals: 'published' } };
    },
    create: editorsOnly,
    update: editorsOnly,
    delete: adminsOnly,
  },
};
