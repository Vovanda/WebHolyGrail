'use client';

import {
  PREVIEW_SCROLL_DEBOUNCE_MS,
  PREVIEW_SCROLL_ECHO_MS,
  computeRevealScrollTop,
  findActiveBlockAnchor,
  interpolateScrollTop,
  previewBlockRectMessage,
  previewScrollMessage,
  readPreviewBlockLink,
  readPreviewScrollPayload,
  scrollDurationFor,
  scrollRatio,
  scrollTopFor,
  scrollTopForBlockAnchor,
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

function getPageBlockElements(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-block-index]')).sort(
    (a, b) => Number(a.dataset['blockIndex'] ?? 0) - Number(b.dataset['blockIndex'] ?? 0),
  );
}

function findBlockByIndex(index: number): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-block-index="${index}"]`);
}

/**
 * Двусторонняя синхронизация прокрутки и подсветка секции внутри панели предпросмотра.
 *
 * @remarks
 * Слушатель работает только внутри iframe и принимает сообщения только от CMS.
 * Если страница собрана из блоков (`[data-block-index]`), прокрутка привязывается
 * к конкретному блоку и локальному прогрессу `0..1` внутри него, а не к слепому `%`
 * всей страницы (чтобы длинный раскрытый блок в админке не уводил превью к другим
 * секциям). Также принимает подсветку секции от админки и возвращает её координаты
 * для градиентной линии связи.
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
    let rectRafId: number | null = null;
    let highlightedIndex: number | null = null;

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

    const sendHighlightedRect = () => {
      if (highlightedIndex === null) return;
      const el = findBlockByIndex(highlightedIndex);
      if (!el) return;
      const r = el.getBoundingClientRect();
      window.parent.postMessage(
        previewBlockRectMessage({
          index: highlightedIndex,
          top: r.top,
          bottom: r.bottom,
          left: r.left,
          right: r.right,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
        }),
        cms,
      );
    };

    const scheduleRectSync = () => {
      if (highlightedIndex === null || rectRafId !== null) return;
      rectRafId = window.requestAnimationFrame(() => {
        rectRafId = null;
        sendHighlightedRect();
      });
    };

    const applyHighlight = (nextIndex: number | null) => {
      if (highlightedIndex !== null && highlightedIndex !== nextIndex) {
        const prev = findBlockByIndex(highlightedIndex);
        if (prev) delete prev.dataset['whgPreviewHighlight'];
      }
      highlightedIndex = nextIndex;
      if (nextIndex !== null) {
        const nextEl = findBlockByIndex(nextIndex);
        if (nextEl) {
          nextEl.dataset['whgPreviewHighlight'] = 'true';
          sendHighlightedRect();
        }
      }
    };

    const glideTo = (targetTop: number) => {
      cancelAnimation();
      if (prefersReducedMotion()) {
        suppressOutUntilRef.current = Date.now() + PREVIEW_SCROLL_ECHO_MS;
        window.scrollTo({ top: targetTop, behavior: 'auto' });
        sendHighlightedRect();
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
        sendHighlightedRect();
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

      const link = readPreviewBlockLink(event.data);
      if (link) {
        applyHighlight(link.index);
        if (link.index !== null && link.scrollIntoView) {
          const el = findBlockByIndex(link.index);
          if (el) {
            const page = document.scrollingElement ?? document.documentElement;
            const r = el.getBoundingClientRect();
            const targetTop = computeRevealScrollTop(
              page.scrollTop,
              r.top + page.scrollTop,
              r.height,
              window.innerHeight,
              page.scrollHeight,
            );
            if (targetTop !== null && shouldSyncScroll(page.scrollTop, targetTop)) {
              clearTimer();
              glideTo(targetTop);
            }
          }
        }
        return;
      }

      const payload = readPreviewScrollPayload(event.data);
      if (!payload) return;
      const page = document.scrollingElement ?? document.documentElement;
      let targetTop: number;
      if (payload.block) {
        const el = findBlockByIndex(payload.block.index);
        if (el) {
          const r = el.getBoundingClientRect();
          targetTop = scrollTopForBlockAnchor(
            r.top + page.scrollTop,
            r.height,
            payload.block.progress,
            window.innerHeight,
            page.scrollHeight,
          );
        } else {
          targetTop = scrollTopFor(payload.ratio, page.scrollHeight, window.innerHeight);
        }
      } else {
        targetTop = scrollTopFor(payload.ratio, page.scrollHeight, window.innerHeight);
      }
      if (!shouldSyncScroll(page.scrollTop, targetTop)) return;
      clearTimer();
      glideTo(targetTop);
    };

    const onScroll = () => {
      scheduleRectSync();
      if (Date.now() < suppressOutUntilRef.current) return;
      clearTimer();
      timer = window.setTimeout(() => {
        timer = null;
        if (Date.now() < suppressOutUntilRef.current) return;
        const page = document.scrollingElement ?? document.documentElement;
        const ratio = scrollRatio(page.scrollTop, page.scrollHeight, window.innerHeight);
        const blocks = getPageBlockElements();
        const anchor =
          blocks.length > 0
            ? findActiveBlockAnchor(
                blocks.map((el) => {
                  const r = el.getBoundingClientRect();
                  return { top: r.top, height: r.height };
                }),
                window.innerHeight * 0.25,
              )
            : null;
        window.parent.postMessage(previewScrollMessage(ratio, anchor), cms);
      }, PREVIEW_SCROLL_DEBOUNCE_MS);
    };

    window.addEventListener('message', onMessage);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', scheduleRectSync, { passive: true });
    window.addEventListener('wheel', onUserInteract, { passive: true });
    window.addEventListener('touchstart', onUserInteract, { passive: true });
    window.addEventListener('pointerdown', onUserInteract, { passive: true });
    return () => {
      clearTimer();
      cancelAnimation();
      if (rectRafId !== null) window.cancelAnimationFrame(rectRafId);
      applyHighlight(null);
      window.removeEventListener('message', onMessage);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', scheduleRectSync);
      window.removeEventListener('wheel', onUserInteract);
      window.removeEventListener('touchstart', onUserInteract);
      window.removeEventListener('pointerdown', onUserInteract);
    };
  }, []);

  return null;
}
