import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Payload } from 'payload';

import { DEFAULT_SITE_NAME } from '../../globals/SiteSettings.js';

/** Имя витрины движка — только для этого пресета, инстансам не уезжает. */
const WHG_SITE_NAME = 'Web Holy Grail';

/**
 * createLandingPage — собирает лендинг самого Web Holy Grail как Payload Page.
 *
 * @remarks
 * Гоняется **только на whg.sawking.tech** — это витрина движка. Новому сайту
 * она не нужна: `seed:minimal` ставит нейтральную пустую главную (#72).
 *
 * Идеология: эта страница — не статика в JSX, а **обычный Payload
 * документ**. Контент-менеджер заменяет тексты / картинки / порядок блоков
 * через /admin без правки кода (R0 «контент в БД, не код» в действии).
 *
 * Что seed-скрипт делает:
 *  1. Загружает SVG-placeholder'ы в Media collection через Local API +
 *     `filePath`. Payload + `@payloadcms/storage-s3` плагин автоматически
 *     сольёт файлы в S3 (MinIO в dev, реальный bucket в prod).
 *  2. Обновляет SiteSettings global (siteName + logo + mainNav) при первом seed.
 *  3. Создаёт Page `slug=home` с layout из готовых блоков
 *     (Hero + Prose + AchievementBanner + CertifiedNotice + Quote + Timeline + WaveDivider).
 *
 * Идемпотентно:
 *  - Media: по filename — реюз существующих.
 *  - SiteSettings: обновляем только если siteName дефолтный (downstream-кастомизация
 *    не затирается).
 *  - Page: если уже есть с непустыми blocks → не трогаем; если blocks пустые
 *    (от baseline-seed без визитки) → перезаписываем.
 */

const ASSETS_DIR = resolve(fileURLToPath(import.meta.url), '../assets');

const ASSETS = {
  logo: { filename: 'whg-logo.svg', alt: 'Web Holy Grail logo' },
  hero: { filename: 'whg-hero.svg', alt: 'Hero background' },
  ogImage: { filename: 'og-placeholder.svg', alt: 'Web Holy Grail — social share image' },
  screenshotLanding: {
    filename: 'screenshot-landing.svg',
    alt: 'Screenshot: landing page',
  },
  screenshotAdmin: { filename: 'screenshot-admin.svg', alt: 'Screenshot: Payload admin' },
  screenshotBlockEditor: {
    filename: 'screenshot-block-editor.svg',
    alt: 'Screenshot: block editor with live preview',
  },
  screenshotMedia: { filename: 'screenshot-media.svg', alt: 'Screenshot: media gallery' },
  // BuiltWith preview screenshots — реальные production-сайты на стеке.
  siteVeo55: {
    filename: 'sites/veo55-screenshot.jpeg',
    alt: 'veo55.ru — главная страница',
  },
  siteSawkingTech: {
    filename: 'sites/sawking-tech-screenshot.jpeg',
    alt: 'sawking.tech — главная страница',
  },
  siteSng74: {
    filename: 'sites/sng74-screenshot.jpeg',
    alt: 'iso-vent.ru — главная страница',
  },
  siteFitnessMafia: {
    filename: 'sites/fitness-mafia-screenshot.jpeg',
    alt: 'fitness-mafia.ru — главная страница',
  },
} as const;

type MediaInfo = { id: number; url: string };
type MediaMap = Record<keyof typeof ASSETS, MediaInfo>;

