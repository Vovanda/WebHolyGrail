import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { laneStyles } from './lane-look';
import { LaneOverlay } from './LaneOverlay';
import type { Shot } from './types';

function makeShot(overrides: Partial<Shot> = {}): Shot {
  return {
    src: 'https://site.ru/media/poster.webp',
    set: [],
    file: 'https://site.ru/media/poster.webp',
    blur: '',
    alt: 'Кадр',
    title: 'Название',
    note: 'Описание кадра',
    mimeType: 'image/webp',
    stream: null,
    embedUrl: null,
    width: 1280,
    height: 720,
    ...overrides,
  };
}

describe('LaneOverlay', () => {
  it.each([
    {
      name: 'фото показывает кнопку файла и оставляет место под неё в подписи',
      shot: makeShot(),
      isPlayer: false,
      expectFileBtn: true,
      expectBottomZero: false,
      expectPb16: true,
    },
    {
      name: 'сырой mp4 показывает кнопку файла и прижимает слой к низу окна',
      shot: makeShot({
        file: 'https://site.ru/media/clip.mp4',
        mimeType: 'video/mp4',
      }),
      isPlayer: true,
      expectFileBtn: true,
      expectBottomZero: true,
      expectPb16: true,
    },
    {
      name: 'HLS скрывает кнопку файла и убирает pb-16 у подписи',
      shot: makeShot({
        mimeType: 'video/mp4',
        stream: '/internal/video/manifest/89',
      }),
      isPlayer: true,
      expectFileBtn: false,
      expectBottomZero: true,
      expectPb16: false,
    },
    {
      name: 'iframe скрывает кнопку файла и убирает pb-16 у подписи',
      shot: makeShot({
        embedUrl: 'https://rutube.ru/play/embed/1',
      }),
      isPlayer: true,
      expectFileBtn: false,
      expectBottomZero: true,
      expectPb16: false,
    },
  ])('$name', ({ shot, isPlayer, expectFileBtn, expectBottomZero, expectPb16 }) => {
    const html = renderToStaticMarkup(<LaneOverlay shot={shot} isPlayer={isPlayer} />);

    if (expectFileBtn) {
      expect(html).toContain('aria-label="Открыть файл 1280 × 720"');
    } else {
      expect(html).not.toContain('Открыть файл');
    }

    if (expectBottomZero) {
      expect(html).toContain('bottom-0');
    } else {
      expect(html).not.toContain('bottom-0');
    }

    if (expectPb16) {
      expect(html).toContain('pb-16');
    } else {
      expect(html).not.toContain('pb-16');
    }

    expect(html).toContain('var(--color-lane-caption-scrim)');
  });

  it('компактные стрелки плеера центрируются с учётом резерва под подпись', () => {
    const compact = laneStyles('player-compact');
    expect(compact.navigationPrev.top).toContain('--lane-player-caption-reserve');
    expect(compact.navigationNext.top).toContain('--lane-player-caption-reserve');
  });
});
