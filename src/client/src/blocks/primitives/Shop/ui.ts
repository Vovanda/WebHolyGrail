import type { MediaRef, OfferView } from 'contracts';

import type { MediaScrubItem } from '@/blocks/primitives/Media';

/**
 * Общий вид кнопок и полей магазина - те же, что у формы заявки (RequestForm),
 * на токенах темы (R2). Одно место, чтобы витрина, корзина и страница заказа
 * не разошлись по виду.
 */
export const primaryButton =
  'inline-flex items-center justify-center rounded-md bg-accent px-5 py-2.5 font-medium text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-60';
export const secondaryButton =
  'inline-flex items-center justify-center rounded-md border border-accent px-5 py-2.5 font-medium text-accent transition-colors hover:bg-accent hover:text-accent-fg disabled:pointer-events-none disabled:opacity-60';
export const field =
  'w-full rounded-md border border-border bg-bg px-3 py-2.5 text-ink outline-none placeholder:text-muted focus:border-accent';

/** Собирает фото карточки (`image` + `gallery`) без дублей для `MediaScrub` / `MediaImage`. */
export function offerMediaItems(offer: Pick<OfferView, 'image' | 'gallery'>): MediaScrubItem[] {
  const out: MediaScrubItem[] = [];
  const seen = new Set<string>();
  const push = (raw: unknown) => {
    if (!raw || typeof raw !== 'object') return;
    const ref = raw as MediaRef & {
      readonly id?: string | number | undefined;
      readonly url?: string | undefined;
    };
    const key = ref.id !== undefined ? String(ref.id) : (ref.url ?? '');
    if (key && seen.has(key)) return;
    if (key) seen.add(key);
    out.push({ media: ref, alt: '' });
  };
  push(offer.image);
  if (Array.isArray(offer.gallery)) {
    for (const item of offer.gallery) push(item);
  }
  return out;
}
