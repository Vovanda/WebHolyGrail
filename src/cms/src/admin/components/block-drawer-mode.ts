/**
 * Чистые хелперы для окна «Добавить блок»: режим отображения (список / плитка)
 * и ранжирование блоков внутри групп по частоте выбора.
 */
export type BlockDrawerView = 'list' | 'grid';

export const BLOCK_DRAWER_VIEW_KEY = 'whg-block-drawer-view';
export const BLOCK_USAGE_KEY = 'whg-block-usage';

export type BlockUsageMap = Readonly<Record<string, number>>;

export function parseBlockDrawerView(raw: string | null | undefined): BlockDrawerView {
  return raw === 'grid' ? 'grid' : 'list';
}

export function parseBlockUsage(raw: string | null | undefined): BlockUsageMap {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      const k = key.trim();
      if (k && typeof value === 'number' && Number.isFinite(value) && value > 0) {
        out[k] = Math.trunc(value);
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function recordBlockUsage(current: BlockUsageMap, label: string): Record<string, number> {
  const key = label.trim();
  if (!key) return { ...current };
  return {
    ...current,
    [key]: (current[key] ?? 0) + 1,
  };
}

/**
 * Возвращает массив CSS-значений `order` для списка карточек внутри одной группы:
 * чаще используемые блоки поднимаются вперёд, при равенстве сохраняется исходный порядок.
 */
export function computeBlockOrders(labels: readonly string[], usage: BlockUsageMap): number[] {
  const indexed = labels.map((label, index) => ({
    index,
    count: usage[label.trim()] ?? 0,
  }));
  const sorted = [...indexed].sort((a, b) => b.count - a.count || a.index - b.index);
  const orders = new Array<number>(labels.length);
  sorted.forEach((item, pos) => {
    orders[item.index] = pos;
  });
  return orders;
}
