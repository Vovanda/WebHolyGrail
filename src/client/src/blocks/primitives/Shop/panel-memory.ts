'use client';

/**
 * Помнит состояние боковых панелей магазина («Все фильтры» и «Каталог»)
 * между мягкими переходами по разделам внутри `/shop*` на широких экранах,
 * чтобы панель не моргала и не захлопывалась при клике на раздел или «Применить».
 */

import { DESKTOP_MIN_PX } from '../SidePanel/panel-layout';

let filtersOpenDesktop = false;
let catalogOpenDesktop = false;

/** [DOCK-S1] Совпадает с порогом ПК в `panel-layout.ts` (`matchMedia` + fallback `innerWidth`). */
export function isDesktopViewport(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia(`(min-width: ${DESKTOP_MIN_PX}px)`).matches;
  }
  return window.innerWidth >= DESKTOP_MIN_PX;
}

export function getDesktopFiltersOpen(): boolean {
  return isDesktopViewport() && filtersOpenDesktop;
}

export function setDesktopFiltersOpen(open: boolean): void {
  filtersOpenDesktop = isDesktopViewport() ? open : false;
}

export function getDesktopCatalogOpen(): boolean {
  return isDesktopViewport() && catalogOpenDesktop;
}

export function setDesktopCatalogOpen(open: boolean): void {
  catalogOpenDesktop = isDesktopViewport() ? open : false;
}
