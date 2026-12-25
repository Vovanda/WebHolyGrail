'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { applyRangePairs, type RangePairInput } from '@/lib/shop/catalog-href';

import { SidePanel } from '../SidePanel';
import { type FilterPlace, placeHref } from './facet-parts';
import { getDesktopFiltersOpen, isDesktopViewport, setDesktopFiltersOpen } from './panel-memory';
import { primaryButton } from './ui';

/** Панель была открыта перед переходом: фильтр работает ссылками, и страница перезагружается. */
const REOPEN = 'whg-filters-open';

/**
 * Расширенный фильтр выдачи в боковой панели слева - на любой ширине.
 *
 * @remarks
 * Части: кнопка «Все фильтры» со счётом выбранного (`filter-toggle`), панель
 * с фильтром (`filter`), внизу «Сбросить» и «Показать N» (`filter-show`).
 * Панель сдвигает страницу (`SidePanel`, режим push из whg-layouts), как
 * плейлист у плеера: фильтр - часть той же работы, а не окно поверх. На
 * странице фильтр места не занимает, плитка стоит во всю ширину.
 *
 * Каждый выбор - переход по адресу, поэтому панель помнит, что была открыта,
 * и после перехода открывается снова уже с новым числом найденного: человек
 * выбирает несколько значений подряд, не открывая её заново.
 */
