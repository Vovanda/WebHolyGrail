/**
 * Длительность хода панели из CSS-переменной `--panel-motion-duration`.
 *
 * @remarks
 * Одна точка разбора для всех, кто ждёт конца хода: оседание панели, удержание
 * содержимого закрывающегося drawer, доезд раскладки после растягивания окна.
 * Понимает `ms` и `s`; пустое или битое значение даёт 520 мс, как в стилях.
 */
export const PANEL_MOTION_FALLBACK_MS = 520;

export function parseMotionMs(raw: string): number {
  const value = raw.trim();
  const parsed = value.endsWith('ms')
    ? Number.parseFloat(value)
    : value.endsWith('s')
      ? Number.parseFloat(value) * 1000
      : Number.NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : PANEL_MOTION_FALLBACK_MS;
}

export function panelMotionMs(): number {
  if (typeof window === 'undefined') return PANEL_MOTION_FALLBACK_MS;
  return parseMotionMs(
    getComputedStyle(document.documentElement).getPropertyValue('--panel-motion-duration'),
  );
}
