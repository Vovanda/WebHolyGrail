'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

import {
  DEFAULT_PREVIEW_PANE_STATE,
  DEFAULT_PREVIEW_WIDTH_PCT,
  MAX_PREVIEW_WIDTH_PCT,
  MIN_PREVIEW_WIDTH_PCT,
  PREVIEW_CLOSE_EVENT,
  PREVIEW_PANE_STORAGE_KEY,
  computeVisiblePaneHeight,
  computeWidthPctFromPointer,
  isNarrowPreviewViewport,
  parsePreviewPaneState,
  serializePreviewPaneState,
  shouldClosePreviewOnEscape,
  stepPreviewWidth,
  type PreviewPaneState,
} from './preview-pane';

const WRAPPER_SELECTOR = '.collection-edit__main-wrapper';
const ACTIVE_WINDOW_SELECTOR = '.live-preview-window--is-live-previewing';
const TOOLBAR_CONTROLS_SELECTOR = '.live-preview-toolbar .live-preview-toolbar-controls';
const TOGGLER_SELECTOR = '#live-preview-toggler';
const NESTED_OVERLAY_SELECTOR =
  '.popup__content, .payload__modal-item, .drawer--isOpen, .whg-modal-backdrop:not([hidden])';

function requestCloseLivePreview(): void {
  window.dispatchEvent(new CustomEvent(PREVIEW_CLOSE_EVENT));
  window.setTimeout(() => {
    const stillOpen = document.querySelector(ACTIVE_WINDOW_SELECTOR);
    if (stillOpen) {
      document.querySelector<HTMLButtonElement>(TOGGLER_SELECTOR)?.click();
    }
    document.querySelector<HTMLButtonElement>(TOGGLER_SELECTOR)?.focus?.();
  }, 0);
}

function readStoredState(): PreviewPaneState {
  try {
    return parsePreviewPaneState(window.localStorage.getItem(PREVIEW_PANE_STORAGE_KEY));
  } catch {
    return DEFAULT_PREVIEW_PANE_STATE;
  }
}

function writeStoredState(state: PreviewPaneState): void {
  try {
    window.localStorage.setItem(PREVIEW_PANE_STORAGE_KEY, serializePreviewPaneState(state));
  } catch {
    // Приватный режим или переполненный storage не должны ломать админку.
  }
}

/**
 * Вертикальный разделитель ширины и кнопка стороны (слева/справа) для Live Preview.
 *
 * @remarks
 * Подключён как provider в `payload.config.ts`, поэтому возвращает ровно `{children}`
 * без лишних соседних слотов в React-дереве (иначе SSR и клиент расходятся по `useId()`).
 * Сплиттер и кнопка стороны монтируются в DOM панели предпросмотра через `useEffect`,
 * состояние хранится в `localStorage` и применяется CSS-переменными на обёртке формы.
 */
