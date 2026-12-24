'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { GenericSlide, Plugin, PluginProps } from 'yet-another-react-lightbox';

import { attachStream } from '@/blocks/primitives/Video/backdrop-stream';

/*
  Слайды, которые лента играет, а не листает как картинку.

  Играет лента всё сама, штатный video-слайд YARL не берётся: он тянется во всю
  ширину ролика и вылезает за полотно, где стоят стрелки и подпись. Три своих
  типа: `iframe` для чужого плеера (YouTube/VK/Rutube), `hls` для зашифрованной
  нарезки и `file` для готового mp4/webm. Все три встают в одну рамку по
  пропорции ролика, вписанную в то же полотно, что и снимки.
 */

/** Пропорция, пока настоящая не известна: так снят почти любой ролик. */
const DEFAULT_RATIO = 16 / 9;

interface PlayerSlide extends GenericSlide {
  src: string;
  poster?: string;
  width?: number;
  height?: number;
}

/** Внешний плеер: ролик встроен iframe-ом со своей панелью. */
export interface SlideIframe extends PlayerSlide {
  type: 'iframe';
}

/** WHG-нарезка: манифест играется через hls.js с загрузчиком ключа. */
export interface SlideHls extends PlayerSlide {
  type: 'hls';
}

/** Готовый файл (mp4/webm) до нарезки: играется штатным `<video>`. */
export interface SlideFile extends PlayerSlide {
  type: 'file';
  mimeType?: string;
}

declare module 'yet-another-react-lightbox' {
  interface SlideTypes {
    iframe: SlideIframe;
    hls: SlideHls;
    file: SlideFile;
  }
}

/** Пропорция рамки: по размерам слайда, а без них - обычная для ролика. */
function ratioOf(slide: PlayerSlide): number {
  return slide.width && slide.height ? slide.width / slide.height : DEFAULT_RATIO;
}

/** Рамка ролика: вписана в полотно ленты и держит пропорцию ролика. */
function Frame({ ratio, children }: { readonly ratio: number; readonly children?: ReactNode }) {
  return (
    <div className="lane-embed-frame" style={{ '--lane-ratio': String(ratio) } as CSSProperties}>
      {children}
    </div>
  );
}

/** Кадр-заглушка для соседних слайдов: грузить чужой плеер заранее незачем. */
function Poster({ slide }: { readonly slide: PlayerSlide }) {
  return (
    <Frame ratio={ratioOf(slide)}>
      {slide.poster && (
        <div
          className="lane-embed-poster"
          style={{ backgroundImage: `url("${slide.poster}")` }}
          aria-hidden
        />
      )}
    </Frame>
  );
}

function IframeSlide({ slide, offset }: { readonly slide: SlideIframe; readonly offset: number }) {
  if (offset !== 0) return <Poster slide={slide} />;
  return (
    <Frame ratio={ratioOf(slide)}>
      <iframe
        className="lane-embed-media"
        src={slide.src}
        title=""
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </Frame>
  );
}

/** Играет текущий слайд: HLS через hls.js с загрузчиком ключа, файл - напрямую. */
function VideoSlide({
  slide,
  offset,
}: {
  readonly slide: SlideHls | SlideFile;
  readonly offset: number;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [ratio, setRatio] = useState(() => ratioOf(slide));

  useEffect(() => {
    if (offset !== 0) return undefined;
    const video = videoRef.current;
    if (!video) return undefined;

    // Начинает играть само: слайд уже открыт, и повторного жеста не будет.
    const start = () => void video.play().catch(() => undefined);

    if (slide.type === 'file') {
      video.src = slide.src;
      start();
      return () => {
        video.pause();
        video.removeAttribute('src');
        video.load();
      };
    }

    let live = true;
    let detach: (() => void) | undefined;
    attachStream(video, slide.src)
      .then((stop) => {
        if (!live) {
          stop();
          return;
        }
        detach = stop;
        start();
      })
      .catch((error: unknown) => {
        // HLS не подключился: рамка остаётся с постером, причина - в консоли, без unhandled rejection.
        console.error('lightbox: HLS stream failed', error);
      });
    return () => {
      live = false;
      detach?.();
    };
  }, [offset, slide.type, slide.src]);

  if (offset !== 0) return <Poster slide={slide} />;
  return (
    <Frame ratio={ratio}>
      {/* eslint-disable-next-line jsx-a11y/media-has-caption -- подпись ленты лежит отдельным слоем */}
      <video
        ref={videoRef}
        className="lane-embed-media"
        controls
        playsInline
        poster={slide.poster}
        preload="metadata"
        onLoadedMetadata={(event) => {
          const { videoWidth, videoHeight } = event.currentTarget;
          if (videoWidth && videoHeight) setRatio(videoWidth / videoHeight);
        }}
      />
    </Frame>
  );
}

/**
 * Рендер своих слайдов поверх ленты.
 *
 * @remarks
 * Ставится в конец списка плагинов. Здесь перехватываются только свои типы,
 * остальное уходит дальше - снимки продолжает рисовать YARL.
 */
export const EmbedSlides: Plugin = ({ augment }: PluginProps) => {
  augment(({ render: { slide: renderSlide, ...restRender }, ...restProps }) => ({
    render: {
      slide: ({ slide, offset, rect }) => {
        if (slide.type === 'iframe') {
          return <IframeSlide key={slide.src} slide={slide} offset={offset} />;
        }
        if (slide.type === 'hls' || slide.type === 'file') {
          return <VideoSlide key={slide.src} slide={slide} offset={offset} />;
        }
        return renderSlide?.({ slide, offset, rect });
      },
      ...restRender,
    },
    ...restProps,
  }));
};
