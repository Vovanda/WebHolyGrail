import type { OfferView } from 'contracts';
import { discountPercent, formatMoney } from 'contracts';

import { MediaImage, MediaScrub } from '@/blocks/primitives/Media';
import { MediaPlaceholder } from '@/blocks/primitives/Media/MediaPlaceholder';

import { AddToCart } from './AddToCart';
import { offerMediaItems } from './ui';

/**
 * Позиция в ленте: фото (с hover-scrub/свайпом при >= 2 кадрах), цена, название и кнопка снизу.
 *
 * @remarks
 * Кнопка «В корзину» / степпер живёт под названием (`tile-action`), а не поверх фото:
 * так она не перекрывает картинку и индикатор кадров `MediaScrub` и читается
 * одинаково чисто в светлой и тёмной темах.
 *
 * Части: `tile`, `tile-media`, `tile-price`, `tile-title`, `tile-action`.
 */
export function OfferTile({
  offer,
  cartHref,
}: {
  readonly offer: OfferView;
  readonly cartHref: string;
}) {
  const photos = offerMediaItems(offer);
  const price = offer.price;
  const stock = typeof offer.stock === 'number' ? offer.stock : null;
  const gone = stock !== null && stock <= 0;
  const href = offer.slug ? `/shop/item/${offer.slug}` : null;
  const discount = discountPercent(price, offer.listPrice);
  const imgClass = `h-full w-full object-cover${gone ? ' opacity-60 grayscale' : ''}`;
  const mediaPlace = '(max-width: 767px) 45vw, 220px';
  const media =
    photos.length > 1 ? (
      <MediaScrub
        items={photos}
        place={mediaPlace}
        className="h-full w-full"
        imgClassName={imgClass}
      />
    ) : photos.length === 1 ? (
      <MediaImage
        media={photos[0]!.media}
        place={mediaPlace}
        alt=""
        zoom={false}
        className={imgClass}
      />
    ) : (
      <MediaPlaceholder size={32} />
    );
  return (
    <article
      data-part="tile"
      data-state={gone ? 'sold-out' : 'available'}
      className="group/tile flex h-full flex-col rounded-xl p-2 transition-colors hover:bg-surface"
    >
      <div
        data-part="tile-media"
        className="relative aspect-[4/3] overflow-hidden rounded-lg bg-surface"
      >
        {href ? (
          <a href={href} aria-hidden="true" tabIndex={-1} className="block h-full">
            {media}
          </a>
        ) : (
          media
        )}
      </div>
      <p
        data-part="tile-price"
        className="mt-2 flex flex-wrap items-baseline gap-x-1.5 tabular-nums"
      >
        {price ? (
          <>
            {discount !== null && (
              <span className="self-center rounded bg-success px-1 py-px text-xs font-medium leading-4 text-accent-fg">
                −{discount}%
              </span>
            )}
            <span className="text-base font-semibold leading-5 text-ink">{formatMoney(price)}</span>
            {offer.listPrice && (
              <s className="text-xs text-muted">{formatMoney(offer.listPrice)}</s>
            )}
          </>
        ) : (
          <span className="text-sm leading-5 text-muted">Цена по запросу</span>
        )}
      </p>
      {/* Две строки всегда: соседние плитки ленты одной высоты. */}
      <h3
        data-part="tile-title"
        className="mt-0.5 line-clamp-2 min-h-9 text-[13px] leading-[18px] text-ink [&_a]:hover:text-accent"
      >
        {href ? <a href={href}>{offer.title}</a> : offer.title}
      </h3>
      <div data-part="tile-action" className="mt-auto pt-2">
        {price && !gone ? (
          <AddToCart
            offer={offer.id}
            snapshot={offer}
            title={offer.title}
            available={stock}
            cartHref={cartHref}
            tone="subtle"
            size="sm"
            label={offer.howToBuy === 'request' ? 'Оставить заявку' : 'В корзину'}
          />
        ) : (
          <span className="flex h-8 items-center text-xs text-muted">
            {gone ? 'Нет в наличии' : 'По запросу'}
          </span>
        )}
      </div>
    </article>
  );
}
