'use client';

import type { Facet, FilterState } from 'contracts';
import Form from 'next/form';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { normalizeRangeInput } from '@/lib/shop/catalog-href';

import { type FilterPlace, placeHref } from './facet-parts';

const rangeInput =
  'w-full rounded-md border border-border-strong bg-bg px-2.5 py-2 tabular-nums text-ink outline-none placeholder:text-muted focus:border-accent';

function boundText(value: number | undefined): string {
  return value === undefined ? '' : String(value);
}

/**
 * Диапазон «от и до»: синхронизируется с выбранным состоянием при мягком сбросе
 * и выравнивает невалидные или перевёрнутые границы до отправки формы.
 */
export function RangeForm({
  place,
  facet,
  showSubmit = true,
}: {
  readonly place: FilterPlace;
  readonly facet: Facet;
  /** Показывать ли кнопку «Применить» под этим диапазоном (false внутри общей панели фильтров). */
  readonly showSubmit?: boolean | undefined;
}) {
  let router: ReturnType<typeof useRouter> | null = null;
  try {
    router = useRouter();
  } catch {
    // SSR / юнит-тесты без AppRouterContext.
  }
  const isRange = facet.view === 'range';
  const selectedMin = isRange ? boundText(facet.selected.min) : '';
  const selectedMax = isRange ? boundText(facet.selected.max) : '';
  const [minVal, setMinVal] = useState(selectedMin);
  const [maxVal, setMaxVal] = useState(selectedMax);

  useEffect(() => {
    setMinVal(selectedMin);
    setMaxVal(selectedMax);
  }, [selectedMin, selectedMax]);

  if (!isRange) return null;

  const nonNegative = facet.bounds.min >= 0;
  const rest = { ...place.state };
  delete rest[facet.key];
  const hidden = [...new URLSearchParams(placeHref(place, rest).split('?')[1] ?? '')];

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    const { min: lo, max: hi } = normalizeRangeInput(minVal, maxVal, nonNegative);

    setMinVal(lo);
    setMaxVal(hi);

    // С JS сразу переходим на канонический URL (`?price=430..1000`) через router.push,
    // минуя промежуточный серверный редирект с `?price.min=...&price.max=...` и мерцание.
    // Без JS форма продолжает работать штатно как GET на `place.basePath` (R14).
    if (router) {
      event.preventDefault();
      const nextState: FilterState =
        lo !== '' || hi !== ''
          ? {
              ...rest,
              [facet.key]: {
                ...(lo !== '' ? { min: Number(lo) } : {}),
                ...(hi !== '' ? { max: Number(hi) } : {}),
              },
            }
          : rest;
      router.push(placeHref(place, nextState), { scroll: false });
      return;
    }
    const minEl = event.currentTarget.elements.namedItem(`${facet.key}.min`);
    const maxEl = event.currentTarget.elements.namedItem(`${facet.key}.max`);
    if (minEl instanceof HTMLInputElement) minEl.value = lo;
    if (maxEl instanceof HTMLInputElement) maxEl.value = hi;
  };

  return (
    <Form
      action={place.basePath}
      scroll={false}
      onSubmit={handleSubmit}
      data-part="facet-range"
      data-facet-key={facet.key}
      data-non-negative={nonNegative ? 'true' : 'false'}
      className="grid grid-cols-2 gap-2"
    >
      {hidden.map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <label className="grid gap-1">
        <span className="text-xs text-muted">от</span>
        <input
          type="number"
          step="any"
          min={nonNegative ? 0 : undefined}
          inputMode="decimal"
          name={`${facet.key}.min`}
          value={minVal}
          onChange={(e) => setMinVal(e.target.value)}
          placeholder={String(facet.bounds.min)}
          className={rangeInput}
        />
      </label>
      <label className="grid gap-1">
        <span className="text-xs text-muted">до</span>
        <input
          type="number"
          step="any"
          min={nonNegative ? 0 : undefined}
          inputMode="decimal"
          name={`${facet.key}.max`}
          value={maxVal}
          onChange={(e) => setMaxVal(e.target.value)}
          placeholder={String(facet.bounds.max)}
          className={rangeInput}
        />
      </label>
      {showSubmit && (
        <button
          type="submit"
          className="col-span-2 min-h-9 rounded-md border border-border-strong text-sm text-ink transition-colors hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent"
        >
          Применить
        </button>
      )}
    </Form>
  );
}
