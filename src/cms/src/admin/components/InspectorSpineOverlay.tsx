'use client';

import { useEffect, type ReactNode } from 'react';

import {
  buildSpineSvgPath,
  computeSpineLayout,
  isRelevantSpineMutation,
  type SpineRowInput,
} from './inspector-spine';
import { useNativePayloadMode } from './use-native-payload-mode';

const SVG_NS = 'http://www.w3.org/2000/svg';
const DESKTOP_MIN_WIDTH = 860;
const SPINE_DEBOUNCE_MS = 120;
const ROW_SELECTOR =
  '.field-type:is(.text, .number, .email, .select, .date, .date-time-field, .relationship, .textarea, .upload):not([data-whg-custom-field]):not(:has([data-whg-custom-field])), .whg-array-summary, .whg-upload-row, .whg-code-row';
const LABEL_SELECTOR =
  ':scope > .field-label, :scope > .whg-array-summary__label, :scope > .whg-upload-row__label, :scope > .whg-code-row__label';
const CONTAINER_SELECTOR = [
  '.blocks-field__row:not(.collapsible--collapsed) .collapsible__content',
  '.collapsible-field > .collapsible:not(.collapsible--collapsed) .collapsible__content',
  '.array-field__row:not(.collapsible--collapsed) .collapsible__content',
  '.group-field:not(:has(.field-type.checkbox)) > .group-field__wrap > .render-fields',
  '.document-fields__main > .render-fields',
  '.document-fields__sidebar-fields > .render-fields',
].join(', ');
const IGNORED_MUTATION_SELECTOR =
  '.whg-spine-svg, .whg-preview-link-svg, .list-drawer, .popup__content, .live-preview-window, .table-wrap, nextjs-portal';

let measureCanvasCtx: CanvasRenderingContext2D | null | undefined;

