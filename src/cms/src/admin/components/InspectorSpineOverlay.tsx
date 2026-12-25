'use client';

import { useEffect, type ReactNode } from 'react';

import { buildSpineSvgPath, computeSpineLayout, type SpineRowInput } from './inspector-spine';
import { useNativePayloadMode } from './use-native-payload-mode';

const SVG_NS = 'http://www.w3.org/2000/svg';
const DESKTOP_MIN_WIDTH = 860;
const ROW_SELECTOR =
  '.field-type:is(.text, .number, .email, .select, .date, .relationship, .textarea, .upload):not([data-whg-custom-field]):not(:has([data-whg-custom-field])), .whg-array-summary, .whg-upload-row, .whg-code-row';
const LABEL_SELECTOR =
  ':scope > .field-label, :scope > .whg-array-summary__label, :scope > .whg-upload-row__label, :scope > .whg-code-row__label';
const CONTAINER_SELECTOR = [
  '.blocks-field__row:not(.collapsible--collapsed) .collapsible__content',
  '.collapsible-field > .collapsible:not(.collapsible--collapsed) .collapsible__content',
  '.array-field__row:not(.collapsible--collapsed) .collapsible__content',
  '.group-field:not(:has(.field-type.checkbox)) > .group-field__wrap > .render-fields',
  '.document-fields__main > .render-fields',
].join(', ');

let measureCanvasCtx: CanvasRenderingContext2D | null | undefined;

function measureLabelTextWidth(label: HTMLElement): number {
  const text = (label.textContent ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return 0;
  if (measureCanvasCtx === undefined) {
    try {
      measureCanvasCtx = document.createElement('canvas').getContext('2d');
    } catch {
      measureCanvasCtx = null;
    }
  }
  if (measureCanvasCtx) {
    measureCanvasCtx.font = getComputedStyle(label).font || '450 12.5px system-ui, sans-serif';
    return Math.ceil(measureCanvasCtx.measureText(text).width);
  }
  return label.scrollWidth;
}

function collectInspectorRows(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(container.querySelectorAll<HTMLElement>(ROW_SELECTOR));
  return candidates.filter((el) => {
    if (el.offsetParent === null) return false;
    // Не трогаем внутренности карточек Primary/Secondary CTA, вложенные collapsible
    // (они сами являются отдельным контейнером) и строки чекбоксов.
    const owner = el.closest(CONTAINER_SELECTOR);
    if (owner && owner !== container) return false;
    if (el.closest('.row__fields > .group-field')) return false;
    if (el.closest('.group-field:has(.field-type.checkbox)')) return false;
    if (el.closest('.whg-modal-upload, .whg-modal-code')) return false;
    const label = el.querySelector<HTMLElement>(LABEL_SELECTOR);
    if (!label) return false;
    return true;
  });
}

function syncContainer(container: HTMLElement): void {
  const rows = collectInspectorRows(container);
  const existingSvg = container.querySelector<SVGSVGElement>(':scope > .whg-spine-svg');

  if (rows.length === 0) {
    container.removeAttribute('data-whg-spine');
    existingSvg?.remove();
    return;
  }

  const containerRect = container.getBoundingClientRect();
  if (containerRect.width < 280) return;

  const inputs: SpineRowInput[] = [];
  for (const row of rows) {
    const label = row.querySelector<HTMLElement>(LABEL_SELECTOR)!;
    const rect = row.getBoundingClientRect();
    inputs.push({
      top: rect.top - containerRect.top,
      bottom: rect.bottom - containerRect.top,
      naturalWidth: measureLabelTextWidth(label),
    });
  }

  const layout = computeSpineLayout(inputs, containerRect.width);
  rows.forEach((row, index) => {
    row.style.setProperty('--whg-key-col', `${layout.rowWidths[index]}px`);
  });

  if (!layout.svgPath) {
    existingSvg?.remove();
    container.removeAttribute('data-whg-spine');
    return;
  }

  let svg = existingSvg;
  let path = svg?.querySelector<SVGPathElement>('path') ?? null;
  if (!svg) {
    svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'whg-spine-svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('shape-rendering', 'geometricPrecision');
    path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'var(--theme-elevation-200)');
    path.setAttribute('stroke-width', '1.2');
    path.setAttribute('stroke-linecap', 'round');
    svg.appendChild(path);
    container.appendChild(svg);
  }

  // Смещаем ось в центр воздушного коридора между текстом метки и контролом.
  const firstRowRect = rows[0]!.getBoundingClientRect();
  const firstRowStyle = getComputedStyle(rows[0]!);
  const rowPaddingLeft = Number.parseFloat(firstRowStyle.paddingLeft) || 0;
  const colGap = Number.parseFloat(firstRowStyle.columnGap) || 10;
  const offsetX = firstRowRect.left - containerRect.left + rowPaddingLeft + colGap * 0.45;
  const translatedPath = buildSpineSvgPath(layout.groups, offsetX);

  // Предотвращаем лишние мутации DOM.
  if (path && path.getAttribute('d') !== translatedPath) {
    path.setAttribute('d', translatedPath);
  }
  container.setAttribute('data-whg-spine', '1');
}

