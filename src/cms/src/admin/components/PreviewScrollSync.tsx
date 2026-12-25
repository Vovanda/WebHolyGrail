'use client';

import {
  PREVIEW_SCROLL_DEBOUNCE_MS,
  PREVIEW_SCROLL_ECHO_MS,
  computeConnectorCurve,
  findActiveBlockAnchor,
  interpolateScrollTop,
  previewBlockLinkMessage,
  previewScrollMessage,
  readPreviewBlockRect,
  readPreviewScrollPayload,
  scrollDurationFor,
  scrollRatio,
  scrollTopFor,
  scrollTopForBlockAnchor,
  shouldSyncScroll,
  type PreviewBlockRectMessage,
} from 'contracts';
import { useEffect, useRef, type ReactNode } from 'react';

import { isNarrowPreviewViewport } from './preview-pane';

/** Рамка предпросмотра, как её размечает Payload. */
const PREVIEW_FRAME = '.live-preview-window--is-live-previewing iframe';
const PREVIEW_MAIN = '.live-preview-window--is-live-previewing .live-preview-window__main';
const WRAPPER_SELECTOR = '.collection-edit__main-wrapper';
const SVG_NS = 'http://www.w3.org/2000/svg';
const TOP_BLOCK_ROW_RE = /^blocks-row-(\d+)$/;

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

/** Находит верхнеуровневые строки блоков страницы (`#blocks-row-0`, `#blocks-row-1`, ...). */
function getTopBlockRows(): { readonly index: number; readonly el: HTMLElement }[] {
  const rows: { index: number; el: HTMLElement }[] = [];
  const candidates = document.querySelectorAll<HTMLElement>('[id^="blocks-row-"]');
  for (const el of candidates) {
    const match = TOP_BLOCK_ROW_RE.exec(el.id);
    if (!match) continue;
    rows.push({ index: Number(match[1]), el });
  }
  rows.sort((a, b) => a.index - b.index);
  return rows;
}

/** Ищет ближайшую верхнеуровневую строку блока страницы для DOM-узла. */
function findBlockRowForNode(node: EventTarget | null): { index: number; el: HTMLElement } | null {
  if (!(node instanceof Element)) return null;
  let cur: Element | null = node;
  while (cur) {
    if (cur instanceof HTMLElement && cur.id) {
      const match = TOP_BLOCK_ROW_RE.exec(cur.id);
      if (match) return { index: Number(match[1]), el: cur };
    }
    cur = cur.parentElement;
  }
  return null;
}

