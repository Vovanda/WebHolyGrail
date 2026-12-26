/**
 * Детерминированные идентификаторы и учётные данные для QA-стенда (`seed:qa`).
 *
 * @remarks
 * Чистый модуль без зависимостей от Payload: используется одновременно в
 * `seed:qa`, unit-тестах, коллекции Bruno (`tests/api/`) и Playwright-спеках.
 * Все данные явно тестовые (`qa@example.com`, префикс `qa-`).
 */
export const QA_ADMIN_EMAIL = 'qa@example.com';
export const QA_ADMIN_PASSWORD = 'qa-password-123';
export const QA_ADMIN_NAME = 'QA Admin';

/** Код доступа к закрытому видео в каноническом алфавите без O/I/L. */
export const QA_ACCESS_CODE = 'QA2027';

/** Запасной секрет потока (16 байт) для проверки выдачи ключа без нарезки ffmpeg. */
export const QA_VIDEO_SECRET_PLAIN = 'QA_EXAMPLE_KEY16'; // gitleaks:allow

/** Тестовый PAYLOAD_SECRET по умолчанию для локального/CI QA-стенда (не для prod). */
export const QA_DEFAULT_PAYLOAD_SECRET = 'PLACEHOLDER_QA_SECRET_EXAMPLE_32CH'; // gitleaks:allow

/** Цены магазина в микроединицах (1 ₽ = 1_000_000 micros). */
export const MICROS_PER_RUB = 1_000_000;

/** Число пунктов в большом подменю (> 12 по ADR-008). */
export const QA_LARGE_SUBMENU_COUNT = 14;

/** Опубликованные слаги QA-страниц (не пересекаются с reservedRoute). */
export const QA_PUBLISHED_PAGE_SLUGS = [
  'home',
  'roadmap',
  'docs',
  'docs/getting-started',
  'docs/architecture',
  'faq',
  'privacy',
  'cart',
  'qa-media',
  'qa-forms',
  'qa-specialists',
] as const;

/** Слаг черновика страницы для проверки изоляции (гостю -> 404). */
export const QA_DRAFT_PAGE_SLUG = 'qa-draft';

export const QA_SLUGS = {
  authors: {
    editor: 'qa-editor',
    architect: 'qa-architect',
  },
  tags: {
    architecture: 'qa-architecture',
    ui: 'qa-ui',
    testing: 'qa-testing',
    security: 'qa-security',
  },
  threads: {
    public: 'qa-series',
    hidden: 'qa-hidden-series',
    draft: 'qa-draft-series',
  },
  articles: {
    longGuide: 'qa-long-guide',
    seriesPart2: 'qa-series-part-2',
    hiddenPost: 'qa-hidden-post',
    standalone: 'qa-standalone-post',
    draftPost: 'qa-draft-post',
  },
  sections: {
    root: 'qa-kits',
    child: 'qa-modules',
  },
  offers: {
    standard: 'qa-starter-kit',
    promo: 'qa-promo-pack',
    single: 'qa-single-item',
    request: 'qa-custom-request',
  },
  cities: {
    omsk: 'qa-omsk',
    novosibirsk: 'qa-novosibirsk',
  },
  specialists: {
    anna: 'qa-anna',
    dmitry: 'qa-dmitry',
  },
  menus: {
    main: 'main',
    footer: 'footer',
  },
  faqGroups: {
    general: 'qa-faq-general',
    technical: 'qa-faq-technical',
  },
} as const;
