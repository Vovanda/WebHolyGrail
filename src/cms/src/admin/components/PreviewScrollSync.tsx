'use client';

import {
  PREVIEW_SCROLL_DEBOUNCE_MS,
  PREVIEW_SCROLL_ECHO_MS,
  interpolateScrollTop,
  previewScrollMessage,
  readPreviewScroll,
  scrollDurationFor,
  scrollRatio,
  scrollTopFor,
  shouldSyncScroll,
} from 'contracts';
import { useEffect, useRef, type ReactNode } from 'react';

/** Рамка предпросмотра, как её размечает Payload. */
const PREVIEW_FRAME = '.live-preview-window iframe';

function previewFrame(): HTMLIFrameElement | null {
  return document.querySelector<HTMLIFrameElement>(PREVIEW_FRAME);
}

function frameOrigin(frame: HTMLIFrameElement): string | null {
  if (!frame.src) return null;
  try {
    return new URL(frame.src).origin;
  } catch {
    return null;
  }
}

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Шлёт в рамку долю прокрутки формы; рамки нет - ничего не делает. */
function sendRatio(): void {
  const frame = previewFrame();
  if (!frame?.contentWindow) return;
  const origin = frameOrigin(frame);
  if (!origin) return;
  const page = document.scrollingElement ?? document.documentElement;
  const ratio = scrollRatio(page.scrollTop, page.scrollHeight, page.clientHeight);
  frame.contentWindow.postMessage(previewScrollMessage(ratio), origin);
}

/**
 * Двусторонняя синхронизация прокрутки формы и панели предпросмотра.
 *
 * @remarks
 * Стоит провайдером на всю админку: где панели нет, он молчит.
 * Исходящая прокрутка уходит с задержкой 320мс, чтобы при быстром пролистывании
 * свёрнутых блоков превью не мельтешило. Входящая прокрутка едет плавной
 * rAF-анимацией easeOutCubic (480-950мс) и мгновенно отменяется при касании
 * или колёсике пользователя.
 */
export function PreviewScrollSync({ children }: { readonly children?: ReactNode }) {
  const suppressOutUntilRef = useRef(0);

  useEffect(() => {
    let timer: number | null = null;
    let rafId: number | null = null;

    const clearTimer = () => {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    };

    const cancelAnimation = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const glideTo = (targetTop: number) => {
      cancelAnimation();
      if (prefersReducedMotion()) {
        suppressOutUntilRef.current = Date.now() + PREVIEW_SCROLL_ECHO_MS;
        window.scrollTo({ top: targetTop, behavior: 'auto' });
        return;
      }
      const page = document.scrollingElement ?? document.documentElement;
      const startTop = page.scrollTop;
      const duration = scrollDurationFor(Math.abs(targetTop - startTop));
      const startedAt = performance.now();
      suppressOutUntilRef.current = Date.now() + duration + PREVIEW_SCROLL_ECHO_MS;

      const step = (now: number) => {
        const progress = Math.min(1, (now - startedAt) / duration);
        suppressOutUntilRef.current = Date.now() + PREVIEW_SCROLL_ECHO_MS;
        window.scrollTo(0, interpolateScrollTop(startTop, targetTop, progress));
        if (progress < 1) {
          rafId = window.requestAnimationFrame(step);
        } else {
          rafId = null;
        }
      };

      rafId = window.requestAnimationFrame(step);
    };

    const onUserInteract = () => {
      if (rafId !== null) {
        cancelAnimation();
        suppressOutUntilRef.current = 0;
      }
    };

    const onScroll = () => {
      if (Date.now() < suppressOutUntilRef.current) return;
      clearTimer();
      timer = window.setTimeout(() => {
        timer = null;
        if (Date.now() < suppressOutUntilRef.current) return;
        sendRatio();
      }, PREVIEW_SCROLL_DEBOUNCE_MS);
    };

    const onMessage = (event: MessageEvent) => {
      const frame = previewFrame();
      if (!frame?.contentWindow || event.source !== frame.contentWindow) return;
      const origin = frameOrigin(frame);
      if (!origin || event.origin !== origin) return;
      const ratio = readPreviewScroll(event.data);
      if (ratio === null) return;
      const page = document.scrollingElement ?? document.documentElement;
      const targetTop = scrollTopFor(ratio, page.scrollHeight, page.clientHeight);
      if (!shouldSyncScroll(page.scrollTop, targetTop)) return;
      clearTimer();
      glideTo(targetTop);
    };

    // Рамка грузит страницу и после сохранения, и после смены адреса.
    const onLoad = (event: Event) => {
      if (event.target instanceof HTMLIFrameElement && event.target.matches(PREVIEW_FRAME)) {
        sendRatio();
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('wheel', onUserInteract, { passive: true });
    window.addEventListener('touchstart', onUserInteract, { passive: true });
    window.addEventListener('pointerdown', onUserInteract, { passive: true });
    window.addEventListener('message', onMessage);
    document.addEventListener('load', onLoad, true);
    return () => {
      clearTimer();
      cancelAnimation();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('wheel', onUserInteract);
      window.removeEventListener('touchstart', onUserInteract);
      window.removeEventListener('pointerdown', onUserInteract);
      window.removeEventListener('message', onMessage);
      document.removeEventListener('load', onLoad, true);
    };
  }, []);

  return <>{children}</>;
}
