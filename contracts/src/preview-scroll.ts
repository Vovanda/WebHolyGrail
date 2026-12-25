/**
 * Прокрутка панели предпросмотра вслед за формой.
 *
 * @remarks
 * Страница в панели открыта с адреса сайта, а форма - с адреса CMS, и прокрутить
 * чужую рамку напрямую браузер не даёт. Поэтому админка шлёт в рамку долю
 * прокрутки формы сообщением, а страница прокручивает себя на ту же долю.
 * Доля, а не точки: форма и страница разной длины, и совпадать должны места,
 * а не расстояния от верха.
 */

/** Метка сообщения: по ней страница отличает его от чужих. */
export const PREVIEW_SCROLL_MESSAGE = 'whg-preview-scroll';

/** Задержка перед отправкой прокрутки, чтобы свёрнутые блоки не мельтешили в превью. */
export const PREVIEW_SCROLL_DEBOUNCE_MS = 320;

/** Тихое окно после окончания анимации прокрутки, чтобы погасить встречное эхо. */
export const PREVIEW_SCROLL_ECHO_MS = 350;

/** Диапазон длительности плавного доезда (мс) в зависимости от расстояния. */
export const PREVIEW_SCROLL_DURATION_MIN_MS = 480;
export const PREVIEW_SCROLL_DURATION_MAX_MS = 950;

export interface PreviewScrollMessage {
  readonly type: typeof PREVIEW_SCROLL_MESSAGE;
  /** Доля прокрутки от 0 (начало) до 1 (конец). */
  readonly ratio: number;
}

const clamp = (value: number): number => Math.min(1, Math.max(0, value));

/** Плавное замедление в конце (ease-out cubic). */
export function easeOutCubic(progress: number): number {
  const t = clamp(progress);
  return 1 - (1 - t) ** 3;
}

/** Длительность плавного доезда по дистанции прокрутки (от 480мс до 950мс). */
export function scrollDurationFor(distancePx: number): number {
  if (!Number.isFinite(distancePx) || distancePx <= 0) return PREVIEW_SCROLL_DURATION_MIN_MS;
  const ratio = clamp(distancePx / 2400);
  return Math.round(
    PREVIEW_SCROLL_DURATION_MIN_MS +
      (PREVIEW_SCROLL_DURATION_MAX_MS - PREVIEW_SCROLL_DURATION_MIN_MS) * ratio,
  );
}

/** Текущая позиция прокрутки на прогрессе анимации 0..1. */
export function interpolateScrollTop(from: number, to: number, progress: number): number {
  return Math.round(from + (to - from) * easeOutCubic(progress));
}

/** Нужно ли прокручивать, чтобы избежать дрожания и бесконечного эха. */
export function shouldSyncScroll(currentTop: number, targetTop: number, minDeltaPx = 4): boolean {
  if (!Number.isFinite(currentTop) || !Number.isFinite(targetTop)) return false;
  return Math.abs(currentTop - targetTop) >= minDeltaPx;
}

/** Доля прокрутки; то, что не прокручивается вовсе, стоит в начале. */
export function scrollRatio(top: number, scrollHeight: number, viewHeight: number): number {
  const room = scrollHeight - viewHeight;
  return room > 0 ? clamp(top / room) : 0;
}

/** Отступ сверху, при котором страница стоит на той же доле. */
export function scrollTopFor(ratio: number, scrollHeight: number, viewHeight: number): number {
  return Math.round(clamp(ratio) * Math.max(0, scrollHeight - viewHeight));
}

export function previewScrollMessage(ratio: number): PreviewScrollMessage {
  return { type: PREVIEW_SCROLL_MESSAGE, ratio: clamp(ratio) };
}

/** Доля из пришедшего сообщения; чужое и испорченное - `null`. */
export function readPreviewScroll(data: unknown): number | null {
  if (typeof data !== 'object' || data === null) return null;
  const message = data as { type?: unknown; ratio?: unknown };
  if (message.type !== PREVIEW_SCROLL_MESSAGE) return null;
  return typeof message.ratio === 'number' && Number.isFinite(message.ratio)
    ? clamp(message.ratio)
    : null;
}
