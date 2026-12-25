import { describe, expect, it } from 'vitest';

import {
  PREVIEW_SCROLL_DEBOUNCE_MS,
  PREVIEW_SCROLL_DURATION_MAX_MS,
  PREVIEW_SCROLL_DURATION_MIN_MS,
  PREVIEW_SCROLL_ECHO_MS,
  computeConnectorCurve,
  computeRevealScrollTop,
  easeOutCubic,
  findActiveBlockAnchor,
  interpolateScrollTop,
  previewBlockLinkMessage,
  previewBlockRectMessage,
  previewScrollMessage,
  readPreviewBlockLink,
  readPreviewBlockRect,
  readPreviewScroll,
  readPreviewScrollPayload,
  scrollDurationFor,
  scrollRatio,
  scrollTopFor,
  scrollTopForBlockAnchor,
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

  it('previewScrollMessage переносит якорь блока и валидирует его при чтении', () => {
    const msg = previewScrollMessage(0.4, { index: 2, progress: 0.75 });
    expect(readPreviewScrollPayload(msg)).toEqual({
      ratio: 0.4,
      block: { index: 2, progress: 0.75 },
    });
    expect(readPreviewScroll(msg)).toBe(0.4);
    expect(
      readPreviewScrollPayload(previewScrollMessage(0.5, { index: -1, progress: 0.2 })),
    ).toEqual({ ratio: 0.5 });
  });

  it.each([
    [0, true, { index: 0, scrollIntoView: true }],
    [3, false, { index: 3, scrollIntoView: false }],
    [null, false, { index: null, scrollIntoView: false }],
    [-2, true, { index: null, scrollIntoView: false }],
  ])('previewBlockLinkMessage(%s, scroll=%s) round-trip', (index, scrollIntoView, expected) => {
    expect(readPreviewBlockLink(previewBlockLinkMessage(index, { scrollIntoView }))).toEqual(
      expected,
    );
  });

  it('readPreviewBlockRect принимает валидный прямоугольник и отбрасывает битый', () => {
    const rect = previewBlockRectMessage({
      index: 1,
      top: 120,
      bottom: 420,
      left: 0,
      right: 390,
      viewportWidth: 390,
      viewportHeight: 844,
    });
    expect(readPreviewBlockRect(rect)).toEqual(rect);
    expect(readPreviewBlockRect({ ...rect, viewportWidth: 0 })).toBeNull();
    expect(readPreviewBlockRect({ ...rect, index: -1 })).toBeNull();
  });

  it.each([
    // Блок 1 раскрыт на 2000px (как в штатном Payload): в любой точке внутри него держимся на index=1
    [
      [
        { top: -240, height: 40 },
        { top: -200, height: 2000 },
        { top: 1800, height: 40 },
      ],
      200,
      { index: 1, progress: 0.2 },
    ],
    [
      [
        { top: -1400, height: 40 },
        { top: -1360, height: 2000 },
        { top: 640, height: 40 },
      ],
      240,
      { index: 1, progress: 0.8 },
    ],
    // Выше первого блока -> начало первого
    [
      [
        { top: 300, height: 200 },
        { top: 520, height: 200 },
      ],
      100,
      { index: 0, progress: 0 },
    ],
    // Ниже всех блоков -> конец последнего
    [
      [
        { top: -500, height: 100 },
        { top: -380, height: 100 },
      ],
      200,
      { index: 1, progress: 1 },
    ],
  ])('findActiveBlockAnchor находит активный блок %#', (rects, anchorY, expected) => {
    const res = findActiveBlockAnchor(rects, anchorY);
    expect(res?.index).toBe(expected.index);
    expect(res?.progress).toBeCloseTo(expected.progress, 4);
  });

  it.each([
    [1000, 500, 0, 800, 4000, 800],
    [1000, 500, 0.5, 800, 4000, 1050],
    [1000, 500, 1, 800, 4000, 1300],
    [0, 300, 0, 800, 4000, 0],
    [3800, 400, 1, 800, 4000, 3200],
  ])(
    'scrollTopForBlockAnchor(%s, %s, %s, %s, %s) -> %s',
    (top, height, progress, vh, sh, expected) => {
      expect(scrollTopForBlockAnchor(top, height, progress, vh, sh)).toBe(expected);
    },
  );

  it.each([
    // Уже виден в окне -> null (не дёргаем экран)
    [500, 600, 400, 800, 4000, null],
    // Ниже экрана -> подводим к верху с отступом
    [0, 1800, 400, 800, 4000, 1736],
    // Выше экрана -> подводим вверх
    [2200, 400, 300, 800, 4000, 336],
  ])('computeRevealScrollTop(cur=%s, top=%s, h=%s) -> %s', (cur, top, h, vh, sh, expected) => {
    expect(computeRevealScrollTop(cur, top, h, vh, sh)).toBe(expected);
  });

  it('computeConnectorCurve строит плавную кривую Безье вправо и влево', () => {
    const right = computeConnectorCurve({ x: 600, y: 240 }, { x: 740, y: 310 });
    expect(right.d).toBe('M 600 240 C 663 240, 677 310, 740 310');
    const left = computeConnectorCurve({ x: 740, y: 240 }, { x: 600, y: 310 });
    expect(left.d).toBe('M 740 240 C 677 240, 663 310, 600 310');
  });
});
