'use client';

import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { resolveNavSlot, type NavItem, type NavNode } from 'contracts';

import { useSiteNavigation } from './NavigationProvider';

/**
 * Горизонтальная строка навигации шапки с доступным выпадающим списком.
 *
 * @remarks
 * Поддерживает клик, клавиатуру (`Enter`/`Space`, `Escape` с возвратом фокуса,
 * `ArrowDown`/`ArrowUp` по ссылкам подменю) и закрытие по клику снаружи.
 */
export function HeaderNav({
  items: initialItems,
  liveSlot,
  fallbackItems,
}: {
  readonly items: readonly NavNode[];
  readonly liveSlot?: 'header' | undefined;
  readonly fallbackItems?: readonly NavItem[] | undefined;
}) {
  const { navigation } = useSiteNavigation();
  const items =
    liveSlot && navigation
      ? resolveNavSlot(navigation, liveSlot, fallbackItems ?? []).items
      : initialItems;
  const [openId, setOpenId] = useState<string | null>(null);
  const navRef = useRef<HTMLDivElement | null>(null);
  const triggerRefs = useRef(new Map<string, HTMLButtonElement>());
  const menuRefs = useRef(new Map<string, HTMLUListElement>());

  useEffect(() => {
    if (!openId) return undefined;

    const onPointerDown = (event: PointerEvent) => {
      if (!navRef.current?.contains(event.target as Node)) {
        setOpenId(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const prev = openId;
      setOpenId(null);
      triggerRefs.current.get(prev)?.focus();
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openId]);

  const moveMenuFocus = (id: string, delta: 1 | -1) => {
    const links = Array.from(
      menuRefs.current.get(id)?.querySelectorAll<HTMLAnchorElement>('a') ?? [],
    );
    if (links.length === 0) return;
    const current = links.indexOf(document.activeElement as HTMLAnchorElement);
    const next =
      current === -1
        ? delta === 1
          ? 0
          : links.length - 1
        : (current + delta + links.length) % links.length;
    links[next]?.focus();
  };

  return (
    <div ref={navRef} className="mx-auto flex w-max items-center gap-7">
      {items.map((item, idx) => {
        const validChildren = (item.children ?? []).filter((child) => Boolean(child.href));
        const hasChildren = validChildren.length > 0;
        const isOpen = openId === item.id;
        const alignRight = idx === items.length - 1;

        if (!hasChildren) {
          if (!item.href) return null;
          return (
            <Link
              key={item.id}
              href={item.href}
              target={item.external ? '_blank' : undefined}
              rel={item.external ? 'noopener noreferrer' : undefined}
              className="text-muted hover:text-ink transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {item.label}
            </Link>
          );
        }

        return (
          <div
            key={item.id}
            className="relative flex items-center"
            onBlur={(event) => {
              if (isOpen && !event.currentTarget.contains(event.relatedTarget as Node | null)) {
                setOpenId(null);
              }
            }}
            onKeyDown={(event) => {
              if (!isOpen) {
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  setOpenId(item.id);
                  requestAnimationFrame(() => moveMenuFocus(item.id, 1));
                }
                return;
              }
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                moveMenuFocus(item.id, 1);
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                moveMenuFocus(item.id, -1);
              }
            }}
          >
            {item.href ? (
              <>
                <Link
                  href={item.href}
                  target={item.external ? '_blank' : undefined}
                  rel={item.external ? 'noopener noreferrer' : undefined}
                  className="text-muted hover:text-ink transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  {item.label}
                </Link>
                <button
                  ref={(el) => {
                    if (el) triggerRefs.current.set(item.id, el);
                    else triggerRefs.current.delete(item.id);
                  }}
                  type="button"
                  aria-expanded={isOpen}
                  aria-haspopup="menu"
                  aria-label={`Раскрыть раздел ${item.label}`}
                  onClick={() => setOpenId((prev) => (prev === item.id ? null : item.id))}
                  className="ml-0.5 inline-flex items-center justify-center rounded p-1.5 text-muted hover:text-ink transition-colors focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <ChevronDown
                    size={14}
                    aria-hidden="true"
                    className={isOpen ? 'rotate-180 transition-transform' : 'transition-transform'}
                  />
                </button>
              </>
            ) : (
              <button
                ref={(el) => {
                  if (el) triggerRefs.current.set(item.id, el);
                  else triggerRefs.current.delete(item.id);
                }}
                type="button"
                aria-expanded={isOpen}
                aria-haspopup="menu"
                onClick={() => setOpenId((prev) => (prev === item.id ? null : item.id))}
                className="inline-flex items-center gap-1 text-muted hover:text-ink transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <span>{item.label}</span>
                <ChevronDown
                  size={14}
                  aria-hidden="true"
                  className={isOpen ? 'rotate-180 transition-transform' : 'transition-transform'}
                />
              </button>
            )}

            {isOpen && (
              <ul
                ref={(el) => {
                  if (el) menuRefs.current.set(item.id, el);
                  else menuRefs.current.delete(item.id);
                }}
                role="menu"
                className={[
                  'absolute top-full z-30 mt-2 min-w-52 rounded-lg border border-border bg-paper py-1.5 shadow-[var(--shadow-overlay)]',
                  alignRight ? 'right-0' : 'left-0',
                ].join(' ')}
              >
                {validChildren.map((child) => {
                  return (
                    <li key={child.id} role="none">
                      <Link
                        href={child.href!}
                        role="menuitem"
                        target={child.external ? '_blank' : undefined}
                        rel={child.external ? 'noopener noreferrer' : undefined}
                        onClick={() => setOpenId(null)}
                        className="flex min-h-10 items-center px-4 py-2 text-sm text-ink hover:bg-surface-hover transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-accent"
                      >
                        {child.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}