function isEditableElement(node: Element | null): boolean {
  if (!(node instanceof HTMLElement)) return false;
  if (node.isContentEditable) return true;
  const tag = node.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function postToPreview(payload: unknown): void {
  const frame = previewFrame();
  if (!frame?.contentWindow) return;
  const origin = frameOrigin(frame);
  if (!origin) return;
  frame.contentWindow.postMessage(payload, origin);
}

/** Шлёт в рамку текущую позицию формы: по активному блоку (если есть) + долю как фолбэк. */
function sendScrollPosition(): void {
  const frame = previewFrame();
  if (!frame?.contentWindow) return;
  const origin = frameOrigin(frame);
  if (!origin) return;
  const page = document.scrollingElement ?? document.documentElement;
  const ratio = scrollRatio(page.scrollTop, page.scrollHeight, page.clientHeight);
  const rows = getTopBlockRows();
  const anchor =
    rows.length > 0
      ? findActiveBlockAnchor(
          rows.map(({ el }) => {
            const r = el.getBoundingClientRect();
            return { top: r.top, height: r.height };
          }),
          window.innerHeight * 0.28,
        )
      : null;
  frame.contentWindow.postMessage(previewScrollMessage(ratio, anchor), origin);
}

interface LinkOverlay {
  readonly svg: SVGSVGElement;
  readonly gradient: SVGLinearGradientElement;
  readonly path: SVGPathElement;
  readonly startDot: SVGCircleElement;
  readonly endDot: SVGCircleElement;
}

function createLinkOverlay(): LinkOverlay {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'whg-preview-link-svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.dataset['visible'] = 'false';

  const defs = document.createElementNS(SVG_NS, 'defs');
  const gradient = document.createElementNS(SVG_NS, 'linearGradient');
  gradient.setAttribute('id', 'whg-preview-link-grad');
  gradient.setAttribute('gradientUnits', 'userSpaceOnUse');

  const stops: [string, string][] = [
    ['0%', '0.18'],
    ['22%', '0.82'],
    ['78%', '0.82'],
    ['100%', '0.28'],
  ];
  for (const [offset, opacity] of stops) {
    const stop = document.createElementNS(SVG_NS, 'stop');
    stop.setAttribute('offset', offset);
    stop.setAttribute('stop-color', 'currentColor');
    stop.setAttribute('stop-opacity', opacity);
    gradient.appendChild(stop);
  }
  defs.appendChild(gradient);
  svg.appendChild(defs);

  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('class', 'whg-preview-link-svg__path');
  path.setAttribute('stroke', 'url(#whg-preview-link-grad)');
  svg.appendChild(path);

  const startDot = document.createElementNS(SVG_NS, 'circle');
  startDot.setAttribute('class', 'whg-preview-link-svg__dot');
  startDot.setAttribute('r', '3.5');
  svg.appendChild(startDot);

  const endDot = document.createElementNS(SVG_NS, 'circle');
  endDot.setAttribute('class', 'whg-preview-link-svg__dot');
  endDot.setAttribute('r', '3.5');
  svg.appendChild(endDot);

  document.body.appendChild(svg);
  return { svg, gradient, path, startDot, endDot };
}

/**
 * Двусторонняя синхронизация прокрутки формы и панели предпросмотра с привязкой
 * к блокам + мягкая градиентная линия связи от наведённого/редактируемого блока
 * в админке к его секции на странице.
 *
 * @remarks
 * Возвращает строго `{children}` без лишних React-узлов (чтобы не сдвигать `useId()`).
 * SVG-оверлей линии монтируется в `document.body` внутри `useEffect`, на узких экранах
 * (`<= 1024px`) и при закрытом превью не показывается.
 */
export function PreviewScrollSync({ children }: { readonly children?: ReactNode }) {
  const suppressOutUntilRef = useRef(0);

  useEffect(() => {
    let timer: number | null = null;
    let rafId: number | null = null;
    let drawRafId: number | null = null;
    let lastRevealAt = 0;
    let activeIndex: number | null = null;
    let lastRect: PreviewBlockRectMessage | null = null;

    const overlay = createLinkOverlay();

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

    const hideConnector = () => {
      overlay.svg.dataset['visible'] = 'false';
    };

    const drawConnector = () => {
      if (
        activeIndex === null ||
        !lastRect ||
        lastRect.index !== activeIndex ||
        isNarrowPreviewViewport(window.innerWidth)
      ) {
        hideConnector();
        return;
      }

      const row = document.getElementById(`blocks-row-${activeIndex}`);
      const frame = previewFrame();
      const paneMain = document.querySelector<HTMLElement>(PREVIEW_MAIN);
      if (!row || !frame || !paneMain) {
        hideConnector();
        return;
      }

      const rowRect = row.getBoundingClientRect();
      if (rowRect.bottom < 48 || rowRect.top > window.innerHeight - 16) {
        hideConnector();
        return;
      }

      const frameRect = frame.getBoundingClientRect();
      const paneRect = paneMain.getBoundingClientRect();
      if (frameRect.width <= 0 || frameRect.height <= 0) {
        hideConnector();
        return;
      }

      const scaleX = frameRect.width / lastRect.viewportWidth;
      const scaleY = frameRect.height / lastRect.viewportHeight;
      const secTop = frameRect.top + lastRect.top * scaleY;
      const secBottom = frameRect.top + lastRect.bottom * scaleY;
      const secLeft = frameRect.left + lastRect.left * scaleX;
      const secRight = frameRect.left + lastRect.right * scaleX;

      if (secBottom < paneRect.top + 8 || secTop > paneRect.bottom - 8) {
        hideConnector();
        return;
      }

      const wrapper = document.querySelector<HTMLElement>(WRAPPER_SELECTOR);
      const previewIsLeft = wrapper?.dataset['whgPreviewSide'] === 'left';

      const headerEl = row.querySelector<HTMLElement>(
        ':scope > .collapsible > .collapsible__toggle-wrap',
      );
      const headerRect = headerEl?.getBoundingClientRect();
      const rawSourceY = headerRect
        ? headerRect.top + headerRect.height / 2
        : rowRect.top + Math.min(28, rowRect.height / 2);
      const sy = Math.min(window.innerHeight - 24, Math.max(56, rawSourceY));
      const sx = previewIsLeft ? rowRect.left + 2 : rowRect.right - 2;

      const visSecTop = Math.max(paneRect.top + 14, secTop);
      const visSecBottom = Math.min(paneRect.bottom - 14, secBottom);
      const ty = (visSecTop + visSecBottom) / 2;
      const tx = previewIsLeft
        ? Math.min(paneRect.right - 2, secRight)
        : Math.max(paneRect.left + 2, secLeft);

      const curve = computeConnectorCurve({ x: sx, y: sy }, { x: tx, y: ty });
      overlay.path.setAttribute('d', curve.d);
      overlay.gradient.setAttribute('x1', String(curve.x1));
      overlay.gradient.setAttribute('y1', String(curve.y1));
      overlay.gradient.setAttribute('x2', String(curve.x2));
      overlay.gradient.setAttribute('y2', String(curve.y2));
      overlay.startDot.setAttribute('cx', String(curve.x1));
      overlay.startDot.setAttribute('cy', String(curve.y1));
      overlay.endDot.setAttribute('cx', String(curve.x2));
      overlay.endDot.setAttribute('cy', String(curve.y2));
      overlay.svg.dataset['visible'] = 'true';
    };

    const scheduleDraw = () => {
      if (drawRafId !== null) return;
      drawRafId = window.requestAnimationFrame(() => {
        drawRafId = null;
        drawConnector();
      });
    };

    const setActiveBlock = (index: number | null, scrollIntoView = false) => {
      if (!previewFrame()) {
        if (activeIndex !== null) {
          activeIndex = null;
          lastRect = null;
          hideConnector();
        }
        return;
      }
      if (index === null) {
        if (activeIndex === null) return;
        activeIndex = null;
        lastRect = null;
        hideConnector();
        postToPreview(previewBlockLinkMessage(null));
        return;
      }
      const changed = activeIndex !== index;
      activeIndex = index;
      if (changed) {
        lastRect = null;
        hideConnector();
      }
      if (changed || scrollIntoView) {
        postToPreview(previewBlockLinkMessage(index, { scrollIntoView }));
      }
      scheduleDraw();
    };

    const glideTo = (targetTop: number) => {
      cancelAnimation();
      if (prefersReducedMotion()) {
        suppressOutUntilRef.current = Date.now() + PREVIEW_SCROLL_ECHO_MS;
        window.scrollTo({ top: targetTop, behavior: 'auto' });
        scheduleDraw();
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
        scheduleDraw();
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
      scheduleDraw();
      if (Date.now() < suppressOutUntilRef.current) return;
      clearTimer();
      timer = window.setTimeout(() => {
        timer = null;
        if (Date.now() < suppressOutUntilRef.current) return;
        sendScrollPosition();
      }, PREVIEW_SCROLL_DEBOUNCE_MS);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || isNarrowPreviewViewport(window.innerWidth)) return;
      const hit = findBlockRowForNode(event.target);
      if (hit) {
        if (activeIndex !== hit.index) setActiveBlock(hit.index, false);
        return;
      }
      // Если указатель ушёл со списка блоков и фокус не внутри блока — мягко гасим линию.
      const focusedRow = isEditableElement(document.activeElement)
        ? findBlockRowForNode(document.activeElement)
        : null;
      if (focusedRow) {
        if (activeIndex !== focusedRow.index) setActiveBlock(focusedRow.index, false);
      } else if (activeIndex !== null) {
        setActiveBlock(null);
      }
    };

    const onFocusIn = (event: FocusEvent) => {
      const hit = findBlockRowForNode(event.target);
      if (!hit) return;
      // При фокусе на любое поле или кнопку внутри блока держим этот блок в кадре превью.
      setActiveBlock(hit.index, true);
    };

    const onInput = (event: Event) => {
      const hit = findBlockRowForNode(event.target);
      if (!hit) return;
      const now = Date.now();
      if (now - lastRevealAt < 400) return;
      lastRevealAt = now;
      setActiveBlock(hit.index, true);
    };

    const onClick = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const toggle = target?.closest('.collapsible__toggle');
      if (!toggle) return;
      const hit = findBlockRowForNode(toggle);
      if (!hit) return;
      window.setTimeout(() => {
        setActiveBlock(hit.index, true);
      }, 60);
    };

    const onMessage = (event: MessageEvent) => {
      const frame = previewFrame();
      if (!frame?.contentWindow || event.source !== frame.contentWindow) return;
      const origin = frameOrigin(frame);
      if (!origin || event.origin !== origin) return;

      const rect = readPreviewBlockRect(event.data);
      if (rect) {
        if (activeIndex === rect.index) {
          lastRect = rect;
          scheduleDraw();
        }
        return;
      }

      const payload = readPreviewScrollPayload(event.data);
      if (!payload) return;

      // Пока пользователь печатает в поле блока, превью не перетягивает форму под ним.
      if (
        isEditableElement(document.activeElement) &&
        findBlockRowForNode(document.activeElement)
      ) {
        return;
      }

      const page = document.scrollingElement ?? document.documentElement;
      let targetTop: number;
      if (payload.block) {
        const row = document.getElementById(`blocks-row-${payload.block.index}`);
        if (row) {
          const r = row.getBoundingClientRect();
          targetTop = scrollTopForBlockAnchor(
            r.top + page.scrollTop,
            r.height,
            payload.block.progress,
            page.clientHeight,
            page.scrollHeight,
            0.28,
          );
        } else {
          targetTop = scrollTopFor(payload.ratio, page.scrollHeight, page.clientHeight);
        }
      } else {
        targetTop = scrollTopFor(payload.ratio, page.scrollHeight, page.clientHeight);
      }

      if (!shouldSyncScroll(page.scrollTop, targetTop)) return;
      clearTimer();
      glideTo(targetTop);
    };

    const onLoad = (event: Event) => {
      if (event.target instanceof HTMLIFrameElement && event.target.matches(PREVIEW_FRAME)) {
        sendScrollPosition();
        if (activeIndex !== null) {
          postToPreview(previewBlockLinkMessage(activeIndex, { scrollIntoView: true }));
        }
      }
    };

    const onMouseLeaveDoc = () => {
      const focusedRow = isEditableElement(document.activeElement)
        ? findBlockRowForNode(document.activeElement)
        : null;
      if (!focusedRow) setActiveBlock(null);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', scheduleDraw, { passive: true });
    window.addEventListener('wheel', onUserInteract, { passive: true });
    window.addEventListener('touchstart', onUserInteract, { passive: true });
    window.addEventListener('pointerdown', onUserInteract, { passive: true });
    document.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('input', onInput);
    document.addEventListener('click', onClick);
    document.documentElement.addEventListener('mouseleave', onMouseLeaveDoc);
    window.addEventListener('message', onMessage);
    document.addEventListener('load', onLoad, true);
    return () => {
      clearTimer();
      cancelAnimation();
      if (drawRafId !== null) window.cancelAnimationFrame(drawRafId);
      overlay.svg.remove();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', scheduleDraw);
      window.removeEventListener('wheel', onUserInteract);
      window.removeEventListener('touchstart', onUserInteract);
      window.removeEventListener('pointerdown', onUserInteract);
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('input', onInput);
      document.removeEventListener('click', onClick);
      document.documentElement.removeEventListener('mouseleave', onMouseLeaveDoc);
      window.removeEventListener('message', onMessage);
      document.removeEventListener('load', onLoad, true);
    };
  }, []);

  return <>{children}</>;
}
