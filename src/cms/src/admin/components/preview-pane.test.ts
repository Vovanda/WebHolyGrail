import { describe, expect, it } from 'vitest';

import {
  DEFAULT_PREVIEW_PANE_STATE,
  DEFAULT_PREVIEW_WIDTH_PCT,
  MAX_PREVIEW_WIDTH_PCT,
  MIN_PREVIEW_WIDTH_PCT,
  PREVIEW_MODAL_MAX_WIDTH,
  clampPreviewWidth,
  computeVisiblePaneHeight,
  computeWidthPctFromPointer,
  isNarrowPreviewViewport,
  parsePreviewPaneState,
  serializePreviewPaneState,
  shouldAutoCloseNarrowPreview,
  shouldClosePreviewOnEscape,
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

  it.each([
    [390, true],
    [768, true],
    [PREVIEW_MODAL_MAX_WIDTH, true],
    [PREVIEW_MODAL_MAX_WIDTH + 1, false],
    [1440, false],
    [0, false],
    [-100, false],
    [Number.NaN, false],
  ])('isNarrowPreviewViewport(%s) -> %s', (width, expected) => {
    expect(isNarrowPreviewViewport(width)).toBe(expected);
  });

  it.each([
    [390, true, false, true],
    [768, true, false, true],
    [390, true, true, false],
    [390, false, false, false],
    [1440, true, false, false],
  ])('shouldAutoCloseNarrowPreview(%s, %s, %s) -> %s', (width, isPreviewing, handled, expected) => {
    expect(shouldAutoCloseNarrowPreview(width, isPreviewing, handled)).toBe(expected);
  });

  it.each([
    [{ key: 'Escape', viewportWidth: 390, isPreviewOpen: true, hasNestedOverlay: false }, true],
    [{ key: 'Escape', viewportWidth: 1024, isPreviewOpen: true, hasNestedOverlay: false }, true],
    [{ key: 'Escape', viewportWidth: 1440, isPreviewOpen: true, hasNestedOverlay: false }, false],
    [{ key: 'Escape', viewportWidth: 390, isPreviewOpen: false, hasNestedOverlay: false }, false],
    [{ key: 'Escape', viewportWidth: 390, isPreviewOpen: true, hasNestedOverlay: true }, false],
    [{ key: 'Enter', viewportWidth: 390, isPreviewOpen: true, hasNestedOverlay: false }, false],
  ])('shouldClosePreviewOnEscape(%o) -> %s', (opts, expected) => {
    expect(shouldClosePreviewOnEscape(opts)).toBe(expected);
  });
});
