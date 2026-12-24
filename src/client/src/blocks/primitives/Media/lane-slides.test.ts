import { describe, expect, it } from 'vitest';

import { slidesOf } from './lane-slides';
import type { Shot } from './types';

const shot = (overrides: Partial<Shot>): Shot => ({
  src: 'https://site.ru/media/frame.webp',
  set: [
    { url: 'https://site.ru/media/frame-400.webp', width: 400 },
    { url: 'https://site.ru/media/frame-1200.webp', width: 1200 },
  ],
  file: 'https://site.ru/media/original.webp',
  blur: '',
  alt: 'Кадр',
  title: '',
  note: '',
  mimeType: null,
  stream: null,
  embedUrl: null,
  width: 1200,
  height: 900,
  ...overrides,
});

describe('slidesOf: кадр в слайд ленты по источнику', () => {
  it('снимок без источника идёт image-слайдом (без type) с набором', () => {
    const [slide] = slidesOf([shot({})]);
    expect(slide).toMatchObject({ src: 'https://site.ru/media/frame.webp' });
    expect(slide).not.toHaveProperty('type');
    expect(slide).toHaveProperty('srcSet');
  });

  it('mp4 без нарезки идёт file-слайдом: источник - файл, постер - кадр страницы', () => {
    const [slide] = slidesOf([
      shot({ mimeType: 'video/mp4', file: 'https://site.ru/media/rec.mp4' }),
    ]);
    expect(slide).toMatchObject({
      type: 'file',
      src: 'https://site.ru/media/rec.mp4',
      mimeType: 'video/mp4',
      poster: 'https://site.ru/media/frame.webp',
      width: 1200,
      height: 900,
    });
  });

  it('нарезанная запись (HLS) идёт hls-слайдом, а не file', () => {
    const [slide] = slidesOf([
      shot({
        mimeType: 'video/mp4',
        file: 'https://site.ru/media/rec.mp4',
        stream: '/internal/video/manifest/7',
      }),
    ]);
    expect(slide).toMatchObject({ type: 'hls', src: '/internal/video/manifest/7' });
  });

  it('внешний ролик открывается iframe-ом чужого плеера', () => {
    const [slide] = slidesOf([
      shot({
        embedUrl: 'https://vk.com/video_ext.php?oid=-1&id=1',
      }),
    ]);
    expect(slide).toMatchObject({
      type: 'iframe',
      src: 'https://vk.com/video_ext.php?oid=-1&id=1',
      poster: 'https://site.ru/media/frame.webp',
    });
  });

  it('embed главнее нарезки и файла: порядок источников держится', () => {
    const [slide] = slidesOf([
      shot({
        mimeType: 'video/mp4',
        file: 'https://site.ru/media/rec.mp4',
        stream: '/internal/video/manifest/7',
        embedUrl: 'https://rutube.ru/play/embed/1',
      }),
    ]);
    expect(slide).toMatchObject({ type: 'iframe' });
  });

  it('соседние источники не протекают: фото остаётся фото', () => {
    const [first, second] = slidesOf([
      shot({ embedUrl: 'https://vk.com/video_ext.php?oid=-1&id=1' }),
      shot({}),
    ]);
    expect(first).toMatchObject({ type: 'iframe' });
    expect(second).toMatchObject({ src: 'https://site.ru/media/frame.webp' });
    expect(second).not.toHaveProperty('type');
  });
});