function clearAllSpines(): void {
  document.querySelectorAll<HTMLElement>('[data-whg-spine]').forEach((el) => {
    el.removeAttribute('data-whg-spine');
    el.querySelector(':scope > .whg-spine-svg')?.remove();
  });
  document.querySelectorAll<HTMLElement>('[style*="--whg-key-col"]').forEach((el) => {
    el.style.removeProperty('--whg-key-col');
  });
}

/**
 * Провайдер органической вертикальной линии Безье для Property Inspector.
 *
 * @remarks
 * Группирует соседние строки с близкой длиной ключа в ровные сегменты вплотную
 * к тексту и соединяет переходы мягкой S-кривой Безье. Отключается на мобилке
 * (`< 860px`) и в режиме `comfortable` («Штатный Payload»).
 */
export function InspectorSpineOverlay({ children }: { readonly children?: ReactNode }) {
  const nativePayload = useNativePayloadMode();

  useEffect(() => {
    if (nativePayload || typeof window === 'undefined') {
      clearAllSpines();
      return;
    }

    let rafId = 0;
    let isUpdating = false;
    const observed = new WeakSet<Element>();
    const resizeObserver = new ResizeObserver(() => schedule());
    resizeObserver.observe(document.body);
    observed.add(document.body);

    const run = () => {
      rafId = 0;
      if (window.innerWidth < DESKTOP_MIN_WIDTH) {
        clearAllSpines();
        return;
      }
      isUpdating = true;
      try {
        document.querySelectorAll('.document-fields__main, .whg-modal__body').forEach((el) => {
          if (!observed.has(el)) {
            resizeObserver.observe(el);
            observed.add(el);
          }
        });
        const active = new Set(document.querySelectorAll<HTMLElement>(CONTAINER_SELECTOR));
        document.querySelectorAll<HTMLElement>('[data-whg-spine]').forEach((el) => {
          if (active.has(el)) return;
          el.removeAttribute('data-whg-spine');
          el.querySelector(':scope > .whg-spine-svg')?.remove();
          el.querySelectorAll<HTMLElement>('[style*="--whg-key-col"]').forEach((row) => {
            row.style.removeProperty('--whg-key-col');
          });
        });
        active.forEach((container) => {
          syncContainer(container);
        });
      } finally {
        isUpdating = false;
      }
    };

    const schedule = () => {
      if (isUpdating || rafId) return;
      rafId = window.requestAnimationFrame(run);
    };

    const mutationObserver = new MutationObserver((records) => {
      if (isUpdating) return;
      const meaningful = records.some(
        (r) =>
          !(r.target instanceof Element && r.target.closest('.whg-spine-svg')) &&
          (r.type === 'childList' ||
            (r.type === 'attributes' &&
              (r.attributeName === 'class' || r.attributeName === 'hidden'))),
      );
      if (meaningful) schedule();
    });
    mutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'hidden'],
    });

    window.addEventListener('resize', schedule, { passive: true });
    schedule();

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      window.removeEventListener('resize', schedule);
      clearAllSpines();
    };
  }, [nativePayload]);

  return <>{children}</>;
}
