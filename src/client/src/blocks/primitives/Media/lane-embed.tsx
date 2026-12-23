'use client';

import { useEffect, useRef } from 'react';
import type { GenericSlide, Plugin, PluginProps } from 'yet-another-react-lightbox';
import { clsx, cssClass } from 'yet-another-react-lightbox';

import { attachStream } from '@/blocks/primitives/Video/backdrop-stream';

/*
  Слайды, которые лента играет, а не листает как картинку.

  Родной video-слайд YARL умеет mp4. Внешних плееров (YouTube/VK/Rutube) и
  собственной HLS-нарезки он не знает, а они - обычный контент сайта. Поэтому
  два своих типа: `iframe` для чужого плеера и `hls` для зашифрованной нарезки.
 */

/** Внешний плеер: ролик встроен iframe-ом со своей панелью. */
export interface SlideIframe extends GenericSlide {
  type: 'iframe';
  src: string;
  poster?: string;
  width?: number;
  height?: number;
}

/** WHG-нарезка: манифест играется через hls.js с загрузчиком ключа. */
export interface SlideHls extends GenericSlide {
  type: 'hls';
  src: string;
  poster?: string;
  width?: number;
  height?: number;
}

declare module 'yet-another-react-lightbox' {
  interface SlideTypes {
    iframe: SlideIframe;
    hls: SlideHls;
  }
}

/** Кадр-заглушка для соседних слайдов: грузить чужой iframe заранее незачем. */
function Poster({ src }: { readonly src: string | undefined }) {
  if (!src) return <div className={cssClass('yarl__flex_center')} />;
  return (
    <div
      className={clsx(cssClass('yarl__flex_center'), 'lane-embed-poster')}
      style={{ backgroundImage: `url("${src}")` }}
    />
  );
}

function IframeSlide({ slide, offset }: { readonly slide: SlideIframe; readonly offset: number }) {
  if (offset !== 0) return <Poster src={slide.poster} />;
  return (
    <div className={clsx(cssClass('embed_container'), cssClass('yarl__flex_center'))}>
      <iframe
        className="lane-embed-media"
        src={slide.src}
        title=""
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </div>
  );
}

function HlsSlide({ slide, offset }: { readonly slide: SlideHls; readonly offset: number }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (offset !== 0) return undefined;
    const video = videoRef.current;
    if (!video) return undefined;

    let live = true;
    let detach: (() => void) | undefined;
    attachStream(video, slide.src).then((stop) => {
      if (!live) {
        stop();
        return;
      }
      detach = stop;
      // Начинает играть само: слайд уже открыт, и повторного жеста не будет.
      void video.play().catch(() => undefined);
    });
    return () => {
      live = false;
      detach?.();
    };
  }, [offset, slide.src]);

  if (offset !== 0) return <Poster src={slide.poster} />;
  return (
    <div className={clsx(cssClass('embed_container'), cssClass('yarl__flex_center'))}>
      {/* eslint-disable-next-line jsx-a11y/media-has-caption -- подпись ленты лежит отдельным слоем */}
      <video
        ref={videoRef}
        className="lane-embed-media"
        controls
        playsInline
        poster={slide.poster}
        preload="metadata"
      />
    </div>
  );
}

/**
 * Рендер embed- и hls-слайдов поверх ленты.
 *
 * @remarks
 * Ставится в конец списка плагинов: если впереди Video, тот берёт свой тип сам,
 * а чужой возвращает в общий рендер. Здесь перехватываются только свои типы,
 * остальное уходит дальше - снимки продолжает рисовать YARL.
 */
export const EmbedSlides: Plugin = ({ augment }: PluginProps) => {
  augment(({ render: { slide: renderSlide, ...restRender }, ...restProps }) => ({
    render: {
      slide: ({ slide, offset, rect }) => {
        if (slide.type === 'iframe') {
          return <IframeSlide key={slide.src} slide={slide} offset={offset} />;
        }
        if (slide.type === 'hls') {
          return <HlsSlide key={slide.src} slide={slide} offset={offset} />;
        }
        return renderSlide?.({ slide, offset, rect });
      },
      ...restRender,
    },
    ...restProps,
  }));
};
