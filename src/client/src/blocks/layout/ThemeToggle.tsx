'use client';

import { useEffect, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';

import { setTheme, THEME_CHANGE_EVENT } from '@/lib/theme-bootstrap';

/**
 * ThemeToggle — циклический переключатель light → dark → auto → light.
 *
 * @remarks
 * При mount читает state из localStorage('hg-theme'):
 *  - 'light' / 'dark' — explicit override от юзера
 *  - отсутствует / 'auto' — auto mode (следует prefers-color-scheme)
 *
 * Click cycle: light → dark → auto → light → ...
 * Иконка отражает текущее значение: Sun / Moon / Monitor.
 */

const STORAGE_KEY = 'hg-theme';
type Mode = 'light' | 'dark' | 'auto';

function readCurrentMode(): Mode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // private mode / CSP
  }
  return 'auto';
}

function nextMode(current: Mode): Mode {
  if (current === 'light') return 'dark';
  if (current === 'dark') return 'auto';
  return 'light';
}

const LABELS: Record<Mode, string> = {
  light: 'Светлая тема',
  dark: 'Тёмная тема',
  auto: 'Авто (по системе)',
};

export function ThemeToggle({ className }: { readonly className?: string }) {
  // Default 'auto' при SSR — кнопка видима сразу без skeleton-задержки.
  // После hydration useEffect перечитывает реальное состояние из localStorage,
  // если оно отличается — icon сменится (один кадр flash, не критично).
  const [mode, setMode] = useState<Mode>('auto');

  useEffect(() => {
    setMode(readCurrentMode());
    const syncFromEvent = (event: Event) => {
      const nextModeVal = (event as CustomEvent<{ mode?: Mode }>).detail?.mode;
      if (nextModeVal === 'light' || nextModeVal === 'dark' || nextModeVal === 'auto') {
        setMode(nextModeVal);
      } else {
        setMode(readCurrentMode());
      }
    };
    const syncFromStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === STORAGE_KEY) {
        setMode(readCurrentMode());
      }
    };
    window.addEventListener(THEME_CHANGE_EVENT, syncFromEvent);
    window.addEventListener('storage', syncFromStorage);
    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, syncFromEvent);
      window.removeEventListener('storage', syncFromStorage);
    };
  }, []);

  const next = nextMode(mode);
  const Icon = mode === 'dark' ? Moon : mode === 'light' ? Sun : Monitor;

  return (
    <span className="inline-flex items-center gap-1">
      <button
        type="button"
        data-part="theme-toggle"
        onClick={() => {
          setTheme(next);
          setMode(next);
        }}
        aria-label={`Текущая: ${LABELS[mode]}. Click → ${LABELS[next]}`}
        title={`${LABELS[mode]} → ${LABELS[next]}`}
        className={'icon-button ' + (className ?? '')}
      >
        <Icon size={18} />
      </button>
      {/* Выделенный пустой контейнер для опциональных доменных порталов (без смешения с детьми кнопки). */}
      <span data-part="theme-toggle-slot" className="contents" />
    </span>
  );
}
