/**
 * Дефолтный брейкпоинт, масштаб и геометрия устройства для Live Preview.
 */

export const DEFAULT_PREVIEW_BREAKPOINT = 'mobile';

export interface PreviewDeviceVars {
  readonly deviceWidthPx: number;
  readonly visualWidthPx: number;
  readonly zoom: number;
}

export function defaultZoomForBreakpoint(breakpoint: string | undefined): number | null {
  if (breakpoint === 'mobile') return 1;
  if (breakpoint === 'desktop') return 0.5;
  return null;
}

/**
 * Точные размеры контейнера превью, чтобы 50% масштабировали реальный 1440px-макет
 * до 720px без пустого зазора слева и без пересчёта `width / zoom` от Payload.
 */
export function computePreviewDeviceVars(
  width: number | undefined,
  zoom: number | undefined,
): PreviewDeviceVars | null {
  if (typeof width !== 'number' || !Number.isFinite(width) || width <= 0) return null;
  const safeZoom = typeof zoom === 'number' && Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  return {
    deviceWidthPx: Math.round(width),
    visualWidthPx: Math.round(width * safeZoom),
    zoom: safeZoom,
  };
}