export async function createLandingPage(
  payload: Payload,
): Promise<{ created: boolean; id: string }> {
  // 1. Media uploads (idempotent: проверяем по filename перед create).
  const media: MediaMap = {} as never;
  for (const [key, asset] of Object.entries(ASSETS) as [
    keyof typeof ASSETS,
    (typeof ASSETS)[keyof typeof ASSETS],
  ][]) {
    media[key] = await ensureMedia(payload, asset.filename, asset.alt);
  }

  // 2. SiteSettings: только если siteName дефолтный (не перезаписываем downstream).
  const existingSettings = await payload.findGlobal({ slug: 'site-settings' });
  const siteNameIsUntouched =
    !existingSettings.siteName ||
    existingSettings.siteName === DEFAULT_SITE_NAME ||
    existingSettings.siteName === WHG_SITE_NAME;
  if (siteNameIsUntouched) {
    const existingMainMenu = await payload.find({
      collection: 'menus',
      where: { slug: { equals: 'main' } },
      limit: 1,
      depth: 0,
    });
    const mainMenu =
      existingMainMenu.docs[0] ??
      (await payload.create({
        collection: 'menus',
        data: {
          title: 'Основное меню',
          slug: 'main',
          items: [
            { kind: 'link', href: '#features', label: 'Возможности', external: false },
            { kind: 'link', href: '#growth', label: 'Рост', external: false },
            { kind: 'link', href: '#stack', label: 'Стек', external: false },
            {
              kind: 'link',
              href: 'https://github.com/Vovanda/WebHolyGrail/blob/main/docs/whg/30-philosophy.md',
              label: 'Правила',
              external: true,
            },
            {
              kind: 'link',
              href: 'https://github.com/Vovanda/WebHolyGrail/blob/main/docs/whg/00-overview.md',
              label: 'Документация',
              external: true,
            },
          ],
        },
      }));

    await payload.updateGlobal({
      slug: 'site-settings',
      data: {
        siteName: WHG_SITE_NAME,
        logo: media.logo.id,
        contacts: {
          email: 'contact@webholygrail.dev',
        },
        theme: {
          mode: 'light',
          userToggle: true,
          palettePreset: 'whg-default',
        },
        navigationSlots: {
          headerMenu: mainMenu.id,
          drawerMenu: mainMenu.id,
          footerMenu: mainMenu.id,
        },
      } as never,
    });
  }

  // 3. Home page — см. идемпотентность в JSDoc выше.
  const existing = await payload.find({
    collection: 'pages',
    where: { slug: { equals: 'home' } },
    limit: 1,
  });

  if (existing.docs.length > 0) {
    const existingPage = existing.docs[0]!;
    const hasContent =
      Array.isArray(existingPage.blocks) && (existingPage.blocks as unknown[]).length > 0;
    // SEED_FORCE_HOME=1 — для итерации копирайта seed-default,
    // перезатирает home page даже если в ней уже есть блоки.
    const force = process.env['SEED_FORCE_HOME'] === '1';
    if (hasContent && !force) {
      return { created: false, id: String(existingPage.id) };
    }
    const updated = await payload.update({
      collection: 'pages',
      id: existingPage.id,
      data: buildLandingPageData(media),
    });
    return { created: true, id: String(updated.id) };
  }

  const page = await payload.create({
    collection: 'pages',
    data: buildLandingPageData(media),
  });

  return { created: true, id: String(page.id) };
}

/**
 * Default home page — marketing landing v2 (#35).
 * 10 секций: hero-split + install + stack + comparison + features + built-with +
 * project-types + quote (dark manifesto) + block-showcase + cta-banner.
 * Полное описание продукта — `docs/whg/00-overview.md` (single source of truth).
 */
