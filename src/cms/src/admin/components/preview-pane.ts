/**
 * Чистая логика ширины и стороны панели Live Preview в админке.
 */

export type PreviewSide = 'right' | 'left';

export interface PreviewPaneState {
  readonly widthPct: number;
  readonly side: PreviewSide;
}

export const DEFAULT_PREVIEW_WIDTH_PCT = 50;
export const MIN_PREVIEW_WIDTH_PCT = 24;
export const MAX_PREVIEW_WIDTH_PCT = 78;
export const PREVIEW_MODAL_MAX_WIDTH = 1024;
export const PREVIEW_PANE_STORAGE_KEY = 'whg-live-preview-pane';
export const PREVIEW_CLOSE_EVENT = 'whg:close-live-preview';

export const DEFAULT_PREVIEW_PANE_STATE: PreviewPaneState = {
  widthPct: DEFAULT_PREVIEW_WIDTH_PCT,
  side: 'right',
};

export function clampPreviewWidth(pct: number): number {
  if (!Number.isFinite(pct)) return DEFAULT_PREVIEW_WIDTH_PCT;
  const clamped = Math.min(MAX_PREVIEW_WIDTH_PCT, Math.max(MIN_PREVIEW_WIDTH_PCT, pct));
  return Math.round(clamped * 10) / 10;
}

export function computeWidthPctFromPointer(
  clientX: number,
  containerLeft: number,
  containerWidth: number,
  side: PreviewSide,
): number {
  if (!Number.isFinite(clientX) || !Number.isFinite(containerLeft) || containerWidth <= 0) {
    return DEFAULT_PREVIEW_WIDTH_PCT;
  }
  const offsetFromLeft = clientX - containerLeft;
  const rawPct =
    side === 'left'
      ? (offsetFromLeft / containerWidth) * 100
      : ((containerWidth - offsetFromLeft) / containerWidth) * 100;
  return clampPreviewWidth(rawPct);
}

export function stepPreviewWidth(
  currentPct: number,
  key: 'ArrowLeft' | 'ArrowRight',
  side: PreviewSide,
  step = 2,
): number {
  // Стрелка влево всегда двигает разделитель влево:
  // когда превью справа, оно расширяется; когда слева - сужается.
  const delta =
    side === 'right' ? (key === 'ArrowLeft' ? step : -step) : key === 'ArrowLeft' ? -step : step;
  return clampPreviewWidth(currentPct + delta);
}

export function parsePreviewPaneState(raw: string | null): PreviewPaneState {
  if (!raw) return DEFAULT_PREVIEW_PANE_STATE;
  try {
    const parsed = JSON.parse(raw) as { widthPct?: unknown; side?: unknown };
    const side: PreviewSide = parsed?.side === 'left' ? 'left' : 'right';
    const widthPct =
      typeof parsed?.widthPct === 'number'
        ? clampPreviewWidth(parsed.widthPct)
        : DEFAULT_PREVIEW_WIDTH_PCT;
    return { widthPct, side };
  } catch {
    return DEFAULT_PREVIEW_PANE_STATE;
  }
}

export function serializePreviewPaneState(state: PreviewPaneState): string {
  return JSON.stringify({
    widthPct: clampPreviewWidth(state.widthPct),
    side: state.side === 'left' ? 'left' : 'right',
  });
}

/**
 * Видимая высота панели Live Preview до нижнего края окна, чтобы нижний
 * горизонтальный скроллбар никогда не уезжал за экран даже при scrollTop = 0.
 */
export function computeVisiblePaneHeight(
  viewportHeight: number,
  elementTop: number,
  minHeight = 240,
): number {
  if (!Number.isFinite(viewportHeight) || !Number.isFinite(elementTop)) return minHeight;
  return Math.max(minHeight, Math.floor(viewportHeight - Math.max(0, elementTop)));
}

/**
 * На узких экранах (`<= 1024px`) Live Preview открывается отдельной полноэкранной
 * модалкой поверх формы вместо split-панели рядом с редактором.
 */
export function isNarrowPreviewViewport(viewportWidth: number): boolean {
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) return false;
  return viewportWidth <= PREVIEW_MODAL_MAX_WIDTH;
}

/**
 * Payload запоминает `editViewType: 'live-preview'` между сессиями. На узком экране
 * при первом открытии документа закрываем предпросмотр, чтобы он не накрывал форму
 * сразу, пока пользователь сам не нажал кнопку предпросмотра.
 */
export function shouldAutoCloseNarrowPreview(
  viewportWidth: number,
  isLivePreviewing: boolean,
  alreadyHandled: boolean,
): boolean {
  return !alreadyHandled && isLivePreviewing && isNarrowPreviewViewport(viewportWidth);
}

/**
 * Закрывать ли модальный предпросмотр по `Escape` (только на узком экране,
 * когда предпросмотр открыт и поверх него нет открытых выпадающих меню/дроверов).
 */
export function shouldClosePreviewOnEscape(opts: {
  readonly key: string;
  readonly viewportWidth: number;
  readonly isPreviewOpen: boolean;
  readonly hasNestedOverlay: boolean;
}): boolean {
  return (
    opts.key === 'Escape' &&
    opts.isPreviewOpen &&
    !opts.hasNestedOverlay &&
    isNarrowPreviewViewport(opts.viewportWidth)
  );
}
