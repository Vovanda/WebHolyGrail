'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { cn } from '@/lib/utils';

import { SidePanel } from './SidePanel';

/**
 * DetailDrawer — выезжающая слева панель «карточка детали» (item / щенок /
 * помёт). Модалка-overlay не центральная: симметрично NavDrawer (справа).
 *
 * @remarks
 * **URL-shareable.** При открытии: `history.pushState(..., '#d=<type>:<id>')`.
 * Прямая ссылка / шаринг работают. Кнопка «назад» / swipe-back на мобиле /
 * Esc / клик backdrop → `popstate` закрывает (без перехода назад во внешней
 * истории).
 *
 * **Управление снаружи:** parent рендерит `<DetailDrawer slug={...} type={...}>
 * children</DetailDrawer>` — drawer сам слушает hash и открывается. Триггер на
 * клике делает `history.pushState` через хелпер `openDetail()`.
 *
 * **TODO:** портал в `<body>`, focus-trap, lock scroll, transitions.
 */
export interface DetailDrawerProps {
  /** Уникальный ключ — должен совпадать с тем что `openDetail(type, id)` пушит. */
  readonly slug: string;
  /** Префиксы (до `:`), которые обслуживает эта панель (например `['dog', 'rkf']`), чтобы смена вида не дёргала закрытие. */
  readonly kinds?: readonly string[];
  /** Контент внутри. */
  readonly children: React.ReactNode;
  /** Класс на сам drawer (по умолчанию 440px). */
  readonly className?: string;
  /** Заголовок шапки сдвигающей боковой панели (`placement = 'left' | 'right'`). */
  readonly title?: string;
  /** Ширина сдвигающей боковой панели (по умолчанию `min(27.5rem, 90vw)`). */
  readonly width?: string;
  /**
   * Где показать окно.
   *
   * @remarks
   * `left` / `right` — сдвигающая боковая панель (`SidePanel`): на ПК страница
   * отъезжает рядом, без затемнения, позволяя кликать по другим ссылкам и
   * обновлять содержимое на лету; на узком экране (< 1024px) работает как overlay.
   * `center` — диалог посередине с backdrop: для коротких действий (ввод кода).
   */
  readonly placement?: 'left' | 'right' | 'center';
}

