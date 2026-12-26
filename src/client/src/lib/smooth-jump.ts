/**
 * Чистый переиспользуемый движок плавного прыжка («The Smooth Jump»).
 *
 * @remarks
 * Строго по SRP (R11): модуль не знает о раскладке страницы (`SiteLayout`),
 * `window.history` или подсветке заголовков — он работает с любым скроллером
 * (`window` или прокручиваемым `HTMLElement`), храня состояние изолированно
 * на инстанс (`createSmoothJumper`) или через `WeakMap` (`jumpTo` / `jumpToElement`).
 *
 * Фазы и инварианты конечного автомата (`[JUMP-*]`):
 * - `[JUMP-S0]` нулевое смещение (`way === 0`) — мгновенный no-op (`true`), без rAF и вуали;
 * - `[JUMP-S1]` мгновенный переход (`prefers-reduced-motion`, `document.hidden`, `half <= 0`);
 * - `[JUMP-S2]` короткий путь (`|way| <= 2H`) — прямой `easeInOutCubic` за `2 * half`, без вуали;
 * - `[JUMP-S3]` дальний путь (`|way| > 2H`), фаза 1 — разгон `easeInCubic` + выезд вуали `.whg-jump-blur`;
 * - `[JUMP-S4]` дальний путь (`|way| > 2H`), фаза 2 — разрез и посадка `easeOutCubic` + снятие вуали из DOM;
 * - `[JUMP-T1]` прерывание (`wheel`, `touchstart`, `cancel()`, перекрывающий вызов) — отмена rAF, снятие вуали и слушателей, резолв `false`;
 * - `[JUMP-I1]` клампинг цели в `[0, maxScroll]` и расчёт `scroll-margin-top` / `fallbackOffset`;
 * - `[JUMP-I2]` независимость нескольких инстансов `createSmoothJumper` на разных скроллерах;
 * - `[JUMP-I3]` разбор same-page якоря (`resolveSamePageHashFragment`) и гейт `ui.smoothJump`.
 */

export const SMOOTH_JUMP_DEFAULTS = {
  /** Длительность одной фазы в мс (полный прыжок = `2 * half`). */
  half: 300,
  /** Пиковое размытие вуали в px на моменте разреза. */
  blur: 10,
  /** Пиковая плотность подкраски в цвет фона, %. */
  ground: 92,
  /** Мягкий градиентный край маски как доля высоты видимой области. */
  edge: 0.12,
  /** CSS-цвет фона, к которому сгущается вуаль. */
  groundColor: 'var(--color-bg)',
  /** CSS-класс слоя вуали. */
  layerClassName: 'whg-jump-blur',
} as const;

export interface SmoothJumpBox {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
}

export interface SmoothJumpConfig {
  readonly half?: number | undefined;
  readonly blur?: number | undefined;
  readonly ground?: number | undefined;
  readonly edge?: number | undefined;
  readonly groundColor?: string | undefined;
  readonly layerClassName?: string | undefined;
}

export interface SmoothJumpOptions extends SmoothJumpConfig {
  /** Пользовательское измерение видимой области (например, центральная колонка под липкой шапкой). */
  readonly getBox?: ((scroller: Window | HTMLElement) => SmoothJumpBox) | undefined;
}

export interface JumpToElementOptions extends SmoothJumpOptions {
  /** Явный верхний отступ в px (если не задан — берётся `scrollMarginTop` элемента или `fallbackOffset`). */
  readonly offset?: number | undefined;
  /** Запасной отступ, когда `scrollMarginTop` равен `0` (для `window` по умолчанию `0`). */
  readonly fallbackOffset?: number | undefined;
}

