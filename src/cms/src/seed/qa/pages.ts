import type { Payload } from 'payload';

import { QA_DRAFT_PAGE_SLUG, QA_SLUGS } from './constants.js';
import { buildRichDoc, upsertByKey } from './helpers.js';
import type { QaMediaSet } from './media.js';

export interface QaPagesResult {
  created: number;
}

/** Создаёт FAQ-группы, главную, /roadmap, /docs/*, /faq, /privacy, /cart, /qa-* и черновик /qa-draft. */
export async function seedQaPages(
  payload: Payload,
  media: QaMediaSet,
  offerIds: ReadonlyArray<number | string>,
): Promise<QaPagesResult> {
  let created = 0;

  const faqGeneral = await upsertByKey(
    payload,
    'faq-groups',
    'slug',
    QA_SLUGS.faqGroups.general,
    {
      order: 10,
      emoji: '🧭',
      title: 'Общие вопросы QA-стенда',
      slug: QA_SLUGS.faqGroups.general,
      _status: 'published',
      items: [
        {
          question: 'Нужен ли MinIO для запуска seed:qa?',
          answer: buildRichDoc([
            {
              kind: 'p',
              text: 'Нет. При пустом S3_BUCKET медиафайлы хранятся локально в src/cms/media и отдаются через /api/media/file/.',
            },
          ]),
          openByDefault: true,
        },
        {
          question: 'Можно ли запускать seed:qa повторно?',
          answer: buildRichDoc([
            {
              kind: 'p',
              text: 'Да, скрипт идемпотентен: повторный запуск не создаёт дублей и не ломает связи.',
            },
          ]),
          openByDefault: false,
        },
      ],
    },
    { draft: false },
  );
  if (faqGeneral.created) created += 1;

  const faqTech = await upsertByKey(
    payload,
    'faq-groups',
    'slug',
    QA_SLUGS.faqGroups.technical,
    {
      order: 20,
      emoji: '🛡️',
      title: 'Безопасность и API-тесты',
      slug: QA_SLUGS.faqGroups.technical,
      _status: 'published',
      items: [
        {
          question: 'Как проверяются черновики и закрытые видео?',
          answer: buildRichDoc([
            {
              kind: 'p',
              text: 'В базе созданы черновик страницы /qa-draft, черновик статьи и закрытое видео с кодом доступа QA2027.',
            },
          ]),
          openByDefault: false,
        },
      ],
    },
    { draft: false },
  );
  if (faqTech.created) created += 1;

  const publishedPages: Array<{
    slug: string;
    title: string;
    priority: number;
    blocks: unknown[];
  }> = [
    {
      slug: 'home',
      title: 'QA Главная',
      priority: 1,
      blocks: [
        {
          blockType: 'hero-split',
          heading: 'QA-стенд Web Holy Grail без внешнего S3',
          headingAccent: 'Web Holy Grail',
          subtitle:
            'Единая воспроизводимая база для локального смока, Bruno API-тестов и Playwright.',
          ctaPrimary: { label: 'Открыть документацию', href: '/docs' },
          ctaSecondary: { label: 'Перейти в магазин', href: '/shop' },
          badges: [
            { label: 'SQLite локально' },
            { label: 'Без MinIO' },
            { label: 'Идемпотентный seed:qa' },
            { label: 'ADR-008 + ADR-009' },
          ],
          rightTitle: 'Маршруты проверки',
          rightSteps: [
            { icon: '📚', label: 'Документация и блог', sub: 'Треды, теги, длинная статья' },
            { icon: '🛒', label: 'Магазин и корзина', sub: 'Фасеты, промо-цена, штучный товар' },
            { icon: '🛡️', label: 'Безопасность и логи', sub: 'Черновики 404, ключи HLS 403' },
          ],
          rightCaption: 'Наполнено одним запуском pnpm seed:qa.',
        },
        {
          blockType: 'feature-grid',
          heading: 'Слои тестирования стенда',
          subtitle: 'Каждый слой ловит свой класс дефектов без пропусков N/A.',
          items: [
            {
              icon: '🧪',
              title: 'Идемпотентная БД',
              subtitle: 'Один скрипт для локалки и CI',
              description: 'Повторный запуск не создаёт дублей.',
              href: '/docs/getting-started',
            },
            {
              icon: '🔍',
              title: 'API и безопасность',
              subtitle: 'Контракты, роли и ключи HLS',
              description: 'Черновики скрыты, коды гасятся предсказуемо.',
              href: '/roadmap',
            },
            {
              icon: '🧭',
              title: 'Боковые панели и навигация',
              subtitle: 'Монолитные панели и SmoothJump',
              description: 'Подменю > 12 пунктов и динамические деревья.',
              href: '/qa-media',
            },
          ],
        },
        {
          blockType: 'articles-section',
          title: 'Последние статьи QA-блога',
          description: 'Опубликованные статьи без скрытой серии и без черновиков.',
          source: 'latest',
          limit: 4,
          sort: 'newest',
          layout: 'grid',
          cta: { label: 'Все статьи блога', href: '/blog' },
        },
        {
          blockType: 'threads-section',
          title: 'Серии материалов',
          description: 'Публичные серии для проверки навигации по тредам.',
          source: 'all',
          limit: 6,
          layout: 'grid',
          hideEmpty: true,
          includeHidden: false,
          showAuthor: true,
        },
        {
          blockType: 'shop-showcase',
          heading: 'Витрина QA-магазина',
          description: 'Обычная позиция, акционная цена, штучный остаток и запрос.',
          offers: [...offerIds],
          cartHref: '/cart',
        },
        {
          blockType: 'cta-banner',
          heading: 'Перейти к формам и медиа-тестам',
          subtitle: 'Все сводные блоки собраны на отдельных QA-страницах.',
          ctaPrimary: { label: 'Сводная медиа-страница', href: '/qa-media' },
          ctaSecondary: { label: 'Проверка формы заявки', href: '/qa-forms' },
        },
      ],
    },
    {
      slug: 'roadmap',
      title: 'Дорожная карта QA',
      priority: 2,
      blocks: [
        {
          blockType: 'timeline',
          heading: 'Этапы развития Web Holy Grail',
          visibleCount: 4,
          sort: 'manual',
          variant: 'modern-stepped',
          entries: [
            {
              year: 'v0.7',
              icon: '🧱',
              body: 'Базовые блоки, фасетный каталог, корзина и счета без внешнего эквайринга.',
            },
            {
              year: 'v0.8',
              icon: '🧭',
              body: 'Монолитные боковые панели SidePanel, меню с динамическими источниками и SmoothJump.',
            },
            {
              year: 'ADR-009',
              icon: '📡',
              body: 'Раздельные JSON-потоки логов, /internal/telemetry и покомпонентный /api/health.',
            },
            {
              year: 'ADR-008',
              icon: '🧪',
              body: 'Единый seed:qa без MinIO, Bruno API-коллекция и PR CI с Playwright.',
            },
            {
              year: 'v0.9',
              icon: '🚀',
              body: 'Именованные раскладки с произвольными секторами и визуальный редактор слотов.',
              hidden: true,
            },
          ],
        },
      ],
    },
    {
      slug: 'docs',
      title: 'Документация QA',
      priority: 3,
      blocks: [
        {
          blockType: 'rich-text',
          width: 'content',
          content: buildRichDoc([
            { kind: 'h2', text: 'Обзор документации стенда' },
            {
              kind: 'p',
              text: 'Раздел /docs проверяет динамическое меню pages:prefix (docs/) и оглавление длинных страниц.',
            },
            { kind: 'h2', text: 'Структура разделов' },
            {
              kind: 'p',
              text: 'Вложены страницы /docs/getting-started и /docs/architecture.',
            },
            { kind: 'h3', text: 'Быстрый старт локально' },
            {
              kind: 'p',
              text: 'Выполните миграцию на data/qa.db и запустите pnpm seed:qa без Infisical и MinIO.',
            },
          ]),
        },
      ],
    },
    {
      slug: 'docs/getting-started',
      title: 'Быстрый старт QA-стенда',
      priority: 4,
      blocks: [
        {
          blockType: 'rich-text',
          width: 'content',
          content: buildRichDoc([
            { kind: 'h2', text: 'Подготовка чистой базы' },
            {
              kind: 'p',
              text: 'Укажите DATABASE_URI=file:./data/qa.db и пустой S3_BUCKET, затем прогоните миграцию и seed:qa.',
            },
            { kind: 'h2', text: 'Повторный запуск и идемпотентность' },
            {
              kind: 'p',
              text: 'Повторный вызов seed:qa находит существующие записи по слагу/коду и не создаёт дублей.',
            },
          ]),
        },
      ],
    },
    {
      slug: 'docs/architecture',
      title: 'Архитектура QA-стенда',
      priority: 5,
      blocks: [
        {
          blockType: 'rich-text',
          width: 'content',
          content: buildRichDoc([
            { kind: 'h2', text: 'Разделение слоёв проверки' },
            {
              kind: 'p',
              text: 'Vitest проверяет чистые модули и гонки, Bruno проверяет HTTP-контракты и безопасность, Playwright проверяет UI.',
            },
            { kind: 'h2', text: 'Изоляция черновиков и ключей' },
            {
              kind: 'p',
              text: 'Неопубликованные страницы и статьи скрыты от гостей, а ключи HLS выдаются только после погашения кода.',
            },
          ]),
        },
      ],
    },
    {
      slug: 'faq',
      title: 'Частые вопросы',
      priority: 6,
      blocks: [
        {
          blockType: 'faq-accordion',
          title: 'Вопросы и ответы QA-стенда',
          titleEmoji: '🧭',
          lead: 'Короткие ответы по устройству тестовой базы и проверкам.',
          showChips: true,
          groups: [faqGeneral.id, faqTech.id],
          cta: {
            text: 'Нужно проверить отправку формы?',
            linkLabel: 'Перейти к форме заявки',
            linkHref: '/qa-forms',
          },
        },
      ],
    },
    {
      slug: 'privacy',
      title: 'Политика обработки персональных данных',
      priority: 7,
      blocks: [
        {
          blockType: 'prose',
          variant: 'modern-sans',
          body:
            'Оператор персональных данных: {{operatorName}}, ИНН {{operatorInn}}, адрес: {{operatorAddress}}.\n\n' +
            'Запросы на удаление данных и отзыв согласия направляются на {{contactEmail}}.',
        },
      ],
    },
    {
      slug: 'cart',
      title: 'Корзина',
      priority: 8,
      blocks: [
        {
          blockType: 'shop-cart',
          heading: 'Корзина QA-магазина',
          emptyText: 'В тестовой корзине пока пусто.',
          policyHref: '/privacy',
        },
      ],
    },
    {
      slug: 'qa-media',
      title: 'QA Медиа: карусель, галерея и документы',
      priority: 9,
      blocks: [
        {
          blockType: 'carousel',
          heading: 'QA Карусель карточек',
          subtitle: 'Проверка листания, стрелок и вписывания картинок.',
          mode: 'row',
          imageFit: 'cover',
          sourceKind: 'manual',
          arrows: true,
          dots: true,
          cards: [
            {
              image: media.site1Id,
              title: 'Карточка 1',
              text: 'Первая тестовая карточка карусели.',
              href: '/docs',
              linkLabel: 'Открыть доки',
            },
            {
              image: media.site2Id,
              title: 'Карточка 2',
              text: 'Вторая тестовая карточка карусели.',
              href: '/blog',
              linkLabel: 'Открыть блог',
            },
            {
              image: media.site3Id,
              title: 'Карточка 3',
              text: 'Третья тестовая карточка карусели.',
              href: '/shop',
              linkLabel: 'Открыть магазин',
            },
          ],
        },
        {
          blockType: 'gallery',
          heading: 'QA Галерея снимков',
          files: [media.site1Id, media.site2Id, media.site3Id, media.site4Id],
          view: 'tiles',
        },
        {
          blockType: 'document-list',
          heading: 'QA Документы для скачивания',
          description: 'Проверка локальной раздачи PDF без внешнего S3.',
          layout: 'cards',
          items: [
            {
              file: media.pdfId,
              title: 'Спецификация QA-стенда (PDF)',
              note: 'Тестовый PDF-документ',
            },
          ],
        },
      ],
    },
    {
      slug: 'qa-forms',
      title: 'QA Форма заявки',
      priority: 10,
      blocks: [
        {
          blockType: 'request-form',
          heading: 'Тестовая форма обратной связи',
          description: 'Проверяет валидацию, согласие с /privacy и сохранение в FormSubmissions.',
          requestType: 'qa-contact',
          anchor: 'qa-form',
          collapsible: false,
          submitLabel: 'Отправить тестовую заявку',
          successText: 'QA-заявка принята.',
          askCity: true,
          messageLabel: 'Сообщение',
          policyHref: '/privacy',
          consentLabel: 'Согласен на обработку тестовых данных',
        },
      ],
    },
    {
      slug: 'qa-specialists',
      title: 'QA Витрина специалистов',
      priority: 11,
      blocks: [
        {
          blockType: 'specialist-directory',
          view: 'people',
          heading: 'Специалисты QA-каталога',
          description: 'Показываются специалисты, принимающие новых клиентов.',
          onlyAccepting: true,
          order: 'alphabet',
          limit: 12,
          showCities: true,
          moreLabel: 'Все специалисты',
          moreHref: '/specialists',
        },
      ],
    },
  ];

  for (const page of publishedPages) {
    const res = await upsertByKey(
      payload,
      'pages',
      'slug',
      page.slug,
      {
        title: page.title,
        slug: page.slug,
        priority: page.priority,
        blocks: page.blocks,
        _status: 'published',
      },
      { draft: false },
    );
    if (res.created) created += 1;
  }

  // Черновик страницы для security-проверки: анонимному гостю должен отдавать 404.
  const draftPage = await upsertByKey(
    payload,
    'pages',
    'slug',
    QA_DRAFT_PAGE_SLUG,
    {
      title: 'QA Черновик страницы (не опубликован)',
      slug: QA_DRAFT_PAGE_SLUG,
      priority: 99,
      blocks: [
        {
          blockType: 'rich-text',
          width: 'content',
          content: buildRichDoc([
            { kind: 'p', text: 'Секретный черновик страницы, недоступный без авторизации.' },
          ]),
        },
      ],
      _status: 'draft',
    },
    { draft: true },
  );
  if (draftPage.created) created += 1;

  return { created };
}
