/**
 * Раскладка панелей на странице: «рядом» или «поверх».
 *
 * @remarks
 * На ПК боковая панель стоит в раскладке и ужимает центр до полосы между панелями.
 * Центру нужна минимальная ширина: пока полоса её даёт, раскладка `squeeze`; когда
 * нет (узкое окно, две широкие панели), панели работают как на телефоне - выезжают
 * и отодвигают страницу целиком, `overlay`, и закрываются кликом мимо.
 *
 * Режим пересчитывается при открытии панели, при закрытии соседней (оставшейся может
 * хватить места рядом) и когда окно перестали тянуть (`viewport:settled`). Порог ПК
 * берётся тем же медиазапросом, что и в стилях, чтобы JS и CSS не расходились на
 * ширину полосы прокрутки.
 */
export const DESKTOP_MIN_PX = 1024;
/** Меньше этого центр не сжимается: дальше панели переходят в режим телефона. */
export const CENTER_MIN_PX = 640;

/** Событие: панель этой стороны уступает место другой и закрывается. */
export const YIELD_EVENT = 'side-panel:yield';

/**
 * Событие: новая панель заняла сторону (`left` или `right`).
 * На одной стороне одновременно открыта максимум одна push-панель:
 * любая прежняя панель на той же стороне обязана закрыться.
 */
export const CLAIM_EVENT = 'side-panel:claim';

export interface PanelClaimDetail {
  readonly side: PanelSide;
  readonly id: string;
}

export type PanelSide = 'left' | 'right';
export type LayoutMode = 'squeeze' | 'overlay';

export interface PanelLayoutInput {
  /** Окно в диапазоне ПК (`(min-width: 1024px)`). */
  readonly desktop: boolean;
  /** Ширина листа без полосы прокрутки. */
  readonly viewport: number;
  /** Ширина открытой левой панели, 0 - закрыта. */
  readonly left: number;
  /** Ширина открытой правой панели, 0 - закрыта. */
  readonly right: number;
  /** Сторона, открытая последней. */
  readonly last: PanelSide | undefined;
}

export interface PanelLayoutDecision {
  readonly mode: LayoutMode;
  /** Сторона, что уступает место и закрывается, или `null`. */
  readonly yielding: PanelSide | null;
}

/**
 * Решение о раскладке по открытым панелям; `null`, если открытых нет.
 *
 * @remarks
 * Обе панели не помещаются: уступает та, что открыта раньше. Режим сразу выбирается по
 * остающейся панели, иначе на пару кадров включился бы `overlay` и страница дёрнулась бы.
 */
export function choosePanelLayout(input: PanelLayoutInput): PanelLayoutDecision | null {
  const { desktop, viewport, left, right, last } = input;
  if (left === 0 && right === 0) return null;
  const fitsWith = (width: number): boolean => desktop && viewport - width >= CENTER_MIN_PX;
  const yielding: PanelSide | null =
    left > 0 && right > 0 && !fitsWith(left + right) ? (last === 'left' ? 'right' : 'left') : null;
  const occupied = yielding === 'left' ? right : yielding === 'right' ? left : left + right;
  return { mode: fitsWith(occupied) ? 'squeeze' : 'overlay', yielding };
}

function openWidth(side: PanelSide): number {
  const panel = document.querySelector(`aside[data-side="${side}"][data-open="true"]`);
  return panel ? panel.getBoundingClientRect().width : 0;
}

/** Выбирает режим по открытым сейчас панелям и публикует его на `body`. */
export function syncPanelLayout(): void {
  const last = document.body.dataset['panelLast'];
  const decision = choosePanelLayout({
    desktop: window.matchMedia(`(min-width: ${DESKTOP_MIN_PX}px)`).matches,
    viewport: document.documentElement.clientWidth,
    left: openWidth('left'),
    right: openWidth('right'),
    last: last === 'left' || last === 'right' ? last : undefined,
  });
  if (!decision) return;
  document.body.dataset['panelLayout'] = decision.mode;
  if (decision.yielding) {
    // Синхронно снимаем уступившую панель с body до старта CSS-перехода центра,
    // иначе при settle() центр и оставшаяся панель разъезжаются на кадры.
    const yieldDataKey = decision.yielding === 'left' ? 'sidePanelLeft' : 'sidePanelRight';
    const yieldCssKey = decision.yielding === 'left' ? '--side-panel-left' : '--side-panel-right';
    delete document.body.dataset[yieldDataKey];
    document.body.style.removeProperty(yieldCssKey);
    window.dispatchEvent(new CustomEvent(YIELD_EVENT, { detail: decision.yielding }));
  }
}

/** Панели стоят рядом с содержимым (ПК), клик мимо их не закрывает. */
export function isDockedLayout(): boolean {
  return document.body.dataset['panelLayout'] === 'squeeze';
}
