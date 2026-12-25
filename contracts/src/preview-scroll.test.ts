import { describe, expect, it } from 'vitest';

import {
  PREVIEW_SCROLL_DEBOUNCE_MS,
  PREVIEW_SCROLL_DURATION_MAX_MS,
  PREVIEW_SCROLL_DURATION_MIN_MS,
  PREVIEW_SCROLL_ECHO_MS,
  easeOutCubic,
  interpolateScrollTop,
  previewScrollMessage,
  readPreviewScroll,
  scrollDurationFor,
  scrollRatio,
  scrollTopFor,
  shouldSyncScroll,
} from './preview-scroll';

describe('прокрутка предпросмотра', () => {
  it('форма на середине - доля половина', () => {
    expect(scrollRatio(500, 2000, 1000)).toBe(0.5);
  });

  it('края совпадают: начало и конец', () => {
    expect(scrollRatio(0, 2000, 1000)).toBe(0);
    expect(scrollRatio(1000, 2000, 1000)).toBe(1);
    expect(scrollTopFor(1, 5000, 900)).toBe(4100);
  });

  it('страница другой длины встаёт на ту же долю', () => {
    expect(scrollTopFor(0.5, 5000, 900)).toBe(2050);
  });

  it('короткая страница без прокрутки стоит в начале', () => {
    expect(scrollRatio(0, 800, 1000)).toBe(0);
    expect(scrollTopFor(0.7, 800, 1000)).toBe(0);
  });

  it('сообщение читается обратно, доля зажата в 0..1', () => {
    expect(readPreviewScroll(previewScrollMessage(0.3))).toBe(0.3);
    expect(readPreviewScroll(previewScrollMessage(1.4))).toBe(1);
  });

  it('чужое и испорченное сообщение не прокручивает', () => {
    expect(readPreviewScroll({ type: 'payload-live-preview', ratio: 0.5 })).toBeNull();
    expect(readPreviewScroll({ type: 'whg-preview-scroll', ratio: 'half' })).toBeNull();
    expect(readPreviewScroll('whg-preview-scroll')).toBeNull();
  });

  it('константы задержки и подавления эха заданы корректно', () => {
    expect(PREVIEW_SCROLL_DEBOUNCE_MS).toBe(320);
    expect(PREVIEW_SCROLL_ECHO_MS).toBe(350);
    expect(PREVIEW_SCROLL_DURATION_MIN_MS).toBe(480);
    expect(PREVIEW_SCROLL_DURATION_MAX_MS).toBe(950);
  });

  it.each([
    [100, 100, 4, false],
    [100, 103.9, 4, false],
    [100, 104, 4, true],
    [104, 100, 4, true],
    [Number.NaN, 100, 4, false],
    [100, Number.POSITIVE_INFINITY, 4, false],
  ])('shouldSyncScroll(%s, %s, %s) -> %s', (currentTop, targetTop, minDelta, expected) => {
    expect(shouldSyncScroll(currentTop, targetTop, minDelta)).toBe(expected);
  });

  it.each([
    [-0.5, 0],
    [0, 0],
    [0.5, 0.875],
    [1, 1],
    [1.5, 1],
  ])('easeOutCubic(%s) -> %s', (progress, expected) => {
    expect(easeOutCubic(progress)).toBeCloseTo(expected, 6);
  });

  it.each([
    [0, 480],
    [-100, 480],
    [1200, 715],
    [2400, 950],
    [6000, 950],
    [Number.NaN, 480],
  ])('scrollDurationFor(%s) -> %s', (distance, expected) => {
    expect(scrollDurationFor(distance)).toBe(expected);
  });

  it.each([
    [0, 1000, 0, 0],
    [0, 1000, 0.5, 875],
    [1000, 0, 0.5, 125],
    [200, 800, 1, 800],
  ])('interpolateScrollTop(%s, %s, %s) -> %s', (from, to, progress, expected) => {
    expect(interpolateScrollTop(from, to, progress)).toBe(expected);
  });
});
