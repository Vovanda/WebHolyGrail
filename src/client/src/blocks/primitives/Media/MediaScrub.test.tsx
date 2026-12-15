import type { MediaDoc } from 'contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import {
  classifyTouchGesture,
  MediaScrub,
  SCRUB_SETTLE_MS,
  scrubIndexForX,
  TOUCH_SCRUB_THRESHOLD_PX,
} from './MediaScrub';

function makePhoto(id: string): MediaDoc {
  return {
    id,
    url: `https://cdn.example.com/media/item-${id}.webp`,
    alt: `Кадр ${id}`,
    width: 800,
    height: 1000,
  } as unknown as MediaDoc;
}

describe('scrubIndexForX', () => {
  it('возвращает 0 на левом краю, средний индекс в середине и последний у правого края', () => {
    expect(scrubIndexForX(100, 100, 300, 3)).toBe(0);
    expect(scrubIndexForX(250, 100, 300, 3)).toBe(1);
    expect(scrubIndexForX(399, 100, 300, 3)).toBe(2);
    expect(scrubIndexForX(450, 100, 300, 3)).toBe(2);
    expect(scrubIndexForX(50, 100, 300, 3)).toBe(0);
  });

  it('безопасно даёт 0 при одном кадре или нулевой ширине', () => {
    expect(scrubIndexForX(200, 100, 300, 1)).toBe(0);
    expect(scrubIndexForX(200, 100, 0, 4)).toBe(0);
  });
});

describe('classifyTouchGesture', () => {
  it('до порога смещения считает касание тапом (pending) — кадр не мерцает', () => {
    expect(classifyTouchGesture(0, 0)).toBe('pending');
    expect(classifyTouchGesture(5, 3)).toBe('pending');
    expect(classifyTouchGesture(-6, 6)).toBe('pending');
  });

  it('распознаёт горизонтальный скраб и вертикальный скролл после порога', () => {
    expect(classifyTouchGesture(TOUCH_SCRUB_THRESHOLD_PX, 2)).toBe('horizontal');
    expect(classifyTouchGesture(-18, 5)).toBe('horizontal');
    expect(classifyTouchGesture(3, 15)).toBe('vertical');
    expect(classifyTouchGesture(4, -20)).toBe('vertical');
  });

  it('держит адекватный интервал фиксации против стробоскопа', () => {
    expect(SCRUB_SETTLE_MS).toBeGreaterThanOrEqual(80);
    expect(SCRUB_SETTLE_MS).toBeLessThanOrEqual(160);
  });
});

describe('MediaScrub SSR', () => {
  it('для одного фото не рисует точки и лишний скраб', () => {
    const html = renderToStaticMarkup(
      <MediaScrub items={[{ media: makePhoto('1'), alt: 'Фото 1' }]} place="400px" />,
    );

    expect(html).toContain('item-1.webp');
    expect(html).not.toContain('data-part="media-scrub-dots"');
    expect(html).not.toContain('touch-pan-y');
  });

  it('для нескольких фото рисует точки на всех устройствах, touch-pan-y и только первый кадр в SSR', () => {
    const html = renderToStaticMarkup(
      <MediaScrub
        items={[
          { media: makePhoto('1'), alt: 'Фото 1' },
          { media: makePhoto('2'), alt: 'Фото 2' },
          { media: makePhoto('3'), alt: 'Фото 3' },
        ]}
        place="400px"
      />,
    );

    expect(html).toContain('item-1.webp');
    expect(html).not.toContain('item-2.webp');
    expect(html).toContain('data-part="media-scrub-dots"');
    expect(html).toContain('inline-flex');
    expect(html).toContain('touch-pan-y');
    expect(html.match(/data-active="true"/g)).toHaveLength(1);
  });
});
