'use client';

/**
 * Помнит состояние боковых панелей магазина («Все фильтры» и «Каталог»)
 * между мягкими переходами по разделам внутри `/shop*` на широких экранах,
 * чтобы панель не моргала и не захлопывалась при клике на раздел или «Применить».
 */

const DESKTOP_MIN_WIDTH = 1024;

let filtersOpenDesktop = false;
let catalogOpenDesktop = false;

export function isDesktopViewport(): boolean {
  return typeof window !== 'undefined' && window.innerWidth >= DESKTOP_MIN_WIDTH;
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
