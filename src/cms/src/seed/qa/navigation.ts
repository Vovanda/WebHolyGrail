import type { Payload } from 'payload';

import { QA_LARGE_SUBMENU_COUNT, QA_SLUGS } from './constants.js';
import { buildLargeSubmenu, upsertByKey } from './helpers.js';
import type { QaMediaSet } from './media.js';

export interface QaNavigationResult {
  created: number;
}

/** Создаёт меню `main` (с подменю > 12 пунктов и динамическими источниками), `footer` и `site-settings`. */
export async function seedQaNavigationAndSettings(
  payload: Payload,
  media: QaMediaSet,
): Promise<QaNavigationResult> {
  let created = 0;

  const mainMenu = await upsertByKey(
    payload,
    'menus',
    'slug',
    QA_SLUGS.menus.main,
    {
      title: 'Основное меню QA',
      slug: QA_SLUGS.menus.main,
      items: [
        { kind: 'link', label: 'Главная', href: '/' },
        {
          kind: 'dynamic',
          label: 'Документация',
          href: '/docs',
          sourceKey: 'pages:prefix',
          prefix: 'docs/',
          mode: 'children',
          limit: 20,
        },
        {
          kind: 'dynamic',
          label: 'Блог',
          href: '/blog',
          sourceKey: 'blog:threads',
          mode: 'children',
          limit: 10,
        },
        {
          kind: 'dynamic',
          label: 'Магазин',
          href: '/shop',
          sourceKey: 'shop:sections',
          mode: 'children',
          limit: 10,
        },
        {
          kind: 'link',
          label: 'Стенд QA',
          href: '/qa-media',
          children: buildLargeSubmenu(QA_LARGE_SUBMENU_COUNT),
        },
        { kind: 'link', label: 'Дорожная карта', href: '/roadmap' },
        { kind: 'link', label: 'FAQ', href: '/faq' },
      ],
    },
    { force: true },
  );
  if (mainMenu.created) created += 1;

  const footerMenu = await upsertByKey(
    payload,
    'menus',
    'slug',
    QA_SLUGS.menus.footer,
    {
      title: 'Подвал QA',
      slug: QA_SLUGS.menus.footer,
      items: [
        { kind: 'link', label: 'Документация', href: '/docs' },
        { kind: 'link', label: 'Блог', href: '/blog' },
        { kind: 'link', label: 'Магазин', href: '/shop' },
        { kind: 'link', label: 'Специалисты', href: '/qa-specialists' },
        { kind: 'link', label: 'Формы', href: '/qa-forms' },
        { kind: 'link', label: 'Политика данных', href: '/privacy' },
      ],
    },
    { force: true },
  );
  if (footerMenu.created) created += 1;

  await payload.updateGlobal({
    slug: 'site-settings',
    data: {
      siteName: 'WHG QA Stand',
      logo: media.logoId,
      contacts: {
        phone: '+79990001122',
        email: 'qa@example.com',
        address: 'г. Омск, QA-стенд Web Holy Grail',
        hours: 'Ежедневно 09:00-21:00',
      },
      navigationSlots: {
        headerMenu: mainMenu.id,
        drawerMenu: mainMenu.id,
        footerMenu: footerMenu.id,
        contextPanel: {
          side: 'left',
          articles: 'auto',
          threads: 'auto',
          pages: 'auto',
        },
      },
      social: [
        { platform: 'github', url: 'https://github.com/Vovanda/WebHolyGrail', label: 'GitHub' },
      ],
      theme: {
        mode: 'light',
        userToggle: true,
        palettePreset: 'whg-default',
      },
      pageBackground: {
        image: media.site1Id,
        veil: 88,
        veilDark: 88,
      },
      blog: {
        showAuthor: true,
        showDate: true,
        showReadingTime: true,
        showTags: true,
        showInlineToc: false,
        postsPerPage: 10,
        defaultSort: 'newest',
        columnWidth: 'page',
      },
      paymentNote: 'Тестовый QA-стенд: реквизиты вымышленные (test-do-not-use).',
      shop: {
        payee: {
          name: 'ИП Тестовый QA (test-do-not-use)',
          inn: '550000000000',
          bik: '045209673',
          account: '40802810000000000001',
          corrAccount: '30101810000000000001',
          bank: 'Тест-Банк QA',
        },
        sbp: {
          phone: '+79990001122',
          bank: 'Тест-Банк QA',
          recipient: 'Тест Т.',
        },
        orderHoldHours: 72,
        invoiceDueDays: 3,
        menuTitle: 'Магазин',
        cartHref: '/cart',
        checkout: {
          phone: 'optional',
          email: 'optional',
          comment: true,
        },
      },
      personalData: {
        operatorName: 'QA Тестовый Оператор (test-do-not-use)',
        operatorInn: '550000000000',
        operatorAddress: 'г. Омск, ул. Тестовая, 1',
        contactEmail: 'qa-privacy@example.com',
        rknStatus: 'registered',
        rknRegistryNumber: '55-00-000000',
        rknNotified: true,
        policyUpdatedAt: '2026-12-27T00:00:00.000Z',
      },
    } as never,
    overrideAccess: true,
  });

  return { created };
}
