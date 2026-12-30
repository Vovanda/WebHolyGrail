import { describe, expect, it } from 'vitest';
import type { BlogArticle, FaqGroupDoc, MediaDoc, SiteSettings } from 'contracts';

import {
  articleJsonLd,
  faqPageJsonLd,
  shareImageMeta,
  siteHomeGraphJsonLd,
} from './structured-data';

const baseSettings: SiteSettings = {
  siteName: 'SawKing Tech',
  mainNav: [],
  contacts: {
    phone: '+79609876320',
    email: 'vladimir@sawking.tech',
    address: 'Омск, Россия',
  },
  social: [{ platform: 'telegram', url: 'https://t.me/sawking_tech' }],
  logo: {
    id: 1,
    url: 'https://sawking.tech/media/logo.png',
    alt: 'Logo',
    mimeType: 'image/png',
    width: 400,
    height: 400,
  },
};

function lexicalText(text: string): unknown {
  return {
    root: {
      type: 'root',
      children: [{ type: 'paragraph', children: [{ type: 'text', text }] }],
    },
  };
}

describe('shareImageMeta', () => {
  it.each([
    {
      name: 'полные размеры и абсолютный url',
      media: {
        id: 1,
        url: 'https://sawking.tech/media/og.png',
        alt: 'OG',
        width: 1200,
        height: 630,
      } as MediaDoc,
      expected: {
        url: 'https://sawking.tech/media/og.png',
        alt: 'Заголовок',
        width: 1200,
        height: 630,
      },
    },
    {
      name: 'без размеров — поля width/height не добавляются',
      media: { id: 2, url: 'https://sawking.tech/media/og.png', alt: 'OG' } as MediaDoc,
      expected: { url: 'https://sawking.tech/media/og.png', alt: 'Заголовок' },
    },
    {
      name: 'пустая картинка возвращает null',
      media: null,
      expected: null,
    },
  ])('$name', ({ media, expected }) => {
    expect(shareImageMeta(media, 'Заголовок')).toEqual(expected);
  });
});

describe('siteHomeGraphJsonLd', () => {
  it('собирает @graph с Organization (адрес, контакты, sameAs) и WebSite', () => {
    const graph = siteHomeGraphJsonLd(baseSettings, 'https://sawking.tech/');
    expect(graph['@context']).toBe('https://schema.org');
    const nodes = graph['@graph'] as Record<string, unknown>[];
    expect(nodes).toHaveLength(2);

    const org = nodes[0]!;
    expect(org['@type']).toBe('Organization');
    expect(org['url']).toBe('https://sawking.tech');
    expect(org['address']).toEqual({
      '@type': 'PostalAddress',
      streetAddress: 'Омск, Россия',
    });
    expect(org['sameAs']).toEqual(['https://t.me/sawking_tech']);

    const site = nodes[1]!;
    expect(site['@type']).toBe('WebSite');
    expect(site['inLanguage']).toBe('ru-RU');
    expect(site['publisher']).toEqual({ '@id': 'https://sawking.tech#organization' });
  });

  it('не добавляет пустые address и contactPoint при их отсутствии', () => {
    const minimal: SiteSettings = { siteName: 'Demo', mainNav: [], contacts: {} };
    const nodes = siteHomeGraphJsonLd(minimal, 'https://demo.test')['@graph'] as Record<
      string,
      unknown
    >[];
    expect(nodes[0]).not.toHaveProperty('address');
    expect(nodes[0]).not.toHaveProperty('contactPoint');
    expect(nodes[0]).not.toHaveProperty('sameAs');
  });
});

describe('articleJsonLd', () => {
  it('формирует BlogPosting с автором, тегами, датами и издателем', () => {
    const article: BlogArticle = {
      id: 10,
      slug: 'why-static-fails',
      title: 'Почему визитка на статике устаревает',
      lead: 'Короткий разбор экономики правок.',
      body: lexicalText('Текст статьи'),
      status: 'published',
      publishedAt: '2026-12-30T00:00:00.000Z',
      createdAt: '2026-12-29T00:00:00.000Z',
      updatedAt: '2026-12-30T01:00:00.000Z',
      author: { id: 1, slug: 'sawking', name: 'Владимир Савкин' },
      tags: [
        { id: 1, slug: 'seo', label: 'SEO' },
        { id: 2, slug: 'arch', label: 'Архитектура' },
      ],
    };

    const data = articleJsonLd({
      article,
      settings: baseSettings,
      imageUrl: 'https://sawking.tech/media/cover.webp',
      path: '/blog/why-static-fails',
    });

    expect(data['@type']).toBe('BlogPosting');
    expect(data['headline']).toBe('Почему визитка на статике устаревает');
    expect(data['description']).toBe('Короткий разбор экономики правок.');
    expect(data['image']).toEqual(['https://sawking.tech/media/cover.webp']);
    expect(data['keywords']).toBe('SEO, Архитектура');
    expect(data['author']).toEqual({
      '@type': 'Person',
      name: 'Владимир Савкин',
      url: 'https://example.com/blog/author/sawking',
    });
    expect(data['publisher']).toEqual({
      '@type': 'Organization',
      name: 'SawKing Tech',
      logo: { '@type': 'ImageObject', url: 'https://sawking.tech/media/logo.png' },
    });
  });
});

describe('faqPageJsonLd', () => {
  it('возвращает null, если нет валидных пар вопрос-ответ', () => {
    const empty: FaqGroupDoc[] = [
      { id: 1, title: 'Пустая', order: 1, items: [{ question: 'Без ответа', answer: null }] },
    ];
    expect(faqPageJsonLd(empty)).toBeNull();
    expect(faqPageJsonLd([])).toBeNull();
  });

  it('собирает FAQPage из нескольких групп и пропускает пустые записи', () => {
    const groups: FaqGroupDoc[] = [
      {
        id: 1,
        title: 'Цены',
        order: 1,
        items: [
          { question: 'Сколько стоит запуск?', answer: lexicalText('От 30 000 ₽ в январе.') },
          { question: '   ', answer: lexicalText('Не должно попасть') },
        ],
      },
      {
        id: 2,
        title: 'Сроки',
        order: 2,
        items: [{ question: 'Какой срок?', answer: lexicalText('2 недели с момента материалов.') }],
      },
    ];
    const data = faqPageJsonLd(groups);
    expect(data).toEqual({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'Сколько стоит запуск?',
          acceptedAnswer: { '@type': 'Answer', text: 'От 30 000 ₽ в январе.' },
        },
        {
          '@type': 'Question',
          name: 'Какой срок?',
          acceptedAnswer: { '@type': 'Answer', text: '2 недели с момента материалов.' },
        },
      ],
    });
  });
});
