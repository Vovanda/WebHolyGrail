import { triggerAnchorJumpHighlight } from './anchor-highlight';

/**
 * Параметры плавного прыжка по якорям («The Smooth Jump»).
 *
 * @remarks
 * Время перехода не зависит от длины страницы (`2 * half`). Короткий путь
 * (`<= 2 * H`) проходит мягким `easeInOutCubic` без вуали; длинный (`> 2 * H`)
 * разгоняется на `1 * H` под бегущей размытой полосой, делает невидимый разрез
 * между двумя полностью размытыми кадрами (скорость входа и выхода `3H/T`) и
 * тормозит оставшийся `1 * H` к цели, пока полоса сходит.
 */
export const SMOOTH_JUMP_DEFAULTS = {
  /** Длительность одной фазы в мс (полный прыжок = `2 * half`). */
  half: 300,
  /** Пиковое размытие вуали в px на моменте разреза. */
  blur: 10,
  /** Пиковая плотность подкраски в цвет фона страницы (`--color-bg`), %. */
  ground: 92,
  /** Мягкий градиентный край маски как доля высоты видимой области. */
  edge: 0.12,
} as const;

export interface SmoothJumpBox {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
}

export const SMOOTH_JUMP_EVENT = 'whg:smooth-jump';

let jumpRun = 0;
let jumpLayer: HTMLDivElement | null = null;

/** Ограничивает целевую координату прокрутки допустимым диапазоном `[0, maxScroll]`. */
export function clampJumpTarget(top: number, maxScroll: number): number {
  return Math.max(0, Math.min(top, Math.max(0, maxScroll)));
}

/** Нужно ли скрывать дальний разрез размытой полосой (путь больше двух экранов `2H`). */
export function shouldUseJumpBlur(distance: number, viewportHeight: number): boolean {
  return viewportHeight > 0 && Math.abs(distance) > 2 * viewportHeight;
}

/** Кубическое ускорение `0 -> 1` для фазы разгона. */
export function easeInCubic(t: number): number {
  return t * t * t;
}

/** Кубическое торможение `0 -> 1` для фазы посадки. */
export function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}

/** Симметричная кривая для короткого прыжка без вуали (`<= 2H`). */
export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

function measureWindowJumpBox(): SmoothJumpBox {
  const columnEl = document.querySelector<HTMLElement>('[data-slot="center"]') ?? document.body;
  const column = columnEl.getBoundingClientRect();
  const topEl =
    document.querySelector<HTMLElement>('[data-slot="top"][data-sticky]') ??
    document.querySelector<HTMLElement>('[data-slot="top"]');
  const barBottom = topEl ? Math.max(0, topEl.getBoundingClientRect().bottom) : 0;
  return {
    top: barBottom,
    left: column.left,
    width: column.width,
    height: Math.max(1, window.innerHeight - barBottom),
  };
}

/**
 * Плавно переносит `scroller` (`window` или прокручиваемый контейнер) к координате `top`.
 * Возвращает `Promise<boolean>` — `true`, если прыжок дошёл до конца (не был прерван новым).
 */