export function CatalogFilters({
  place,
  found,
  selected,
  resetHref,
  locationKey,
  children,
}: {
  /** Контекст выдачи для единого применения всех диапазонов кнопкой внизу панели. */
  readonly place?: FilterPlace | undefined;
  readonly found: number | null;
  /** Сколько условий выбрано - число на кнопке. */
  readonly selected: number;
  /** Адрес без условий фильтра; пусто - сбрасывать нечего. */
  readonly resetHref: string | null;
  /** Канонический адрес выдачи — чтобы сбрасывать REOPEN после мягкой навигации. */
  readonly locationKey?: string | undefined;
  readonly children: React.ReactNode;
}) {
  let router: ReturnType<typeof useRouter> | null = null;
  try {
    router = useRouter();
  } catch {
    // SSR / юнит-тесты без AppRouterContext.
  }
  const [open, setOpen] = useState(() => getDesktopFiltersOpen());
  const [hasPendingRanges, setHasPendingRanges] = useState(false);
  const filterRef = useRef<HTMLDivElement>(null);

  const clearReopen = () => {
    try {
      window.sessionStorage.removeItem(REOPEN);
    } catch {
      // Хранилище недоступно.
    }
  };

  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(REOPEN)) {
        setOpen(true);
        setDesktopFiltersOpen(true);
      }
      window.sessionStorage.removeItem(REOPEN);
    } catch {
      // Хранилище недоступно - панель просто не откроется сама после выбора.
    }
  }, []);

  // Если переход случился мягко внутри Next.js без перезагрузки страницы,
  // временный флаг повторного открытия больше не нужен и не должен всплывать
  // после закрытия панели.
  useEffect(() => {
    clearReopen();
    setHasPendingRanges(false);
  }, [locationKey, found, selected]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/shop')) {
        setDesktopFiltersOpen(false);
      }
    };
  }, []);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    setDesktopFiltersOpen(nextOpen);
    if (!nextOpen) clearReopen();
  };

  // Выбор внутри панели уводит на новый адрес: запоминаем, что её надо открыть снова
  // при полной перезагрузке (без JS), но только пока панель реально открыта.
  const remember = (event: React.SyntheticEvent) => {
    const target = event.target as HTMLElement;
    if (event.type === 'submit' || target.closest('a[href]')) {
      try {
        window.sessionStorage.setItem(REOPEN, '1');
      } catch {
        // См. выше.
      }
    }
  };

  const collectRangePairs = (): RangePairInput[] => {
    const root = filterRef.current;
    if (!root) return [];
    const forms = root.querySelectorAll<HTMLFormElement>(
      '[data-part="facet-range"][data-facet-key]',
    );
    const pairs: RangePairInput[] = [];
    for (const form of forms) {
      const key = form.dataset.facetKey;
      if (!key) continue;
      const minEl = form.elements.namedItem(`${key}.min`);
      const maxEl = form.elements.namedItem(`${key}.max`);
      pairs.push({
        key,
        rawMin: minEl instanceof HTMLInputElement ? minEl.value : '',
        rawMax: maxEl instanceof HTMLInputElement ? maxEl.value : '',
        nonNegative: form.dataset.nonNegative !== 'false',
      });
    }
    return pairs;
  };

  const handleApply = () => {
    if (place && router) {
      const { nextState, changed } = applyRangePairs(place.state, collectRangePairs());
      if (changed) {
        setHasPendingRanges(false);
        router.push(placeHref(place, nextState), { scroll: false });
      }
    }
    // На ПК боковая панель стоит рядом с выдачей и не захлопывается; на мобилке закрывает шторку.
    if (!isDesktopViewport()) {
      handleOpenChange(false);
    }
  };

  const buttonLabel = hasPendingRanges
    ? 'Применить'
    : found === null
      ? 'Показать'
      : found > 0
        ? `Показать ${found}`
        : 'Ничего не найдено';

  const neutralButton =
    'inline-flex items-center justify-center rounded-md border border-border-strong bg-surface px-5 py-2.5 font-medium text-ink transition-colors hover:bg-surface-hover';

  return (
    <SidePanel
      side="left"
      width="min(22rem, 88vw)"
      title="Все фильтры"
      icon={
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="16" cy="6" r="2" stroke="currentColor" strokeWidth="2" />
          <circle cx="10" cy="12" r="2" stroke="currentColor" strokeWidth="2" />
          <circle cx="18" cy="18" r="2" stroke="currentColor" strokeWidth="2" />
        </svg>
      }
      keepOpenOnDesktop
      open={open}
      onOpenChange={handleOpenChange}
      trigger={({ open: show, isOpen }) => (
        <button
          type="button"
          onClick={show}
          data-part="filter-toggle"
          aria-expanded={isOpen}
          className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent ${
            selected > 0
              ? 'border-accent text-accent'
              : 'border-border-strong text-ink hover:border-ink'
          }`}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <circle cx="16" cy="6" r="2" stroke="currentColor" strokeWidth="2" />
            <circle cx="10" cy="12" r="2" stroke="currentColor" strokeWidth="2" />
            <circle cx="18" cy="18" r="2" stroke="currentColor" strokeWidth="2" />
          </svg>
          Все фильтры
          {selected > 0 && (
            <span className="rounded-full bg-accent px-1.5 text-xs tabular-nums text-accent-fg">
              {selected}
            </span>
          )}
        </button>
      )}
    >
      <div
        ref={filterRef}
        data-part="filter"
        onClickCapture={remember}
        onSubmitCapture={remember}
        onInput={() => {
          if (!place) return;
          const { changed } = applyRangePairs(place.state, collectRangePairs());
          setHasPendingRanges(changed);
        }}
      >
        {children}
      </div>
      <div className="sticky bottom-0 z-[1] -mx-4 mt-6 flex items-center gap-3 border-t border-border bg-[var(--side-panel-bg,var(--color-bg))] px-4 py-3">
        {resetHref && (
          <Link
            href={resetHref}
            scroll={false}
            prefetch={false}
            onClick={remember}
            className="min-h-11 content-center px-2 text-sm text-muted transition-colors hover:text-ink"
          >
            Сбросить
          </Link>
        )}
        <button
          type="button"
          onClick={handleApply}
          data-part="filter-show"
          className={`${!hasPendingRanges && found === 0 ? neutralButton : primaryButton} min-h-11 flex-1`}
        >
          {buttonLabel}
        </button>
      </div>
    </SidePanel>
  );
}
