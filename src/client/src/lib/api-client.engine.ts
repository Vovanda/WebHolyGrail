import { isSlug } from 'contracts';
import { cookies, headers } from 'next/headers';

import type {
  BlogArticle,
  BlogAuthor,
  BlogMediaRef,
  BlogTag,
  BlogThread,
  BlogThreadSummary,
  BuyerOrderView,
  CatalogResultView,
  CatalogSectionSummary,
  CatalogSectionView,
  FaqGroupDoc,
  MediaRef,
  OfferDetailView,
  OfferView,
  PageDoc,
  ResolvedSiteNavigation,
  ReusableBlockDoc,
  SiteSettings,
  SitemapEntry,
  VideoChapter,
  VideoSetItem,
  VideoSetRef,
  VideoStoryboard,
  VideoStream,
  VideoSubtitleTrack,
} from 'contracts';

import { CMS_URL } from './cms-url';
import { editorHeaders } from './editor';
import { REQUEST_ID_HEADER } from './pathname-header';
import { ssrLogger } from './observability/server-logger';

const CMS_SLOW_MS = 300;
const apiClientLog = ssrLogger.child({ module: 'api-client' });

async function cmsFetch(path: string, init?: RequestInit): Promise<Response> {
  let reqId: string | null = null;
  try {
    reqId = (await headers()).get(REQUEST_ID_HEADER);
  } catch {
    // Вне request-контекста (unit-тесты / статическая генерация).
  }
  const mergedHeaders = new Headers(init?.headers);
  if (reqId && !mergedHeaders.has(REQUEST_ID_HEADER)) {
    mergedHeaders.set(REQUEST_ID_HEADER, reqId);
  }
  const startedAt = Date.now();
  try {
    const response = await fetch(`${CMS_URL}${path}`, {
      ...init,
      headers: mergedHeaders,
    });
    const durationMs = Date.now() - startedAt;
    const cleanRoute = path.split('?')[0] ?? path;
    if (response.status >= 500) {
      apiClientLog.error('cms_http_5xx', `CMS ${cleanRoute} returned ${response.status}`, {
        correlation_id: reqId ?? undefined,
        route: cleanRoute,
        status: response.status,
        durationMs,
      });
    } else if (durationMs > CMS_SLOW_MS) {
      apiClientLog.warn('cms_slow_response', `CMS ${cleanRoute} took ${durationMs}ms`, {
        correlation_id: reqId ?? undefined,
        route: cleanRoute,
        status: response.status,
        durationMs,
      });
    }
    return response;
  } catch (err) {
    const digest =
      err && typeof err === 'object' ? (err as { digest?: unknown }).digest : undefined;
    if (digest !== 'DYNAMIC_SERVER_USAGE') {
      const durationMs = Date.now() - startedAt;
      const cleanRoute = path.split('?')[0] ?? path;
      apiClientLog.error('cms_fetch_error', `CMS ${cleanRoute} unreachable`, {
        correlation_id: reqId ?? undefined,
        route: cleanRoute,
        durationMs,
        error: err,
      });
    }
    throw err;
  }
}

/**
 * Минимальный generic-клиент к Payload CMS REST API для template-уровневых
 * collections (Pages / Media / Users / FormSubmissions / ReusableBlocks /
 * Posts / Comments) + global SiteSettings.
 *
 * Domain-методы (listDogs / listLittersInRange / searchRkf / listFaqGroups /
 * и т.п.) живут в инстансе под `lib/<domain>-api.ts` — НЕ здесь.
 *
 * R3 — `client/` знает только про `contracts`, никаких прямых импортов из
 * `cms/`.
 *
 * Базовый адрес - `CMS_URL` из `./cms-url`.
 */

/**
 * Страница по её имени в адресе; `''` означает главную.
 *
 * @returns страница или `null`, если её нет или она не опубликована.
 *
 * @remarks
 * Посетителю приходит опубликованное. Редактору, вошедшему в админку, - то,
 * что он правит прямо сейчас: его кука передаётся дальше, и CMS отдаёт черновик.
 * Без этого панель предпросмотра показывала бы последнюю опубликованную версию
 * и правку в ней увидеть было бы нельзя.
 */
export async function getPageBySlug(slug: string, viewer = ''): Promise<PageDoc | null> {
  const draft = Boolean(viewer);
  const query = new URLSearchParams({
    'where[slug][equals]': slug,
    // depth=2 — populate media-uploads внутри array-полей блоков (например
    // BuiltWith.items[].screenshot, BlockShowcase.items[].preview).
    depth: '2',
    limit: '1',
    ...(draft ? { draft: 'true' } : { 'where[_status][equals]': 'published' }),
  });

  const response = await cmsFetch(`/api/pages?${query.toString()}`, {
    cache: 'no-store',
    headers: editorHeaders(viewer),
  });

  if (!response.ok) return null;

  const data = (await response.json()) as { docs: PageDoc[] };
  return data.docs[0] ?? null;
}

/**
 * Правка из формы админки, развёрнутая CMS без сохранения.
 *
 * @remarks
 * Форма присылает связи номерами, а странице нужны документы - обложка,
 * кадры, вложенные блоки. CMS разворачивает присланное тем же запросом, что
 * и чтение документа: POST с пометкой «это чтение» принимает содержимое
 * в теле и ничего не записывает. Этим же путём ходит штатный предпросмотр
 * Payload.
 *
 * Запрос идёт от имени редактора (`editorHeaders`).
 *
 * @returns развёрнутый документ или `null`, если CMS не развернула.
 */