function buildLandingPageData(media: MediaMap) {
  return {
    title: 'Главная',
    slug: 'home',
    _status: 'published' as const,
    seo: {
      title: 'Web Holy Grail',
      description:
        'Self-hosted сайт с CMS и архитектурой, которая не заставит вас начинать заново через год. Next.js 15 + Payload 3 + Docker. MIT.',
      ogImage: media.ogImage.id,
    },
    blocks: [
      // 1. Hero — двух-колоночный с GrowthPath card справа.
      {
        blockType: 'hero-split' as const,
        heading: 'Начните с landing-сайта. Вырастите во что угодно.',
        headingAccent: 'Вырастите во что угодно.',
        subtitle: 'Web Holy Grail — self-hosted сайт с CMS и продуманной архитектурой.',
        ctaPrimary: {
          label: 'Использовать шаблон',
          href: 'https://github.com/Vovanda/WebHolyGrail/generate',
        },
        ctaSecondary: {
          label: 'Документация',
          href: 'https://github.com/Vovanda/WebHolyGrail/tree/main/docs',
        },
        badges: [
          { label: 'Self-hosted' },
          { label: 'MIT License' },
          { label: 'Docker Ready' },
          { label: 'TypeScript First' },
        ],
        rightTitle: 'Один фундамент — разные сценарии',
        rightSteps: [
          { icon: '🪪', label: 'Визитка', sub: 'Начните с простого сайта' },
          { icon: '📝', label: 'Блог', sub: 'Добавьте контент и статьи' },
          { icon: '👥', label: 'Портал', sub: 'Личный кабинет и пользователи' },
          { icon: '🧩', label: 'Продукт', sub: 'Новые сервисы и интеграции' },
        ],
        rightCaption: 'Один фундамент. Без переписывания.',
      },

      // 2. Install snippet — one-liner с copy-кнопкой.
      {
        blockType: 'install-snippet' as const,
        command: 'gh repo create my-site --template Vovanda/WebHolyGrail --private --clone',
        caption:
          'Готовый стартовый репозиторий за минуту. Дальше ./dev.sh и создавай страницы или пиши код.',
      },

      // 3. Stack transparency — brand-logos через simple-icons CDN (brand-colors).
      {
        blockType: 'stack-transparency' as const,
        blockName: 'stack',
        anchor: 'stack',
        heading: 'Что под капотом',
        subtitle: 'Решения зафиксированы — фокусируйтесь на продукте.',
        items: [
          { icon: 'https://cdn.simpleicons.org/nextdotjs/000000', label: 'Next.js 15' },
          { icon: 'https://cdn.simpleicons.org/payloadcms/000000', label: 'Payload 3' },
          { icon: 'https://cdn.simpleicons.org/react/61DAFB', label: 'React 19' },
          { icon: 'https://cdn.simpleicons.org/docker/2496ED', label: 'Docker' },
          { icon: 'https://cdn.simpleicons.org/typescript/3178C6', label: 'TypeScript' },
          { icon: 'https://cdn.simpleicons.org/tailwindcss/06B6D4', label: 'Tailwind 4' },
          // Infisical brand-mark — символ бесконечности (∞), точно
          // соответствует brand identity. Unicode дешевле favicon-скачивания.
          { icon: '∞', label: 'Infisical' },
        ],
      },

      // Separator: gradient fade-out перед comparison.
      { blockType: 'wave-divider' as const, variant: 'line' as const },

      // 4. Comparison — cycle of pain (failure + повторная стоимость) vs WHG growth.
      {
        blockType: 'comparison-table' as const,
        heading: 'Большинство сайтов заканчиваются тупиком',
        leftLabel: 'Обычный путь — переделки и потери',
        rightLabel: 'С Web Holy Grail',
        leftItems: [
          { text: 'Сайт-визитка на конструкторе' },
          { text: 'Нужен блог — миграция на CMS, теряем SEO' },
          { text: 'Заказали кабинет — переписали с нуля' },
          { text: 'Через год — зоопарк несовместимых и устаревших технологий' },
        ],
        rightItems: [
          { text: 'Визитка на своём сервере' },
          { text: 'Добавили блог — без переезда' },
          { text: 'Кабинет — тот же фундамент' },
          { text: 'Новые сервисы растут поверх существующих' },
        ],
      },

      // Separator: волна между Comparison и FeatureGrid.
      { blockType: 'wave-divider' as const, variant: 'line' as const },

      // 5. Feature grid 2-3-2 шахматка — brand-logos где есть, generic
      //   emoji где simple-icons нет ниши (architecture).
      {
        blockType: 'feature-grid' as const,
        blockName: 'features',
        anchor: 'features',
        heading: 'Что вам не придётся решать',
        items: [
          {
            icon: 'https://cdn.simpleicons.org/nextdotjs/000000',
            title: 'Frontend',
            subtitle: 'Next.js 15 + React 19',
            description: 'SSR по умолчанию',
            details:
              'App Router + React Server Components: страницы рендерятся на сервере, в браузер уходит готовый HTML — быстро на первом экране, хорошо для SEO.\n\nИнтерактивные островки помечаются «use client» — bundle минимальный. Универсальный SiteLayout с panel-композицией: header, footer, drawer, sidebar собираются из JSON, не из JSX.',
          },
          {
            icon: 'https://cdn.simpleicons.org/payloadcms/000000',
            title: 'CMS',
            subtitle: 'Payload 3',
            description: 'Админка на русском',
            details:
              'Block-editor с drag-and-drop, типизированные коллекции, role-based доступ, версионирование и черновики из коробки.\n\nLocal API напрямую из server-кода — не нужен REST для seed/cron/migrations. UI на русском с возможностью переключения языка.',
          },
          {
            icon: 'https://cdn.simpleicons.org/docker/2496ED',
            title: 'Deploy',
            subtitle: 'Docker + blue-green',
            description: 'Zero-downtime',
            details:
              'docker compose с двумя цветами (blue/green), nginx переключает upstream после healthcheck нового — zero-downtime деплой.\n\nМиграции применяются автоматически перед switch. Если новая версия упала — откат не нужен, старый цвет работает.',
          },
          {
            icon: '🗄️',
            title: 'Storage',
            subtitle: 'S3-совместимое',
            description: 'MinIO в dev',
            details:
              'Любой S3-совместимый провайдер: AWS S3, Cloudflare R2, Backblaze B2 или self-host MinIO. Один env-переменный плейлист переключает между ними.\n\nВ dev — MinIO в docker рядом, нулевая настройка. Без локального диска — медиа сразу там же где будет на проде.',
          },
          {
            // 🔒 для Secrets-feature (роль = защита). Stack Transparency для
            // Infisical как бренда — ∞ (их фирменный mark).
            icon: '🔒',
            title: 'Secrets',
            subtitle: 'Infisical',
            description: 'Никаких .env на проде',
            details:
              'Все секреты живут в Infisical (cloud или self-host). На VPS — только client-id + secret для machine identity, дальше всё через API.\n\nРотация без передеплоя, audit-trail, разные значения для dev/staging/prod без копирования файлов.',
          },
          {
            icon: 'https://cdn.simpleicons.org/sqlite/003B57',
            title: 'Data',
            subtitle: 'SQLite по умолчанию',
            description: 'Postgres одной строкой',
            details:
              'SQLite через libsql — нет внешней БД на старте, файл рядом с кодом. Подходит для визитки / блога / небольшого портала.\n\nPostgres — замена одной строкой в payload.config (через @payloadcms/db-postgres), миграции drizzle переносятся как есть.',
          },
          {
            icon: '🧩',
            title: 'Architecture',
            subtitle: 'Contracts boundary',
            description: 'Изоляция фронта и бэка',
            details:
              'Workspace contracts/ — единственная общая зависимость client и cms. Это TypeScript-интерфейсы блоков, страниц, SiteSettings.\n\nClient не знает про Payload (никаких прямых импортов из cms/), CMS не знает про React. Можно подменить любую сторону без переписки другой — frontend на Astro, CMS на Strapi.',
          },
        ],
      },

      // Separator: gradient между FeatureGrid и BuiltWith.
      { blockType: 'wave-divider' as const, variant: 'line' as const },

      // 6. Built with — реальные production-сайты на стеке.
      {
        blockType: 'built-with' as const,
        heading: 'Сайты, которые уже работают',
        subtitle: 'Реальные production-инстансы на этом стеке.',
        items: [
          {
            siteName: 'veo55.ru',
            url: 'https://veo55.ru',
            niche: 'Питомник восточно-европейских овчарок «Омская Дружина»',
            screenshot: media.siteVeo55.id,
          },
          {
            siteName: 'sawking.tech',
            url: 'https://sawking.tech',
            niche: 'Инженерия, архитектура, AI — личный блог',
            screenshot: media.siteSawkingTech.id,
          },
          {
            siteName: 'iso-vent.ru',
            url: 'https://iso-vent.ru',
            niche: 'Чистые помещения для фармы — B2B стройка',
            screenshot: media.siteSng74.id,
          },
          {
            siteName: 'fitness-mafia.ru',
            url: 'https://fitness-mafia.ru',
            niche: 'Персональные тренировки — личный бренд тренера',
            screenshot: media.siteFitnessMafia.id,
          },
        ],
      },

      // Separator: line между BuiltWith и ProjectTypes.
      { blockType: 'wave-divider' as const, variant: 'line' as const },

      // 7. Project types — WHG-specific 2×2 grid.
      // Heading на 2 строки с \n — последняя строка рендерится accent-цветом
      // (паттерн Supabase/Resend "Build in a weekend / Scale to millions").
      {
        blockType: 'project-types-grid' as const,
        blockName: 'growth',
        anchor: 'growth',
        heading: 'Одна архитектура. Несколько сценариев роста.',
        headingAccent: 'Несколько сценариев роста.',
        subtitle:
          'Выберите стартовую точку под ваш проект. Архитектура остаётся той же — меняется только стартовая конфигурация.',
        items: [
          {
            icon: '🟦',
            label: 'Minimal',
            description: 'Пустой сайт и базовые страницы',
            status: 'available' as const,
          },
          {
            icon: '🟩',
            label: 'Business Card',
            description: 'Услуги, контакты, формы, отзывы',
            status: 'roadmap' as const,
          },
          {
            icon: '🟨',
            label: 'Blog',
            description: 'Блог, категории, комментарии',
            status: 'roadmap' as const,
          },
          {
            icon: '🟪',
            label: 'Portal',
            description: 'Пользователи, кабинет, роли',
            status: 'roadmap' as const,
          },
        ],
        caption: 'Тип проекта — это старт, не ограничение. Добавляйте возможности по мере роста.',
      },

      // Separator: wave (flipped) между ProjectTypes и Quote.
      { blockType: 'wave-divider' as const, variant: 'line' as const },

      // 8. Quote — editorial card-accent-left (дефолт). После подключения
      // QuoteCycle будет ротация: card-accent-left → full-width-dark →
      // minimal-modern.
      {
        blockType: 'quote' as const,
        heading: 'Философия проекта',
        variant: 'card-accent-left' as const,
        body: 'Технологии уже позволяют дать малому бизнесу нормальный сайт с честной архитектурой — без переплат. И люди этого достойны.',
        author: 'Владимир Савкин',
        role: 'архитектор Web Holy Grail',
        authorHref: 'https://github.com/Vovanda',
      },

      // Separator: line между Quote и BlockShowcase.
      { blockType: 'wave-divider' as const, variant: 'line' as const },

      // 9. Block showcase — карточки готовых блоков template'а.
      {
        blockType: 'block-showcase' as const,
        heading: 'Современный UI из коробки',
        subtitle: 'Готовые блоки на shadcn/ui + Tailwind + дизайн-токены.',
        items: [
          { label: 'Hero' },
          { label: 'Карусель' },
          { label: 'Цитата' },
          { label: 'Таймлайн' },
          { label: 'FAQ' },
          { label: 'Форма' },
        ],
      },

      // Separator: gradient между BlockShowcase и CTA banner.
      { blockType: 'wave-divider' as const, variant: 'line' as const },

      // 10. CTA banner — финальный, blue solid.
      {
        blockType: 'cta-banner' as const,
        heading: 'Готовы начать?',
        subtitle:
          'Клонируйте шаблон, разворачивайте локально через ./dev-setup.sh && ./dev.sh — и пишите код.',
        ctaPrimary: {
          label: 'Использовать шаблон на GitHub',
          href: 'https://github.com/Vovanda/WebHolyGrail/generate',
        },
        ctaSecondary: {
          label: 'Документация',
          href: 'https://github.com/Vovanda/WebHolyGrail/tree/main/docs',
        },
      },
    ],
  };
}

