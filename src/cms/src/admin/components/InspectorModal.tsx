'use client';

import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';

export interface InspectorModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly badge?: string | number | undefined;
  readonly size?: 'medium' | 'wide' | 'fullscreen';
  readonly returnFocusTo?: RefObject<HTMLElement | null> | undefined;
  readonly footer?: ReactNode;
  readonly keepMounted?: boolean;
  readonly preload?: boolean;
  readonly children: ReactNode;
}

/**
 * Чистое окно поверх формы без лишних элементов для редактирования объёмных
 * полей (массивы, множественные файлы, код).
 *
 * @remarks
 * `z-index: 25` — ниже системных дроверов Payload (`--z-modal: 30`), поэтому
 * окна «Выбрать из существующих» и «Создать» всегда открываются поверх нашего.
 * Рендерится порталом в `document.body`, чтобы не обрезалось карточками блоков.
 */
export function InspectorModal({
  open,
  onClose,
  title,
  badge,
  size = 'medium',
  returnFocusTo,
  footer,
  keepMounted = false,
  preload = false,
  children,
}: InspectorModalProps) {
  const titleId = useId();
  const [mounted, setMounted] = useState(false);
  const [hasOpened, setHasOpened] = useState(open || Boolean(preload));
  const onCloseRef = useRef(onClose);
  const returnFocusToRef = useRef(returnFocusTo);
  const wasOpenRef = useRef(false);

  onCloseRef.current = onClose;
  returnFocusToRef.current = returnFocusTo;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (open) setHasOpened(true);
  }, [open]);

  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        window.setTimeout(() => {
          returnFocusToRef.current?.current?.focus?.();
        }, 0);
      }
      return;
    }

    wasOpenRef.current = true;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Не закрываем нашу модалку, если поверх открыт системный дровер Payload или селект.
      if (
        document.querySelector(
          '.payload__modal-item, .drawer--isOpen, .rs__menu, [data-whg-nested-modal]',
        )
      )
        return;
      event.stopPropagation();
      onCloseRef.current();
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open]);

  const shouldRender = open || (Boolean(keepMounted) && hasOpened);
  if (!mounted || !shouldRender || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={`whg-modal-backdrop${size === 'fullscreen' ? ' whg-modal-backdrop--fullscreen' : ''}`}
      hidden={!open}
      aria-hidden={!open || undefined}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={`whg-modal${size === 'wide' ? ' whg-modal--wide' : ''}${size === 'fullscreen' ? ' whg-modal--fullscreen' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="whg-modal__head">
          <div className="whg-modal__title-wrap">
            <h2 id={titleId} className="whg-modal__title">
              {title}
            </h2>
            {badge !== undefined && badge !== '' && (
              <span className="whg-array-count">{badge}</span>
            )}
          </div>
          <div className="whg-modal__head-actions">
            <button type="button" className="whg-modal__done" onClick={onClose}>
              Готово
            </button>
            <button
              type="button"
              className="whg-modal__close"
              onClick={onClose}
              aria-label="Закрыть окно"
            >
              ×
            </button>
          </div>
        </header>
        <div className="whg-modal__body">{children}</div>
        {footer && <footer className="whg-modal__foot">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}
