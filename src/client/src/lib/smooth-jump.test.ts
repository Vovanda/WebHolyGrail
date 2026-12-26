import { describe, expect, it } from 'vitest';
import { isSmoothJumpEnabled, SMOOTH_JUMP_KEY } from 'contracts';

import {
  clampJumpTarget,
  easeInCubic,
  easeInOutCubic,
  easeOutCubic,
  shouldUseJumpBlur,
} from './smooth-jump';

describe('smooth-jump', () => {
  it.each([
    { toggles: undefined, expected: true, label: 'без toggles -> включено по умолчанию' },
    { toggles: {}, expected: true, label: 'без ключа ui.smoothJump -> включено по умолчанию' },
    { toggles: { [SMOOTH_JUMP_KEY]: true }, expected: true, label: 'явно true -> включено' },
    { toggles: { [SMOOTH_JUMP_KEY]: false }, expected: false, label: 'явно false -> выключено' },
  ])('isSmoothJumpEnabled: $label', ({ toggles, expected }) => {
    expect(isSmoothJumpEnabled(toggles)).toBe(expected);
  });

  it.each([
    { distance: 0, h: 800, expected: false },
    { distance: 800, h: 800, expected: false },
    { distance: 1600, h: 800, expected: false },
    { distance: -1600, h: 800, expected: false },
    { distance: 1601, h: 800, expected: true },
    { distance: -2400, h: 800, expected: true },
    { distance: 5000, h: 0, expected: false },
  ])('shouldUseJumpBlur($distance, $h) -> $expected', ({ distance, h, expected }) => {
    expect(shouldUseJumpBlur(distance, h)).toBe(expected);
  });

  it('ограничивает координату прыжка в пределах [0, maxScroll] и держит граничные значения кривых', () => {
    expect(clampJumpTarget(-50, 2000)).toBe(0);
    expect(clampJumpTarget(500, 2000)).toBe(500);
    expect(clampJumpTarget(9999, 2000)).toBe(2000);
    expect(clampJumpTarget(100, -10)).toBe(0);

    expect(easeInCubic(0)).toBe(0);
    expect(easeInCubic(1)).toBe(1);
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBe(0.5);
    expect(easeInOutCubic(1)).toBe(1);
  });
});
