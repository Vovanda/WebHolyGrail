import type { BlockNode, CarouselBlockData, CarouselCard, MediaRef, SiteSettings } from 'contracts';

import { CarouselDeck, CarouselItem } from '@/blocks/arrangements/Carousel';
import { MediaImage } from '@/blocks/primitives/Media';
import {
  cardPlace,
  DEFAULT_CARD_ASPECT,
  formatAspectCss,
  parseAspect,
  type CardAspect,
} from '@/lib/carousel';
import { getChannel, listArticles } from '@/lib/api-client';
import { cn } from '@/lib/utils';

/**
 * Карусель как секция страницы.
 *
 * @remarks
 * Тонкая обёртка над примитивом: берёт описание из админки и раскладывает его
 * в карточки. Сама механика листания живёт в примитиве, поэтому лента здесь
 * ведёт себя ровно так же, как в плейлисте видео или на витрине.
 *
 * Серверная (R14): выбирать и раскладывать карточки браузеру незачем.
 */
export interface CarouselSectionProps {
  readonly node: BlockNode & { data?: CarouselBlockData & { sourceKind?: string } };
  readonly settings: SiteSettings;
  readonly className?: string;
}

export async function CarouselSection({ node }: CarouselSectionProps) {
  const data = node.data ?? {};
  const cards = await collectCards(data);

  // Пустая лента страницу не ломает: у только что поставленного блока карточек
  // ещё нет, и рисовать пустую рамку незачем.
  if (cards.length === 0) return null;

  const autoplay = data.autoplaySeconds ? data.autoplaySeconds * 1000 : undefined;
  const place = cardPlace(data);
  const parsedAspect = parseAspect(data.aspect);
  const cardAspect = parsedAspect ?? DEFAULT_CARD_ASPECT;
  const defaultFit = data.imageFit === 'cover' ? 'cover' : 'contain';
  const deckAspect =
    data.mode === 'single' && parsedAspect ? formatAspectCss(parsedAspect) : undefined;
  const rawWidth = data.cardWidth?.trim();
  const itemWidth =
    data.mode === 'single'
      ? 'full'
      : rawWidth
        ? rawWidth.endsWith('%') || /^(min|max|clamp)\(/.test(rawWidth)
          ? rawWidth
          : `min(${rawWidth}, 80vw)`
        : 'min(18rem, 80vw)';

  return (
    <section className="block-space">
      <div className="mx-auto w-full max-w-wide px-6">
        {data.heading && (
          <h2
            data-part="title"
            className="font-display text-h3 font-semibold tracking-tight text-ink md:text-h2"
          >
            {data.heading}
          </h2>
        )}
        {data.subtitle && (
          <p data-part="subtitle" className="mt-3 text-body text-muted">
            {data.subtitle}
          </p>
        )}

        <div className="mt-8">
          <CarouselDeck
            mode={data.mode === 'single' ? 'single' : 'row'}
            arrows={data.arrows ?? true}
            dots={data.dots ?? false}
            loop={data.loop ?? false}
            autoplay={autoplay}
            aspect={deckAspect}
            label={data.heading}
          >
            {cards.map((card, index) => (
              <CarouselItem key={index} width={itemWidth}>
                <CarouselCardView
                  card={card}
                  place={place}
                  aspect={cardAspect}
                  defaultFit={defaultFit}
                  deckFixedAspect={Boolean(deckAspect)}
                />
              </CarouselItem>
            ))}
          </CarouselDeck>
        </div>
      </div>
    </section>
  );
}

/**
 * Карточка, готовая к показу.
 *
 * @remarks
 * У карточки из админки картинка лежит в своём поле, у записи блога и видео -
 * в обложке и кадре. Все три приходят документом медиатеки, поэтому лента
 * кладёт их в одно поле и не знает, из какой коллекции взялась картинка.
 */
type CarouselCardView = CarouselCard & { readonly media?: MediaRef | null };

/**
 * Собирает карточки: заведённые руками либо взятые из живой коллекции.
 *
 * @remarks
 * Лента с источником обновляется сама: вышла новая запись - она появилась на
 * странице, и трогать саму страницу для этого не нужно (R0).
 *
 * Видео берутся с канала автора, где закрытые уже отсеяны: перечень открытой
 * страницы иначе стал бы описью платного для тех, кто его не брал.
 */
async function collectCards(
  data: CarouselBlockData & {
    sourceKind?: string;
    sourceLimit?: number;
    sourceOrder?: string;
    sourceChannel?: string;
  },
): Promise<ReadonlyArray<CarouselCardView>> {
  const kind = data.sourceKind ?? data.source?.kind ?? 'manual';
  if (kind === 'manual') return (data.cards ?? []).map(fromEditor);

  const limit = data.sourceLimit ?? data.source?.limit ?? 8;

  if (kind === 'videos') {
    const channel = data.sourceChannel ?? data.source?.channel ?? '';
    if (!channel) return [];
    const found = await getChannel(channel).catch(() => null);
    if (!found) return [];

    return found.videos.slice(0, limit).map((video) => ({
      title: video.title,
      link: { href: `/@${channel}/v/${video.code}`, label: video.title },
      ...(video.poster ? { media: video.poster } : {}),
    }));
  }

  if (kind !== 'articles') return [];

  const found = await listArticles({
    limit,
    sort: (data.sourceOrder ?? data.source?.order) === 'oldest' ? 'oldest' : 'newest',
    excludeHiddenThreads: true,
  }).catch(() => null);
  if (!found) return [];

  return found.docs.map((article) => ({
    title: article.title,
    ...(article.lead ? { text: article.lead } : {}),
    link: { href: `/blog/${article.slug}`, label: article.title },
    ...(article.cover ? { media: article.cover } : {}),
  }));
}

/**
 * Карточка, заведённая в админке, в том виде, в каком её ждёт лента.
 *
 * @remarks
 * Из админки карточка приходит плоской: картинка лежит документом медиатеки
 * в `image`, ссылка - строками `href` и `linkLabel`. Лента ждёт `image.media` и
 * объект `link`: без этой сборки карточка рисовалась без кадра и без ссылки,
 * и заметно это было только на живой странице - поля в базе на месте.
 */
export function fromEditor(card: CarouselCard): CarouselCardView {
  const raw = card as CarouselCard & {
    readonly href?: string;
    readonly linkLabel?: string;
    readonly imageFit?: 'inherit' | 'contain' | 'cover';
    readonly cropFocus?: 'auto' | 'center' | 'top' | 'bottom' | 'left' | 'right';
  };
  // Из админки приходит сам документ медиатеки, из кода - обёртка `ImageRef`
  // с ним внутри. Различить их проще по полю `media`: у документа его нет.
  const image = raw.image as unknown as
    | (MediaRef & { readonly media?: MediaRef; readonly alt?: string })
    | undefined;
  const media = image?.media ?? image;
  // Подпись кадра своя у карточки, а иначе - её заголовок: пустой alt читалка
  // пропускает, и карточка остаётся безымянной кнопкой.
  const alt = image?.alt ?? raw.title;

  return {
    ...(raw.title ? { title: raw.title } : {}),
    ...(raw.text ? { text: raw.text } : {}),
    ...(media ? { image: { media, ...(alt ? { alt } : {}) } } : {}),
    ...(raw.imageFit ? { imageFit: raw.imageFit } : {}),
    ...(raw.cropFocus ? { cropFocus: raw.cropFocus } : {}),
    ...(raw.link
      ? { link: raw.link }
      : raw.href
        ? { link: { href: raw.href, label: raw.linkLabel ?? raw.title ?? raw.href } }
        : {}),
  };
}

const FOCUS_MAP: Record<string, string> = {
  center: '50% 50%',
  top: '50% 0%',
  bottom: '50% 100%',
  left: '0% 50%',
  right: '100% 50%',
};

function CarouselCardView({
  card,
  place,
  aspect,
  defaultFit,
  deckFixedAspect,
}: {
  readonly card: CarouselCardView;
  readonly place: string;
  readonly aspect: CardAspect;
  readonly defaultFit: 'contain' | 'cover';
  readonly deckFixedAspect: boolean;
}) {
  const media = card.media ?? card.image?.media;
  const hasText = Boolean(card.title || card.text);
  const centered = Boolean(media) !== hasText;
  const constrainInSingleDeck = deckFixedAspect && hasText;
  const fit: 'contain' | 'cover' =
    card.imageFit === 'cover' || card.imageFit === 'contain' ? card.imageFit : defaultFit;
  const focus = card.cropFocus ? FOCUS_MAP[card.cropFocus] : undefined;

  const mediaNode = media && (
    <MediaImage
      media={media}
      place={place}
      fit={fit}
      focus={focus}
      aspect={constrainInSingleDeck ? undefined : aspect}
      alt={card.image?.alt ?? card.title ?? ''}
      className={cn(
        'w-full rounded-lg',
        constrainInSingleDeck && 'h-full',
        fit === 'cover' ? 'object-cover' : 'object-contain object-center',
      )}
      zoom={!card.link?.href}
    />
  );

  const body = (
    <>
      {mediaNode &&
        (constrainInSingleDeck ? (
          <div className="relative min-h-0 w-full flex-1 overflow-hidden rounded-lg">
            {mediaNode}
          </div>
        ) : (
          mediaNode
        ))}
      {card.title && (
        <p
          data-part="card-title"
          className={cn(mediaNode && 'mt-3', 'shrink-0 text-body font-medium text-ink')}
        >
          {card.title}
        </p>
      )}
      {card.text && (
        <p
          data-part="card-subtitle"
          className={cn((mediaNode || card.title) && 'mt-1', 'shrink-0 text-sm text-muted')}
        >
          {card.text}
        </p>
      )}
    </>
  );

  const cardClass = cn(
    'flex h-full min-h-0 flex-col rounded-xl border border-border bg-paper p-3',
    centered && 'justify-center',
  );

  if (card.link?.href) {
    return (
      <a
        href={card.link.href}
        {...(card.link.external ? { target: '_blank', rel: 'noreferrer' } : {})}
        data-part="card"
        className={cn(cardClass, 'transition-colors hover:border-border-strong')}
      >
        {body}
      </a>
    );
  }

  return (
    <div data-part="card" className={cardClass}>
      {body}
    </div>
  );
}