/** Изолированный контроллер плавного прыжка для одного скроллера (`window` или `HTMLElement`). */
export interface SmoothJumper {
  /** Плавно переносит скроллер к координате `top`. Возвращает `true`, если прыжок не был прерван. */
  jumpTo(top: number, options?: SmoothJumpOptions): Promise<boolean>;
  /** Плавно переносит скроллер к целевому DOM-элементу внутри него. */
  jumpToElement(target: HTMLElement, options?: JumpToElementOptions): Promise<boolean>;
  /** Немедленно отменяет активный прыжок и скрывает вуаль. */
  cancel(): void;
  /** Отменяет активный прыжок и удаляет DOM-слой вуали. */
  dispose(): void;
}

/** [JUMP-I1] Ограничивает целевую координату прокрутки допустимым диапазоном `[0, maxScroll]`. */
export function clampJumpTarget(top: number, maxScroll: number): number {
  return Math.max(0, Math.min(top, Math.max(0, maxScroll)));
}

/** [JUMP-S2][JUMP-S3] Нужно ли скрывать дальний разрез размытой полосой (путь больше двух экранов `2H`). */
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

/**
 * Чистый расчёт целевого `scrollTop` / `scrollY` для элемента `target`
 * внутри окна (`window`) или прокручиваемого контейнера (`HTMLElement`).
 */
export function computeElementJumpTop({
  scrollerIsWindow,
  scrollerScrollTop,
  scrollerTop,
  targetTop,
  margin,
}: {
  readonly scrollerIsWindow: boolean;
  readonly scrollerScrollTop: number;
  readonly scrollerTop: number;
  readonly targetTop: number;
  readonly margin: number;
}): number {
  const relative = scrollerIsWindow ? targetTop : targetTop - scrollerTop;
  return relative + scrollerScrollTop - margin;
}

function defaultMeasureBox(scroller: Window | HTMLElement): SmoothJumpBox {
  if (typeof window !== 'undefined' && scroller === window) {
    return {
      top: 0,
      left: 0,
      width: window.innerWidth,
      height: Math.max(1, window.innerHeight),
    };
  }
  const rect = (scroller as HTMLElement).getBoundingClientRect();
  return {
    top: rect.top,
    left: rect.left,
    width: rect.width,
    height: Math.max(1, rect.height),
  };
}

/**
 * Создаёт независимый экземпляр `SmoothJumper` для конкретного скроллера.
 * Два скроллера (например `window` и прокручиваемая секция на странице) не конфликтуют.
 */
