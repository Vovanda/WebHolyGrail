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
 * Счётчик количества: минус, редактируемое число, плюс в единой капсуле.
 *
 * @remarks
 * Один на корзину, карточку витрины и подсказки поиска, чтобы все места
 * выглядели и вели себя одинаково. Число меняется кнопками `−`/`+` или вводом
 * руками (например, 100 шт.): на `Enter` или потерю фокуса значение приводится
 * к `min..max` (0 убирает позицию из корзины).
 */
export function QuantityStepper({
  value,
  min = 0,
  max,
  title,
  onChange,
  size = 'lg',
  variant = 'default',
  fullWidth = false,
}: {
  readonly value: number;
  readonly min?: number | undefined;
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
    const clamped = Math.min(max, Math.max(min, parsed));
    setDraft(String(clamped));
    if (clamped !== value) onChange(clamped);
  };

  const isAccent = variant === 'accent';

  return (
    <div
      data-part="stepper"
      className={cn(
        'grid grid-cols-[auto_1fr_auto] items-center overflow-hidden rounded-md border transition-colors focus-within:border-accent',
        fullWidth ? 'w-full' : 'w-28',
        SIZE_HEIGHT[size],
        isAccent
          ? 'border-accent bg-[color-mix(in_oklab,var(--color-accent)_10%,transparent)] text-ink'
          : 'border-border-strong bg-surface text-ink',
      )}
    >
      <button
        type="button"
        aria-label={`Меньше: ${title}`}
        disabled={value <= min}
        className={cn(
          'flex h-full items-center justify-center transition-colors hover:bg-accent/15 disabled:opacity-35',
          SIZE_BTN[size],
        )}
        onClick={() => onChange(Math.max(min, value - 1))}
      >
        −
      </button>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        data-part="stepper-value"
        aria-label={`Количество: ${title}`}
        value={draft}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, '');
          setDraft(digits);
        }}
        onBlur={commitDraft}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            setDraft(String(value));
            e.currentTarget.blur();
          }
        }}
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
        onClick={() => onChange(Math.min(max, value + 1))}
      >
        +
      </button>
    </div>
  );
}
