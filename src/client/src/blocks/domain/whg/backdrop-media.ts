import type { MediaDoc, MediaRef, PageBackgroundSettings } from 'contracts';

import {
  mediaFallbackUrl,
  mediaRenditions,
  resolveMediaUrl,
  withFileOnTop,
  type MediaRendition,
} from '@/lib/media';

/** Канонический перечень 8 стилей витрины WHG (см. `docs/ux/backgrounds.md`). */
export const WHG_STYLE_ORDER: readonly string[] = [
  'tiltshift',
  'sketch',
  'cubes',
  'points',
  'edges',
  'concrete',
  'films',
  'glass',
];

/** Сериализованная пара кадров фона для клиентской анимации витрины WHG. */
export interface SerializedBackdropFrame {
  readonly styleKey: string;
  readonly light: readonly MediaRendition[];
  readonly dark: readonly MediaRendition[];
  readonly fallbackLight: string | null;
  readonly fallbackDark: string | null;
}

export type BackdropMediaDoc = MediaDoc & { readonly filename?: string | null };

function renditionsOf(ref: MediaRef | null | undefined): {
  readonly list: readonly MediaRendition[];
  readonly fallback: string | null;
} {
  if (!ref || typeof ref !== 'object') return { list: [], fallback: null };
  const file = resolveMediaUrl(ref);
  const raw = mediaRenditions(ref);
  const list = withFileOnTop(raw, file, ref.width);
  const fallback = mediaFallbackUrl(ref, list);
  return { list, fallback };
}

export function serializeBackdropPair(
  styleKey: string,
  image: MediaRef | null | undefined,
  imageDark: MediaRef | null | undefined,
): SerializedBackdropFrame {
  const light = renditionsOf(image);
  const dark = renditionsOf(imageDark);
  return {
    styleKey,
    light: light.list,
    dark: dark.list,
    fallbackLight: light.fallback,
    fallbackDark: dark.fallback,
  };
}

/** Определяет ключ стиля и тему по имени файла медиатеки (`concrete-dark.webp`, `tiltshift.png`). */
export function parseBackdropFilename(
  filename: string | null | undefined,
): { readonly styleKey: string; readonly theme: 'light' | 'dark' } | null {
  if (!filename) return null;
  const stem = filename
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/, '')
    .replace(/^(?:whg-)?(?:bg-|jump-)?/, '');

  const isDark = /(?:^|[-_])dark(?:[-_]\d+)?$/.test(stem);
  const theme: 'light' | 'dark' = isDark ? 'dark' : 'light';

  for (const key of WHG_STYLE_ORDER) {
    if (
      stem === key ||
      stem.startsWith(`${key}-`) ||
      stem.startsWith(`${key}_`) ||
      stem.includes(`-${key}-`)
    ) {
      return { styleKey: key, theme };
    }
  }
  // Поддержка старых имён `letters3-light` / `letters3-dark` как стеклянных букв.
  if (stem.startsWith('letters3')) return { styleKey: 'glass', theme };
  return null;
}

function mediaFileName(doc: BackdropMediaDoc | null | undefined): string | null {
  if (!doc) return null;
  if (doc.filename) return doc.filename;
  if (!doc.url) return null;
  const clean = doc.url.split('?')[0] ?? '';
  return clean.split('/').pop() ?? null;
}

/**
 * Собирает упорядоченную серию пар фонов из документов папки `backgrounds` / `media/backgrounds`,
 * исключая стиль, который уже выбран основным фоном сайта.
 */
export function groupBackdropMedia(
  docs: readonly BackdropMediaDoc[],
  finalBg: PageBackgroundSettings | null | undefined,
): SerializedBackdropFrame[] {
  const byStyle = new Map<string, { light?: MediaDoc; dark?: MediaDoc }>();

  for (const doc of docs) {
    const parsed = parseBackdropFilename(mediaFileName(doc));
    if (!parsed) continue;
    const entry = byStyle.get(parsed.styleKey) ?? {};
    if (parsed.theme === 'dark') {
      if (!entry.dark) entry.dark = doc;
    } else if (!entry.light) {
      entry.light = doc;
    }
    byStyle.set(parsed.styleKey, entry);
  }

  const finalLightDoc =
    finalBg?.image && typeof finalBg.image === 'object'
      ? (finalBg.image as BackdropMediaDoc)
      : null;
  const finalDarkDoc =
    finalBg?.imageDark && typeof finalBg.imageDark === 'object'
      ? (finalBg.imageDark as BackdropMediaDoc)
      : null;
  const finalStyleKey =
    parseBackdropFilename(mediaFileName(finalLightDoc))?.styleKey ??
    parseBackdropFilename(mediaFileName(finalDarkDoc))?.styleKey ??
    null;

  const ordered: SerializedBackdropFrame[] = [];
  for (const key of WHG_STYLE_ORDER) {
    if (key === finalStyleKey) continue;
    const pair = byStyle.get(key);
    if (!pair || (!pair.light && !pair.dark)) continue;
    ordered.push(serializeBackdropPair(key, pair.light, pair.dark));
  }
  return ordered;
}

/** Выбирает оптимальную ступень WebP под ширину экрана. */
export function pickRenditionUrl(
  renditions: readonly MediaRendition[],
  fallback: string | null,
  targetWidth: number,
): string | null {
  if (renditions.length === 0) return fallback;
  const safeTarget = Number.isFinite(targetWidth) && targetWidth > 0 ? targetWidth : 1440;
  const match = renditions.find((r) => r.width >= safeTarget);
  return (match ?? renditions.at(-1))?.url ?? fallback;
}

/**
 * Возвращает URL конкретного стиля под нужную тему.
 * Если в тёмной теме у стиля нет тёмной пары, возвращает светлый URL с `dimForDark: true`,
 * чтобы кадр остался на экране под затемняющей вуалью.
 */
export function resolveStyleForTheme(
  allFrames: readonly SerializedBackdropFrame[],
  styleKey: string,
  isDark: boolean,
  targetWidth: number,
): { readonly url: string; readonly dimForDark: boolean } | null {
  const frame = allFrames.find((f) => f.styleKey === styleKey);
  if (!frame) return null;
  if (isDark) {
    const darkUrl = pickRenditionUrl(frame.dark, frame.fallbackDark, targetWidth);
    if (darkUrl) return { url: darkUrl, dimForDark: false };
    const lightUrl = pickRenditionUrl(frame.light, frame.fallbackLight, targetWidth);
    return lightUrl ? { url: lightUrl, dimForDark: true } : null;
  }
  const lightUrl = pickRenditionUrl(frame.light, frame.fallbackLight, targetWidth);
  return lightUrl ? { url: lightUrl, dimForDark: false } : null;
}

/** Возвращает URL конкретного стиля под нужную тему (или `null`, если у стиля нет своей пары в этой теме). */
export function resolveStyleUrlForTheme(
  allFrames: readonly SerializedBackdropFrame[],
  styleKey: string,
  isDark: boolean,
  targetWidth: number,
): string | null {
  const resolved = resolveStyleForTheme(allFrames, styleKey, isDark, targetWidth);
  if (!resolved || resolved.dimForDark) return null;
  return resolved.url;
}
