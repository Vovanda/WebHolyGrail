/**
 * Чистые проверки для обезвреживания ссылок и форм внутри iframe предпросмотра.
 */

export function isPreviewEmbedded(win?: { self: unknown; top: unknown }): boolean {
  const target = win ?? (typeof window !== 'undefined' ? window : undefined);
  if (!target) return false;
  try {
    return target.self !== target.top;
  } catch {
    // Доступ к window.top из cross-origin iframe кидает SecurityError - значит, мы внутри iframe.
    return true;
  }
}

export function shouldBlockPreviewNavigation(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== 'function') return false;
  return (target as Element).closest('a[href], area[href]') !== null;
}

export function shouldBlockPreviewKeydown(key: string, target: EventTarget | null): boolean {
  return key === 'Enter' && shouldBlockPreviewNavigation(target);
}