export function jumpTo(
  scroller: Window | HTMLElement,
  rawTop: number,
  half: number = SMOOTH_JUMP_DEFAULTS.half,
): Promise<boolean> {
  const isWin = scroller === window;
  const at = () => (isWin ? window.scrollY : (scroller as HTMLElement).scrollTop);
  const put = (y: number) => scroller.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
  const maxScroll = isWin
    ? document.documentElement.scrollHeight - window.innerHeight
    : (scroller as HTMLElement).scrollHeight - (scroller as HTMLElement).clientHeight;

  const top = clampJumpTarget(rawTop, maxScroll);
  const from = at();
  const way = top - from;
  const toward = Math.sign(way);
  const run = ++jumpRun;

  // Новый прыжок сразу гасит незавершённую вуаль предыдущего.
  if (jumpLayer) jumpLayer.style.display = 'none';
  if (!way) return Promise.resolve(true);

  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    put(top);
    return Promise.resolve(true);
  }

  const box: SmoothJumpBox = isWin
    ? measureWindowJumpBox()
    : (scroller as HTMLElement).getBoundingClientRect();
  const H = box.height;

  const phase = (time: number, step: (t: number) => void): Promise<boolean> =>
    new Promise((resolve) => {
      const start = performance.now();
      const frame = (now: number) => {
        if (run !== jumpRun) {
          resolve(false);
          return;
        }
        const t = Math.min(1, (now - start) / time);
        step(t);
        if (t < 1) {
          window.requestAnimationFrame(frame);
        } else {
          resolve(true);
        }
      };
      window.requestAnimationFrame(frame);
    });

  // Короткий путь (`<= 2H`): плавный разгон и торможение напрямую, без вуали.
  if (!shouldUseJumpBlur(way, H)) {
    return phase(2 * half, (t) => put(from + way * easeInOutCubic(t)));
  }

  if (!jumpLayer) {
    jumpLayer = document.createElement('div');
    jumpLayer.className = 'whg-jump-blur';
    jumpLayer.setAttribute('aria-hidden', 'true');
    document.body.append(jumpLayer);
  }
  const layer = jumpLayer;
  Object.assign(layer.style, {
    top: `${box.top}px`,
    left: `${box.left}px`,
    width: `${box.width}px`,
    height: `${H}px`,
    display: 'block',
  });

  const thick = (v: number) => {
    const blur = `blur(${(SMOOTH_JUMP_DEFAULTS.blur * v).toFixed(2)}px)`;
    layer.style.backdropFilter = blur;
    layer.style.setProperty('-webkit-backdrop-filter', blur);
    layer.style.backgroundColor = `color-mix(in srgb, var(--color-bg) ${(SMOOTH_JUMP_DEFAULTS.ground * v).toFixed(1)}%, transparent)`;
  };

  const soft = SMOOTH_JUMP_DEFAULTS.edge * H;
  const band = (edge: 'near' | 'far', height: number) => {
    const side = (edge === 'near') === toward > 0 ? 'to top' : 'to bottom';
    const mask = `linear-gradient(${side}, #000 ${Math.max(0, height - soft)}px, transparent ${height}px)`;
    layer.style.maskImage = mask;
    layer.style.setProperty('-webkit-mask-image', mask);
  };

  return phase(half, (t) => {
    const eased = easeInCubic(t);
    const moved = H * eased;
    put(from + toward * moved);
    band('near', moved + soft * eased);
    thick(eased);
  })
    .then((completed) => {
      if (!completed || run !== jumpRun) return false;
      return phase(half, (t) => {
        const remain = 1 - easeOutCubic(t);
        const left = H * remain;
        put(top - toward * left);
        band('far', left + soft * remain);
        thick(remain);
      });
    })
    .then((completed) => {
      if (run === jumpRun) layer.style.display = 'none';
      return completed;
    });
}

/**
 * Вешает глобальный перехватчик кликов по внутренним якорным ссылкам `a[href^="#"]`.
 * Возвращает функцию отписки и очистки слоя вуали.
 */
export function installSmoothJump(): () => void {
  const onClick = (event: MouseEvent) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    const targetNode = event.target as Element | null;
    const link = targetNode?.closest<HTMLAnchorElement>('a[href^="#"]');
    if (!link) return;
    const rawHref = link.getAttribute('href') ?? '';
    if (rawHref.length < 2) return;

    let id = rawHref.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch {
      // оставляем исходный фрагмент
    }
    const target = id === 'top' ? document.body : document.getElementById(id);
    if (!target) return;

    event.preventDefault();

    const hash = `#${rawHref.slice(1)}`;
    if (hash === window.location.hash) {
      window.history.replaceState(null, '', hash);
    } else {
      window.history.pushState(null, '', hash);
    }

    window.dispatchEvent(new CustomEvent(SMOOTH_JUMP_EVENT, { detail: { hash } }));

    if (!target.matches('a, button, input, select, textarea, [tabindex]')) {
      target.setAttribute('tabindex', '-1');
      target.setAttribute('data-jump-target', 'true');
    }
    target.focus({ preventScroll: true });

    const cssMargin = parseFloat(window.getComputedStyle(target).scrollMarginTop) || 0;
    const fallbackMargin = measureWindowJumpBox().top + 24;
    const margin = cssMargin > 0 ? cssMargin : fallbackMargin;
    const destination =
      id === 'top' ? 0 : target.getBoundingClientRect().top + window.scrollY - margin;

    void jumpTo(window, destination).then((completed) => {
      if (completed && id !== 'top') {
        triggerAnchorJumpHighlight(hash);
      }
    });
  };

  document.addEventListener('click', onClick);
  return () => {
    document.removeEventListener('click', onClick);
    jumpRun++;
    if (jumpLayer) {
      jumpLayer.remove();
      jumpLayer = null;
    }
  };
}
