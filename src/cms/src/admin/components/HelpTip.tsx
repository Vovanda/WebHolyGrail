'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { computeHelpPopoverPosition, type HelpPopoverPosition } from './help-popover-position';

export interface HelpTipProps {
  readonly text: string;
  readonly label?: string | undefined;
  readonly className?: string | undefined;
}

/**
 * Компактная кнопка `?` с всплывающим поповером подсказки.
 *
 * @remarks
 * Поповер рендерится порталом в `document.body` (`z-index: 45` — выше
 * `InspectorModal`, ниже системных дроверов Payload), открывается по наведению,
 * фокусу и клику (на тач-экранах работает по тапу), закрывается по `Escape`
 * с возвратом фокуса или по клику снаружи.
 */
export function HelpTip({ text, label, className }: HelpTipProps) {
  const cleanText = text.trim();
  const tipId = useId();
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const suppressFocusOpenRef = useRef(false);

  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pos, setPos] = useState<HelpPopoverPosition>({
    left: -9999,
    top: -9999,
    placement: 'bottom',
  });

  const open = pinned || hovered || focused;

  const cancelCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const scheduleHoverClose = useCallback(() => {
    cancelCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setHovered(false);
      closeTimerRef.current = null;
    }, 120);
  }, [cancelCloseTimer]);

  const updatePosition = useCallback(() => {
    const anchorEl = buttonRef.current;
    const popEl = popoverRef.current;
    if (!anchorEl || !popEl) return;
    const anchorRect = anchorEl.getBoundingClientRect();
    const popRect = popEl.getBoundingClientRect();
    setPos(
      computeHelpPopoverPosition(
        {
          left: anchorRect.left,
          right: anchorRect.right,
          top: anchorRect.top,
          bottom: anchorRect.bottom,
        },
        { width: window.innerWidth, height: window.innerHeight },
        { width: popRect.width || 280, height: popRect.height || 64 },
      ),
    );
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, cleanText, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const handleViewportChange = () => updatePosition();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      suppressFocusOpenRef.current = true;
      setPinned(false);
      setHovered(false);
      setFocused(false);
      buttonRef.current?.focus?.();
    };
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (buttonRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setPinned(false);
      setHovered(false);
      setFocused(false);
    };

    window.addEventListener('resize', handleViewportChange, { passive: true });
    window.addEventListener('scroll', handleViewportChange, { capture: true, passive: true });
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('pointerdown', handlePointerDown, true);
    return () => {
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, { capture: true });
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('pointerdown', handlePointerDown, true);
    };
  }, [open, updatePosition]);

  useEffect(() => cancelCloseTimer, [cancelCloseTimer]);

  if (!cleanText) return null;

  const ariaLabel = label ? `Подсказка: ${label}` : 'Показать подсказку';

  return (
    <span className={className ? `whg-help-wrap ${className}` : 'whg-help-wrap'}>
      <button
        ref={buttonRef}
        type="button"
        className="whg-help-btn"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-describedby={open ? tipId : undefined}
        onClick={(event) => {
          event.stopPropagation();
          setPinned((prev) => {
            if (prev) {
              setHovered(false);
              setFocused(false);
              return false;
            }
            return true;
          });
        }}
        onMouseEnter={() => {
          cancelCloseTimer();
          setHovered(true);
        }}
        onMouseLeave={scheduleHoverClose}
        onFocus={(event) => {
          const suppressed = suppressFocusOpenRef.current;
          suppressFocusOpenRef.current = false;
          if (!suppressed && event.currentTarget.matches(':focus-visible')) {
            setFocused(true);
          }
        }}
        onBlur={() => setFocused(false)}
      >
        ?
      </button>
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            id={tipId}
            role="tooltip"
            className="whg-help-popover"
            data-placement={pos.placement}
            style={{ top: pos.top, left: pos.left }}
            onMouseEnter={cancelCloseTimer}
            onMouseLeave={scheduleHoverClose}
          >
            {cleanText}
          </div>,
          document.body,
        )}
    </span>
  );
}
