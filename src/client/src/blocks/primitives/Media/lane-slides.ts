import type { Slide } from 'yet-another-react-lightbox';

import { laneSources } from '@/lib/lane';

import type { Shot } from './types';

/**
 * Слайды ленты, собранные из кадров страницы.
 *
 * @remarks
 * Кадр превращается в слайд по своему источнику. Внешний ролик идёт iframe-ом
 * чужого плеера, нарезанная запись - через hls.js, mp4 до нарезки - штатным
 * video-слайдом YARL, всё остальное - снимком. Порядок проверки важен: embed и
 * HLS идут раньше `video/*`, потому что у нарезанной записи mimeType тоже видео,
 * но играть её штатным `<video>` нельзя - там шифрование.
 */
export function slidesOf(shots: readonly Shot[]): Slide[] {
  return shots.map((item): Slide => {
    if (item.embedUrl) {
      return {
        type: 'iframe',
        src: item.embedUrl,
        ...(item.src ? { poster: item.src } : {}),
        width: item.width,
        height: item.height,
      };
    }
    if (item.stream) {
      return {
        type: 'hls',
        src: item.stream,
        ...(item.src ? { poster: item.src } : {}),
        width: item.width,
        height: item.height,
      };
    }
    // Запись отличается от снимка типом: в ленте она играет, а не листается
    // как картинка. Источник - полный файл, постер - кадр, что уже стоял
    // на странице (он лежит в кеше и не требует повторного похода в сеть).
    if (item.mimeType?.startsWith('video/')) {
      return {
        type: 'video',
        sources: [{ src: item.file, type: item.mimeType }],
        ...(item.src ? { poster: item.src } : {}),
        width: item.width,
        height: item.height,
      };
    }
    return {
      src: item.src,
      alt: item.alt,
      // Набор уходит в ленту целиком: подходящий выберет экран зрителя.
      ...(item.set.length > 1 ? { srcSet: laneSources(item.set, item) } : {}),
    };
  });
}
