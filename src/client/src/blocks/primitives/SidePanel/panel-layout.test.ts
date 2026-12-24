import { describe, expect, it } from 'vitest';

import { CENTER_MIN_PX, choosePanelLayout, type PanelLayoutInput } from './panel-layout';

const W = 352;

function input(over: Partial<PanelLayoutInput>): PanelLayoutInput {
  return { desktop: true, viewport: 1600, left: 0, right: 0, last: undefined, ...over };
}

describe('choosePanelLayout', () => {
  it('без открытых панелей решения нет: режим на body не трогается', () => {
    expect(choosePanelLayout(input({}))).toBeNull();
  });

  it.each([
    // [название, вход, режим]
    ['одна панель на 1600 - рядом', { left: W }, 'squeeze'],
    ['одна правая на 1600 - рядом', { right: W }, 'squeeze'],
    ['ровно минимальный центр - ещё рядом', { viewport: W + CENTER_MIN_PX, left: W }, 'squeeze'],
    [
      'на 1px уже минимального центра - поверх',
      { viewport: W + CENTER_MIN_PX - 1, left: W },
      'overlay',
    ],
    [
      'не ПК (медиазапрос не прошёл) - поверх при любой ширине',
      { desktop: false, viewport: 5000, left: W },
      'overlay',
    ],
    [
      'обе панели влезают - рядом без уступки',
      { viewport: 1400, left: W, right: W, last: 'right' },
      'squeeze',
    ],
  ] as const)('%s', (_name, over, mode) => {
    expect(choosePanelLayout(input(over))).toEqual({ mode, yielding: null });
  });

  it.each([
    ['последней открыта правая - уступает левая', 'right', 'left'],
    ['последней открыта левая - уступает правая', 'left', 'right'],
    ['последняя неизвестна - уступает левая', undefined, 'left'],
  ] as const)('обе не влезают: %s', (_name, last, yielding) => {
    expect(choosePanelLayout(input({ viewport: 1250, left: W, right: W, last }))).toEqual({
      mode: 'squeeze',
      yielding,
    });
  });

  it('обе не влезают и оставшейся тоже мало: уступка и сразу режим телефона, без промежуточного squeeze', () => {
    expect(
      choosePanelLayout(input({ viewport: 900, desktop: false, left: W, right: W, last: 'left' })),
    ).toEqual({ mode: 'overlay', yielding: 'right' });
  });

  it('режим считается по остающейся панели: уступка не даёт кадр overlay', () => {
    // 1100 - 352 = 748 >= 640: оставшаяся влезает, хотя пара (1100 - 704 = 396) - нет.
    expect(choosePanelLayout(input({ viewport: 1100, left: W, right: W, last: 'right' }))).toEqual({
      mode: 'squeeze',
      yielding: 'left',
    });
  });
});
