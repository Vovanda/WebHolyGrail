/**
 * Чистые хелперы для умных подписей строк массивов, превью блоков
 * и компактного превью свёрнутых массивов в админке Payload.
 *
 * @remarks
 * Вынесены в отдельный файл без импорта `@payloadcms/ui`, чтобы Vitest мог
 * импортировать и проверять их напрямую (как `menu-item-row-label.ts`).
 */

const PRIMARY_KEYS = [
  'title',
  'heading',
  'label',
  'name',
  'question',
  'quote',
  'author',
  'text',
  'sub',
  'query',
  'code',
  'slug',
  'href',
  'url',
] as const;

const SECONDARY_KEYS = ['subtitle', 'sub', 'unit', 'href'] as const;

const COUNT_ARRAY_KEYS = [
  'items',
  'steps',
  'rightSteps',
  'rows',
  'badges',
  'children',
  'files',
  'images',
  'characteristics',
  'lines',
] as const;

const MAX_ROW_LABEL_LEN = 64;
const MAX_CHIP_LEN = 24;
const MAX_PREVIEW_CHIPS = 3;

function cleanString(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim();
}

function truncateText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

function pickPrimaryField(
  data: Record<string, unknown>,
): { readonly key: string; readonly value: string } | null {
  for (const key of PRIMARY_KEYS) {
    const val = cleanString(data[key]);
    if (val) return { key, value: val };
  }
  return null;
}

function countNestedArrayItems(data: Record<string, unknown>): number {
  let maxLen = 0;
  for (const key of COUNT_ARRAY_KEYS) {
    const raw = data[key];
    if (Array.isArray(raw) && raw.length > maxLen) {
      maxLen = raw.length;
    }
  }
  return maxLen;
}

function extractIconPrefix(data: Record<string, unknown>, primary: string): string {
  const icon = cleanString(data['icon']);
  if (!icon || icon.length > 4) return '';
  if (primary.startsWith(icon)) return '';
  // Игнорируем чисто латинские имена lucide-иконок вроде "zap" или "box".
  if (/^[a-z0-9_-]+$/i.test(icon)) return '';
  return icon;
}

/** Склонение русских существительных: (count, ['пункт', 'пункта', 'пунктов']). */
export function formatPluralRu(count: number, forms: readonly [string, string, string]): string {
  const abs = Math.abs(Math.trunc(count));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) return `${count} ${forms[2]}`;
  if (mod10 === 1) return `${count} ${forms[0]}`;
  if (mod10 >= 2 && mod10 <= 4) return `${count} ${forms[1]}`;
  return `${count} ${forms[2]}`;
}

/**
 * Форматирует заголовок строки массива из данных элемента.
 * Возвращает осмысленный текст (`🎯 Быстрый старт · /start (3)`) или фолбэк.
 */
export function formatSmartRowLabel(
  data: Record<string, unknown> | null | undefined,
  rowNumber?: number,
  fallbackPrefix?: string,
): string {
  const fallback = `${fallbackPrefix ?? 'Элемент'} ${String((rowNumber ?? 0) + 1).padStart(2, '0')}`;
  if (!data || typeof data !== 'object') return fallback;

  const picked = pickPrimaryField(data);
  const nestedCount = countNestedArrayItems(data);

  if (!picked) {
    return nestedCount > 0 ? `${fallback} (${nestedCount})` : fallback;
  }

  const icon = extractIconPrefix(data, picked.value);
  let head = icon ? `${icon} ${picked.value}` : picked.value;

  for (const secKey of SECONDARY_KEYS) {
    if (secKey === picked.key) continue;
    const sec = cleanString(data[secKey]);
    if (sec && sec !== picked.value && sec.length <= 36) {
      head = `${head} · ${sec}`;
      break;
    }
  }

  const suffix = nestedCount > 0 ? ` (${nestedCount})` : '';
  const maxHeadLen = Math.max(8, MAX_ROW_LABEL_LEN - suffix.length);
  return `${truncateText(head, maxHeadLen)}${suffix}`;
}

