import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { listArticles, listThreadSummaries } from './api-client.engine';

const EMPTY_ARTICLES = {
  docs: [],
  totalDocs: 0,
  totalPages: 0,
  page: 1,
  hasNextPage: false,
  hasPrevPage: false,
};

function jsonResponse(body: unknown, ok = true): Response {
  return {
    ok,
    status: ok ? 200 : 500,
    json: async () => body,
  } as unknown as Response;
}

describe('listArticles — excludeHiddenThreads', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('не запрашивает /api/threads и оставляет простой where, когда флаг не задан', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(EMPTY_ARTICLES));

    await listArticles({ authorSlug: 'sawking-tech', limit: 12 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(url.pathname).toBe('/api/articles');
    expect(url.searchParams.get('where[status][equals]')).toBe('published');
    expect(url.searchParams.get('where[author.slug][equals]')).toBe('sawking-tech');
    expect(url.searchParams.get('where[and][0][status][equals]')).toBeNull();
  });

  it('когда скрытых тредов нет, не усложняет запрос к /api/articles', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ docs: [] }))
      .mockResolvedValueOnce(jsonResponse(EMPTY_ARTICLES));

    await listArticles({ excludeHiddenThreads: true, limit: 10 });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const threadsUrl = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(threadsUrl.pathname).toBe('/api/threads');
    expect(threadsUrl.searchParams.get('where[hideFromBlogFeed][equals]')).toBe('true');

    const articlesUrl = new URL(String(fetchMock.mock.calls[1]?.[0]));
    expect(articlesUrl.searchParams.get('where[status][equals]')).toBe('published');
    expect(articlesUrl.searchParams.get('where[and][0][status][equals]')).toBeNull();
  });

  it.each([
    { label: 'один скрытый тред', ids: [7], expected: '7' },
    { label: 'несколько скрытых тредов', ids: [2, 9, '15'], expected: '2,9,15' },
  ])(
    'строит where[and] с (thread exists=false OR thread not_in) для кейса: $label',
    async ({ ids, expected }) => {
      fetchMock
        .mockResolvedValueOnce(jsonResponse({ docs: ids.map((id) => ({ id })) }))
        .mockResolvedValueOnce(jsonResponse(EMPTY_ARTICLES));

      await listArticles({ excludeHiddenThreads: true, tagSlug: 'news', page: 2 });

      expect(fetchMock).toHaveBeenCalledTimes(2);
      const articlesUrl = new URL(String(fetchMock.mock.calls[1]?.[0]));
      expect(articlesUrl.pathname).toBe('/api/articles');
      expect(articlesUrl.searchParams.get('where[and][0][status][equals]')).toBe('published');
      expect(articlesUrl.searchParams.get('where[and][1][tags.slug][equals]')).toBe('news');
      expect(articlesUrl.searchParams.get('where[and][2][or][0][thread][exists]')).toBe('false');
      expect(articlesUrl.searchParams.get('where[and][2][or][1][thread][not_in]')).toBe(expected);
      expect(articlesUrl.searchParams.get('page')).toBe('2');
    },
  );

  it('при ошибке /api/threads не роняет /blog и деградирует до обычного запроса статей', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ error: 'boom' }, false))
      .mockResolvedValueOnce(jsonResponse(EMPTY_ARTICLES));

    const res = await listArticles({ excludeHiddenThreads: true });

    expect(res.docs).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const articlesUrl = new URL(String(fetchMock.mock.calls[1]?.[0]));
    expect(articlesUrl.searchParams.get('where[status][equals]')).toBe('published');
  });
});

describe('listThreadSummaries — authorSlug и excludeHidden', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('передаёт SQLite-safe where[or] для excludeHidden и depth=2', async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({
          docs: [
            {
              id: 1,
              slug: 'pub',
              title: 'Публичный',
              status: 'published',
              hideFromBlogFeed: false,
            },
            { id: 2, slug: 'hid', title: 'Скрытый', status: 'published', hideFromBlogFeed: true },
          ],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          ...EMPTY_ARTICLES,
          totalDocs: 3,
          docs: [{ publishedAt: '2026-12-25T10:00:00Z' }],
        }),
      );

    const res = await listThreadSummaries({ excludeHidden: true, limit: 12 });

    const threadsUrl = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(threadsUrl.pathname).toBe('/api/threads');
    expect(threadsUrl.searchParams.get('depth')).toBe('2');
    expect(threadsUrl.searchParams.get('where[or][0][hideFromBlogFeed][equals]')).toBe('false');
    expect(threadsUrl.searchParams.get('where[or][1][hideFromBlogFeed][exists]')).toBe('false');
    expect(res).toHaveLength(1);
    expect(res[0]?.thread.slug).toBe('pub');
    expect(res[0]?.articlesCount).toBe(3);
  });

  it('фильтрует по authorSlug и не прячет скрытые треды автора', async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({
          docs: [
            {
              id: 1,
              slug: 'modules',
              title: 'Модули',
              status: 'published',
              hideFromBlogFeed: true,
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          ...EMPTY_ARTICLES,
          totalDocs: 5,
          docs: [{ publishedAt: '2026-12-26T00:00:00Z' }],
        }),
      );

    const res = await listThreadSummaries({ authorSlug: 'sawking-tech', limit: 12 });

    const threadsUrl = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(threadsUrl.searchParams.get('where[author.slug][equals]')).toBe('sawking-tech');
    expect(threadsUrl.searchParams.get('where[or][0][hideFromBlogFeed][equals]')).toBeNull();
    expect(res).toHaveLength(1);
    expect(res[0]?.thread.slug).toBe('modules');
  });
});
