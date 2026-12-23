'use client';

import { useEffect } from 'react';

/**
 * Синхронизация реальной ширины окна в `--vw` и флага `data-resizing`.
 *
 * @remarks
 * Ширина панели и отступ страницы считаются от ширины окна, а на них висит
 * переход - при плавном растягивании каркас догонял окно с задержкой и всё
 * дёргалось. Признак `data-resizing` снимается через мгновение после последнего
 * изменения, и обычное открытие панели снова идёт с движением.
 *
 * `--vw` публикуется без полосы прокрутки, чтобы `--side-gutter` и положение
 * панели совпадали с листом пиксель в пиксель.
 */
export function useViewportSync(): void {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    function syncViewportWidth() {
      const w = document.body.clientWidth || document.documentElement.clientWidth;
      document.documentElement.style.setProperty('--vw', `${w}px`);
    }
    syncViewportWidth();

    // ResizeObserver на <body> ловит появление/исчезновение скроллбара.
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncViewportWidth) : null;
    ro?.observe(document.body);

    function onResize() {
      syncViewportWidth();
      document.body.dataset['resizing'] = 'true';
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        delete document.body.dataset['resizing'];
      }, 160);
    }

    window.addEventListener('resize', onResize);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', onResize);
      if (timer) clearTimeout(timer);
      delete document.body.dataset['resizing'];
    };
  }, []);
}
