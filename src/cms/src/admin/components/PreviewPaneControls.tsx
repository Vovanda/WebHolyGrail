'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

import {
  DEFAULT_PREVIEW_PANE_STATE,
  DEFAULT_PREVIEW_WIDTH_PCT,
  MAX_PREVIEW_WIDTH_PCT,
  MIN_PREVIEW_WIDTH_PCT,
  PREVIEW_PANE_STORAGE_KEY,
  computeVisiblePaneHeight,
  computeWidthPctFromPointer,
  parsePreviewPaneState,
  serializePreviewPaneState,
  stepPreviewWidth,
  type PreviewPaneState,
} from './preview-pane';

const WRAPPER_SELECTOR = '.collection-edit__main-wrapper';
const ACTIVE_WINDOW_SELECTOR = '.live-preview-window--is-live-previewing';
const TOOLBAR_CONTROLS_SELECTOR = '.live-preview-toolbar .live-preview-toolbar-controls';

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
 * Подключён как provider в `payload.config.ts`, поэтому всегда рендерит `{children}`.
 * Состояние хранится в localStorage и применяется переменными на обёртке формы.
 */
export function PreviewPaneControls({ children }: { readonly children?: ReactNode }) {
  const [state, setState] = useState<PreviewPaneState>(DEFAULT_PREVIEW_PANE_STATE);
  const [hydrated, setHydrated] = useState(false);
  const [wrapper, setWrapper] = useState<HTMLElement | null>(null);
  const [toolbarControls, setToolbarControls] = useState<HTMLElement | null>(null);
  const draggingRef = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    setState(readStoredState());
    setHydrated(true);
  }, []);

  const updateState = useCallback((next: PreviewPaneState) => {
    setState(next);
    writeStoredState(next);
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
    const observer = new MutationObserver(schedule);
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
    return () => {
      wrapper.style.removeProperty('--whg-preview-width');
      delete wrapper.dataset['whgPreviewSide'];
      delete wrapper.dataset['whgResizing'];
    };
  }, [wrapper, state.widthPct, state.side]);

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

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!wrapper || event.button !== 0) return;
      event.preventDefault();
      draggingRef.current = true;
      wrapper.dataset['whgResizing'] = 'true';
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    [wrapper],
  );

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!draggingRef.current || !wrapper) return;
      const rect = wrapper.getBoundingClientRect();
      const widthPct = computeWidthPctFromPointer(
        event.clientX,
        rect.left,
        rect.width,
        stateRef.current.side,
      );
      wrapper.style.setProperty('--whg-preview-width', `${widthPct}%`);
      setState((prev) => (prev.widthPct === widthPct ? prev : { ...prev, widthPct }));
    },
    [wrapper],
  );

  const stopDragging = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      if (wrapper) delete wrapper.dataset['whgResizing'];
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      writeStoredState(stateRef.current);
    },
    [wrapper],
  );

  const onKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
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
    },
    [updateState],
  );

  const onDoubleClick = useCallback(() => {
    updateState({ ...stateRef.current, widthPct: DEFAULT_PREVIEW_WIDTH_PCT });
  }, [updateState]);

  const toggleSide = useCallback(() => {
    const side = stateRef.current.side === 'left' ? 'right' : 'left';
    updateState({ ...stateRef.current, side });
  }, [updateState]);

  const splitterPortal =
    hydrated && wrapper
      ? createPortal(
          <div
            className="whg-preview-splitter"
            role="separator"
            aria-orientation="vertical"
            aria-label="Ширина предпросмотра"
            aria-valuemin={MIN_PREVIEW_WIDTH_PCT}
            aria-valuemax={MAX_PREVIEW_WIDTH_PCT}
            aria-valuenow={Math.round(state.widthPct)}
            tabIndex={0}
            title="Потяните для изменения ширины (двойной клик - сброс на 50%)"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={stopDragging}
            onPointerCancel={stopDragging}
            onKeyDown={onKeyDown}
            onDoubleClick={onDoubleClick}
          />,
          wrapper,
        )
      : null;

  const sideTogglePortal =
    hydrated && toolbarControls
      ? createPortal(
          <button
            type="button"
            className="whg-preview-side-btn"
            aria-label={
              state.side === 'left'
                ? 'Переместить предпросмотр вправо'
                : 'Переместить предпросмотр влево'
            }
            aria-pressed={state.side === 'left'}
            title={
              state.side === 'left'
                ? 'Предпросмотр слева - перенести вправо'
                : 'Предпросмотр справа - перенести влево'
            }
            onClick={toggleSide}
          >
            ⇄
          </button>,
          toolbarControls,
        )
      : null;

  return (
    <>
      {children}
      {splitterPortal}
      {sideTogglePortal}
    </>
  );
}
