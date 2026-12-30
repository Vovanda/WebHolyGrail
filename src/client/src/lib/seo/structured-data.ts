import type { BlogArticle, FaqGroupDoc, MediaDoc, SiteSettings } from 'contracts';

import { lexicalToPlainText } from '@/lib/lexical-text';
import { resolveMediaUrl } from '@/lib/media';
import { canonical, isUsableSiteUrl, resolveRuntimeSiteUrl } from '@/lib/seo';

export interface ShareImageMeta {
  readonly url: string;
  readonly alt: string;
  readonly width?: number;
  readonly height?: number;
}

/**
 * Собрать объект `openGraph.images[i]` с размерами, когда они известны.
 *
 * @remarks
 * Без `width`/`height` мессенджеры и парсеры соцсетей качают картинку
 * синхронно перед показом превью или отбрасывают карточку при первом репосте.
 */
export function shareImageMeta(
  media: MediaDoc | null | undefined,
  alt: string,
): ShareImageMeta | null {
  const url = resolveMediaUrl(media);
  if (!url) return null;
  const width = typeof media?.width === 'number' && media.width > 0 ? media.width : undefined;
  const height = typeof media?.height === 'number' && media.height > 0 ? media.height : undefined;
  return {
    url,
    alt,
    ...(width ? { width } : {}),
    ...(height ? { height } : {}),
  };
}

/**
 * Главная разметка сайта: `Organization` + `WebSite` в одном `@graph`.
 *
 * @remarks
 * Ставится только на главной странице: на внутренних дублирует сущность.
 * Адрес и контакты подтягиваются из `SiteSettings`, без хардкода (R0).
 */
export function siteHomeGraphJsonLd(
  settings: SiteSettings,
  siteUrl?: string,
): Record<string, unknown> {
  const resolved = siteUrl !== undefined ? siteUrl : resolveRuntimeSiteUrl('');
  const normalizedUrl = isUsableSiteUrl(resolved) ? resolved.trim().replace(/\/+$/, '') : undefined;
  const logo = resolveMediaUrl(settings.logo);
  const sameAs = (settings.social ?? []).map((s) => s.url).filter(Boolean);
  const { phone, email, address } = settings.contacts ?? {};

  const organization: Record<string, unknown> = {
    '@type': 'Organization',
    name: settings.siteName,
    ...(normalizedUrl ? { '@id': `${normalizedUrl}#organization`, url: normalizedUrl } : {}),
    ...(logo ? { logo } : {}),
    ...(sameAs.length > 0 ? { sameAs } : {}),
    ...(address
      ? {
          address: {
            '@type': 'PostalAddress',
            streetAddress: address,
          },
        }
      : {}),
    ...(phone || email
      ? {
          contactPoint: {
            '@type': 'ContactPoint',
            contactType: 'customer support',
            ...(phone ? { telephone: phone } : {}),
            ...(email ? { email } : {}),
          },
        }
      : {}),
  };

  const website: Record<string, unknown> = {
    '@type': 'WebSite',
    name: settings.siteName,
    inLanguage: 'ru-RU',
    ...(normalizedUrl
      ? {
          '@id': `${normalizedUrl}#website`,
          url: normalizedUrl,
          publisher: { '@id': `${normalizedUrl}#organization` },
        }
      : {}),
  };

  return {
    '@context': 'https://schema.org',
    '@graph': [organization, website],
  };
}

/**
 * Разметка статьи блога `BlogPosting` для поисковиков и ИИ-выдачи.
 */
export function articleJsonLd(opts: {
  readonly article: BlogArticle;
  readonly settings: SiteSettings;
  readonly imageUrl?: string | null;
  readonly path: string;
}): Record<string, unknown> {
  const { article, settings, imageUrl, path } = opts;
  const pageUrl = canonical(path);
  const description =
    article.seo?.description?.trim() || article.lead?.trim() || article.subtitle?.trim();
  const logo = resolveMediaUrl(settings.logo);
  const tags = (article.tags ?? []).map((t) => t.label).filter(Boolean);

  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: article.seo?.title?.trim() || article.title,
    inLanguage: 'ru-RU',
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': pageUrl,
    },
    url: pageUrl,
    ...(description ? { description } : {}),
    ...(imageUrl ? { image: [imageUrl] } : {}),
    ...(article.publishedAt ? { datePublished: article.publishedAt } : {}),
    ...(article.updatedAt ? { dateModified: article.updatedAt } : {}),
    ...(article.author?.name
      ? {
          author: {
            '@type': 'Person',
            name: article.author.name,
            ...(article.author.slug
              ? { url: canonical(`/blog/author/${article.author.slug}`) }
              : {}),
          },
        }
      : {}),
    publisher: {
      '@type': 'Organization',
      name: settings.siteName,
      ...(logo ? { logo: { '@type': 'ImageObject', url: logo } } : {}),
    },
    ...(tags.length > 0 ? { keywords: tags.join(', ') } : {}),
  };
}

/**
 * Разметка `FAQPage` из групп блока `FaqAccordion`.
 *
 * @remarks
 * Возвращает `null`, если среди групп нет ни одной непустой пары вопрос-ответ:
 * пустой `mainEntity: []` валидаторы Google и Яндекса считают ошибкой.
 */
export function faqPageJsonLd(groups: readonly FaqGroupDoc[]): Record<string, unknown> | null {
  const entities: Record<string, unknown>[] = [];
  for (const group of groups) {
    for (const item of group.items ?? []) {
      const question = item.question?.trim();
      const answer = lexicalToPlainText(item.answer).replace(/\s+/g, ' ').trim();
      if (!question || !answer) continue;
      entities.push({
        '@type': 'Question',
        name: question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: answer,
        },
      });
    }
  }
  if (entities.length === 0) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: entities,
  };
}
