import { describe, expect, it } from 'vitest';

import { classifyResize, settledViewportWidth } from './useViewportSync';

describe('classifyResize', () => {
  it.each([
    // [название, зум, ширина изменилась, мышь, действие]
    [
      'изменилась только высота (DevTools снизу, адресная строка) - ничего',
      false,
      false,
      true,
      'ignore',
    ],
    ['только высота на телефоне - ничего', false, false, false, 'ignore'],
    ['окно тянут мышью - заморозка', false, true, true, 'freeze'],
    ['зум Ctrl +/- (меняется ширина и DPR) - сразу по новой ширине', true, true, true, 'reflow'],
    [
      'переезд на монитор с другим масштабом без смены CSS-ширины - пересчёт',
      true,
      false,
      true,
      'reflow',
    ],
    ['поворот сенсорного экрана - сразу, без заморозки', false, true, false, 'reflow'],
  ] as const)('%s', (_name, zoomed, widthChanged, finePointer, action) => {
    expect(classifyResize({ zoomed, widthChanged, finePointer })).toBe(action);
  });
});

describe('settledViewportWidth', () => {
  it.each([
    [1250, 15, 1235],
    [1250, 0, 1250],
    [1250, -5, 1250],
    [10, 15, 0],
  ])('root=%d, gutter=%d -> %d', (rootWidth, gutter, expected) => {
    expect(settledViewportWidth(rootWidth, gutter)).toBe(expected);
  });
});