export async function expandDraft({
  collection,
  id,
  data,
  locale,
  viewer,
}: {
  readonly collection: string;
  readonly id: string | number;
  readonly data: unknown;
  readonly locale?: string | undefined;
  readonly viewer: string;
}): Promise<{ id: string | number } | null> {
  const response = await fetch(
    `${CMS_URL}/api/${encodeURIComponent(collection)}/${encodeURIComponent(String(id))}`,
    {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        'X-Payload-HTTP-Method-Override': 'GET',
        ...editorHeaders(viewer),
      },
      // Тело то же, что шлёт штатный предпросмотр: языки в форме уже сведены.
      body: JSON.stringify({ data, depth: 2, flattenLocales: false, locale }),
    },
  ).catch(() => null);
  if (!response?.ok) return null;
  return (await response.json().catch(() => null)) as { id: string | number } | null;
}

/**
 * Получить страницу по id (для `PageRef` блока).
 */
export async function getPageById(id: string | number): Promise<PageDoc | null> {
  const response = await fetch(`${CMS_URL}/api/pages/${id}?depth=1`, {
    cache: 'no-store',
  });
  if (!response.ok) return null;
  return (await response.json()) as PageDoc;
}

/**
 * Получить глобальные настройки сайта (синглтон).
 *
 * @returns глобальные настройки или `null` если глобал ещё не заполнен.
 */
export async function getSiteSettings(): Promise<SiteSettings | null> {
  const [response, toggles] = await Promise.all([
    cmsFetch('/api/globals/site-settings?depth=1', { cache: 'no-store' }),
    getToggles(),
  ]);

  if (!response.ok) return null;

  // Переключатели едут вместе с настройками: по ним отрисовка блоков знает,
  // какие модули выключены, и рисует заглушку вместо их блоков.
  return { ...((await response.json()) as SiteSettings), toggles };
}

/**
 * Получить вычисленные слоты навигации (шапка, боковое меню, подвал) для маршрута.
 */
export async function getNavigationSlots(
  pathname?: string | null,
): Promise<ResolvedSiteNavigation | null> {
  const path = pathname?.trim() || '/';
  const response = await cmsFetch(`/api/navigation/slots?path=${encodeURIComponent(path)}`, {
    cache: 'no-store',
  }).catch(() => null);
  if (!response?.ok) return null;
  return (await response.json().catch(() => null)) as ResolvedSiteNavigation | null;
}

/**
 * Получить канонические URL для `/sitemap.xml` из единого реестра провайдеров CMS.
 */
export async function getSitemapEntries(): Promise<SitemapEntry[] | null> {
  const response = await fetch(`${CMS_URL}/api/navigation/sitemap`, { cache: 'no-store' }).catch(
    () => null,
  );
  if (!response?.ok) return null;
  const data = (await response.json().catch(() => null)) as { entries?: SitemapEntry[] } | null;
  return Array.isArray(data?.entries) ? data.entries : null;
}

/**
 * Получить переиспользуемый блок-фрагмент по id (для `ReusableRef` блока).
 */
export async function getReusableBlockById(id: string | number): Promise<ReusableBlockDoc | null> {
  const response = await fetch(`${CMS_URL}/api/reusable-blocks/${id}?depth=1`, {
    cache: 'no-store',
  });
  if (!response.ok) return null;
  return (await response.json()) as ReusableBlockDoc;
}

/**
 * Получить FAQ-группы по slug'ам (для FaqAccordion блока).
 *
 * @param slugs — если массив пуст, возвращает все опубликованные группы.
 */
export async function listFaqGroups(slugs: readonly string[] = []): Promise<FaqGroupDoc[]> {
  const query = new URLSearchParams({ depth: '1', limit: '50' });
  if (slugs.length > 0) {
    query.append('where[slug][in]', slugs.join(','));
  }
  const response = await fetch(`${CMS_URL}/api/faq-groups?${query.toString()}`, {
    cache: 'no-store',
  });
  if (!response.ok) return [];
  const data = (await response.json()) as { docs: FaqGroupDoc[] };
  return data.docs;
}

// ─── Blog (#43 epic) ───────────────────────────────────────────────────

export interface ListArticlesParams {
  readonly limit?: number;
  readonly page?: number;
  readonly tagSlug?: string;
  readonly threadSlug?: string;
  readonly authorSlug?: string;
  readonly sort?: 'newest' | 'oldest';
  readonly excludeHiddenThreads?: boolean;
}

export interface ListArticlesResult {
  readonly docs: ReadonlyArray<BlogArticle>;
  readonly totalDocs: number;
  readonly totalPages: number;
  readonly page: number;
  readonly hasNextPage: boolean;
  readonly hasPrevPage: boolean;
}

/**
 * Идентификаторы тредов, скрытых из общей ленты `/blog`.
 *
 * @remarks
 * Отдельный запрос нужен из-за SQLite `LEFT JOIN`: условие
 * `where[thread.hideFromBlogFeed][not_equals]=true` отсекает статьи без треда
 * (`thread IS NULL`), потому что `NULL != 1` в SQL даёт `UNKNOWN`.
 */