/**
 * Извлекает короткое превью для шапки блока страницы вместо штатного «Без названия».
 * Возвращает `null`, если у блока нет осмысленного текста (например пустой разделитель).
 */
export function extractSmartBlockPreview(
  data: Record<string, unknown> | null | undefined,
): string | null {
  if (!data || typeof data !== 'object') return null;

  const explicitName = cleanString(data['blockName']);
  if (explicitName) return truncateText(explicitName, MAX_ROW_LABEL_LEN);

  const nestedCount = countNestedArrayItems(data);
  const blockKeys = ['heading', 'title', 'label', 'quote', 'question', 'subtitle', 'text'] as const;

  let text = '';
  for (const key of blockKeys) {
    const val = cleanString(data[key]);
    if (val) {
      text = val;
      break;
    }
  }

  if (!text) {
    if (nestedCount > 0) return formatPluralRu(nestedCount, ['элемент', 'элемента', 'элементов']);
    return null;
  }

  const suffix = nestedCount > 0 ? ` · ${nestedCount}` : '';
  const maxTextLen = Math.max(8, MAX_ROW_LABEL_LEN - suffix.length);
  return `${truncateText(text, maxTextLen)}${suffix}`;
}

export type BlockTone = 'hero' | 'content' | 'media' | 'grid' | 'interactive' | 'utility';

const FALLBACK_TONES: readonly Exclude<BlockTone, 'utility'>[] = [
  'hero',
  'content',
  'media',
  'grid',
  'interactive',
];

/**
 * Определяет спокойную семантическую категорию блока для пастельной точки и
 * короткого градиента в начале строки. Неизвестные будущие доменные блоки
 * получают стабильный детерминированный тон по хешу имени.
 */
