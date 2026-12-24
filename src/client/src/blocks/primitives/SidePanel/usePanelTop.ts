'use client';

import { useCallback, useEffect, useState, type RefObject } from 'react';

/** Сколько карточек должно быть видно, чтобы список читался списком. */
const MIN_VISIBLE_CARDS = 3;

/**
 * Верх панели, когда она начата от кнопки (`alignTop === 'trigger'`).
 *
 * @remarks
 * Верх панели держится уровня кнопки, пока та видна, и прилипает к верху
 * экрана, когда кнопка уезжает выше. Страница при этом стоит на месте: человек
 * нажал в середине статьи и остался там же, а список появился рядом.
 *
 * Панель, начатая слишком низко, показывает пустоту и край первой карточки -
 * верх поднимается ровно настолько, чтобы поместились три карточки с шапкой.
 */
export function usePanelTop({
  open,
  mounted,
  alignTop,
  minTop,
  triggerRef,
  panelRef,
}: {
  readonly open: boolean;
  readonly mounted: boolean;
  readonly alignTop: 'screen' | 'trigger';
  readonly minTop: number;
  readonly triggerRef: RefObject<HTMLSpanElement | null>;
  readonly panelRef: RefObject<HTMLElement | null>;
}): { readonly top: number; readonly followTrigger: () => void } {
  const [top, setTop] = useState(0);

  const followTrigger = useCallback(() => {
    if (alignTop !== 'trigger') return;
    // На телефоне панель занимает экран целиком и идёт от верха: равняться там
    // не с чем - страницы рядом не видно, а кнопка остаётся за кадром.
    if (window.innerWidth < 1024) {
      setTop(0);
      return;
    }
    // Координаты берём у самой кнопки: обёртка стоит с `display: contents`,
    // своего бокса не имеет и отдаёт нули.
    const rect = triggerRef.current?.firstElementChild?.getBoundingClientRect();
    if (!rect) return;

    let next = Math.max(rect.top, minTop);

    // Три - тот минимум, по которому видно, что это список, а не одинокая
    // карточка внизу экрана.
    const panel = panelRef.current;
    const card = panel?.querySelector('li, [data-panel-card]');
    const head = panel?.firstElementChild;
    if (card && head) {
      const needed =
        card.getBoundingClientRect().height * MIN_VISIBLE_CARDS +
        head.getBoundingClientRect().height;
      const available = window.innerHeight - next;
      if (available < needed) next = Math.max(minTop, window.innerHeight - needed);
    }

    setTop(next);
  }, [alignTop, minTop, triggerRef, panelRef]);

  useEffect(() => {
    if (!open || !mounted || alignTop !== 'trigger') return;
    followTrigger();
    window.addEventListener('scroll', followTrigger, { passive: true });
    window.addEventListener('resize', followTrigger);
    return () => {
      window.removeEventListener('scroll', followTrigger);
      window.removeEventListener('resize', followTrigger);
    };
  }, [open, mounted, alignTop, followTrigger]);

  return { top, followTrigger };
}
