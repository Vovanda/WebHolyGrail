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
  const fits = viewport >= DESKTOP_MIN_PX && viewport - left - right >= CENTER_MIN_PX;
  const mode: LayoutMode = fits ? 'squeeze' : 'overlay';
  document.body.dataset['panelLayout'] = mode;
  /*
    В режиме телефона панель одна: она отодвигает страницу целиком, и вторая рядом не
    помещается. Уступает та, что открыта раньше.
  */
  if (mode === 'overlay' && left > 0 && right > 0) {
    const last = document.body.dataset['panelLast'] === 'left' ? 'left' : 'right';
    window.dispatchEvent(
      new CustomEvent(YIELD_EVENT, { detail: last === 'left' ? 'right' : 'left' }),
    );
  }
}

/** Панели стоят рядом с содержимым (ПК), клик мимо их не закрывает. */
export function isDockedLayout(): boolean {
  return document.body.dataset['panelLayout'] === 'squeeze';
}