export function createSmoothJumper(
  scroller: Window | HTMLElement,
  baseOptions: SmoothJumpOptions = {},
): SmoothJumper {
  let activeRun = 0;
  let rafId: number | null = null;
  let pendingResolve: ((completed: boolean) => void) | null = null;
  let layer: HTMLDivElement | null = null;
  let detachInterrupt: (() => void) | null = null;

  const isWin = (): boolean => typeof window !== 'undefined' && scroller === window;

  const readScrollTop = (): number =>
    isWin() ? window.scrollY : (scroller as HTMLElement).scrollTop;

  const writeScrollTop = (y: number): void => {
    scroller.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
  };

  const readMaxScroll = (): number =>
    isWin()
      ? document.documentElement.scrollHeight - window.innerHeight
      : (scroller as HTMLElement).scrollHeight - (scroller as HTMLElement).clientHeight;

  const clearFrame = (): void => {
    if (rafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(rafId);
    }
    rafId = null;
    if (pendingResolve) {
      const resolve = pendingResolve;
      pendingResolve = null;
      resolve(false);
    }
  };

  const detachUserInterrupt = (): void => {
    detachInterrupt?.();
    detachInterrupt = null;
  };

  const removeLayer = (): void => {
    if (layer) {
      layer.remove();
      layer = null;
    }
  };

  // [JUMP-T1] Прерывание: инкремент токена прогона, отмена rAF, снятие слушателей и вуали.
  const cancel = (): void => {
    activeRun += 1;
    clearFrame();
    detachUserInterrupt();
    removeLayer();
  };

  const dispose = (): void => {
    cancel();
  };

  const attachUserInterrupt = (run: number): void => {
    detachUserInterrupt();
    if (typeof scroller.addEventListener !== 'function') return;
    const onUserScroll = () => {
      if (run === activeRun) cancel();
    };
    scroller.addEventListener('wheel', onUserScroll, { passive: true });
    scroller.addEventListener('touchstart', onUserScroll, { passive: true });
    detachInterrupt = () => {
      scroller.removeEventListener('wheel', onUserScroll);
      scroller.removeEventListener('touchstart', onUserScroll);
    };
  };

  const jumpTo = (rawTop: number, callOptions: SmoothJumpOptions = {}): Promise<boolean> => {
    const half = callOptions.half ?? baseOptions.half ?? SMOOTH_JUMP_DEFAULTS.half;
    const blurMax = callOptions.blur ?? baseOptions.blur ?? SMOOTH_JUMP_DEFAULTS.blur;
    const groundMax = callOptions.ground ?? baseOptions.ground ?? SMOOTH_JUMP_DEFAULTS.ground;
    const edgeRatio = callOptions.edge ?? baseOptions.edge ?? SMOOTH_JUMP_DEFAULTS.edge;
    const groundColor =
      callOptions.groundColor ?? baseOptions.groundColor ?? SMOOTH_JUMP_DEFAULTS.groundColor;
    const layerClassName =
      callOptions.layerClassName ??
      baseOptions.layerClassName ??
      SMOOTH_JUMP_DEFAULTS.layerClassName;
    const getBox = callOptions.getBox ?? baseOptions.getBox ?? defaultMeasureBox;

    const top = clampJumpTarget(rawTop, readMaxScroll());
    const from = readScrollTop();
    const way = top - from;
    const toward = Math.sign(way);
    const run = ++activeRun;

    clearFrame();
    detachUserInterrupt();
    removeLayer();
    // [JUMP-S0] Нулевое смещение — мгновенный no-op без rAF и DOM-вуали.
    if (!way) return Promise.resolve(true);

    // [JUMP-S1] Мгновенный переход при reduced-motion, скрытой вкладке или half <= 0.
    const reducedMotion =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    const tabHidden = typeof document !== 'undefined' && document.hidden;
    if (reducedMotion || tabHidden || half <= 0) {
      writeScrollTop(top);
      return Promise.resolve(true);
    }

    const box = getBox(scroller);
    const H = Math.max(1, box.height);
    attachUserInterrupt(run);

    const runPhase = (durationMs: number, step: (t: number) => void): Promise<boolean> =>
      new Promise((resolve) => {
        pendingResolve = resolve;
        const start = performance.now();
        const frame = (now: number) => {
          rafId = null;
          if (run !== activeRun) {
            if (pendingResolve === resolve) pendingResolve = null;
            resolve(false);
            return;
          }
          const t = Math.min(1, (now - start) / durationMs);
          step(t);
          if (t < 1) {
            rafId = window.requestAnimationFrame(frame);
          } else {
            if (pendingResolve === resolve) pendingResolve = null;
            resolve(true);
          }
        };
        rafId = window.requestAnimationFrame(frame);
      });

    // [JUMP-S2] Короткий путь (`<= 2H`): плавный разгон и торможение напрямую, без вуали.
    if (!shouldUseJumpBlur(way, H)) {
      return runPhase(2 * half, (t) => writeScrollTop(from + way * easeInOutCubic(t))).then(
        (completed) => {
          if (run === activeRun) detachUserInterrupt();
          return completed;
        },
      );
    }

    // [JUMP-S3] Дальний путь (`> 2H`), фаза 1: вуаль `.whg-jump-blur` и разгон `easeInCubic`.
    if (!layer) {
      layer = document.createElement('div');
      layer.className = layerClassName;
      layer.setAttribute('aria-hidden', 'true');
      document.body.append(layer);
    }
    const veil = layer;
    Object.assign(veil.style, {
      top: `${box.top}px`,
      left: `${box.left}px`,
      width: `${box.width}px`,
      height: `${H}px`,
      display: 'block',
    });

    const applyThickness = (v: number) => {
      const blur = `blur(${(blurMax * v).toFixed(2)}px)`;
      veil.style.backdropFilter = blur;
      veil.style.setProperty('-webkit-backdrop-filter', blur);
      veil.style.backgroundColor = `color-mix(in srgb, ${groundColor} ${(groundMax * v).toFixed(1)}%, transparent)`;
    };

    const soft = edgeRatio * H;
    const applyBand = (edge: 'near' | 'far', height: number) => {
      const side = (edge === 'near') === toward > 0 ? 'to top' : 'to bottom';
      const mask = `linear-gradient(${side}, #000 ${Math.max(0, height - soft)}px, transparent ${height}px)`;
      veil.style.maskImage = mask;
      veil.style.setProperty('-webkit-mask-image', mask);
    };

    return runPhase(half, (t) => {
      const eased = easeInCubic(t);
      const moved = H * eased;
      writeScrollTop(from + toward * moved);
      applyBand('near', moved + soft * eased);
      applyThickness(eased);
    })
      .then((completed) => {
        // [JUMP-S4] Дальний путь (`> 2H`), фаза 2: разрез, посадка `easeOutCubic` и очистка вуали.
        if (!completed || run !== activeRun) return false;
        return runPhase(half, (t) => {
          const remain = 1 - easeOutCubic(t);
          const left = H * remain;
          writeScrollTop(top - toward * left);
          applyBand('far', left + soft * remain);
          applyThickness(remain);
        });
      })
      .then((completed) => {
        if (run === activeRun) {
          detachUserInterrupt();
          removeLayer();
        }
        return completed;
      });
  };

  const jumpToElement = (
    target: HTMLElement,
    callOptions: JumpToElementOptions = {},
  ): Promise<boolean> => {
    const win = isWin();
    const cssMargin =
      typeof window !== 'undefined'
        ? parseFloat(window.getComputedStyle(target).scrollMarginTop) || 0
        : 0;
    const margin =
      callOptions.offset !== undefined
        ? callOptions.offset
        : cssMargin > 0
          ? cssMargin
          : (callOptions.fallbackOffset ?? 0);

    const scrollerTop = win ? 0 : (scroller as HTMLElement).getBoundingClientRect().top;
    const destination = computeElementJumpTop({
      scrollerIsWindow: win,
      scrollerScrollTop: readScrollTop(),
      scrollerTop,
      targetTop: target.getBoundingClientRect().top,
      margin,
    });
    return jumpTo(destination, callOptions);
  };

  return { jumpTo, jumpToElement, cancel, dispose };
}

const defaultJumpers = new WeakMap<Window | HTMLElement, SmoothJumper>();

/** Возвращает ленивый `SmoothJumper` для данного скроллера (изолирован на каждый контейнер). */
export function getSmoothJumper(scroller: Window | HTMLElement): SmoothJumper {
  let instance = defaultJumpers.get(scroller);
  if (!instance) {
    instance = createSmoothJumper(scroller);
    defaultJumpers.set(scroller, instance);
  }
  return instance;
}

/** Однострочный фасад: плавный прыжок к координате `top` внутри любого скроллера. */
export function jumpTo(
  scroller: Window | HTMLElement,
  top: number,
  options?: SmoothJumpOptions,
): Promise<boolean> {
  return getSmoothJumper(scroller).jumpTo(top, options);
}

/** Однострочный фасад: плавный прыжок к элементу `target` внутри `window` или любого контейнера. */
export function jumpToElement(
  scroller: Window | HTMLElement,
  target: HTMLElement,
  options?: JumpToElementOptions,
): Promise<boolean> {
  return getSmoothJumper(scroller).jumpToElement(target, options);
}
