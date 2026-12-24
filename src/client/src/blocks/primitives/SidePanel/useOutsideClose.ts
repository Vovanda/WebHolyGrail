'use client';

import { useEffect, type RefObject } from 'react';

import { isDockedLayout } from './panel-layout';

/**
 * Закрытие панели по клику мимо.
 *
 * @remarks
 * Нажатие мимо панели её закрывает, и при этом доходит до того, на что нажали:
 * кнопки в шапке остаются рабочими с первого раза. Закрытие идёт по завершению
 * нажатия, а не по началу - на узком окне кнопка, едущая вместе со страницей,
 * успевала уйти из-под пальца до конца нажатия.
 *
 * Не закрывают: клик внутри панели или кнопки, порталы поверх (лайтбокс, диалог),
 * другая карточка с `#d=`, быстрые фильтры на широком экране и - при
 * `keepOpenOnDesktop` - любой клик мимо на ПК.
 */
export function useOutsideClose({
  open,
  keepOpenOnDesktop,
  setOpen,
  panelRef,
  triggerRef,
}: {
  readonly open: boolean;
  readonly keepOpenOnDesktop: boolean;
  readonly setOpen: (next: boolean | ((value: boolean) => boolean)) => void;
  readonly panelRef: RefObject<HTMLElement | null>;
  readonly triggerRef: RefObject<HTMLSpanElement | null>;
}): void {
  useEffect(() => {
    if (!open) return;
    function onClick(event: MouseEvent) {
      const target = event.target as Element | null;
      if (!target) return;
      const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
      if (
        panelRef.current &&
        (panelRef.current.contains(target) || path.includes(panelRef.current))
      ) {
        return;
      }
      if (
        triggerRef.current &&
        (triggerRef.current.contains(target) || path.includes(triggerRef.current))
      ) {
        return;
      }
      // Порталы поверх панели (PhotoLightbox / yet-another-react-lightbox, диалоги)
      // монтируются прямо в document.body снаружи panelRef: клик по их кнопкам
      // (зум, стрелки, слайд) не должен закрывать SidePanel на мобилке (< 1024px).
      if (
        target.closest('.yarl__root, .yarl__portal, [role="dialog"]') ||
        path.some(
          (node) =>
            node instanceof Element && node.matches('.yarl__root, .yarl__portal, [role="dialog"]'),
        )
      ) {
        return;
      }
      // На ПК сдвигающая панель стоит рядом с контентом (карта/каталог/новости):
      // клик мимо неё не должен закрывать панель и дёргать страницу туда-сюда — есть крестик и Esc.
      if (keepOpenOnDesktop && isDockedLayout()) return;
      // Клик по другой карточке (#d= / data-detail-dialog) обновляет содержимое
      // открытой панели, а не закрывает её.
      if (target.closest('[data-detail-dialog], a[href^="#d="]')) return;
      // На широком экране быстрые фильтры, сброс и поиск относятся к той же работе,
      // что и открытая панель — не захлопываем её при клике по ним.
      if (isDockedLayout() && target.closest('[data-side-panel-keep]')) return;
      setOpen(false);
    }
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [open, keepOpenOnDesktop, setOpen, panelRef, triggerRef]);
}
