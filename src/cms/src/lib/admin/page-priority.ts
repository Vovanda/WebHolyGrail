/**
 * Приоритет страниц в списке «Страницы» админки.
 *
 * @remarks
 * По умолчанию приоритет новой страницы равен её числовому `id`, а список
 * отсортирован по возрастанию `priority` (меньше число - выше в списке).
 * Явно заданный `0` или отрицательное число сохраняются, чтобы страницу
 * можно было закрепить выше остальных; очистка поля возвращает `id`.
 */
export const PAGE_PRIORITY_SKIP_KEY = 'skipPagePrioritySync';

export function resolveDefaultPagePriority(
  current: unknown,
  docId: unknown,
  skip = false,
): number | null {
  if (skip) return null;
  if (typeof current === 'number' && Number.isFinite(current)) return null;
  if (typeof current === 'string' && current.trim() !== '' && Number.isFinite(Number(current))) {
    return null;
  }
  const numericId = typeof docId === 'number' ? docId : Number(docId);
  if (!Number.isFinite(numericId)) return null;
  return numericId;
}
