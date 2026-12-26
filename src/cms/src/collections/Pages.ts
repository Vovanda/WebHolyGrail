import { reservedRoute } from 'contracts';
import type { CollectionConfig } from 'payload';
import { text } from 'payload/shared';

import { PAGE_BLOCKS } from '../blocks';
import { BLOCK_ROW_LABELS } from '../blocks/engine';
import { previewPath } from '../lib/preview';
import { editorsOnly, adminsOnly } from '../lib/access/editors';
import { PAGE_PRIORITY_SKIP_KEY, resolveDefaultPagePriority } from '../lib/admin/page-priority';
import { groupedByModule, moduleBlockFilter } from '../lib/modules/blocks';
import { cmsLogger, resolveCmsRequestId } from '../lib/observability/cms-logger';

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
    defaultColumns: ['title', 'slug', 'priority', '_status', 'updatedAt'],
    group: 'Контент',
    // Предпросмотр открывает страницу такой, какой её увидит посетитель.
    preview: (doc) => previewPath('', doc?.['slug']),
    components: {
      edit: {
        beforeDocumentControls: [
          '/admin/components/PreviewDefaultBreakpoint#PreviewDefaultBreakpoint',
        ],
      },
    },
  },
  defaultSort: 'priority',
  hooks: {
    afterChange: [
      async ({ doc, req, context }) => {
        if (doc?.['_status'] === 'published' && !context?.[PAGE_PRIORITY_SKIP_KEY]) {
          cmsLogger
            .child({ module: 'audit', component: 'Pages' })
            .info('page_publish', `Page published: /${String(doc['slug'] ?? '')}`, {
              correlation_id: resolveCmsRequestId(req.headers),
              route: `/${String(doc['slug'] ?? '')}`,
              meta: { id: doc['id'], slug: doc['slug'] ?? '' },
            });
        }
        const nextPriority = resolveDefaultPagePriority(
          doc?.['priority'],
          doc?.['id'],
          Boolean(context?.[PAGE_PRIORITY_SKIP_KEY]),
        );
        if (nextPriority === null) return doc;
        await req.payload.update({
          collection: 'pages',
          id: doc['id'],
          data: { priority: nextPriority },
          draft: doc?.['_status'] !== 'published',
          req,
          context: { ...req.context, [PAGE_PRIORITY_SKIP_KEY]: true },
        });
        return { ...doc, priority: nextPriority };
      },
    ],
  },
  versions: {
    drafts: {
      autosave: { interval: 800 },
    },
    maxPerDoc: 20,
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'title',
          label: 'Заголовок',
          type: 'text',
          required: true,
          admin: { width: '48%' },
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
            width: '36%',
            description: 'Часть URL после домена. Главная — пустая строка. Без ведущего слэша.',
          },
        },
        {
          name: 'priority',
          label: 'Приоритет',
          type: 'number',
          index: true,
          admin: {
            width: '16%',
            description:
              'Меньше число - выше в списке «Страницы». Если оставить пустым, подставится ID страницы.',
          },
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Меню на странице',
      admin: {
        initCollapsed: true,
        description: 'Заменить или скрыть меню сайта только на этой странице.',
      },
      fields: [
        {
          name: 'navigation',
          label: false,
          type: 'group',
          admin: {
            hideGutter: true,
          },
          fields: [
            {
              type: 'row',
              fields: [
                {
                  name: 'headerMode',
                  label: 'Шапка',
                  type: 'select',
                  defaultValue: 'inherit',
                  admin: { width: '40%' },
                  options: [
                    { label: 'Как на сайте', value: 'inherit' },
                    { label: 'Другое меню', value: 'custom' },
                    { label: 'Скрыть', value: 'hide' },
                  ],
                },
                {
                  name: 'headerMenu',
                  label: 'Меню в шапке',
                  type: 'relationship',
                  relationTo: 'menus',
                  admin: {
                    width: '60%',
                    condition: (_, siblingData) => siblingData?.['headerMode'] === 'custom',
                  },
                },
              ],
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'drawerMode',
                  label: 'Выдвижное меню',
                  type: 'select',
                  defaultValue: 'inherit',
                  admin: { width: '40%' },
                  options: [
                    { label: 'Как на сайте', value: 'inherit' },
                    { label: 'Другое меню', value: 'custom' },
                    { label: 'Скрыть', value: 'hide' },
                  ],
                },
                {
                  name: 'drawerMenu',
                  label: 'Выдвижное меню',
                  type: 'relationship',
                  relationTo: 'menus',
                  admin: {
                    width: '60%',
                    condition: (_, siblingData) => siblingData?.['drawerMode'] === 'custom',
                  },
                },
              ],
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'footerMode',
                  label: 'Подвал',
                  type: 'select',
                  defaultValue: 'inherit',
                  admin: { width: '40%' },
                  options: [
                    { label: 'Как на сайте', value: 'inherit' },
                    { label: 'Другое меню', value: 'custom' },
                    { label: 'Скрыть', value: 'hide' },
                  ],
                },
                {
                  name: 'footerMenu',
                  label: 'Меню в подвале',
                  type: 'relationship',
                  relationTo: 'menus',
                  admin: {
                    width: '60%',
                    condition: (_, siblingData) => siblingData?.['footerMode'] === 'custom',
                  },
                },
              ],
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'sidebarMode',
                  label: 'Боковая панель',
                  type: 'select',
                  defaultValue: 'inherit',
                  admin: { width: '40%' },
                  options: [
                    { label: 'Как на сайте', value: 'inherit' },
                    { label: 'Другое меню', value: 'custom' },
                    { label: 'Скрыть', value: 'hide' },
                  ],
                },
                {
                  name: 'sidebarMenu',
                  label: 'Меню в боковой панели',
                  type: 'relationship',
                  relationTo: 'menus',
                  admin: {
                    width: '60%',
                    condition: (_, siblingData) => siblingData?.['sidebarMode'] === 'custom',
                  },
                },
              ],
            },
          ],
        },
      ],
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
      type: 'collapsible',
      label: 'SEO',
      admin: { initCollapsed: true },
      fields: [
        {
          name: 'seo',
          label: false,
          type: 'group',
          admin: { hideGutter: true },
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