/**
 * Ищет Media по filename (idempotent). Если нет — создаёт через `filePath`,
 * Payload автоматически прогоняет sharp + storage-s3 plugin → файл попадает
 * в S3 bucket (или MinIO в dev), URL вычисляется через bucketname/endpoint.
 */
async function ensureMedia(payload: Payload, filename: string, alt: string): Promise<MediaInfo> {
  // Payload хранит filename как basename (без subdirs). filename в ASSETS может
  // содержать подкаталог (например 'sites/veo55-screenshot.jpeg') — для search
  // используем basename, для filePath — полный путь от ASSETS_DIR.
  const basename = filename.split('/').pop() ?? filename;
  const filePath = resolve(ASSETS_DIR, filename);

  const existing = await payload.find({
    collection: 'media',
    where: { filename: { equals: basename } },
    limit: 1,
  });

  // Если media уже есть И URL absolute — используем как есть.
  // Если URL relative (legacy seed без S3_PUBLIC_URL) — delete + create заново,
  // чтобы upload re-trigger'нул generateFileURL с актуальным env-state.
  // Page пересоздаётся в seed с force-flag → новый media-id подтянется.
  if (existing.docs.length > 0) {
    const doc = existing.docs[0]!;
    const currentUrl = String(doc.url ?? '');
    if (/^https?:\/\//i.test(currentUrl)) {
      return { id: Number(doc.id), url: currentUrl };
    }
    // Legacy URL — force-recreate.
    try {
      await payload.delete({ collection: 'media', id: doc.id });
    } catch {
      // если delete fails (например cascade FK) — fall through к update попытке
      const updated = await payload.update({
        collection: 'media',
        id: doc.id,
        data: { alt },
      });
      return { id: Number(updated.id), url: String(updated.url ?? '') };
    }
  }

  const doc = await payload.create({
    collection: 'media',
    data: { alt, prefix: 'placeholder' },
    filePath,
  });
  return { id: Number(doc.id), url: String(doc.url ?? '') };
}
