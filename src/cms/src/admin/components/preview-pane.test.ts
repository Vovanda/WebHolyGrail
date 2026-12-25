import { describe, expect, it } from 'vitest';

import {
  DEFAULT_PREVIEW_PANE_STATE,
  DEFAULT_PREVIEW_WIDTH_PCT,
  MAX_PREVIEW_WIDTH_PCT,
  MIN_PREVIEW_WIDTH_PCT,
  clampPreviewWidth,
  computeVisiblePaneHeight,
  computeWidthPctFromPointer,
  parsePreviewPaneState,
  serializePreviewPaneState,
  stepPreviewWidth,
} from './preview-pane';

describe('preview-pane', () => {
  it.each([
    [50, 50],
    [10, MIN_PREVIEW_WIDTH_PCT],
    [95, MAX_PREVIEW_WIDTH_PCT],
    [33.34, 33.3],
    [Number.NaN, DEFAULT_PREVIEW_WIDTH_PCT],
    [Number.POSITIVE_INFINITY, DEFAULT_PREVIEW_WIDTH_PCT],
  ])('clampPreviewWidth(%s) -> %s', (input, expected) => {
    expect(clampPreviewWidth(input)).toBe(expected);
  });

  it.each([
    [500, 0, 1000, 'right', 50],
    [300, 0, 1000, 'right', 70],
    [300, 0, 1000, 'left', 30],
    [100, 100, 1000, 'right', MAX_PREVIEW_WIDTH_PCT],
    [100, 100, 1000, 'left', MIN_PREVIEW_WIDTH_PCT],
    [400, 0, 0, 'right', DEFAULT_PREVIEW_WIDTH_PCT],
  ] as const)(
    'computeWidthPctFromPointer(%s, %s, %s, %s) -> %s',
    (clientX, left, width, side, expected) => {
      expect(computeWidthPctFromPointer(clientX, left, width, side)).toBe(expected);
    },
  );

  it.each([
    [50, 'ArrowLeft', 'right', 52],
    [50, 'ArrowRight', 'right', 48],
    [50, 'ArrowLeft', 'left', 48],
    [50, 'ArrowRight', 'left', 52],
    [MAX_PREVIEW_WIDTH_PCT, 'ArrowLeft', 'right', MAX_PREVIEW_WIDTH_PCT],
    [MIN_PREVIEW_WIDTH_PCT, 'ArrowRight', 'right', MIN_PREVIEW_WIDTH_PCT],
  ] as const)('stepPreviewWidth(%s, %s, %s) -> %s', (current, key, side, expected) => {
    expect(stepPreviewWidth(current, key, side)).toBe(expected);
  });

  it.each([
    [null, DEFAULT_PREVIEW_PANE_STATE],
    ['{broken', DEFAULT_PREVIEW_PANE_STATE],
    ['{"widthPct":60,"side":"left"}', { widthPct: 60, side: 'left' }],
    ['{"widthPct":5,"side":"top"}', { widthPct: MIN_PREVIEW_WIDTH_PCT, side: 'right' }],
    ['{"widthPct":"wide","side":"left"}', { widthPct: DEFAULT_PREVIEW_WIDTH_PCT, side: 'left' }],
  ] as const)('parsePreviewPaneState(%s)', (raw, expected) => {
    expect(parsePreviewPaneState(raw)).toEqual(expected);
  });

  it('serializePreviewPaneState round-trips clamped values', () => {
    const raw = serializePreviewPaneState({ widthPct: 90, side: 'left' });
    expect(parsePreviewPaneState(raw)).toEqual({ widthPct: MAX_PREVIEW_WIDTH_PCT, side: 'left' });
  });

  it.each([
    [900, 136, 240, 764],
    [900, 38, 240, 862],
    [900, -10, 240, 900],
    [400, 300, 240, 240],
    [Number.NaN, 100, 240, 240],
  ])('computeVisiblePaneHeight(%s, %s, %s) -> %s', (vh, top, minH, expected) => {
    expect(computeVisiblePaneHeight(vh, top, minH)).toBe(expected);
  });
});
