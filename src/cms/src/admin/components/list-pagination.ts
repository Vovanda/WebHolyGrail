/**
 * Чистые хелперы пагинации и превью кода для обёрток Property Inspector.
 * Без импорта `@payloadcms/ui`, чтобы Vitest проверял их напрямую.
 */

export interface PaginationWindow {
  readonly page: number;
  readonly totalPages: number;
  readonly start: number;
  readonly end: number;
  readonly needsPagination: boolean;
}

/**
 * Считает окно пагинации для 1-based номера страницы и 0-based диапазона `[start, end)`.
 * При невалидных или граничных входах клампит страницу в допустимый диапазон.
 */
export function computePagination(
  total: number,
  requestedPage: number,
  pageSize: number,
): PaginationWindow {
  const safeTotal = Number.isFinite(total) && total > 0 ? Math.trunc(total) : 0;
  const safeSize = Number.isFinite(pageSize) && pageSize > 0 ? Math.trunc(pageSize) : 1;
  const totalPages = Math.max(1, Math.ceil(safeTotal / safeSize));
  const rawPage = Number.isFinite(requestedPage) ? Math.trunc(requestedPage) : 1;
  const page = Math.min(Math.max(1, rawPage), totalPages);
  const start = (page - 1) * safeSize;
  const end = Math.min(safeTotal, start + safeSize);
  return {
    page,
    totalPages,
    start,
    end,
    needsPagination: safeTotal > safeSize,
  };
}

export interface CodePreviewSummary {
  readonly lines: number;
  readonly firstLine: string;
}

const MAX_CODE_PREVIEW_LEN = 60;

/** Возвращает число строк и первую непустую строку кода (обрезанную до 60 знаков). */
export function summarizeCodePreview(raw: string | null | undefined): CodePreviewSummary {
  if (typeof raw !== 'string') return { lines: 0, firstLine: '' };
  const normalized = raw.replace(/\r\n/g, '\n');
  if (!normalized.trim()) return { lines: 0, firstLine: '' };

  const allLines = normalized.split('\n');
  const firstMeaningful = allLines.find((line) => line.trim().length > 0)?.trim() ?? '';
  const firstLine =
    firstMeaningful.length > MAX_CODE_PREVIEW_LEN
      ? `${firstMeaningful.slice(0, MAX_CODE_PREVIEW_LEN - 1).trimEnd()}…`
      : firstMeaningful;

  return {
    lines: allLines.length,
    firstLine,
  };
}
