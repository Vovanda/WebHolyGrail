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
import { useEffect, useRef } from 'react';

import { CMS_URL } from '@/lib/cms-url';

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Двусторонняя синхронизация прокрутки страницы внутри панели предпросмотра.
 *
 * @remarks
 * Слушатель работает только внутри iframe и принимает сообщения только от CMS.
 * Прокрутка внутри превью уходит в админку с задержкой 320мс. Входящая прокрутка
 * доезжает плавной rAF-анимацией easeOutCubic (480-950мс) и сразу отменяется,
 * если пользователь сам крутит колесо или касается экрана.
 */
export function PreviewScrollFollower() {
  const suppressOutUntilRef = useRef(0);

  useEffect(() => {
    if (window.parent === window) return;
    let cms: string;
    try {
      cms = new URL(CMS_URL).origin;
    } catch {
      return;
    }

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

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== cms) return;
      const ratio = readPreviewScroll(event.data);
      if (ratio === null) return;
      const page = document.scrollingElement ?? document.documentElement;
      const targetTop = scrollTopFor(ratio, page.scrollHeight, window.innerHeight);
      if (!shouldSyncScroll(page.scrollTop, targetTop)) return;
      clearTimer();
      glideTo(targetTop);
    };

    const onScroll = () => {
      if (Date.now() < suppressOutUntilRef.current) return;
      clearTimer();
      timer = window.setTimeout(() => {
        timer = null;
        if (Date.now() < suppressOutUntilRef.current) return;
        const page = document.scrollingElement ?? document.documentElement;
        const ratio = scrollRatio(page.scrollTop, page.scrollHeight, window.innerHeight);
        window.parent.postMessage(previewScrollMessage(ratio), cms);
      }, PREVIEW_SCROLL_DEBOUNCE_MS);
    };

    window.addEventListener('message', onMessage);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('wheel', onUserInteract, { passive: true });
    window.addEventListener('touchstart', onUserInteract, { passive: true });
    window.addEventListener('pointerdown', onUserInteract, { passive: true });
    return () => {
      clearTimer();
      cancelAnimation();
      window.removeEventListener('message', onMessage);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('wheel', onUserInteract);
      window.removeEventListener('touchstart', onUserInteract);
      window.removeEventListener('pointerdown', onUserInteract);
    };
  }, []);

  return null;
}
