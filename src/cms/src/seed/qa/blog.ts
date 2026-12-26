import type { Payload } from 'payload';

import { QA_SLUGS } from './constants.js';
import { buildRichDoc, upsertByKey } from './helpers.js';
import type { QaMediaSet } from './media.js';

export interface QaBlogResult {
  created: number;
  publicThreadId: number | string;
}

/** Наполняет блог: авторы, теги, 3 треда (обычный/скрытый/черновик) и 5 статей. */
export async function seedQaBlog(payload: Payload, media: QaMediaSet): Promise<QaBlogResult> {
  let created = 0;

  const editor = await upsertByKey(payload, 'authors', 'slug', QA_SLUGS.authors.editor, {
    name: 'Анна Редактор',
    slug: QA_SLUGS.authors.editor,
    role: 'Редактор QA-стенда',
    bio: 'Тестовый автор длинных руководств и серий для проверки блога.',
    avatar: media.site1Id,
    links: [{ label: 'GitHub', url: 'https://github.com/Vovanda/WebHolyGrail' }],
  });
  if (editor.created) created += 1;

  const architect = await upsertByKey(payload, 'authors', 'slug', QA_SLUGS.authors.architect, {
    name: 'Игорь Архитектор',
    slug: QA_SLUGS.authors.architect,
    role: 'Архитектор платформы',
    bio: 'Тестовый автор заметок о безопасности и наблюдаемости.',
    avatar: media.site2Id,
  });
  if (architect.created) created += 1;

  const tagSpecs = [
    { slug: QA_SLUGS.tags.architecture, label: 'Архитектура', color: 'accent' },
    { slug: QA_SLUGS.tags.ui, label: 'Интерфейс', color: 'success' },
    { slug: QA_SLUGS.tags.testing, label: 'Тестирование', color: 'accent' },
    { slug: QA_SLUGS.tags.security, label: 'Безопасность', color: 'danger' },
  ];
  const tagIds: Record<string, number | string> = {};
  for (const tag of tagSpecs) {
    const res = await upsertByKey(payload, 'tags', 'slug', tag.slug, {
      label: tag.label,
      slug: tag.slug,
      color: tag.color,
      description: `Тестовый тег «${tag.label}» для проверки фильтрации /blog/tag/${tag.slug}.`,
    });
    tagIds[tag.slug] = res.id;
    if (res.created) created += 1;
  }

  const publicThread = await upsertByKey(payload, 'threads', 'slug', QA_SLUGS.threads.public, {
    title: 'QA Серия: Архитектура стенда',
    slug: QA_SLUGS.threads.public,
    description: 'Открытая серия из двух статей для проверки навигации по треду.',
    cover: media.site1Id,
    author: editor.id,
    status: 'published',
    hideFromBlogFeed: false,
  });
  if (publicThread.created) created += 1;

  const hiddenThread = await upsertByKey(payload, 'threads', 'slug', QA_SLUGS.threads.hidden, {
    title: 'QA Скрытая серия (вне ленты /blog)',
    slug: QA_SLUGS.threads.hidden,
    description: 'Опубликованная серия с hideFromBlogFeed=true.',
    cover: media.site2Id,
    author: architect.id,
    status: 'published',
    hideFromBlogFeed: true,
  });
  if (hiddenThread.created) created += 1;

  const draftThread = await upsertByKey(payload, 'threads', 'slug', QA_SLUGS.threads.draft, {
    title: 'QA Черновик серии (не виден гостю)',
    slug: QA_SLUGS.threads.draft,
    description: 'Черновая серия для проверки изоляции.',
    status: 'draft',
    hideFromBlogFeed: false,
  });
  if (draftThread.created) created += 1;

  const longBody = buildRichDoc([
    {
      kind: 'p',
      text: 'Длинная QA-статья с несколькими разделами для проверки оглавления в боковой панели, плавного прыжка SmoothJump и подсветки активного заголовка.',
    },
    { kind: 'h2', text: '1. Единый источник правды и схема БД' },
    {
      kind: 'p',
      text: 'QA-стенд наполняется одним идемпотентным скриптом seed:qa поверх локальной базы SQLite без зависимости от MinIO.',
    },
    { kind: 'h3', text: '1.1. Локальное хранилище медиа' },
    {
      kind: 'p',
      text: 'Когда S3_BUCKET пуст, Payload сохраняет изображения и PDF локально и отдаёт их через /api/media/file/.',
    },
    { kind: 'h2', text: '2. Проверка боковых панелей и якорей' },
    {
      kind: 'p',
      text: 'На десктопе слева открывается оглавление статьи. Клик по заголовку переводит экран с подсветкой цели без сдвигов и щелей.',
    },
    {
      kind: 'quote',
      text: 'Инвариант монолитности: при движении панели и смене ширины между панелью и контентом нет зазоров.',
    },
    { kind: 'h2', text: '3. Навигация внутри серии' },
    {
      kind: 'p',
      text: 'Статья принадлежит опубликованной серии, поэтому внизу и в панели видна соседняя публикация этой же серии.',
    },
    { kind: 'h2', text: '4. Наблюдаемость и корреляция запросов' },
    {
      kind: 'p',
      text: 'Каждый SSR-запрос несёт x-request-id, а /api/health возвращает состояние SQLite, S3 и почты.',
    },
  ]);

  const articles = [
    {
      slug: QA_SLUGS.articles.longGuide,
      draft: false,
      data: {
        title: 'Полное QA-руководство по стенду Web Holy Grail',
        subtitle: 'Длинная статья для проверки оглавления, SmoothJump и серии',
        slug: QA_SLUGS.articles.longGuide,
        lead: 'Длинная статья с заголовками h2/h3, цитатой и привязкой к открытой серии.',
        cover: media.site1Id,
        status: 'published',
        _status: 'published',
        publishedAt: '2026-12-20T10:00:00.000Z',
        thread: publicThread.id,
        tags: [tagIds[QA_SLUGS.tags.architecture], tagIds[QA_SLUGS.tags.ui]],
        author: editor.id,
        body: longBody,
      },
    },
    {
      slug: QA_SLUGS.articles.seriesPart2,
      draft: false,
      data: {
        title: 'Часть 2: Проверка переходов внутри серии',
        slug: QA_SLUGS.articles.seriesPart2,
        lead: 'Вторая публикация серии для проверки навигации предыдущая/следующая.',
        cover: media.site3Id,
        status: 'published',
        _status: 'published',
        publishedAt: '2026-12-21T10:00:00.000Z',
        thread: publicThread.id,
        tags: [tagIds[QA_SLUGS.tags.testing]],
        author: editor.id,
        body: buildRichDoc([
          { kind: 'h2', text: 'Переход между частями серии' },
          {
            kind: 'p',
            text: 'Эта статья стоит второй в серии и подтверждает, что блок «Из той же серии» видит соседей.',
          },
        ]),
      },
    },
    {
      slug: QA_SLUGS.articles.hiddenPost,
      draft: false,
      data: {
        title: 'Статья из скрытой серии (вне общей ленты)',
        slug: QA_SLUGS.articles.hiddenPost,
        lead: 'Не появляется на /blog, но открывается по прямой ссылке и в своей серии.',
        cover: media.site2Id,
        status: 'published',
        _status: 'published',
        publishedAt: '2026-12-22T10:00:00.000Z',
        thread: hiddenThread.id,
        tags: [tagIds[QA_SLUGS.tags.security]],
        author: architect.id,
        body: buildRichDoc([
          { kind: 'p', text: 'Публикация скрытой серии для проверки фильтра hideFromBlogFeed.' },
        ]),
      },
    },
    {
      slug: QA_SLUGS.articles.standalone,
      draft: false,
      data: {
        title: 'Отдельная заметка по безопасности API',
        slug: QA_SLUGS.articles.standalone,
        lead: 'Опубликованная статья без серии с тегами Тестирование и Безопасность.',
        cover: media.site4Id,
        status: 'published',
        _status: 'published',
        publishedAt: '2026-12-23T10:00:00.000Z',
        tags: [tagIds[QA_SLUGS.tags.testing], tagIds[QA_SLUGS.tags.security]],
        author: architect.id,
        body: buildRichDoc([
          { kind: 'h2', text: 'Проверка границ доступа' },
          {
            kind: 'p',
            text: 'Черновики статей, черновики страниц и ключи закрытого видео не должны утекать анонимному гостю.',
          },
        ]),
      },
    },
    {
      slug: QA_SLUGS.articles.draftPost,
      draft: true,
      data: {
        title: 'QA Черновик статьи (не должен быть виден гостям)',
        slug: QA_SLUGS.articles.draftPost,
        lead: 'Тестовый черновик для security-проверки 404/скрытия.',
        status: 'draft',
        _status: 'draft',
        author: editor.id,
        body: buildRichDoc([{ kind: 'p', text: 'Внутренний черновик статьи для security-теста.' }]),
      },
    },
  ];

  for (const item of articles) {
    const res = await upsertByKey(payload, 'articles', 'slug', item.slug, item.data, {
      draft: item.draft,
    });
    if (res.created) created += 1;
  }

  return { created, publicThreadId: publicThread.id };
}
