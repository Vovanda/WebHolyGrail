'use client';

import { useEffect } from 'react';

import { syncPanelLayout } from './panel-layout';
import { useViewportSync, VIEWPORT_SETTLED_EVENT } from './useViewportSync';

/**
 * Единственная на лист синхронизация окна: `--vw`, заморозка на время растягивания и
 * пересчёт раскладки панелей, когда окно отпустили.
 *
 * @remarks
 * Живёт в `SiteLayout`, а не в каждой панели: на странице может быть несколько панелей
 * или ни одной, а `--vw` нужен центру, шапке и бургеру всегда. Один слушатель - одно
 * решение о раскладке и одна уступка (`side-panel:yield`) на каждое отпускание окна.
 */
export function ViewportSync(): null {
  useViewportSync();
  useEffect(() => {
    window.addEventListener(VIEWPORT_SETTLED_EVENT, syncPanelLayout);
    return () => window.removeEventListener(VIEWPORT_SETTLED_EVENT, syncPanelLayout);
  }, []);
  return null;
}
