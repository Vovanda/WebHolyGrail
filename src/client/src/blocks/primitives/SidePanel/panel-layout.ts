/**
 * Раскладка панелей на странице: «рядом» или «поверх».
 *
 * @remarks
 * На ПК боковая панель стоит в раскладке и ужимает центр до полосы между панелями.
 * Центру нужна минимальная ширина: пока полоса её даёт, раскладка `squeeze`; когда
 * нет (узкое окно, две широкие панели), панели работают как на телефоне - выезжают
 * и отодвигают страницу целиком, `overlay`, и закрываются кликом мимо.
 *
 * Режим решается при открытии панели и держится до следующего открытия: переключать
 * его в момент закрытия значило бы дёрнуть страницу посреди хода.
 */
export const DESKTOP_MIN_PX = 1024;
/** Меньше этого центр не сжимается: дальше панели переходят в режим телефона. */
export const CENTER_MIN_PX = 640;

/** Событие: панель этой стороны уступает место другой и закрывается. */
export const YIELD_EVENT = 'side-panel:yield';

type LayoutMode = 'squeeze' | 'overlay';

function openWidth(side: 'left' | 'right'): number {
  const panel = document.querySelector(`aside[data-side="${side}"][data-open="true"]`);
  return panel ? panel.getBoundingClientRect().width : 0;
}

/** Выбирает режим по открытым сейчас панелям и публикует его на `body`. */
export function syncPanelLayout(): void {
  const left = openWidth('left');
  const right = openWidth('right');
  if (left === 0 && right === 0) return;
  const viewport = document.documentElement.clientWidth;
  const fitsWith = (width: number): boolean =>
    viewport >= DESKTOP_MIN_PX && viewport - width >= CENTER_MIN_PX;
  /*
    Обе панели не помещаются: уступает та, что открыта раньше. Режим сразу выбирается по
    остающейся панели, иначе на пару кадров включился бы `overlay` и страница дёрнулась бы.
  */
  const bothOpen = left > 0 && right > 0;
  const yielding: 'left' | 'right' | null =
    bothOpen && !fitsWith(left + right)
      ? document.body.dataset['panelLast'] === 'left'
        ? 'right'
        : 'left'
      : null;
  const occupied = yielding === 'left' ? right : yielding === 'right' ? left : left + right;
  const mode: LayoutMode = fitsWith(occupied) ? 'squeeze' : 'overlay';
  document.body.dataset['panelLayout'] = mode;
  if (yielding) window.dispatchEvent(new CustomEvent(YIELD_EVENT, { detail: yielding }));
}

/** Панели стоят рядом с содержимым (ПК), клик мимо их не закрывает. */
export function isDockedLayout(): boolean {
  return document.body.dataset['panelLayout'] === 'squeeze';
}
