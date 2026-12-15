import { type Characteristic, type FilterState, writeFilter } from 'contracts';

type Search = Readonly<Record<string, string | string[] | undefined>>;

/**
 * Адрес выдачи с фильтром и запросом поиска.
 *
 * @remarks
 * Одна функция на галочку панели, переключатель быстрых фильтров и «Сбросить»:
 * адреса совпадают буква в букву, и одна подборка не живёт под двумя ссылками.
 */
export function catalogHref(
  basePath: string,
  state: FilterState,
  characteristics: readonly Characteristic[],
  query = '',
): string {
  const params = new URLSearchParams(writeFilter(state, characteristics));
  if (query) params.set('q', query);
  const search = params.toString();
  return search ? `${basePath}?${search}` : basePath;
}

/**
 * Поля формы диапазона в адрес фильтра.
 *
 * @returns строку канонического адреса, если в запросе были поля формы;
 *   null - запрос уже канонический, переадресация не нужна.
 */
export function rangesFromForm(
  search: Search,
  characteristics: readonly Characteristic[],
): string | null {
  const keys = Object.keys(search);
  if (!keys.some((k) => /\.(min|max)$/.test(k))) return null;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(search)) {
    if (typeof v !== 'string' || /\.(min|max)$/.test(k)) continue;
    params.set(k, v);
  }
  for (const c of characteristics) {
    const min = search[`${c.key}.min`];
    const max = search[`${c.key}.max`];
    let lo = typeof min === 'string' ? min.trim() : '';
    let hi = typeof max === 'string' ? max.trim() : '';
    const nLo = lo ? Number(lo.replace(',', '.')) : NaN;
    const nHi = hi ? Number(hi.replace(',', '.')) : NaN;
    if (Number.isFinite(nLo) && Number.isFinite(nHi) && nLo > nHi) {
      [lo, hi] = [hi, lo];
    }
    if (lo || hi) params.set(c.key, `${lo}..${hi}`);
    else if (keys.includes(`${c.key}.min`)) params.delete(c.key);
  }
  return params.toString();
}

export interface RangePairInput {
  readonly key: string;
  readonly rawMin: string;
  readonly rawMax: string;
  readonly nonNegative: boolean;
}

/**
 * Нормализует ввод пары границ «от / до»: чистит запятую/пробелы, отбрасывает NaN,
 * ограничивает нулём для неотрицательных шкал и меняет местами перевёрнутые границы.
 */
export function normalizeRangeInput(
  rawMin: string,
  rawMax: string,
  nonNegative: boolean,
): { readonly min: string; readonly max: string } {
  const clamp = (raw: string): string => {
    const trimmed = raw.trim().replace(',', '.');
    if (!trimmed) return '';
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return '';
    return nonNegative && parsed < 0 ? '0' : String(parsed);
  };

  let min = clamp(rawMin);
  let max = clamp(rawMax);
  if (min !== '' && max !== '' && Number(min) > Number(max)) {
    [min, max] = [max, min];
  }
  return { min, max };
}

/**
 * Применяет все диапазоны формы к состоянию фильтра за один проход.
 * Возвращает новое состояние и флаг `changed`, изменился ли хоть один диапазон.
 */
export function applyRangePairs(
  state: FilterState,
  pairs: readonly RangePairInput[],
): { readonly nextState: FilterState; readonly changed: boolean } {
  const next: Record<string, FilterState[string]> = { ...state };
  let changed = false;

  for (const pair of pairs) {
    const { min, max } = normalizeRangeInput(pair.rawMin, pair.rawMax, pair.nonNegative);
    const prev = state[pair.key];
    const prevRange = prev && !('values' in prev) ? prev : undefined;
    const prevMin = prevRange?.min;
    const prevMax = prevRange?.max;
    const nextMin = min !== '' ? Number(min) : undefined;
    const nextMax = max !== '' ? Number(max) : undefined;

    if (prevMin === nextMin && prevMax === nextMax) continue;
    changed = true;
    if (nextMin !== undefined || nextMax !== undefined) {
      next[pair.key] = {
        ...(nextMin !== undefined ? { min: nextMin } : {}),
        ...(nextMax !== undefined ? { max: nextMax } : {}),
      };
    } else {
      delete next[pair.key];
    }
  }

  return { nextState: next as FilterState, changed };
}
