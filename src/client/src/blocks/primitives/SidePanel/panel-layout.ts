/**
 * Чистая геометрия боковых панелей: выбор режима «рядом» (`squeeze`) или «поверх» (`overlay`).
 *
 * @remarks
 * [DOCK-S1] `squeeze`: ПК (`desktop && viewport - occupied >= 640px`), центр сжимается и стоит рядом.
 * [DOCK-S2] `overlay`: узкий экран или центру тесно (< 640px), страница уезжает целиком, максимум 1 панель.
 * [DOCK-T3] `YIELD`: если обе панели не влезают, уступает более ранняя, а режим считается по оставшейся.
 * [DOCK-T5] `VIEWPORT_SETTLED`: при смене режима `S1 <-> S2` нужен атомарный snap (`shouldSnapSettle`).
 *
 * DOM-мутации и CustomEvent здесь отсутствуют (R11): проекцию в `document.body` держит `panel-dock.ts`.
 */
export const DESKTOP_MIN_PX = 1024;
/** Меньше этого центр не сжимается: дальше панели переходят в режим телефона (`DOCK-S2`). */
export const CENTER_MIN_PX = 640;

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
  /** Сторона, что уступает место и закрывается (`DOCK-T3`), или `null`. */
  readonly yielding: PanelSide | null;
}

/**
 * [DOCK-S1/S2/T3] Решение о раскладке по открытым панелям; `null`, если открытых нет.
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

/**
 * [DOCK-T5] Нужен ли атомарный переход (`reflowNow`) вместо плавного `settling` после ресайза.
 *
 * @remarks
 * В `squeeze` центр позиционируется через `width` + `margin-left` (`transform: none`),
 * в `overlay` — через `transform: translateX(...)`. При смене режима на `settle()` эти
 * свойства в CSS не интерполируются друг в друга, поэтому смена идёт атомарно без щели.
 */
export function shouldSnapSettle(
  prevMode: LayoutMode | null,
  nextDecision: PanelLayoutDecision | null,
): boolean {
  if (!prevMode || !nextDecision) return false;
  return prevMode !== nextDecision.mode;
}

/** [DOCK-S1] Панели стоят рядом с содержимым (ПК), клик мимо и ссылка их не закрывают. */
export function isDockedLayout(): boolean {
  return typeof document !== 'undefined' && document.body.dataset['panelLayout'] === 'squeeze';
}