function measureLabelTextWidth(label: HTMLElement, font: string): number {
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
    measureCanvasCtx.font = font;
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

interface ContainerPlan {
  readonly container: HTMLElement;
  readonly rows: readonly HTMLElement[];
  readonly rowWidths: readonly number[];
  readonly svgPath: string | null;
}

/**
 * Фаза 1 (ТОЛЬКО чтение DOM): собираем геометрию всех контейнеров без единой
 * записи стилей, чтобы исключить layout thrashing.
 */
function measureContainers(containers: Iterable<HTMLElement>): ContainerPlan[] {
  const plans: ContainerPlan[] = [];
  let cachedFont: string | null = null;

  for (const container of containers) {
    const rows = collectInspectorRows(container);
    if (rows.length === 0) {
      plans.push({ container, rows: [], rowWidths: [], svgPath: null });
      continue;
    }

    const containerRect = container.getBoundingClientRect();
    if (containerRect.width < 280) continue;

    if (cachedFont === null) {
      const sampleLabel = rows[0]!.querySelector<HTMLElement>(LABEL_SELECTOR);
      cachedFont =
        (sampleLabel ? getComputedStyle(sampleLabel).font : '') ||
        '450 12.5px system-ui, sans-serif';
    }

    const inputs: SpineRowInput[] = [];
    for (const row of rows) {
      const label = row.querySelector<HTMLElement>(LABEL_SELECTOR)!;
      const rect = row.getBoundingClientRect();
      inputs.push({
        top: rect.top - containerRect.top,
        bottom: rect.bottom - containerRect.top,
        naturalWidth: measureLabelTextWidth(label, cachedFont),
      });
    }

    const layout = computeSpineLayout(inputs, containerRect.width);
    if (!layout.svgPath) {
      plans.push({ container, rows, rowWidths: layout.rowWidths, svgPath: null });
      continue;
    }

    const firstRowRect = rows[0]!.getBoundingClientRect();
    const firstRowStyle = getComputedStyle(rows[0]!);
    const rowPaddingLeft = Number.parseFloat(firstRowStyle.paddingLeft) || 0;
    const colGap = Number.parseFloat(firstRowStyle.columnGap) || 10;
    const offsetX = firstRowRect.left - containerRect.left + rowPaddingLeft + colGap * 0.45;
    const translatedPath = buildSpineSvgPath(layout.groups, offsetX);

    plans.push({ container, rows, rowWidths: layout.rowWidths, svgPath: translatedPath });
  }

  return plans;
}

/** Фаза 2 (ТОЛЬКО запись DOM): применяем изменённые значения без лишних мутаций. */
function commitContainerPlans(plans: readonly ContainerPlan[]): void {
  for (const { container, rows, rowWidths, svgPath } of plans) {
    const existingSvg = container.querySelector<SVGSVGElement>(':scope > .whg-spine-svg');

    if (rows.length === 0) {
      if (container.hasAttribute('data-whg-spine')) container.removeAttribute('data-whg-spine');
      existingSvg?.remove();
      continue;
    }

    rows.forEach((row, index) => {
      const next = `${rowWidths[index]}px`;
      if (row.style.getPropertyValue('--whg-key-col') !== next) {
        row.style.setProperty('--whg-key-col', next);
      }
    });

    if (!svgPath) {
      existingSvg?.remove();
      if (container.hasAttribute('data-whg-spine')) container.removeAttribute('data-whg-spine');
      continue;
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

    if (path && path.getAttribute('d') !== svgPath) {
      path.setAttribute('d', svgPath);
    }
    if (container.getAttribute('data-whg-spine') !== '1') {
      container.setAttribute('data-whg-spine', '1');
    }
  }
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
 *
 * Чтения и записи DOM разнесены на две фазы, обновления дебаунсятся (120мс),
 * а `ResizeObserver` отписывается от отмонтированных узлов, чтобы переходы
 * между страницами и открытие дроверов не вызывали фризов и утечек.
 */
export function InspectorSpineOverlay({ children }: { readonly children?: ReactNode }) {
  const nativePayload = useNativePayloadMode();

  useEffect(() => {
    if (nativePayload || typeof window === 'undefined') {
      clearAllSpines();
      return;
    }

    let timerId: number | null = null;
    let rafId = 0;
    let isUpdating = false;
    const observed = new Set<Element>();
    const resizeObserver = new ResizeObserver(() => schedule());

    const run = () => {
      rafId = 0;
      if (window.innerWidth < DESKTOP_MIN_WIDTH) {
        clearAllSpines();
        return;
      }
      isUpdating = true;
      try {
        // Отписываемся от узлов, ушедших из DOM после переходов и закрытия модалок.
        for (const el of observed) {
          if (!el.isConnected) {
            resizeObserver.unobserve(el);
            observed.delete(el);
          }
        }
        document
          .querySelectorAll('.document-fields__main, .document-fields__sidebar, .whg-modal__body')
          .forEach((el) => {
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

        const plans = measureContainers(active);
        commitContainerPlans(plans);
      } finally {
        isUpdating = false;
      }
    };

    const schedule = () => {
      if (isUpdating) return;
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        timerId = null;
        if (isUpdating || rafId) return;
        rafId = window.requestAnimationFrame(run);
      }, SPINE_DEBOUNCE_MS);
    };

    const mutationObserver = new MutationObserver((records) => {
      if (isUpdating) return;
      const meaningful = records.some((r) => {
        if (!(r.target instanceof Element)) return false;
        return isRelevantSpineMutation({
          type: r.type,
          insideIgnoredSubtree: r.target.closest(IGNORED_MUTATION_SELECTOR) !== null,
          isCollapsibleOrModal:
            r.target.classList.contains('collapsible') ||
            r.target.classList.contains('whg-modal-backdrop'),
          hasChildDelta: r.addedNodes.length > 0 || r.removedNodes.length > 0,
        });
      });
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
      if (timerId !== null) window.clearTimeout(timerId);
      if (rafId) window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      observed.clear();
      mutationObserver.disconnect();
      window.removeEventListener('resize', schedule);
      clearAllSpines();
    };
  }, [nativePayload]);

  return <>{children}</>;
}
