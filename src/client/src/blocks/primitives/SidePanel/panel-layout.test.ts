import { describe, expect, it } from 'vitest';

import {
  CENTER_MIN_PX,
  choosePanelLayout,
  shouldSnapSettle,
  type PanelLayoutInput,
} from './panel-layout';

const W = 352;

function input(over: Partial<PanelLayoutInput>): PanelLayoutInput {
  return { desktop: true, viewport: 1600, left: 0, right: 0, last: undefined, ...over };
}

describe('[DOCK-S1/S2/T3] choosePanelLayout', () => {
  it('без открытых панелей решения нет: режим не меняется', () => {
    expect(choosePanelLayout(input({}))).toBeNull();
  });

  it.each([
    // [название, вход, режим]
    ['[DOCK-S1] одна панель на 1600 - рядом', { left: W }, 'squeeze'],
    ['[DOCK-S1] одна правая на 1600 - рядом', { right: W }, 'squeeze'],
    [
      '[DOCK-S1] ровно минимальный центр - ещё рядом',
      { viewport: W + CENTER_MIN_PX, left: W },
      'squeeze',
    ],
    [
      '[DOCK-S2] на 1px уже минимального центра - поверх',
      { viewport: W + CENTER_MIN_PX - 1, left: W },
      'overlay',
    ],
    [
      '[DOCK-S2] не ПК (медиазапрос не прошёл) - поверх при любой ширине',
      { desktop: false, viewport: 5000, left: W },
      'overlay',
    ],
    [
      '[DOCK-S1] обе панели влезают - рядом без уступки',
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
  ] as const)('[DOCK-T3] обе не влезают: %s', (_name, last, yielding) => {
    expect(choosePanelLayout(input({ viewport: 1250, left: W, right: W, last }))).toEqual({
      mode: 'squeeze',
      yielding,
    });
  });

  it('[DOCK-T3/S2] обе не влезают и оставшейся тоже мало: уступка и сразу overlay', () => {
    expect(
      choosePanelLayout(input({ viewport: 900, desktop: false, left: W, right: W, last: 'left' })),
    ).toEqual({ mode: 'overlay', yielding: 'right' });
  });

  it('[DOCK-T3/S1] режим считается по остающейся панели: уступка не даёт кадр overlay', () => {
    expect(choosePanelLayout(input({ viewport: 1100, left: W, right: W, last: 'right' }))).toEqual({
      mode: 'squeeze',
      yielding: 'left',
    });
  });
});

describe('[DOCK-T5] shouldSnapSettle', () => {
  it.each([
    ['squeeze -> squeeze (плавный доезд)', 'squeeze', { mode: 'squeeze', yielding: null }, false],
    [
      'squeeze -> squeeze + yield (плавный доезд)',
      'squeeze',
      { mode: 'squeeze', yielding: 'left' },
      false,
    ],
    ['overlay -> overlay (плавный доезд)', 'overlay', { mode: 'overlay', yielding: null }, false],
    [
      'squeeze -> overlay (резкое сужение через 1024px -> snap)',
      'squeeze',
      { mode: 'overlay', yielding: null },
      true,
    ],
    [
      'overlay -> squeeze (расширение через 1024px -> snap)',
      'overlay',
      { mode: 'squeeze', yielding: null },
      true,
    ],
    ['нет предыдущего режима -> без snap', null, { mode: 'squeeze', yielding: null }, false],
    ['нет открытых панелей -> без snap', 'squeeze', null, false],
  ] as const)('%s', (_name, prev, next, expected) => {
    expect(shouldSnapSettle(prev, next)).toBe(expected);
  });
});
