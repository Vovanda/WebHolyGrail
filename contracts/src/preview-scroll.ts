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

/** Подсветка / наведение на конкретный блок страницы в панели предпросмотра. */
export const PREVIEW_BLOCK_LINK_MESSAGE = 'whg-preview-block-link';

/** Координаты подсвеченной секции в окне iframe для отрисовки линии связи. */
export const PREVIEW_BLOCK_RECT_MESSAGE = 'whg-preview-block-rect';

/** Задержка перед отправкой прокрутки, чтобы свёрнутые блоки не мельтешили в превью. */
export const PREVIEW_SCROLL_DEBOUNCE_MS = 320;

/** Тихое окно после окончания анимации прокрутки, чтобы погасить встречное эхо. */
export const PREVIEW_SCROLL_ECHO_MS = 350;

/** Диапазон длительности плавного доезда (мс) в зависимости от расстояния. */
export const PREVIEW_SCROLL_DURATION_MIN_MS = 480;
export const PREVIEW_SCROLL_DURATION_MAX_MS = 950;

/** Позиция внутри конкретного блока страницы (0 = верх блока, 1 = низ блока). */
export interface PreviewBlockAnchor {
  readonly index: number;
  readonly progress: number;
}

export interface PreviewScrollMessage {
  readonly type: typeof PREVIEW_SCROLL_MESSAGE;
  /** Доля прокрутки от 0 (начало) до 1 (конец) — фолбэк для страниц без блоков. */
  readonly ratio: number;
  /** Привязка к активному блоку страницы (приоритетнее доли). */
  readonly block?: PreviewBlockAnchor;
}

export interface PreviewBlockLinkMessage {
  readonly type: typeof PREVIEW_BLOCK_LINK_MESSAGE;
  /** Индекс блока (`null` снимает подсветку и скрывает линию). */
  readonly index: number | null;
  /** Подвести секцию в видимую область, если она вне кадра. */
  readonly scrollIntoView?: boolean;
}

export interface PreviewBlockRectMessage {
  readonly type: typeof PREVIEW_BLOCK_RECT_MESSAGE;
  readonly index: number;
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
}

export interface BlockVerticalRect {
  readonly top: number;
  readonly height: number;
}

export interface ConnectorCurve {
  readonly d: string;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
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

export function previewScrollMessage(
  ratio: number,
  block?: PreviewBlockAnchor | null,
): PreviewScrollMessage {
  const base: PreviewScrollMessage = { type: PREVIEW_SCROLL_MESSAGE, ratio: clamp(ratio) };
  if (block && Number.isInteger(block.index) && block.index >= 0) {
    return {
      ...base,
      block: { index: block.index, progress: clamp(block.progress) },
    };
  }
  return base;
}

/** Доля из пришедшего сообщения; чужое и испорченное - `null`. */
export function readPreviewScroll(data: unknown): number | null {
  const payload = readPreviewScrollPayload(data);
  return payload ? payload.ratio : null;
}

/** Полные данные прокрутки (доля + необязательный якорь блока). */
export function readPreviewScrollPayload(
  data: unknown,
): { readonly ratio: number; readonly block?: PreviewBlockAnchor } | null {
  if (typeof data !== 'object' || data === null) return null;
  const message = data as {
    type?: unknown;
    ratio?: unknown;
    block?: { index?: unknown; progress?: unknown } | null;
  };
  if (message.type !== PREVIEW_SCROLL_MESSAGE) return null;
  if (typeof message.ratio !== 'number' || !Number.isFinite(message.ratio)) return null;
  const ratio = clamp(message.ratio);
  const rawBlock = message.block;
  if (
    rawBlock &&
    typeof rawBlock === 'object' &&
    typeof rawBlock.index === 'number' &&
    Number.isInteger(rawBlock.index) &&
    rawBlock.index >= 0 &&
    typeof rawBlock.progress === 'number' &&
    Number.isFinite(rawBlock.progress)
  ) {
    return { ratio, block: { index: rawBlock.index, progress: clamp(rawBlock.progress) } };
  }
  return { ratio };
}

export function previewBlockLinkMessage(
  index: number | null,
  options?: { readonly scrollIntoView?: boolean },
): PreviewBlockLinkMessage {
  const normalized =
    typeof index === 'number' && Number.isInteger(index) && index >= 0 ? index : null;
  return {
    type: PREVIEW_BLOCK_LINK_MESSAGE,
    index: normalized,
    ...(options?.scrollIntoView ? { scrollIntoView: true } : {}),
  };
}

export function readPreviewBlockLink(
  data: unknown,
): { readonly index: number | null; readonly scrollIntoView: boolean } | null {
  if (typeof data !== 'object' || data === null) return null;
  const msg = data as { type?: unknown; index?: unknown; scrollIntoView?: unknown };
  if (msg.type !== PREVIEW_BLOCK_LINK_MESSAGE) return null;
  if (msg.index === null) {
    return { index: null, scrollIntoView: false };
  }
  if (typeof msg.index !== 'number' || !Number.isInteger(msg.index) || msg.index < 0) return null;
  return { index: msg.index, scrollIntoView: msg.scrollIntoView === true };
}

export function previewBlockRectMessage(
  rect: Omit<PreviewBlockRectMessage, 'type'>,
): PreviewBlockRectMessage {
  return { type: PREVIEW_BLOCK_RECT_MESSAGE, ...rect };
}

export function readPreviewBlockRect(data: unknown): PreviewBlockRectMessage | null {
  if (typeof data !== 'object' || data === null) return null;
  const msg = data as Record<string, unknown>;
  if (msg['type'] !== PREVIEW_BLOCK_RECT_MESSAGE) return null;
  const index = msg['index'];
  const nums = [
    msg['top'],
    msg['bottom'],
    msg['left'],
    msg['right'],
    msg['viewportWidth'],
    msg['viewportHeight'],
  ];
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 0) return null;
  if (!nums.every((v): v is number => typeof v === 'number' && Number.isFinite(v))) return null;
  if ((msg['viewportWidth'] as number) <= 0 || (msg['viewportHeight'] as number) <= 0) return null;
  return {
    type: PREVIEW_BLOCK_RECT_MESSAGE,
    index,
    top: msg['top'] as number,
    bottom: msg['bottom'] as number,
    left: msg['left'] as number,
    right: msg['right'] as number,
    viewportWidth: msg['viewportWidth'] as number,
    viewportHeight: msg['viewportHeight'] as number,
  };
}

