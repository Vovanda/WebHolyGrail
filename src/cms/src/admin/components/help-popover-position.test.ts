import { describe, expect, it } from 'vitest';

import { computeHelpPopoverPosition } from './help-popover-position';

describe('computeHelpPopoverPosition', () => {
  it.each([
    {
      name: 'обычное положение в центре формы — снизу по правому краю кнопки',
      anchor: { left: 600, right: 618, top: 200, bottom: 218 },
      viewport: { width: 1280, height: 800 },
      popover: { width: 280, height: 80 },
      expected: { left: 338, top: 224, placement: 'bottom' as const },
    },
    {
      name: 'кнопка у левого края узкой формы — кламп по левому отступу 8px',
      anchor: { left: 20, right: 38, top: 100, bottom: 118 },
      viewport: { width: 390, height: 844 },
      popover: { width: 300, height: 90 },
      expected: { left: 8, top: 124, placement: 'bottom' as const },
    },
    {
      name: 'кнопка у нижнего края экрана — разворот наверх',
      anchor: { left: 500, right: 518, top: 740, bottom: 758 },
      viewport: { width: 1280, height: 800 },
      popover: { width: 260, height: 110 },
      expected: { left: 258, top: 624, placement: 'top' as const },
    },
    {
      name: 'кнопка у самого верхнего края при высоком поповере — кламп по верхнему краю',
      anchor: { left: 200, right: 218, top: 10, bottom: 28 },
      viewport: { width: 390, height: 160 },
      popover: { width: 260, height: 180 },
      expected: { left: 8, top: 8, placement: 'bottom' as const },
    },
    {
      name: 'поповер шире экрана — прижимается к левому отступу',
      anchor: { left: 100, right: 118, top: 100, bottom: 118 },
      viewport: { width: 240, height: 480 },
      popover: { width: 320, height: 60 },
      expected: { left: 8, top: 124, placement: 'bottom' as const },
    },
  ])('$name', ({ anchor, viewport, popover, expected }) => {
    expect(computeHelpPopoverPosition(anchor, viewport, popover)).toEqual(expected);
  });
});
