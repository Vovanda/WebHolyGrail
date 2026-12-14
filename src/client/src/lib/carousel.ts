import type { CarouselBlockData } from 'contracts';

/**
 * Сколько места занимает кадр карточки карусели.
 *
 * @remarks
 * Ширину карточки задаёт блок, и она же годится для выбора ступени - запись
 * вида `min(18rem, 80vw)` браузер читает как размер. Доли от чего-то стороннего
 * он прочитать не может, и на них остаётся ширина по умолчанию: лишний вес
 * лучше кадра, выбранного мимо.
 */
export interface CardAspect {
  readonly width: number;
  readonly height: number;
}

export const DEFAULT_CARD_ASPECT: CardAspect = { width: 16, height: 9 };

export function parseAspect(raw?: string | null): CardAspect | undefined {
  const value = raw?.trim();
  if (!value) return undefined;

  const ratioMatch = value.match(/^(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)$/);
  if (ratioMatch) {
    const width = Number(ratioMatch[1]);
    const height = Number(ratioMatch[2]);
    if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
      return { width, height };
    }
    return undefined;
  }

  const singleMatch = value.match(/^(\d+(?:\.\d+)?)$/);
  if (singleMatch) {
    const ratio = Number(singleMatch[1]);
    if (Number.isFinite(ratio) && ratio > 0) {
      return { width: ratio, height: 1 };
    }
  }

  return undefined;
}

export function formatAspectCss(aspect: CardAspect): string {
  return `${aspect.width} / ${aspect.height}`;
}

export function cardPlace(data: Pick<CarouselBlockData, 'mode' | 'cardWidth'>): string {
  if (data.mode === 'single') return '(max-width: 768px) 100vw, 1200px';
  const width = (data.cardWidth ?? '').trim();
  return width && !width.includes('%') ? width : 'min(18rem, 80vw)';
}
