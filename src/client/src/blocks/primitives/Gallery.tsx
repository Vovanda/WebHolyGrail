import type { BlockNode, MediaRef, SiteSettings } from 'contracts';

import { AspectRows } from '@/blocks/arrangements/AspectRows';
import { CarouselDeck, CarouselItem } from '@/blocks/arrangements/Carousel/CarouselDeck';
import { MediaImage } from '@/blocks/primitives/Media';
import { galleryFrames, isRecording, type GalleryFrame } from '@/lib/gallery';
import { singleFrameAspect, type FrameAspect } from '@/lib/media';
import { cn } from '@/lib/utils';

/**
 * Галерея: набор снимков одним из трёх видов.
 *
 * @remarks
 * Рисуется на сервере (R14): своего состояния у галереи нет, а листание
 * и открытие крупно живут в примитивах.
 *
 * Своей вёрстки здесь нет вовсе - блок выбирает готовую раскладку и отдаёт ей
 * набор. Переключатель живёт в блоке, а не внутри раскладки: у компонента поле
 * вида запрещено, такое уже убирали у сетки фич.
 *
 * Открытие крупно подключать не нужно: кадр рисует кубик, а он помечает себя
 * сам, и лента страницы подхватывает его вместе со всеми остальными.
 */
export interface GalleryData {
  readonly heading?: string;
  /** Кадры набора: снимки и записи медиатеки в порядке показа. */
  readonly files?: readonly (MediaRef | null | undefined)[];
  readonly view?: 'tiles' | 'carousel' | 'list';
}

/** Место кадра в вёрстке: по нему браузер выбирает вариант нужного размера. */
const PLACE = {
  tiles: '(max-width: 768px) 50vw, 420px',
  carousel: '(max-width: 768px) 100vw, 832px',
  list: '(max-width: 768px) 100vw, 832px',
} as const;

function shapeOf(frame: GalleryFrame) {
  return { width: frame.file.width, height: frame.file.height };
}