export function PreviewPaneControls({ children }: { readonly children?: ReactNode }) {
  const [state, setState] = useState<PreviewPaneState>(DEFAULT_PREVIEW_PANE_STATE);
  const [wrapper, setWrapper] = useState<HTMLElement | null>(null);
  const [toolbarControls, setToolbarControls] = useState<HTMLElement | null>(null);
  const draggingRef = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    setState(readStoredState());
  }, []);

  // Следим за появлением/закрытием панели Live Preview при переходах между документами.
  useEffect(() => {
    let raf = 0;

    const locate = () => {
      const candidates = document.querySelectorAll<HTMLElement>(WRAPPER_SELECTOR);
      let nextWrapper: HTMLElement | null = null;
      for (const el of candidates) {
        if (el.querySelector(`:scope > ${ACTIVE_WINDOW_SELECTOR}`)) {
          nextWrapper = el;
          break;
        }
      }
      const nextToolbar =
        nextWrapper?.querySelector<HTMLElement>(TOOLBAR_CONTROLS_SELECTOR) ?? null;
      setWrapper((prev) => (prev === nextWrapper ? prev : nextWrapper));
      setToolbarControls((prev) => (prev === nextToolbar ? prev : nextToolbar));
    };

    const schedule = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        locate();
      });
    };

    locate();
    const observer = new MutationObserver((records) => {
      const relevant = records.some((r) => {
        if (r.type === 'attributes') {
          return (
            r.target instanceof Element &&
            (r.target.classList.contains('live-preview-window') ||
              r.target.classList.contains('collection-edit__main-wrapper'))
          );
        }
        return r.addedNodes.length > 0 || r.removedNodes.length > 0;
      });
      if (relevant) schedule();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, []);

  // Применяем ширину и сторону на активную обёртку; при закрытии подчищаем за собой.
  useEffect(() => {
    if (!wrapper) return;
    wrapper.style.setProperty('--whg-preview-width', `${state.widthPct}%`);
    wrapper.dataset['whgPreviewSide'] = state.side;
    const splitter = wrapper.querySelector<HTMLElement>(':scope > .whg-preview-splitter');
    if (splitter) {
      splitter.setAttribute('aria-valuenow', String(Math.round(state.widthPct)));
    }
    return () => {
      wrapper.style.removeProperty('--whg-preview-width');
      delete wrapper.dataset['whgPreviewSide'];
      delete wrapper.dataset['whgResizing'];
    };
  }, [wrapper, state.widthPct, state.side]);

  // Монтируем вертикальный разделитель ширины прямо в обёртку Live Preview.
  useEffect(() => {
    if (!wrapper) return;
    const splitter = document.createElement('div');
    splitter.className = 'whg-preview-splitter';
    splitter.setAttribute('role', 'separator');
    splitter.setAttribute('aria-orientation', 'vertical');
    splitter.setAttribute('aria-label', 'Ширина предпросмотра');
    splitter.setAttribute('aria-valuemin', String(MIN_PREVIEW_WIDTH_PCT));
    splitter.setAttribute('aria-valuemax', String(MAX_PREVIEW_WIDTH_PCT));
    splitter.setAttribute('aria-valuenow', String(Math.round(stateRef.current.widthPct)));
    splitter.tabIndex = 0;
    splitter.title = 'Потяните для изменения ширины (двойной клик - сброс на 50%)';

    const updateState = (next: PreviewPaneState) => {
      setState(next);
      writeStoredState(next);
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      event.preventDefault();
      draggingRef.current = true;
      wrapper.dataset['whgResizing'] = 'true';
      splitter.setPointerCapture(event.pointerId);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!draggingRef.current) return;
      const rect = wrapper.getBoundingClientRect();
      const widthPct = computeWidthPctFromPointer(
        event.clientX,
        rect.left,
        rect.width,
        stateRef.current.side,
      );
      wrapper.style.setProperty('--whg-preview-width', `${widthPct}%`);
      splitter.setAttribute('aria-valuenow', String(Math.round(widthPct)));
      setState((prev) => (prev.widthPct === widthPct ? prev : { ...prev, widthPct }));
    };

    const stopDragging = (event: PointerEvent) => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      delete wrapper.dataset['whgResizing'];
      if (splitter.hasPointerCapture(event.pointerId)) {
        splitter.releasePointerCapture(event.pointerId);
      }
      writeStoredState(stateRef.current);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        const nextWidth = stepPreviewWidth(
          stateRef.current.widthPct,
          event.key,
          stateRef.current.side,
        );
        updateState({ ...stateRef.current, widthPct: nextWidth });
      } else if (event.key === 'Home') {
        event.preventDefault();
        updateState({ ...stateRef.current, widthPct: DEFAULT_PREVIEW_WIDTH_PCT });
      }
    };

    const onDoubleClick = () => {
      updateState({ ...stateRef.current, widthPct: DEFAULT_PREVIEW_WIDTH_PCT });
    };

    splitter.addEventListener('pointerdown', onPointerDown);
    splitter.addEventListener('pointermove', onPointerMove);
    splitter.addEventListener('pointerup', stopDragging);
    splitter.addEventListener('pointercancel', stopDragging);
    splitter.addEventListener('keydown', onKeyDown);
    splitter.addEventListener('dblclick', onDoubleClick);
    wrapper.appendChild(splitter);

    return () => {
      splitter.removeEventListener('pointerdown', onPointerDown);
      splitter.removeEventListener('pointermove', onPointerMove);
      splitter.removeEventListener('pointerup', stopDragging);
      splitter.removeEventListener('pointercancel', stopDragging);
      splitter.removeEventListener('keydown', onKeyDown);
      splitter.removeEventListener('dblclick', onDoubleClick);
      splitter.remove();
    };
  }, [wrapper]);

  // Монтируем кнопку переключения стороны ⇄ в тулбар Live Preview.
  useEffect(() => {
    if (!toolbarControls) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'whg-preview-side-btn';
    btn.textContent = '⇄';

    const syncAttrs = (side: PreviewPaneState['side']) => {
      btn.setAttribute(
        'aria-label',
        side === 'left' ? 'Переместить предпросмотр вправо' : 'Переместить предпросмотр влево',
      );
      btn.setAttribute('aria-pressed', String(side === 'left'));
      btn.title =
        side === 'left'
          ? 'Предпросмотр слева - перенести вправо'
          : 'Предпросмотр справа - перенести влево';
    };

    syncAttrs(stateRef.current.side);

    const onClick = () => {
      const nextSide = stateRef.current.side === 'left' ? 'right' : 'left';
      const next: PreviewPaneState = { ...stateRef.current, side: nextSide };
      syncAttrs(nextSide);
      setState(next);
      writeStoredState(next);
    };

    btn.addEventListener('click', onClick);
    toolbarControls.appendChild(btn);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'whg-preview-close-btn';
    closeBtn.textContent = 'Закрыть';
    closeBtn.setAttribute('aria-label', 'Закрыть предпросмотр');
    closeBtn.title = 'Закрыть предпросмотр (Esc)';
    closeBtn.addEventListener('click', requestCloseLivePreview);
    toolbarControls.appendChild(closeBtn);

    return () => {
      btn.removeEventListener('click', onClick);
      btn.remove();
      closeBtn.removeEventListener('click', requestCloseLivePreview);
      closeBtn.remove();
    };
  }, [toolbarControls]);

  // Синхронизируем атрибуты кнопки стороны при смене состояния извне/storage.
  useEffect(() => {
    if (!toolbarControls) return;
    const btn = toolbarControls.querySelector<HTMLButtonElement>(':scope > .whg-preview-side-btn');
    if (!btn) return;
    btn.setAttribute(
      'aria-label',
      state.side === 'left' ? 'Переместить предпросмотр вправо' : 'Переместить предпросмотр влево',
    );
    btn.setAttribute('aria-pressed', String(state.side === 'left'));
    btn.title =
      state.side === 'left'
        ? 'Предпросмотр слева - перенести вправо'
        : 'Предпросмотр справа - перенести влево';
  }, [toolbarControls, state.side]);

  // Держим нижний край панели превью ровно у нижней кромки окна, чтобы
  // горизонтальный скроллбар оставался виден даже при scrollTop = 0.
  useEffect(() => {
    if (!wrapper) return;
    const previewWin = wrapper.querySelector<HTMLElement>(`:scope > ${ACTIVE_WINDOW_SELECTOR}`);
    if (!previewWin) return;

    let raf = 0;
    const syncHeight = () => {
      const top = previewWin.getBoundingClientRect().top;
      const h = computeVisiblePaneHeight(window.innerHeight, top);
      previewWin.style.setProperty('--whg-preview-height', `${h}px`);
    };
    const schedule = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        syncHeight();
      });
    };

    syncHeight();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      previewWin.style.removeProperty('--whg-preview-height');
    };
  }, [wrapper]);

  // В модальном режиме (<= 1024px) закрываем предпросмотр по Esc и блокируем скролл фона.
  useEffect(() => {
    if (!wrapper) return;

    const syncBodyLock = () => {
      if (isNarrowPreviewViewport(window.innerWidth)) {
        document.body.dataset['whgPreviewModalLock'] = 'true';
        document.body.style.overflow = 'hidden';
      } else if (document.body.dataset['whgPreviewModalLock']) {
        delete document.body.dataset['whgPreviewModalLock'];
        document.body.style.overflow = '';
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (
        !shouldClosePreviewOnEscape({
          key: event.key,
          viewportWidth: window.innerWidth,
          isPreviewOpen: Boolean(wrapper.querySelector(`:scope > ${ACTIVE_WINDOW_SELECTOR}`)),
          hasNestedOverlay: Boolean(document.querySelector(NESTED_OVERLAY_SELECTOR)),
        })
      ) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      requestCloseLivePreview();
    };

    syncBodyLock();
    window.addEventListener('resize', syncBodyLock, { passive: true });
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('resize', syncBodyLock);
      window.removeEventListener('keydown', onKeyDown, true);
      if (document.body.dataset['whgPreviewModalLock']) {
        delete document.body.dataset['whgPreviewModalLock'];
        document.body.style.overflow = '';
      }
    };
  }, [wrapper]);

  return <>{children}</>;
}