async function listHiddenThreadIds(): Promise<ReadonlyArray<string>> {
  const query = new URLSearchParams({
    'where[hideFromBlogFeed][equals]': 'true',
    limit: '200',
    depth: '0',
  });
  const response = await fetch(`${CMS_URL}/api/threads?${query.toString()}`, {
    cache: 'no-store',
  });
  if (!response.ok) return [];
  const data = (await response.json()) as { docs?: ReadonlyArray<{ id?: string | number }> };
  return (data.docs ?? [])
    .map((doc) => (doc.id === undefined || doc.id === null ? '' : String(doc.id)))
    .filter(Boolean);
}

/**
 * Список опубликованных Articles с pagination + optional filters.
 * Filters: tagSlug / threadSlug / authorSlug (выполняются через nested where).
 */
export async function listArticles(params: ListArticlesParams = {}): Promise<ListArticlesResult> {
  const query = new URLSearchParams({
    depth: '2',
    limit: String(params.limit ?? 10),
    page: String(params.page ?? 1),
    sort: params.sort === 'oldest' ? 'publishedAt' : '-publishedAt',
  });
  const hiddenIds = params.excludeHiddenThreads ? await listHiddenThreadIds() : [];
  if (hiddenIds.length > 0) {
    let clause = 0;
    query.append(`where[and][${clause++}][status][equals]`, 'published');
    if (params.tagSlug) query.append(`where[and][${clause++}][tags.slug][equals]`, params.tagSlug);
    if (params.threadSlug)
      query.append(`where[and][${clause++}][thread.slug][equals]`, params.threadSlug);
    if (params.authorSlug)
      query.append(`where[and][${clause++}][author.slug][equals]`, params.authorSlug);
    query.append(`where[and][${clause}][or][0][thread][exists]`, 'false');
    query.append(`where[and][${clause}][or][1][thread][not_in]`, hiddenIds.join(','));
  } else {
    query.append('where[status][equals]', 'published');
    if (params.tagSlug) query.append('where[tags.slug][equals]', params.tagSlug);
    if (params.threadSlug) query.append('where[thread.slug][equals]', params.threadSlug);
    if (params.authorSlug) query.append('where[author.slug][equals]', params.authorSlug);
  }
  const response = await fetch(`${CMS_URL}/api/articles?${query.toString()}`, {
    cache: 'no-store',
  });
  if (!response.ok)
    return {
      docs: [],
      totalDocs: 0,
      totalPages: 0,
      page: 1,
      hasNextPage: false,
      hasPrevPage: false,
    };
  return (await response.json()) as ListArticlesResult;
}

/**
 * Статьи по списку id, в порядке переданных id.
 *
 * @remarks
 * Payload не гарантирует порядок при `where[id][in]`, а редактор в админке
 * расставляет статьи руками — порядок значим, поэтому пересортировываем на
 * нашей стороне.
 */
export async function listArticlesByIds(
  ids: ReadonlyArray<string | number>,
): Promise<ReadonlyArray<BlogArticle>> {
  if (ids.length === 0) return [];
  const query = new URLSearchParams({
    'where[status][equals]': 'published',
    'where[id][in]': ids.join(','),
    depth: '2',
    limit: String(ids.length),
  });
  const response = await fetch(`${CMS_URL}/api/articles?${query.toString()}`, {
    cache: 'no-store',
  });
  if (!response.ok) return [];
  const data = (await response.json()) as { docs: BlogArticle[] };
  const order = new Map(ids.map((id, index) => [String(id), index]));
  return [...data.docs].sort(
    (a, b) => (order.get(String(a.id)) ?? 0) - (order.get(String(b.id)) ?? 0),
  );
}

/**
 * Статья по её имени в адресе.
 *
 * @remarks
 * Посетителю приходит опубликованная. Редактору, вошедшему в админку, - та,
 * что он правит: его кука передаётся дальше, и CMS отдаёт черновик. Без этого
 * панель предпросмотра показывала бы опубликованную версию.
 */
export async function getArticleBySlug(slug: string, viewer = ''): Promise<BlogArticle | null> {
  const draft = Boolean(viewer);
  const query = new URLSearchParams({
    'where[slug][equals]': slug,
    depth: '2',
    limit: '1',
    ...(draft ? { draft: 'true' } : { 'where[status][equals]': 'published' }),
  });
  const response = await fetch(`${CMS_URL}/api/articles?${query.toString()}`, {
    cache: 'no-store',
    headers: editorHeaders(viewer),
  });
  if (!response.ok) return null;
  const data = (await response.json()) as { docs: BlogArticle[] };
  return data.docs[0] ?? null;
}

export async function getThreadBySlug(slug: string): Promise<BlogThread | null> {
  const query = new URLSearchParams({
    'where[slug][equals]': slug,
    'where[status][equals]': 'published',
    depth: '2',
    limit: '1',
  });
  const response = await fetch(`${CMS_URL}/api/threads?${query.toString()}`, {
    cache: 'no-store',
  });
  if (!response.ok) return null;
  const data = (await response.json()) as { docs: BlogThread[] };
  return data.docs[0] ?? null;
}

export async function getTagBySlug(slug: string): Promise<BlogTag | null> {
  const query = new URLSearchParams({ 'where[slug][equals]': slug, depth: '0', limit: '1' });
  const response = await fetch(`${CMS_URL}/api/tags?${query.toString()}`, { cache: 'no-store' });
  if (!response.ok) return null;
  const data = (await response.json()) as { docs: BlogTag[] };
  return data.docs[0] ?? null;
}

