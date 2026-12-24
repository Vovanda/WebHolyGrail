'use client';

import { useEffect, useLayoutEffect, useState } from 'react';

import {
  PLAYER_OUTSIDE_MIN,
  laneFrame,
  lanePlayerCaptionReserve,
  type LaneFrame,
} from '@/lib/lane';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/**
 * Полотно ленты: одно на все кадры.
 *
 * @remarks
 * Рамка показа отдаётся разметке переменными: по её краям стоит метка листания,
 * счётчик и кнопки, к нижней границе прижата подпись.
 *
 * Считается рамка от формы окна, а не замеряется по разметке: замер ждал бы,
 * пока кадр появится и догрузится, и обвязка ехала бы всё это время.
 *
 * Хук общий у обеих лент: полотно - то же самое, чем бы снимок ни был открыт.
 */
export function useLaneFrame({
  open,
  zoomed,
  blur,
  isPlayer = false,
  hasCaption = false,
  hasFileButton = false,
}: {
  readonly open: boolean;
  readonly zoomed: boolean;
  /** Размытая заготовка текущего кадра, если она есть. */
  readonly blur?: string | undefined;
  /** Активный слайд - плеер (iframe, HLS или видеофайл). */
  readonly isPlayer?: boolean;
  /** У текущего слайда есть отображаемая подпись. */
  readonly hasCaption?: boolean;
  /** Показывается ли кнопка открытия файла в правом нижнем углу. */
  readonly hasFileButton?: boolean;
}): LaneFrame | null {
  const [frame, setFrame] = useState<LaneFrame | null>(null);

  useIsomorphicLayoutEffect(() => {
    if (!open) {
      setFrame((prev) => (prev === null ? prev : null));
      return undefined;
    }

    const apply = () => {
      const portal = document.querySelector<HTMLElement>('.yarl__portal');
      const viewport = {
        width: portal?.clientWidth || document.documentElement.clientWidth || window.innerWidth,
        height: portal?.clientHeight || document.documentElement.clientHeight || window.innerHeight,
      };
      const next = laneFrame({
        viewport,
        zoomed,
      });
      const captionReserve = isPlayer
        ? lanePlayerCaptionReserve({
            viewportHeight: viewport.height,
            frameBottom: next.bottom,
            hasCaption,
            hasFileButton,
            compact: next.left < PLAYER_OUTSIDE_MIN,
          })
        : 0;

      const root = document.documentElement.style;
      root.setProperty('--lane-frame-width', `${next.width}px`);
      root.setProperty('--lane-frame-height', `${next.height}px`);
      root.setProperty('--lane-frame-left', `${next.left}px`);
      root.setProperty('--lane-frame-right', `${next.right}px`);
      root.setProperty('--lane-frame-bottom', `${next.bottom}px`);
      root.setProperty('--lane-player-caption-reserve', `${captionReserve}px`);
      root.setProperty('--lane-blur', blur ? `url("${blur}")` : 'none');
      setFrame((prev) =>
        prev &&
        prev.width === next.width &&
        prev.height === next.height &&
        prev.left === next.left &&
        prev.right === next.right &&
        prev.bottom === next.bottom
          ? prev
          : next,
      );
    };

    apply();
    const rafId = window.requestAnimationFrame(apply);
    window.addEventListener('resize', apply);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', apply);
      const root = document.documentElement.style;
      for (const name of [
        '--lane-frame-width',
        '--lane-frame-height',
        '--lane-frame-left',
        '--lane-frame-right',
        '--lane-frame-bottom',
        '--lane-player-caption-reserve',
        '--lane-blur',
      ]) {
        root.removeProperty(name);
      }
    };
  }, [open, zoomed, blur, isPlayer, hasCaption, hasFileButton]);

  return frame;
}
