import { describe, expect, it } from 'vitest';

import { PANEL_MOTION_FALLBACK_MS, parseMotionMs } from './motion';

describe('parseMotionMs', () => {
  it.each([
    ['520ms', 520],
    [' 3000ms ', 3000],
    ['0.52s', 520],
    ['2s', 2000],
    ['', PANEL_MOTION_FALLBACK_MS],
    ['abc', PANEL_MOTION_FALLBACK_MS],
    ['0ms', PANEL_MOTION_FALLBACK_MS],
    ['-100ms', PANEL_MOTION_FALLBACK_MS],
    ['520', PANEL_MOTION_FALLBACK_MS],
  ])('%j -> %d мс', (raw, ms) => {
    expect(parseMotionMs(raw)).toBe(ms);
  });
});
