'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Компактная кнопка «Копировать» рядом с реквизитами, телефоном СБП и номером карты.
 */
export function CopyValueButton({
  value,
  label,
}: {
  readonly value: string;
  readonly label: string;
}) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button
      type="button"
      data-part="copy-value"
      aria-label={`Скопировать: ${label}`}
      onClick={() => void copy()}
      className="inline-flex min-h-7 items-center rounded border border-border bg-bg px-2 py-0.5 text-xs font-medium text-ink transition hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [@media(pointer:coarse)]:min-h-10 [@media(pointer:coarse)]:px-3"
    >
      {copied ? 'Скопировано' : 'Копировать'}
    </button>
  );
}
