'use client';

import { useLivePreviewContext } from '@payloadcms/ui';
import { useEffect, useRef } from 'react';

import {
  DEFAULT_PREVIEW_BREAKPOINT,
  computePreviewDeviceVars,
  defaultZoomForBreakpoint,
} from './preview-breakpoint';

const ACTIVE_WINDOW_SELECTOR = '.live-preview-window--is-live-previewing';

/**
 * Ставит телефон (100%) по умолчанию при открытии Live Preview, 50% при переходе
 * на монитор и синхронизирует CSS-переменные реального масштабирования устройства.
 *
 * @remarks
 * Работает через публичный `useLivePreviewContext()`. Ручную смену масштаба
 * не перебивает: зум сбрасывается только в момент переключения брейкпоинта.
 */
export function PreviewDefaultBreakpoint() {
  const { breakpoint, isLivePreviewing, setBreakpoint, setZoom, size, zoom } =
    useLivePreviewContext();
  const initializedRef = useRef(false);
  const prevBreakpointRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!isLivePreviewing) {
      initializedRef.current = false;
      prevBreakpointRef.current = undefined;
      return;
    }

    if (!initializedRef.current) {
      initializedRef.current = true;
      if (!breakpoint || breakpoint === 'responsive') {
        prevBreakpointRef.current = DEFAULT_PREVIEW_BREAKPOINT;
        setBreakpoint(DEFAULT_PREVIEW_BREAKPOINT);
        setZoom(1);
        return;
      }
      prevBreakpointRef.current = breakpoint;
      const initialZoom = defaultZoomForBreakpoint(breakpoint);
      if (initialZoom !== null) setZoom(initialZoom);
      return;
    }

    if (breakpoint !== prevBreakpointRef.current) {
      prevBreakpointRef.current = breakpoint;
      const nextZoom = defaultZoomForBreakpoint(breakpoint);
      if (nextZoom !== null) setZoom(nextZoom);
    }
  }, [breakpoint, isLivePreviewing, setBreakpoint, setZoom]);

  useEffect(() => {
    const win = document.querySelector<HTMLElement>(ACTIVE_WINDOW_SELECTOR);
    if (!win) return;

    const clearVars = () => {
      win.style.removeProperty('--whg-device-w');
      win.style.removeProperty('--whg-device-visual-w');
      win.style.removeProperty('--whg-device-zoom');
    };

    if (!isLivePreviewing || !breakpoint || breakpoint === 'responsive') {
      clearVars();
      return;
    }

    const vars = computePreviewDeviceVars(size?.width, zoom);
    if (!vars) {
      clearVars();
      return;
    }

    win.style.setProperty('--whg-device-w', `${vars.deviceWidthPx}px`);
    win.style.setProperty('--whg-device-visual-w', `${vars.visualWidthPx}px`);
    win.style.setProperty('--whg-device-zoom', String(vars.zoom));

    return clearVars;
  }, [breakpoint, isLivePreviewing, size?.width, zoom]);

  return null;
}