export async function getAuthorBySlug(slug: string): Promise<BlogAuthor | null> {
  const query = new URLSearchParams({ 'where[slug][equals]': slug, depth: '1', limit: '1' });
  const response = await fetch(`${CMS_URL}/api/authors?${query.toString()}`, { cache: 'no-store' });
  if (!response.ok) return null;
  const data = (await response.json()) as { docs: BlogAuthor[] };
  return data.docs[0] ?? null;
}

export async function listAllTags(): Promise<ReadonlyArray<BlogTag>> {
  const response = await fetch(`${CMS_URL}/api/tags?limit=100&depth=0&sort=label`, {
    cache: 'no-store',
  });
  if (!response.ok) return [];
  const data = (await response.json()) as { docs: BlogTag[] };
  return data.docs;
}

export async function listAllAuthors(): Promise<ReadonlyArray<BlogAuthor>> {
  const response = await fetch(`${CMS_URL}/api/authors?limit=100&depth=1&sort=name`, {
    cache: 'no-store',
  });
  if (!response.ok) return [];
  const data = (await response.json()) as { docs: BlogAuthor[] };
  return data.docs;
}

export async function listAllThreads(): Promise<ReadonlyArray<BlogThread>> {
  const query = new URLSearchParams({
    'where[status][equals]': 'published',
    limit: '200',
    depth: '0',
  });
  const response = await fetch(`${CMS_URL}/api/threads?${query.toString()}`, { cache: 'no-store' });
  if (!response.ok) return [];
  const data = (await response.json()) as { docs: BlogThread[] };
  return data.docs;
}

// ─── Sitemap ───────────────────────────────────────────────────────────

/** Минимум, который нужен sitemap'у от произвольной записи. */
export interface SitemapEntryDoc {
  readonly slug: string;
  readonly updatedAt?: string;
  readonly seo?: { readonly noindex?: boolean | null | undefined } | null | undefined;
}

/**
 * Все опубликованные страницы из `Pages`.
 *
 * @remarks
 * Sitemap строится по содержимому CMS, а не по пунктам меню: страница может
 * существовать и быть нужной поисковику, не появляясь в навигации (лендинг
 * из рассылки, юридическая страница).
 */
export async function listAllPages(): Promise<ReadonlyArray<SitemapEntryDoc>> {
  const query = new URLSearchParams({
    'where[_status][equals]': 'published',
    limit: '500',
    depth: '0',
  });
  const response = await fetch(`${CMS_URL}/api/pages?${query.toString()}`, { cache: 'no-store' });
  if (!response.ok) return [];
  const data = (await response.json()) as { docs: SitemapEntryDoc[] };
  return data.docs;
}

// ─── Каталог специалистов ──────────────────────────────────────────────

/** Город каталога — как его отдаёт CMS. */
export interface CityDoc {
  readonly id: number | string;
  readonly name: string;
  readonly slug?: string;
  readonly order?: number;
}

/** Карточка специалиста. Полный документ приходит на его личной странице. */
export interface SpecialistDoc {
  readonly id: number | string;
  readonly fullName: string;
  readonly nickname?: string;
  readonly slug?: string;
  readonly headline?: string;
  readonly bio?: string;
  readonly acceptingClients?: boolean;
  readonly rating?: number;
  readonly ratingPublic?: boolean;
  readonly boost?: number;
  readonly requestsCount?: number;
  readonly photo?: unknown;
  readonly seo?: {
    readonly title?: string;
    readonly description?: string;
    readonly ogImage?: MediaRef;
    readonly noindex?: boolean;
  };
  readonly city?: CityDoc | number | string | null;
  readonly disciplines?: ReadonlyArray<{ readonly title?: string }>;
  readonly credentials?: ReadonlyArray<{ readonly title?: string; readonly note?: string }>;
  readonly facts?: ReadonlyArray<{ readonly text?: string }>;
  readonly locations?: ReadonlyArray<{
    readonly title?: string;
    readonly address?: string;
    readonly note?: string;
    readonly mapUrl?: string;
  }>;
  readonly contacts?: {
    readonly phone?: string;
    readonly email?: string;
    readonly telegram?: string;
    readonly whatsapp?: string;
    readonly vk?: string;
    readonly youtube?: string;
  };
  readonly blocks?: ReadonlyArray<unknown>;
}

/** Города каталога, по возрастанию `order`, затем по алфавиту. */
export async function listCities(): Promise<ReadonlyArray<CityDoc>> {
  const query = new URLSearchParams({ limit: '200', depth: '0', sort: 'order,name' });
  const response = await fetch(`${CMS_URL}/api/cities?${query.toString()}`, { cache: 'no-store' });
  if (!response.ok) return [];
  const data = (await response.json()) as { docs: CityDoc[] };
  return data.docs;
}

/**
 * Специалисты каталога.
 *
 * @remarks
 * `cache: 'no-store'` осознанно: каталог меняется в админке и должен
 * отражаться сразу, а не после следующей сборки.
 */
export async function listSpecialists(options?: {
  readonly cityId?: string | number;
  readonly onlyAccepting?: boolean;
  readonly limit?: number;
}): Promise<ReadonlyArray<SpecialistDoc>> {
  const query = new URLSearchParams({
    limit: String(options?.limit ?? 100),
    depth: '1',
  });
  if (options?.cityId !== undefined) query.set('where[city][equals]', String(options.cityId));
  if (options?.onlyAccepting) query.set('where[acceptingClients][equals]', 'true');

  const response = await fetch(`${CMS_URL}/api/specialists?${query.toString()}`, {
    cache: 'no-store',
  });
  if (!response.ok) return [];
  const data = (await response.json()) as { docs: SpecialistDoc[] };
  return data.docs;
}