export function classifyBlockTone(blockType: string | null | undefined): BlockTone {
  const slug = cleanString(blockType).toLowerCase();
  if (!slug) return 'content';
  if (/(^|-)(divider|spacer|separator)(-|$)/.test(slug)) return 'utility';
  if (/(^|-)(hero|banner|cta|promo|cover)(-|$)/.test(slug)) return 'hero';
  if (
    /(^|-)(form|contact|contacts|map|terminal|code|custom-markup|embed|search|booking|calc|order)(-|$)/.test(
      slug,
    )
  ) {
    return 'interactive';
  }
  if (
    /(^|-)(grid|cards|list|stack|tech|project|sites|team|catalog|pricing|price|offer|offers|product|feature|features|service|services|tariff)(-|$)/.test(
      slug,
    )
  ) {
    return 'grid';
  }
  if (
    /(^|-)(gallery|video|media|showcase|carousel|slider|before-after|image|photo|album)(-|$)/.test(
      slug,
    )
  ) {
    return 'media';
  }
  if (
    /(^|-)(rich-text|text|quote|testimonial|review|comparison|faq|accordion|steps|timeline|story|stats|metric|metrics|about)(-|$)/.test(
      slug,
    )
  ) {
    return 'content';
  }

  let hash = 0;
  for (let i = 0; i < slug.length; i += 1) {
    hash = (hash * 31 + slug.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_TONES[hash % FALLBACK_TONES.length] ?? 'content';
}

export interface ArrayPreviewSummary {
  readonly count: number;
  readonly chips: readonly string[];
  readonly overflow: number;
}

/**
 * Собирает компактное превью свёрнутого массива: счётчик, до 3 чипов реальных
 * значений (без искусственных фолбэков) и хвост `+N`.
 */
export function summarizeArrayPreview(
  rows: ReadonlyArray<Record<string, unknown> | null | undefined>,
): ArrayPreviewSummary {
  const count = rows.length;
  if (count === 0) return { count: 0, chips: [], overflow: 0 };

  const chips: string[] = [];
  for (const row of rows) {
    if (chips.length >= MAX_PREVIEW_CHIPS) break;
    if (!row || typeof row !== 'object') continue;
    const picked = pickPrimaryField(row);
    if (!picked) continue;
    const icon = extractIconPrefix(row, picked.value);
    const label = icon ? `${icon} ${picked.value}` : picked.value;
    chips.push(truncateText(label, MAX_CHIP_LEN));
  }

  return {
    count,
    chips,
    overflow: Math.max(0, count - chips.length),
  };
}

export interface BlockTitleFieldInfo {
  readonly name: 'heading' | 'title';
  readonly label?: string | undefined;
}

interface RawFieldLike {
  readonly type?: string;
  readonly name?: string;
  readonly label?: unknown;
  readonly admin?: {
    readonly readOnly?: boolean;
    readonly hidden?: boolean;
  };
  readonly fields?: readonly RawFieldLike[];
  readonly tabs?: readonly { readonly name?: string; readonly fields?: readonly RawFieldLike[] }[];
}

/**
 * Находит верхнеуровневое редактируемое текстовое поле заголовка секции
 * (`heading` приоритетнее `title`) для инлайн-редактирования в шапке блока.
 *
 * @remarks
 * Заглядывает только в layout-обёртки без собственного пути (`row`, `collapsible`,
 * безымянные `tabs`), не опускаясь в `array`, `blocks` и именованные `group`,
 * чтобы не перехватить вложенные заголовки карточек.
 */
export function findBlockTitleField(
  fields: readonly RawFieldLike[] | null | undefined,
): BlockTitleFieldInfo | null {
  if (!Array.isArray(fields) || fields.length === 0) return null;

  let titleCandidate: BlockTitleFieldInfo | null = null;

  const visit = (list: readonly RawFieldLike[]): BlockTitleFieldInfo | null => {
    for (const f of list) {
      if (!f || typeof f !== 'object') continue;
      if (f.admin?.hidden || f.admin?.readOnly) continue;

      if (f.type === 'text' && (f.name === 'heading' || f.name === 'title')) {
        const label = typeof f.label === 'string' ? f.label : undefined;
        if (f.name === 'heading') return { name: 'heading', label };
        if (!titleCandidate) titleCandidate = { name: 'title', label };
        continue;
      }

      if ((f.type === 'row' || f.type === 'collapsible') && Array.isArray(f.fields)) {
        const found = visit(f.fields);
        if (found) return found;
      } else if (f.type === 'tabs' && Array.isArray(f.tabs)) {
        for (const tab of f.tabs) {
          if (tab && !tab.name && Array.isArray(tab.fields)) {
            const found = visit(tab.fields);
            if (found) return found;
          }
        }
      }
    }
    return null;
  };

  return visit(fields) ?? titleCandidate;
}

/**
 * Считает, сколько целых чипов помещается в доступную ширину строки превью.
 *
 * @remarks
 * Лучше показать 1–2 целых читаемых чипа и честный `+N`, чем сжать 3 чипа в
 * обрубки вроде `Nex` / `Payl` / `Rea`. Если даже первый чип не влезает целиком,
 * но места достаточно (`>= 56px`), оставляем 1 чип с троеточием.
 */
export function fitVisibleChipCount(
  chipWidths: readonly number[],
  availableWidth: number,
  totalCount: number,
  gapPx = 5,
  overflowBadgeWidth = 30,
): number {
  if (chipWidths.length === 0) return 0;
  if (!Number.isFinite(availableWidth) || availableWidth <= 0) return 0;

  const hasHiddenOutside = totalCount > chipWidths.length;
  const fullTotal =
    chipWidths.reduce((sum, w) => sum + w, 0) + gapPx * Math.max(0, chipWidths.length - 1);
  const fullBudget = hasHiddenOutside
    ? availableWidth - overflowBadgeWidth - gapPx
    : availableWidth;
  if (fullTotal <= fullBudget) return chipWidths.length;

  const budget = availableWidth - overflowBadgeWidth - gapPx;
  let used = 0;
  let count = 0;
  for (let i = 0; i < chipWidths.length; i += 1) {
    const w = chipWidths[i]!;
    const nextUsed = used + (count > 0 ? gapPx : 0) + w;
    if (nextUsed <= budget) {
      used = nextUsed;
      count += 1;
    } else {
      break;
    }
  }

  if (count === 0 && budget >= 56) return 1;
  return count;
}