export function Gallery({
  node,
}: {
  readonly node: BlockNode & { data?: GalleryData };
  readonly settings?: SiteSettings;
}) {
  const data = node.data ?? {};
  const items = galleryFrames(data.files);
  if (items.length === 0) return null;

  const view = data.view ?? 'tiles';

  /*
    Запись стоит в галерее наравне со снимком: съёмка с объекта идёт вперемешку
    с фотографиями, и разносить их по разным блокам незачем. Показывается она
    своим кадром из видео и меткой поверх - по ней видно, что это запись,
    а не снимок.
  */
  const still = (
    item: GalleryFrame,
    place: string,
    opts?: {
      readonly wrapperClassName?: string | undefined;
      readonly mediaClassName?: string | undefined;
      readonly fit?: 'cover' | 'contain' | undefined;
      readonly aspect?: FrameAspect | undefined;
    },
  ) => {
    const doc = item.file;
    const shot = doc.preview && typeof doc.preview === 'object' ? doc.preview : null;
    // Запись в лайтбоксе играет, а не листается как снимок: кубику говорим,
    // что вместо стоп-кадра открывать саму запись. Источником служит готовый
    // HLS-манифест, иначе исходный файл (mp4 до нарезки).
    const isVideo = Boolean(doc.url) && (doc.mimeType ?? '').startsWith('video/');
    const video = isVideo
      ? {
          src: doc.url,
          mimeType: doc.mimeType ?? '',
          embedUrl: null,
          stream: doc.hls?.status === 'ready' && doc.hls.playlistUrl ? doc.hls.playlistUrl : null,
        }
      : undefined;
    return (
      <span className={cn('relative block', opts?.wrapperClassName)}>
        {/*
          Кадр записи показывается тем же кубиком, что и снимок: он такой же
          файл медиатеки со своими ступенями. Документ приходит рядом с записью,
          и только когда его нет - показ остаётся на адресе кадра.
        */}
        {shot ? (
          <MediaImage
            media={shot}
            place={place}
            {...(opts?.fit ? { fit: opts.fit } : {})}
            {...(opts?.aspect ? { aspect: opts.aspect } : {})}
            className={opts?.mediaClassName ?? 'w-full'}
            alt={item.caption ?? doc.alt ?? ''}
            {...(video ? { zoomPlay: video } : { zoom: false })}
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={doc.previewUrl ?? ''}
            alt={item.caption ?? doc.alt ?? ''}
            loading="lazy"
            className={cn(
              opts?.fit === 'contain' && 'object-contain',
              opts?.fit === 'cover' && 'object-cover',
              opts?.mediaClassName ?? 'w-full',
            )}
          />
        )}
        {video && (
          <span
            data-part="gallery-play"
            aria-hidden
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            <PlayIcon />
          </span>
        )}
      </span>
    );
  };

  /*
    Одиночный кадр ряда: снимок или запись, подпись под ним. Форма места
    задаётся только там, где кадр стоит один в строке, - в виде «подряд».
  */
  const frame = (
    item: GalleryFrame,
    place: string,
    opts?: {
      readonly wrapperClassName?: string | undefined;
      readonly mediaClassName?: string | undefined;
      readonly aspect?: FrameAspect | undefined;
    },
  ) => (
    <figure className="m-0 flex h-full min-h-0 w-full flex-col items-center justify-center">
      {isRecording(item) ? (
        still(item, place, {
          wrapperClassName: opts?.wrapperClassName,
          mediaClassName: opts?.mediaClassName,
          fit: 'contain',
          aspect: opts?.aspect,
        })
      ) : (
        <MediaImage
          media={item.file}
          place={place}
          fit="contain"
          {...(opts?.aspect ? { aspect: opts.aspect } : {})}
          {...(opts?.mediaClassName ? { className: opts.mediaClassName } : {})}
          {...(item.caption ? { alt: item.caption } : {})}
        />
      )}
      {item.caption && (
        <figcaption data-part="gallery-caption" className="mt-2 w-full shrink-0 text-sm text-muted">
          {item.caption}
        </figcaption>
      )}
    </figure>
  );

  const content = (
    <div className={data.heading ? 'mt-8' : undefined}>
      {/*
        В плитке подпись лежит поверх кадра у нижнего края: ячейка держит форму
        и обрезает всё лишнее, поэтому под кадром для текста места нет.
      */}
      {view === 'tiles' && (
        <AspectRows items={items} shapeOf={shapeOf}>
          {(item) => (
            <figure className="relative m-0 h-full">
              {isRecording(item) ? (
                /* Запись заполняет ячейку так же, как снимок: иначе кадр остаётся ниже ячейки,
                   треугольник стоит по центру ячейки без кадра, а подпись отрывается вниз. */
                still(item, PLACE.tiles, {
                  wrapperClassName: 'h-full w-full',
                  mediaClassName: 'h-full w-full',
                  fit: 'cover',
                })
              ) : (
                <MediaImage
                  media={item.file}
                  place={PLACE.tiles}
                  /* В плитке кадр заполняет ячейку: её форма уже приведена
                     к близкой, поэтому подрезка мелкая, а ряд остаётся ровным.
                     Целиком снимок показывает лента - там он как снят. */
                  className="h-full w-full"
                  {...(item.caption ? { alt: item.caption } : {})}
                />
              )}
              {item.caption && (
                <figcaption
                  data-part="gallery-caption"
                  className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-3 pb-2 pt-6 text-sm text-white"
                >
                  {item.caption}
                </figcaption>
              )}
            </figure>
          )}
        </AspectRows>
      )}

      {/*
        Каруселью кадры идут по одному и на всю ширину места: иначе снимок
        занимает треть экрана, а две трети пустуют.
      */}
      {view === 'carousel' && (
        <CarouselDeck mode="single" arrows dots gap="md" aspect="16 / 9" label={data.heading}>
          {items.map((item, index) => (
            <CarouselItem key={index} width="full">
              {isRecording(item)
                ? frame(item, PLACE.carousel, {
                    wrapperClassName: 'min-h-0 flex-1 w-full',
                    mediaClassName: 'h-full w-full',
                  })
                : frame(item, PLACE.carousel, {
                    mediaClassName: 'min-h-0 flex-1 w-full object-contain',
                  })}
            </CarouselItem>
          ))}
        </CarouselDeck>
      )}

      {/*
        Подряд кадры идут один под другим и по центру, с пределом высоты:
        вертикальный снимок иначе занимает три экрана, и до следующего человек
        не доходит.
      */}
      {view === 'list' && (
        <div className="flex flex-col items-center gap-6">
          {items.map((item, index) => (
            // Кадр один в строке и стоит по центру - подпись под ним тоже.
            <div key={index} className="w-full max-w-[52rem] [&_figcaption]:text-center">
              {frame(item, PLACE.list, {
                wrapperClassName: 'w-full',
                mediaClassName: 'media-single rounded-lg',
                aspect: singleFrameAspect(item.file),
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <section data-part="gallery" className="block-space">
      <div className="mx-auto w-full max-w-wide px-6">
        {data.heading && (
          <h2
            data-part="title"
            className="font-display text-h3 font-semibold tracking-tight text-ink md:text-h2"
          >
            {data.heading}
          </h2>
        )}
        {content}
      </div>
    </section>
  );
}

/**
 * Треугольник поверх превью записи.
 *
 * @remarks
 * Метка «Запись» занимала пол-кадра и читалась как заголовок. Треугольник
 * узнаётся сам собой и не спорит с подписью плитки: у видео одно лицо - играть.
 */
function PlayIcon() {
  return (
    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-black/55 shadow-lg ring-1 ring-white/35 backdrop-blur">
      <svg viewBox="0 0 24 24" className="h-6 w-6 fill-white" aria-hidden="true">
        {/* Центр тяжести треугольника стоит в центре значка (12, 12): треугольник, выровненный по
            рамке, кажется смещённым вправо, так как вся масса у его основания. */}
        <path d="M8.33 5v14l11-7z" />
      </svg>
    </span>
  );
}