/** Один специалист по адресу страницы. `null`, если такого нет. */
export async function getSpecialistBySlug(slug: string): Promise<SpecialistDoc | null> {
  const query = new URLSearchParams({
    'where[slug][equals]': slug,
    limit: '1',
    depth: '2',
  });
  const response = await fetch(`${CMS_URL}/api/specialists?${query.toString()}`, {
    cache: 'no-store',
  });
  if (!response.ok) return null;
  const data = (await response.json()) as { docs: SpecialistDoc[] };
  return data.docs[0] ?? null;
}

/** Сколько специалистов в каждом городе — для витрины по городам. */
export async function countSpecialistsByCity(options?: {
  readonly onlyAccepting?: boolean;
}): Promise<ReadonlyMap<string, number>> {
  const people = await listSpecialists({
    ...(options?.onlyAccepting ? { onlyAccepting: true } : {}),
    limit: 500,
  });
  const counts = new Map<string, number>();
  for (const person of people) {
    const city = person.city;
    const id = city && typeof city === 'object' ? String((city as CityDoc).id) : String(city ?? '');
    if (!id) continue;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

/**
 * Серии вместе с составом журнала — для витрины серий.
 *
 * @remarks
 * Число записей и дату последней Payload одним запросом по коллекции `threads`
 * не отдаёт: это агрегат по `articles`. Поэтому на каждую серию идёт запрос за
 * одной самой свежей записью — из него берутся сразу оба значения (`totalDocs`
 * и её `publishedAt`). Запросы параллельны, а серий на витрине десятки, не
 * тысячи; если их станет больше — здесь появится агрегирующий эндпоинт на
 * стороне CMS, а не цикл побольше.
 *
 * `ids` задаёт и отбор, и порядок: редактор расставил карточки руками, и
 * возвращать их в порядке коллекции нельзя.
 */
export async function listThreadSummaries({
  ids,
  authorSlug,
  excludeHidden = false,
  limit = 12,
}: {
  ids?: ReadonlyArray<string | number>;
  authorSlug?: string;
  excludeHidden?: boolean;
  limit?: number;
} = {}): Promise<ReadonlyArray<BlogThreadSummary>> {
  const query = new URLSearchParams({
    'where[status][equals]': 'published',
    depth: '2',
    limit: String(ids?.length ? ids.length : Math.min(limit, 48)),
  });
  if (ids?.length) query.append('where[id][in]', ids.join(','));
  if (authorSlug) query.append('where[author.slug][equals]', authorSlug);
  if (excludeHidden) {
    query.append('where[or][0][hideFromBlogFeed][equals]', 'false');
    query.append('where[or][1][hideFromBlogFeed][exists]', 'false');
  }

  const response = await fetch(`${CMS_URL}/api/threads?${query.toString()}`, {
    cache: 'no-store',
  });
  if (!response.ok) return [];
  const { docs } = (await response.json()) as { docs: BlogThread[] };

  const filtered = excludeHidden ? docs.filter((t) => !t.hideFromBlogFeed) : docs;

  const summaries = await Promise.all(
    filtered.map(async (thread) => {
      const latest = await listArticles({ limit: 1, sort: 'newest', threadSlug: thread.slug });
      return {
        thread,
        articlesCount: latest.totalDocs,
        lastPublishedAt: latest.docs[0]?.publishedAt ?? null,
      } satisfies BlogThreadSummary;
    }),
  );

  if (ids?.length) {
    const order = new Map(ids.map((id, index) => [String(id), index]));
    return [...summaries].sort(
      (a, b) => (order.get(String(a.thread.id)) ?? 0) - (order.get(String(b.thread.id)) ?? 0),
    );
  }

  // Свежие журналы вперёд, пустые — в конец: витрина должна открываться тем,
  // где работа идёт прямо сейчас.
  return [...summaries].sort((a, b) => {
    if (!a.lastPublishedAt) return 1;
    if (!b.lastPublishedAt) return -1;
    return b.lastPublishedAt.localeCompare(a.lastPublishedAt);
  });
}

/**
 * Видео, подготовленное к показу.
 *
 * @remarks
 * Секрет потока сюда не приезжает: поле закрыто на чтение в самой коллекции,
 * а зритель получает не его, а ключи криптопериодов - по одному и по праву.
 */
export async function getVideoStream(id: string | number): Promise<VideoStream | null> {
  const response = await fetch(`${CMS_URL}/api/media/${id}?depth=1`, { cache: 'no-store' });
  if (!response.ok) return null;

  const doc = (await response.json()) as {
    id: string | number;
    access?: string;
    caption?: string | null;
    description?: string | null;
    alt?: string | null;
    preview?: { id?: string | number; url?: string; alt?: string } | null;
    hls?: {
      status?: string;
      playlistUrl?: string | null;
      qualities?: ReadonlyArray<{ height?: number | null }> | null;
      durationSeconds?: number | null;
      deletedAt?: string | null;
    } | null;
  };

  const hls = doc.hls;
  // Помеченный к удалению с сайта пропадает сразу, хотя файлы ещё лежат.
  if (hls?.deletedAt) return null;
  if (!hls?.playlistUrl && hls?.status !== 'failed') {
    // Нарезки ещё нет — но и статус нужен, чтобы отличить «готовится» от
    // «сломалось»: тексты у них разные.
    if (!hls?.status) return null;
  }

  return {
    id: doc.id,
    // Название и описание - свойства самой записи. Прежнее описание лежало
    // в alt: он играл эту роль, пока у записи не появилось своё поле.
    title: doc.caption?.trim() || 'Видео',
    description: doc.description?.trim() || doc.alt?.trim() || null,
    playlistUrl: hls?.playlistUrl ?? '',
    status: (hls?.status as VideoStream['status']) ?? 'pending',
    access: doc.access === 'private' ? 'private' : 'public',
    qualities: (hls?.qualities ?? []).flatMap((q) => (q?.height ? [q.height] : [])),
    durationSeconds: hls?.durationSeconds ?? null,
    poster: doc.preview?.url
      ? { id: doc.preview.id ?? doc.id, url: doc.preview.url, alt: doc.preview.alt ?? '' }
      : null,
  };
}

/**
 * Токен зрителя на сессию.
 *
 * @remarks
 * Выдаёт CMS: подписывается он секретом приложения, и знать этот секрет фронту
 * незачем. `null` — если CMS недоступна; тогда блок покажет заглушку вместо
 * плеера, а не сломанный проигрыватель.
 */
export const VIEWER_TOKEN_COOKIE = 'whg-viewer';

export async function issueVideoToken(): Promise<string | null> {
  // Токен, уже выданный этому браузеру, важнее нового: в нём лежат права,
  // полученные по коду. Выписав свежий, мы бы их стёрли — зритель вводил код,
  // страница обновлялась, и замок возвращался.
  const saved = (await cookies()).get(VIEWER_TOKEN_COOKIE)?.value;
  if (saved) return saved;

  const response = await fetch(`${CMS_URL}/api/video/token`, {
    method: 'POST',
    cache: 'no-store',
  });
  if (!response.ok) return null;
  const data = (await response.json()) as { token?: string };
  return data.token ?? null;
}

/**
 * Можно ли этому зрителю смотреть видео.
 *
 * @remarks
 * Спрашивается при рендере страницы, до отрисовки плеера: иначе закрытый видео
 * показывал бы обычный проигрыватель, а отказ всплывал только по нажатию
 * «play» — это читается как поломка сайта, а не как закрытый доступ.
 *
 * Куки зрителя пробрасываются: без них CMS увидит анонима и откажет вошедшему.
 */
export async function checkVideoAccess(
  id: string | number,
  cookie: string,
): Promise<{ allowed: boolean; reason: string | null; status: string }> {
  const response = await fetch(`${CMS_URL}/api/video/${id}/access`, {
    cache: 'no-store',
    headers: cookie ? { cookie } : {},
  });
  if (!response.ok) return { allowed: false, reason: 'unavailable', status: 'pending' };
  return (await response.json()) as { allowed: boolean; reason: string | null; status: string };
}

/**
 * Видео по адресу канала и короткому коду.
 *
 * @remarks
 * Через отдельный эндпоинт CMS, а не запросом к медиа с фильтром: чтение
 * участников закрыто для посторонних, поэтому в обычной выдаче автор приходит
 * номером и сверить адрес канала нечем.
 */
export async function getVideoByCode(
  channel: string,
  code: string,
): Promise<
  | (VideoStream & {
      title: string;
      description: string | null;
      channel: string;
      authorName: string | null;
      channelTitle: string | null;
      /**
       * Есть ли живой код или ссылка, которыми эту запись открывают.
       *
       * @remarks
       * Форма ввода кода показывается только при нём: без единого живого кода
       * она предлагает ввести то, чего не существует.
       */
      openableByCode: boolean;
      /** Плейлисты, в которые входит это видео. */
      sets: ReadonlyArray<VideoSetRef>;
    })
  | null
> {
  const response = await fetch(
    `${CMS_URL}/api/video/by-code/${encodeURIComponent(channel)}/${encodeURIComponent(code)}`,
    { cache: 'no-store' },
  );
  if (!response.ok) return null;

  const doc = (await response.json()) as {
    id: string | number;
    channel: string;
    authorName: string | null;
    channelTitle: string | null;
    title: string;
    description: string | null;
    access: 'public' | 'private';
    status: VideoStream['status'];
    playlistUrl: string;
    qualities: ReadonlyArray<number>;
    durationSeconds: number | null;
    /** Кадр записи: документ медиатеки, у старой CMS - голый адрес. */
    poster: BlogMediaRef | string | null;
    sets?: ReadonlyArray<VideoSetRef>;
    subtitles?: ReadonlyArray<VideoSubtitleTrack>;
    chapters?: ReadonlyArray<VideoChapter>;
    storyboard?: VideoStoryboard | null;
    openableByCode?: boolean;
  };

  return {
    id: doc.id,
    playlistUrl: doc.playlistUrl,
    // Старая CMS признака не отдаёт - тогда форму не показываем: лучше
    // не предложить код, чем предложить несуществующий.
    openableByCode: doc.openableByCode === true,
    status: doc.status,
    access: doc.access,
    qualities: doc.qualities,
    durationSeconds: doc.durationSeconds,
    poster:
      typeof doc.poster === 'string'
        ? { id: doc.id, url: doc.poster, alt: '' }
        : (doc.poster ?? null),
    subtitles: doc.subtitles ?? [],
    chapters: doc.chapters ?? [],
    storyboard: doc.storyboard ?? null,
    title: doc.title,
    description: doc.description,
    channel: doc.channel,
    authorName: doc.authorName,
    channelTitle: doc.channelTitle,
    sets: doc.sets ?? [],
  };
}

/**
 * Видео в списке канала.
 *
 * @remarks
 * Тот же вид, что и у записи подборки, плюс дата: витрину рисует та же
 * карточка, которая уже умеет замок и подпись о том, почему запись не играет.
 * Свой вид означал бы вторую карточку с тем же смыслом.
 */
export interface ChannelVideo extends VideoSetItem {
  readonly createdAt: string | null;
}

/**
 * Канал участника: кто он и что у него есть.
 *
 * @remarks
 * Закрытые видео сюда не приходят: канал открыт всем, включая поисковик,
 * и список закрытого стал бы описью платного для тех, кто его не покупал.
 */
export async function getChannel(channel: string): Promise<{
  channel: string;
  authorName: string | null;
  channelTitle: string | null;
  sets: ReadonlyArray<ChannelSet>;
  videos: ReadonlyArray<ChannelVideo>;
} | null> {
  const response = await fetch(`${CMS_URL}/api/video/channel/${encodeURIComponent(channel)}`, {
    cache: 'no-store',
  });
  if (!response.ok) return null;
  const doc = (await response.json()) as {
    channel: string;
    authorName: string | null;
    channelTitle: string | null;
    sets?: ReadonlyArray<ChannelSet>;
    videos: ReadonlyArray<ChannelVideo>;
  };
  return { ...doc, sets: doc.sets ?? [] };
}

/**
 * Кто смотрит: имя или почта вошедшего.
 *
 * @remarks
 * Нужно для подписи поверх закрытой записи. Незнакомец подписи по имени не
 * получает - её просто нет, - и там остаётся отпечаток сессии.
 *
 * Куки пробрасываются со страницы: без них CMS видит анонима.
 */
export async function getViewerName(cookie: string): Promise<string | null> {
  if (!cookie) return null;
  const response = await fetch(`${CMS_URL}/api/users/me`, {
    cache: 'no-store',
    headers: { cookie },
  }).catch(() => null);
  if (!response?.ok) return null;

  const doc = (await response.json().catch(() => null)) as {
    user?: { name?: string | null; email?: string | null } | null;
  } | null;
  const user = doc?.user;
  if (!user) return null;
  return user.email?.trim() || user.name?.trim() || null;
}

/**
 * Что на сайте включено.
 *
 * @remarks
 * Спрашивается при отрисовке страницы: значения меняются в админке и должны
 * доходить до сайта без выкладки.
 *
 * Сбой не должен ломать страницу: не ответили - считаем всё выключенным.
 * Показать привычное вместо нового безопаснее, чем белый экран.
 */
export async function getToggles(): Promise<Record<string, boolean>> {
  const response = await fetch(`${CMS_URL}/api/toggles`, { cache: 'no-store' }).catch(() => null);
  if (!response?.ok) return {};
  const doc = (await response.json().catch(() => null)) as {
    toggles?: Record<string, boolean>;
  } | null;
  return doc?.toggles ?? {};
}

/** Плейлист в списке канала. */
export interface ChannelSet {
  readonly id: string | number;
  readonly code: string;
  readonly title: string;
  readonly description: string | null;
  /**
   * Обложка подборки документом медиатеки.
   *
   * @remarks
   * Показ берёт по нему ступень под размер места: обложка стоит и полосой
   * в блоке, и фоном заголовка страницы, и это разные размеры. Из адреса
   * такого не узнать, а в заголовок уезжал кадр целиком.
   */
  readonly cover: MediaRef | null;
  /**
   * Кадры видео плейлиста.
   *
   * @remarks
   * Из них собирается лицо, когда своей обложки нет: пустое место там, где у
   * соседей картинка, читается как поломка.
   */
  readonly covers?: ReadonlyArray<string>;
  /** Сколько записей внутри. */
  readonly count: number;
}

/** Плейлист целиком: чем он является и что в нём. */
export interface PlaylistView {
  /** Номер подборки: по нему список узнаёт, его ли открыли кодом. */
  readonly id: string | number;
  readonly code: string | null;
  readonly channel: string | null;
  readonly authorName: string | null;
  /** Публичное название канала: пусто - берём личное имя автора. */
  readonly channelTitle: string | null;
  readonly title: string;
  readonly description: string | null;
  /**
   * Обложка подборки документом медиатеки.
   *
   * @remarks
   * Показ берёт по нему ступень под размер места: обложка стоит и полосой
   * в блоке, и фоном заголовка страницы, и это разные размеры. Из адреса
   * такого не узнать, а в заголовок уезжал кадр целиком.
   */
  readonly cover: MediaRef | null;
  /**
   * Тёмная ли обложка.
   *
   * @remarks
   * По ней выбирается цвет текста поверх: на светлой он тёмный, на тёмной
   * белый. Считает CMS при загрузке файла - в браузере холст с чужого домена
   * не прочитать.
   */
  readonly coverIsDark?: boolean | null;
  /**
   * Есть ли живой код или ссылка, которыми открывают закрытое в этой подборке.
   *
   * @remarks
   * Форма ввода кода встаёт на место плеера только при нём: без единого живого
   * кода она предлагает ввести то, чего не существует.
   */
  readonly openableByCode?: boolean;
  readonly items: ReadonlyArray<VideoSetItem>;
}

/**
 * Плейлист по адресу канала и короткому коду.
 *
 * @remarks
 * Закрытые видео приходят вместе с открытыми, но с признаком замка: плейлист и
 * есть витрина, скрывать его состав незачем.
 *
 * Куки зрителя пробрасываются — иначе у вошедшего с правом на плейлист всё
 * выглядело бы закрытым.
 */
/**
 * Плейлист по его номеру — для блока на произвольной странице.
 *
 * @remarks
 * Блоку известен только выбранный плейлист, короткого адреса и канала у него нет.
 * Куки зрителя пробрасываются, иначе замки посчитаются для анонима.
 */
export async function getPlaylistById(
  id: string | number,
  cookie: string,
): Promise<PlaylistView | null> {
  const response = await fetch(
    `${CMS_URL}/api/video/playlist-by-id/${encodeURIComponent(String(id))}`,
    { cache: 'no-store', headers: cookie ? { cookie } : {} },
  );
  if (!response.ok) return null;
  return (await response.json()) as PlaylistView;
}

export async function getPlaylistByCode(
  channel: string,
  code: string,
  cookie: string,
): Promise<PlaylistView | null> {
  const response = await fetch(
    `${CMS_URL}/api/video/playlist/${encodeURIComponent(channel)}/${encodeURIComponent(code)}`,
    { cache: 'no-store', headers: cookie ? { cookie } : {} },
  );
  if (!response.ok) return null;
  return (await response.json()) as PlaylistView;
}

/**
 * Позиции магазина для витрины: все по порядку или выбранные в блоке.
 *
 * @remarks
 * `no-store`: остаток штучной позиции меняется заказом, и витрина должна
 * показать «нет в наличии» сразу, а не после сборки.
 */
export async function listOffers(
  pick:
    | { readonly ids: readonly number[] }
    | { readonly section: string }
    | { readonly limit: number },
): Promise<OfferView[]> {
  const query =
    'ids' in pick
      ? `ids=${pick.ids.join(',')}`
      : 'section' in pick
        ? `section=${encodeURIComponent(pick.section)}`
        : `limit=${encodeURIComponent(pick.limit)}`;
  const response = await fetch(`${CMS_URL}/api/shop/offers?${query}`, { cache: 'no-store' });
  if (!response.ok) return [];
  return ((await response.json()) as { docs: OfferView[] }).docs;
}

/** Позиция для своей страницы `/shop/item/<слаг>`; нет такой - null. */
export async function getOffer(slug: string): Promise<OfferDetailView | null> {
  if (!isSlug(slug)) return null;
  const response = await fetch(`${CMS_URL}/api/shop/offers/item/${slug}`, {
    cache: 'no-store',
  }).catch(() => null);
  return response?.ok ? ((await response.json()) as OfferDetailView) : null;
}

/** Раздел каталога `/shop/<слаг>`; нет такого - null. */
/** Разделы каталога со счётом позиций - страница `/shop`; пустые не приходят. */
export async function listCatalogSections(): Promise<CatalogSectionSummary[]> {
  const response = await fetch(`${CMS_URL}/api/shop/sections`, { cache: 'no-store' }).catch(
    () => null,
  );
  return response?.ok ? ((await response.json()) as { docs: CatalogSectionSummary[] }).docs : [];
}

export async function getCatalogSection(slug: string): Promise<CatalogSectionView | null> {
  if (!isSlug(slug)) return null;
  const response = await fetch(`${CMS_URL}/api/shop/sections/${slug}`, {
    cache: 'no-store',
  }).catch(() => null);
  return response?.ok ? ((await response.json()) as CatalogSectionView) : null;
}

/**
 * Страница выдачи каталога: раздел или весь магазин, запрос, фильтр, сортировка.
 *
 * @remarks
 * Параметры адреса уходят в CMS как есть - разбирает и проверяет их ручка
 * (docs/whg/44-catalog-search.md, «Выдача страницами»). Чужой раздел - null.
 */
export async function getCatalog(
  section: string | null,
  params: Readonly<Record<string, string | string[] | undefined>>,
): Promise<CatalogResultView | null> {
  if (section !== null && !isSlug(section)) return null;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === 'section' || value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) query.append(key, v);
  }
  if (section) query.set('section', section);
  const response = await fetch(`${CMS_URL}/api/shop/catalog?${query.toString()}`, {
    cache: 'no-store',
  }).catch(() => null);
  return response?.ok ? ((await response.json()) as CatalogResultView) : null;
}

/**
 * Заказ по секрету ссылки - то, что покупатель вправе видеть (И-8).
 *
 * @remarks
 * Цепочка адресов посетителя уходит в CMS как пришла: CMS считает лимит по
 * последнему адресу. Без неё все страницы заказов всех покупателей шли бы с
 * адреса сервера сайта одним счётом, и чужой перебор ссылок запирал бы всех.
 */
export async function getOrderView(token: string): Promise<BuyerOrderView | null> {
  if (!/^[A-Za-z0-9_-]{22}$/.test(token)) return null;
  const chain = (await headers()).get('x-forwarded-for');
  const response = await fetch(`${CMS_URL}/api/shop/orders/view`, {
    headers: { 'x-order-secret': token, ...(chain ? { 'x-forwarded-for': chain } : {}) },
    cache: 'no-store',
  }).catch(() => null);
  if (!response?.ok) return null;
  return (await response.json()) as BuyerOrderView;
}
