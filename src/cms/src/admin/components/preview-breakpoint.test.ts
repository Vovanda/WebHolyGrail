import { describe, expect, it } from 'vitest';

import {
  DEFAULT_PREVIEW_BREAKPOINT,
  computePreviewDeviceVars,
  defaultZoomForBreakpoint,
} from './preview-breakpoint';

describe('preview-breakpoint', () => {
  it('дефолтный брейкпоинт - телефон', () => {
    expect(DEFAULT_PREVIEW_BREAKPOINT).toBe('mobile');
  });

  it.each([
    ['mobile', 1],
    ['desktop', 0.5],
    ['tablet', null],
    ['responsive', null],
    ['custom', null],
    [undefined, null],
  ])('defaultZoomForBreakpoint(%s) -> %s', (breakpoint, expected) => {
    expect(defaultZoomForBreakpoint(breakpoint)).toBe(expected);
  });

  it.each([
    [1440, 0.5, { deviceWidthPx: 1440, visualWidthPx: 720, zoom: 0.5 }],
    [1440, 1, { deviceWidthPx: 1440, visualWidthPx: 1440, zoom: 1 }],
    [390, 1, { deviceWidthPx: 390, visualWidthPx: 390, zoom: 1 }],
    [834, 0.75, { deviceWidthPx: 834, visualWidthPx: 626, zoom: 0.75 }],
    [1440, undefined, { deviceWidthPx: 1440, visualWidthPx: 1440, zoom: 1 }],
    [1440, 0, { deviceWidthPx: 1440, visualWidthPx: 1440, zoom: 1 }],
    [0, 1, null],
    [-10, 1, null],
    [undefined, 1, null],
  ])('computePreviewDeviceVars(%s, %s)', (width, zoom, expected) => {
    expect(computePreviewDeviceVars(width, zoom)).toEqual(expected);
  });
});
