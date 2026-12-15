'use client';

import {
  type MouseEvent,
  type PointerEvent,
  type TouchEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { MediaRef } from 'contracts';

import type { FrameAspect } from '@/lib/media';
import { resolveMediaUrl } from '@/lib/media';
import { cn } from '@/lib/utils';
import { PhotoLightbox } from '@/blocks/primitives/PhotoLightbox';

import { MediaImage } from './MediaImage';

/** Максимум кадров в предпросмотре карточки — чтобы полоска точек не разрасталась. */
export const MAX_SCRUB_ITEMS = 10;

/**
 * Задержка фиксации кадра (мс) при ведении мыши или пальца.
 *
 * @remarks
 * Быстрый пролёт по карточке сбрасывает таймер и не устраивает стробоскоп по
 * промежуточным фото: зритель видит исходный кадр и тот, на котором остановился
 * или задержался. При плавном ведении кадры сменяются последовательно.
 */
export const SCRUB_SETTLE_MS = 110;

/** Минимальное горизонтальное смещение пальца (px), чтобы отличить скраб от тапа. */
export const TOUCH_SCRUB_THRESHOLD_PX = 10;

export type TouchGestureAxis = 'pending' | 'horizontal' | 'vertical';

/** Определяет направление жеста пальца: до порога — тап/ожидание, иначе ось. */
export function classifyTouchGesture(
  dx: number,
  dy: number,
  threshold: number = TOUCH_SCRUB_THRESHOLD_PX,
): TouchGestureAxis {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (Math.hypot(absX, absY) < threshold) return 'pending';
  return absX >= absY ? 'horizontal' : 'vertical';
}

export interface MediaScrubItem {
  readonly media: MediaRef;
  readonly alt?: string | undefined;
}

export interface MediaScrubProps {
  readonly items: ReadonlyArray<MediaScrubItem>;
  readonly place: string;
  readonly aspect?: FrameAspect | undefined;
  readonly className?: string;
  readonly imgClassName?: string;
  readonly dotsPlacement?: 'bottom' | 'bottom-raised';
  readonly lightboxGroupId?: string | undefined;
  readonly fallbackAlt?: string;
}

/**
 * Считает индекс кадра по горизонтальному положению курсора/пальца над карточкой.
 * Вынесено чистой функцией, чтобы проверять края и нулевую ширину тестом.
 */
export function scrubIndexForX(
  clientX: number,
  rectLeft: number,
  rectWidth: number,
  count: number,
): number {
  if (count <= 1 || rectWidth <= 0) return 0;
  const ratio = Math.max(0, Math.min(0.999999, (clientX - rectLeft) / rectWidth));
  return Math.floor(ratio * count);
}

export function isMouseHoverCapable(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

interface TouchTrack {
  startX: number;
  startY: number;
  axis: TouchGestureAxis;
  scrubbed: boolean;
}

/**
 * MediaScrub — плавная смена фото карточки движением мыши или проведением пальца
 * слева направо с точками-индикаторами по нижнему краю.
 *
 * @remarks
 * - **Защита от стробоскопа:** смена кадра происходит через интервал `SCRUB_SETTLE_MS`
 *   (110 мс), поэтому быстрый пролёт курсора или пальца не мелькает всеми кадрами.
 * - **Сенсорные экраны:** скраб включается только при горизонтальном ведении пальца
 *   (>10 px). Вертикальный скролл не блокируется, а одиночный тап не меняет кадр
 *   и сразу открывает карточку без мерцания.
 * - **Растворение:** предыдущий кадр остаётся непрозрачной подложкой, пока новый
 *   плавно растворяется поверх него (`opacity` + лёгкий микро-масштаб, 300 мс).
 * - До первого взаимодействия загружается только первый кадр (R7).
 */
export function MediaScrub({
  items,
  place,
  aspect,
  className,
  imgClassName,
  dotsPlacement = 'bottom',
  lightboxGroupId,
  fallbackAlt = '',
}: MediaScrubProps) {
  const visible = items.slice(0, MAX_SCRUB_ITEMS);
  const frameRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [prevActive, setPrevActive] = useState(0);
  const [engaged, setEngaged] = useState(false);

  const activeRef = useRef(0);
  const pendingIdxRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const touchRef = useRef<TouchTrack | null>(null);
  const suppressClickUntilRef = useRef(0);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  if (visible.length === 0) return null;

  const isMulti = visible.length > 1;

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    pendingIdxRef.current = null;
  };

  const commitActive = (next: number) => {
    if (next === activeRef.current) return;
    setPrevActive(activeRef.current);
    activeRef.current = next;
    setActive(next);
  };

  const scheduleActive = (next: number) => {
    if (next === activeRef.current) {
      clearTimer();
      return;
    }
    if (pendingIdxRef.current === next && timerRef.current !== null) return;
    clearTimer();
    pendingIdxRef.current = next;
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      pendingIdxRef.current = null;
      commitActive(next);
    }, SCRUB_SETTLE_MS);
  };

  const indexForClientX = (clientX: number): number | null => {
    const el = frameRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return scrubIndexForX(clientX, rect.left, rect.width, visible.length);
  };

  const updateFromPointer = (event: PointerEvent<HTMLDivElement>) => {
    if (!isMulti || event.pointerType !== 'mouse' || !isMouseHoverCapable()) return;
    if (!engaged) setEngaged(true);
    const next = indexForClientX(event.clientX);
    if (next !== null) scheduleActive(next);
  };

  const handleLeave = (event: PointerEvent<HTMLDivElement>) => {
    if (!isMulti || event.pointerType !== 'mouse') return;
    clearTimer();
    commitActive(0);
  };

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    if (!isMulti || event.touches.length !== 1) return;
    const touch = event.touches[0]!;
    touchRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      axis: 'pending',
      scrubbed: false,
    };
  };

  const handleTouchMove = (event: TouchEvent<HTMLDivElement>) => {
    const track = touchRef.current;
    if (!isMulti || !track || event.touches.length !== 1) return;
    const touch = event.touches[0]!;

    if (track.axis === 'pending') {
      const axis = classifyTouchGesture(touch.clientX - track.startX, touch.clientY - track.startY);
      if (axis === 'pending') return;
      track.axis = axis;
    }

    if (track.axis !== 'horizontal') return;

    track.scrubbed = true;
    if (!engaged) setEngaged(true);
    const next = indexForClientX(touch.clientX);
    if (next !== null) scheduleActive(next);
  };

  const handleTouchEnd = () => {
    const track = touchRef.current;
    touchRef.current = null;
    if (!track || !track.scrubbed) return;

    // Если палец отпустили до истечения интервала — фиксируем кадр в точке остановки
    // и гасим синтетический click, чтобы свайп не открывал карточку.
    const pending = pendingIdxRef.current;
    clearTimer();
    if (pending !== null) commitActive(pending);
    suppressClickUntilRef.current = Date.now() + 400;
  };

  const handleTouchCancel = () => {
    touchRef.current = null;
    clearTimer();
  };

  const handleClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    if (Date.now() < suppressClickUntilRef.current) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const layerClass = (idx: number, isBase: boolean) => {
    const isCurrent = idx === active;
    const isUnderlay = idx === prevActive && prevActive !== active;
    return cn(
      isBase ? 'relative h-full w-full' : 'pointer-events-none absolute inset-0 h-full w-full',
      'transition-[opacity,transform] duration-300 ease-out will-change-[opacity,transform]',
      'motion-reduce:transition-none motion-reduce:scale-100',
      isCurrent
        ? 'z-[2] opacity-100 scale-100'
        : isUnderlay
          ? 'z-[1] opacity-100 scale-100'
          : 'z-0 opacity-0 scale-[1.015]',
    );
  };

  const content = (
    <div
      ref={frameRef}
      data-part="media-scrub"
      onPointerEnter={updateFromPointer}
      onPointerMove={updateFromPointer}
      onPointerLeave={handleLeave}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchCancel}
      onClickCapture={handleClickCapture}
      className={cn('relative overflow-hidden', isMulti && 'touch-pan-y', className)}
    >
      {/* Первый кадр всегда в потоке: при незафиксированной высоте (портрет 4:5) задаёт форму места. */}
      <div className={isMulti && engaged ? layerClass(0, true) : 'relative h-full w-full'}>
        <MediaImage
          media={visible[0]!.media}
          place={place}
          aspect={aspect}
          alt={visible[0]!.alt ?? fallbackAlt}
          zoom={false}
          {...(imgClassName !== undefined ? { className: imgClassName } : {})}
        />
      </div>

      {/* Остальные кадры монтируются при первом взаимодействии и плавно растворяются поверх предыдущего. */}
      {isMulti &&
        engaged &&
        visible.slice(1).map((item, offset) => {
          const idx = offset + 1;
          const isCurrent = idx === active;
          return (
            <div key={idx} aria-hidden={!isCurrent} className={layerClass(idx, false)}>
              <MediaImage
                media={item.media}
                place={place}
                aspect={aspect}
                alt={item.alt ?? fallbackAlt}
                loading="eager"
                zoom={false}
                {...(imgClassName !== undefined ? { className: imgClassName } : {})}
              />
            </div>
          );
        })}

      {isMulti && (
        <span
          data-part="media-scrub-dots"
          aria-hidden="true"
          className={cn(
            'inline-flex pointer-events-none absolute left-1/2 z-[3] -translate-x-1/2',
            'items-center gap-1 rounded-full bg-black/40 px-2 py-1 backdrop-blur-sm',
            dotsPlacement === 'bottom-raised' ? 'bottom-12 max-md:bottom-10' : 'bottom-2.5',
          )}
        >
          {visible.map((_, idx) => (
            <span
              key={idx}
              data-active={idx === active ? 'true' : undefined}
              className={cn(
                'h-1.5 rounded-full transition-all duration-300 ease-out',
                idx === active ? 'w-3 bg-white' : 'w-1.5 bg-white/55',
              )}
            />
          ))}
        </span>
      )}
    </div>
  );

  if (!lightboxGroupId) return content;

  const lbSlides = items
    .map((it) => ({ src: resolveMediaUrl(it.media) ?? '', alt: it.alt ?? fallbackAlt }))
    .filter((s) => Boolean(s.src));

  if (lbSlides.length === 0) return content;

  return (
    <PhotoLightbox slides={lbSlides} groupId={lightboxGroupId}>
      {(open) => (
        <button
          type="button"
          onClick={() => open(active)}
          aria-label={`Увеличить: ${visible[active]?.alt ?? fallbackAlt}`}
          className="m-0 block h-full w-full cursor-zoom-in border-0 bg-transparent p-0 text-left"
        >
          {content}
        </button>
      )}
    </PhotoLightbox>
  );
}