/**
 * По массиву видимых прямоугольников блоков (относительно viewport) и опорной линии
 * `anchorY` находит активный блок и локальный прогресс `0..1` внутри него.
 *
 * @remarks
 * Позволяет синхронизировать прокрутку 1:1 по блокам даже когда в админке один
 * раскрытый блок занимает 2500px (в т.ч. в «Штатном Payload»), а на сайте — 450px.
 */
export function findActiveBlockAnchor(
  rects: readonly BlockVerticalRect[],
  anchorY: number,
): PreviewBlockAnchor | null {
  if (rects.length === 0 || !Number.isFinite(anchorY)) return null;

  for (let i = 0; i < rects.length; i++) {
    const r = rects[i]!;
    if (!Number.isFinite(r.top) || !Number.isFinite(r.height)) continue;
    const h = Math.max(1, r.height);
    if (anchorY >= r.top && anchorY <= r.top + h) {
      return { index: i, progress: clamp((anchorY - r.top) / h) };
    }
  }

  // Если опорная линия выше первого блока — держимся на начале первого блока.
  if (anchorY < rects[0]!.top) {
    return { index: 0, progress: 0 };
  }

  // Иначе берём последний блок, чей верх уже прошёл опорную линию.
  let best = rects.length - 1;
  for (let i = rects.length - 1; i >= 0; i--) {
    if (rects[i]!.top <= anchorY) {
      best = i;
      break;
    }
  }
  return { index: best, progress: 1 };
}

/**
 * Вычисляет `scrollTop` документа, при котором точка `progress` внутри целевого
 * блока оказывается на опорной линии `viewHeight * anchorRatio`.
 */
export function scrollTopForBlockAnchor(
  blockTopDoc: number,
  blockHeight: number,
  progress: number,
  viewHeight: number,
  scrollHeight: number,
  anchorRatio = 0.25,
): number {
  const maxScroll = Math.max(0, scrollHeight - viewHeight);
  if (
    !Number.isFinite(blockTopDoc) ||
    !Number.isFinite(blockHeight) ||
    !Number.isFinite(viewHeight)
  ) {
    return 0;
  }
  const targetDocY = blockTopDoc + Math.max(0, blockHeight) * clamp(progress);
  const raw = targetDocY - viewHeight * clamp(anchorRatio);
  return Math.round(Math.min(maxScroll, Math.max(0, raw)));
}

/**
 * Вычисляет `scrollTop` для показа редактируемого блока в кадре предпросмотра.
 * Если блок уже хорошо виден в окне, возвращает `null` (чтобы экран не дёргался
 * при наборе текста).
 */
export function computeRevealScrollTop(
  currentTop: number,
  blockTopDoc: number,
  blockHeight: number,
  viewHeight: number,
  scrollHeight: number,
  marginPx = 64,
): number | null {
  if (
    !Number.isFinite(currentTop) ||
    !Number.isFinite(blockTopDoc) ||
    !Number.isFinite(blockHeight) ||
    !Number.isFinite(viewHeight) ||
    viewHeight <= 0
  ) {
    return null;
  }
  const safeHeight = Math.max(1, blockHeight);
  const blockBottomDoc = blockTopDoc + safeHeight;
  const visTop = currentTop + Math.min(marginPx, viewHeight * 0.2);
  const visBottom = currentTop + viewHeight - Math.min(marginPx, viewHeight * 0.2);
  const overlap = Math.min(blockBottomDoc, visBottom) - Math.max(blockTopDoc, visTop);
  const minVisible = Math.min(safeHeight * 0.45, Math.max(80, viewHeight * 0.25));
  if (overlap >= minVisible) return null;

  const maxScroll = Math.max(0, scrollHeight - viewHeight);
  const target = blockTopDoc - Math.min(marginPx, viewHeight * 0.15);
  return Math.round(Math.min(maxScroll, Math.max(0, target)));
}

/**
 * Плавная кубическая кривая Безье между краем строки блока в админке и краем
 * соответствующей секции в панели Live Preview.
 */
export function computeConnectorCurve(
  source: { readonly x: number; readonly y: number },
  target: { readonly x: number; readonly y: number },
): ConnectorCurve {
  const x1 = Math.round(source.x);
  const y1 = Math.round(source.y);
  const x2 = Math.round(target.x);
  const y2 = Math.round(target.y);
  const dx = x2 - x1;
  const bend = Math.max(36, Math.min(180, Math.abs(dx) * 0.45));
  const dir = dx >= 0 ? 1 : -1;
  const cx1 = Math.round(x1 + dir * bend);
  const cx2 = Math.round(x2 - dir * bend);
  return {
    d: `M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2} ${y2}`,
    x1,
    y1,
    x2,
    y2,
  };
}