function parseHash(): string | null {
  const m = window.location.hash.match(/^#d=([^&]+)/);
  if (!m) return null;
  // Сравнение делаем по декодированному значению, чтобы было устойчиво и для
  // `#d=dog:mars-ares`, и для `#d=dog%3Amars-ares`.
  try {
    return decodeURIComponent(m[1] ?? '');
  } catch {
    return m[1] ?? null;
  }
}

/**
 * Открывает подробности: панель показывает то, что названо в адресе.
 *
 * @remarks
 * Пока панель закрыта, открытие добавляется в историю - тогда «назад» её
 * закрывает. Переход внутри уже открытой панели историю не копит, а заменяет
 * последнюю запись: иначе цепочка «мать - её мать - её отец» превращалась
 * в стопку, и чтобы уйти со страницы, приходилось закрывать десяток карточек
 * подряд. Панель на экране всё это время одна.
 */
export function openDetail(slug: string): void {
  try {
    const address = `#d=${encodeURIComponent(slug)}`;
    const alreadyOpen = window.location.hash.startsWith('#d=');
    if (alreadyOpen) {
      window.history.replaceState({ d: slug }, '', address);
    } else {
      window.history.pushState({ d: slug }, '', address);
    }
    // Force popstate listeners to re-check
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } catch {
    /* SSR */
  }
}

/**
 * Закрывает подробности одним движением.
 *
 * @remarks
 * Когда открытие лежит в истории, шаг назад её и снимает - адрес возвращается
 * к странице, с которой пришли. По прямой ссылке такой записи нет, и шаг назад
 * увёл бы с сайта: тогда решётка просто убирается из адреса.
 */
export function closeDetail(): void {
  try {
    if (!window.location.hash.startsWith('#d=')) return;
    const ours = (window.history.state as { d?: string } | null)?.d;
    if (ours) {
      // Сохраняем текущую позицию прокрутки: history.back() иначе возвращает
      // scrollY к моменту открытия панели и телепортирует страницу наверх.
      const prevX = window.scrollX;
      const prevY = window.scrollY;
      const prevRestoration =
        'scrollRestoration' in window.history ? window.history.scrollRestoration : undefined;
      if (prevRestoration !== undefined) {
        window.history.scrollRestoration = 'manual';
      }
      const restore = () => {
        window.scrollTo({ left: prevX, top: prevY, behavior: 'instant' });
        requestAnimationFrame(() => {
          window.scrollTo({ left: prevX, top: prevY, behavior: 'instant' });
          if (prevRestoration !== undefined) {
            window.history.scrollRestoration = prevRestoration;
          }
        });
      };
      window.addEventListener('popstate', restore, { once: true });
      window.history.back();
      return;
    }
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } catch {
    /* SSR */
  }
}

export function DetailDrawer({
  slug,
  kinds,
  children,
  className,
  title,
  width = 'min(27.5rem, 90vw)',
  placement = 'left',
}: DetailDrawerProps) {
  const [open, setOpen] = useState(false);
  /*
    Содержимое остаётся на месте, пока окно растворяется. Снималось оно сразу
    с закрытием, и окно на глазах схлопывалось до одного крестика: кнопка
    исчезала, поле сжималось вверх. Уходить окно должно как было - целиком
    и без движения.
  */
  const [leaving, setLeaving] = useState(false);
  const isSide = placement !== 'center';

  // Окно закрылось - содержимое живёт до конца анимации, потом снимается.
  const wasOpen = useRef(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (wasOpen.current && !open) {
      setLeaving(true);
      if (isSide) {
        // Держим содержимое ровно до конца --panel-motion-duration (раньше было
        // захардкожено 260ms при длительности 520ms, из-за чего контент пропадал
        // на середине закрытия).
        const raw =
          typeof window !== 'undefined'
            ? getComputedStyle(document.documentElement)
                .getPropertyValue('--panel-motion-duration')
                .trim()
            : '';
        const parsed = raw.endsWith('ms')
          ? parseFloat(raw)
          : raw.endsWith('s')
            ? parseFloat(raw) * 1000
            : 520;
        const durationMs = Number.isFinite(parsed) && parsed > 0 ? parsed : 520;
        timer = setTimeout(() => setLeaving(false), durationMs + 40);
      }
    }
    if (open) setLeaving(false);
    wasOpen.current = open;
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [open, isSide]);

  const close = useCallback(() => {
    if (!open) return;
    setOpen(false);
    closeDetail();
  }, [open]);

  const initializedRef = useRef(false);

  useEffect(() => {
    function matchHash(): boolean {
      const h = parseHash();
      if (!h) return false;
      const myKind = slug.split(':')[0];
      const hKind = h.split(':')[0];
      if (kinds && kinds.length > 0 && hKind) {
        return kinds.includes(hKind);
      }
      if (myKind && hKind) {
        return myKind === hKind;
      }
      return h === slug;
    }

    function check() {
      const shouldOpen = matchHash();
      // На старте страницы с уже открытым `#d=...` в URL (рефреш / прямая ссылка)
      // панель и сдвиг каркаса встают на место мгновенно без анимации выезда.
      if (!initializedRef.current) {
        initializedRef.current = true;
        if (shouldOpen && isSide && typeof document !== 'undefined') {
          document.body.dataset['resizing'] = 'true';
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              delete document.body.dataset['resizing'];
            });
          });
        }
      }
      setOpen(shouldOpen);
    }

    check();
    window.addEventListener('hashchange', check);
    window.addEventListener('popstate', check);
    return () => {
      window.removeEventListener('hashchange', check);
      window.removeEventListener('popstate', check);
    };
  }, [slug, kinds, isSide]);

  // При переключении на другую сущность возвращаем прокрутку тела панели к верху.
  useEffect(() => {
    if (!open || !isSide) return;
    const body = document.querySelector<HTMLElement>(
      `aside.side-panel--push[data-side="${placement}"][data-open="true"] .side-panel__body`,
    );
    if (body) body.scrollTop = 0;
  }, [slug, open, isSide, placement]);

  // Esc to close (для центрального диалога; у SidePanel свой слушатель Esc).
  useEffect(() => {
    if (!open || isSide) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') close();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isSide, close]);

  // Lock body scroll only for center modal; side push panel keeps page scrollable.
  useEffect(() => {
    if (!open || isSide) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open, isSide]);

  if (isSide) {
    return (
      <SidePanel
        side={placement}
        open={open}
        onOpenChange={(next) => {
          if (!next) close();
        }}
        width={width}
        title={title ?? 'Подробности'}
        keepOpenOnDesktop
        {...(className ? { className } : {})}
      >
        {(open || leaving) && children}
      </SidePanel>
    );
  }

  return (
    <>
      {/* Backdrop */}
      <div
        aria-hidden
        onClick={close}
        data-part="detail-backdrop"
        className={cn(
          // Цвет фона - правилом в globals.css: bg-ink/55 не собирается, ink задан переменной.
          'fixed inset-0 z-[60] transition-opacity duration-300',
          open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none',
        )}
      />
      {/* Drawer panel — выезжает слева */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-hidden={!open}
        onTransitionEnd={(event) => {
          // Только собственное растворение окна: переходы внутренних кнопок
          // всплывают сюда же и снимали содержимое раньше времени.
          if (event.target !== event.currentTarget || event.propertyName !== 'opacity') return;
          if (!open) setLeaving(false);
        }}
        className={cn(
          'fixed z-[61] overflow-y-auto overscroll-contain bg-bg',
          /*
            Окно в середине экрана только растворяется - размеры не меняются.

            Раньше переход шёл по всем свойствам разом и вдобавок ужимал окно:
            на закрытии кнопка исчезала, поле сжималось вниз, крестик дёргался.
            Растворение короче открытия: уходящее окно не должно задерживать.
          */
          'transition-opacity ease-out',
          placement === 'center'
            ? cn(
                'left-1/2 top-1/2 w-[min(92vw,560px)] max-h-[85vh] -translate-x-1/2 -translate-y-1/2',
                'rounded-2xl border border-border shadow-[var(--shadow-overlay)]',
                open ? 'opacity-100 duration-200' : 'pointer-events-none opacity-0 duration-150',
              )
            : cn(
                'transition-transform duration-300',
                'top-0 left-0 h-full w-full max-w-[440px]',
                'shadow-[var(--shadow-overlay-side)]',
                open ? 'translate-x-0' : '-translate-x-full',
              ),
          className,
        )}
      >
        {/* Закрытие — та же кнопка-действие, что бургер и закрытие панели. */}
        <button
          type="button"
          onClick={close}
          aria-label="Закрыть"
          className={cn(
            // Тот же вид, что у кнопки меню и закрытия панели: своих кнопок
            // окно не заводит, иначе они разъезжаются вида к виду.
            'action-button',
            /*
              Положение сбоку задаётся своим правилом: набор утилит с
              произвольным значением схлопывался при сборке, и кнопка теряла
              и место, и слой - на телефоне закрыть карточку было нечем.
            */
            placement === 'center' ? 'absolute top-3 right-3 z-[62]' : 'detail-drawer__close',
          )}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          >
            <path d="M6 6l12 12M6 18L18 6" />
          </svg>
        </button>
        {(open || leaving) && children}
      </aside>
    </>
  );
}
