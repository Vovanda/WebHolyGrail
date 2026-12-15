'use client';

import { useEffect, useState } from 'react';

import { cn } from '@/lib/utils';

const SIZE_HEIGHT = {
  sm: 'h-8 text-sm',
  md: 'h-10 text-sm',
  lg: 'h-11 text-base',
} as const;

const SIZE_BTN = {
  sm: 'w-8 text-base',
  md: 'w-10 text-lg',
  lg: 'w-11 text-lg',
} as const;

/**
 * Счётчик количества: минус, редактируемое число, плюс.
 *
 * @remarks
 * Один на корзину и карточку витрины, чтобы оба места выглядели и вели себя
 * одинаково. Число можно менять кнопками `−`/`+` или ввести руками (например, 100 шт.):
 * на `Enter` или потерю фокуса значение приводится к `0..max` (0 убирает позицию).
 *
 * В режиме `fullWidth` (`variant="accent"`) рендерится единой капсулой той же
 * высоты, что и кнопка «В корзину» (`sm`/`md`/`lg`), чтобы карточка при
 * добавлении не меняла высоту ни на пиксель.
 */
export function QuantityStepper({
  value,
  max,
  title,
  onChange,
  size = 'lg',
  variant = 'default',
  fullWidth = false,
}: {
  readonly value: number;
  readonly max: number;
  /** Название позиции - для подписи кнопок скринридеру. */
  readonly title: string;
  readonly onChange: (next: number) => void;
  readonly size?: 'sm' | 'md' | 'lg' | undefined;
  readonly variant?: 'default' | 'accent' | undefined;
  readonly fullWidth?: boolean | undefined;
}) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commitDraft = () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      setDraft(String(value));
      return;
    }
    const parsed = Number.parseInt(trimmed, 10);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.min(max, Math.max(0, parsed));
    setDraft(String(clamped));
    if (clamped !== value) onChange(clamped);
  };

  const inputProps = {
    type: 'text' as const,
    inputMode: 'numeric' as const,
    pattern: '[0-9]*',
    'data-part': 'stepper-value',
    'aria-label': `Количество: ${title}`,
    value: draft,
    onFocus: (e: React.FocusEvent<HTMLInputElement>) => e.currentTarget.select(),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const digits = e.target.value.replace(/\D/g, '');
      setDraft(digits);
    },
    onBlur: commitDraft,
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') {
        e.currentTarget.blur();
      } else if (e.key === 'Escape') {
        setDraft(String(value));
        e.currentTarget.blur();
      }
    },
  };

  if (fullWidth) {
    const isAccent = variant === 'accent';
    return (
      <div
        data-part="stepper"
        className={cn(
          'grid w-full grid-cols-[auto_1fr_auto] items-center overflow-hidden rounded-md border transition-colors focus-within:border-accent',
          SIZE_HEIGHT[size],
          isAccent
            ? 'border-accent bg-[color-mix(in_oklab,var(--color-accent)_10%,transparent)] text-ink'
            : 'border-border-strong bg-surface text-ink',
        )}
      >
        <button
          type="button"
          aria-label={`Меньше: ${title}`}
          className={cn(
            'flex h-full items-center justify-center transition-colors hover:bg-accent/15',
            SIZE_BTN[size],
          )}
          onClick={() => onChange(value - 1)}
        >
          −
        </button>
        <input
          {...inputProps}
          className="h-full w-full min-w-0 bg-transparent text-center font-medium tabular-nums text-ink outline-none"
        />
        <button
          type="button"
          aria-label={`Больше: ${title}`}
          disabled={value >= max}
          className={cn(
            'flex h-full items-center justify-center transition-colors hover:bg-accent/15 disabled:opacity-35',
            SIZE_BTN[size],
          )}
          onClick={() => onChange(value + 1)}
        >
          +
        </button>
      </div>
    );
  }

  return (
    <div data-part="stepper" className="flex items-center gap-2">
      <button
        type="button"
        aria-label={`Меньше: ${title}`}
        className={stepButton}
        onClick={() => onChange(value - 1)}
      >
        −
      </button>
      <input
        {...inputProps}
        className="h-11 w-12 rounded-md border border-transparent bg-transparent text-center tabular-nums text-ink outline-none focus:border-accent"
      />
      <button
        type="button"
        aria-label={`Больше: ${title}`}
        disabled={value >= max}
        className={stepButton}
        onClick={() => onChange(value + 1)}
      >
        +
      </button>
    </div>
  );
}

const stepButton =
  'flex h-11 w-11 items-center justify-center rounded-md border border-border text-lg text-ink transition-colors hover:bg-surface-hover disabled:opacity-40';
