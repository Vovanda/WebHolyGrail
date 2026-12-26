'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePathname } from 'next/navigation';
import { Sparkles } from 'lucide-react';

import './backdrop-showcase.css';

import {
  NOISE_H,
  NOISE_W,
  createBurnRunner,
  loadCachedImage,
  nextEntropySeed,
  type BurnRunner,
} from './backdrop-burn-engine';
import {
  buildBurnNoiseField,
  buildJumpPlan,
  buildTransitionCurve,
  isShowcaseSeen,
  pickNextScrollFrame,
  pickRenditionUrl,
  resolveInitialJumpMode,
  resolveStyleForTheme,
  type JumpStep,
  type SerializedBackdropFrame,
} from './backdrop-jump';

const FADE_OUT_MS = 220;
const TAIL_DUST_MS = 380;
const SCROLL_GESTURE_START_PX = 45;
const SCROLL_CONTINUOUS_PX = 1200;
const SCROLL_IDLE_RESET_MS = 450;
const SCROLL_COOLDOWN_MS = 1800;
const SCROLL_BURN_MS = 740;
const SHOWCASE_HIDE_UI_MS = 880;
const SHOWCASE_RETURN_UI_MS = 920;
const SHOWCASE_TEMPO_SCALE = 1.15;
const SHOWCASE_HOLD_END_MS = 360;
const SHOWCASE_ATTR = 'data-backdrop-showcase';
const SEEN_STORAGE_KEY = 'whg-backdrop-seen';
const STYLE_SESSION_KEY = 'whg-backdrop-style';

function readStoredStyleKey(): string | null {
  try {
    const val = window.sessionStorage.getItem(STYLE_SESSION_KEY)?.trim();
    return val || null;
  } catch {
    return null;
  }
}

function writeStoredStyleKey(styleKey: string): void {
  try {
    window.sessionStorage.setItem(STYLE_SESSION_KEY, styleKey);
  } catch {
    // private mode / CSP
  }
}

function readHasSeenShowcase(): boolean {
  try {
    return isShowcaseSeen(window.localStorage.getItem(SEEN_STORAGE_KEY), Date.now());
  } catch {
    // Без доступного localStorage не прячем контент при каждом открытии.
    return true;
  }
}

function markShowcaseSeen(): void {
  try {
    window.localStorage.setItem(SEEN_STORAGE_KEY, String(Date.now()));
  } catch {
    // private mode / CSP
  }
}

interface LoadedStep {
  readonly step: JumpStep;
  readonly img: HTMLImageElement;
}

/**
 * Внутренняя анимация витрины WHG: органическое сгорание фонов через 2D-шум
 * с цветными частицами пыли (Thanos snap) при загрузке главной и редко при скролле.
 *
 * @remarks
 * Живёт строго в `blocks/domain/whg/` и не уезжает в дочерние сайты при синке.
 * Если гость переключит тему после смены фона при скролле — увидит парную версию
 * того же стиля в новой теме.
 */
export function BackdropRealityJump({
  frames,
  finalFrame,
  stepMs = 680,
  scope = 'home',
  darkFlashCount = 2,
  enableScrollJump = false,
}: {
  readonly frames: readonly SerializedBackdropFrame[];
  readonly finalFrame: SerializedBackdropFrame;
  readonly stepMs?: number;
  readonly scope?: 'home' | 'all';
  readonly darkFlashCount?: number;
  /** Фичефлаг смены фона при скролле (`WHG_BACKDROP_SCROLL_JUMP`, по умолчанию выключен). */
  readonly enableScrollJump?: boolean;
}) {
  const pathname = usePathname() || '/';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const settledImgRef = useRef<HTMLImageElement | null>(null);
  const hasPlayedIntroRef = useRef(false);
  const animBusyRef = useRef(false);
  const currentStyleRef = useRef<string>(finalFrame.styleKey);
  const currentDimRef = useRef<boolean>(false);
  const prevStyleRef = useRef<string | null>(null);
  const currentUrlRef = useRef<string | null>(null);
  const triggerShowcaseRef = useRef<(() => void) | null>(null);
  const [canvasPhase, setCanvasPhase] = useState<'hidden' | 'active' | 'fading'>('hidden');
  const [showcaseRunning, setShowcaseRunning] = useState(false);
  const [toggleSlots, setToggleSlots] = useState<readonly HTMLElement[]>([]);
  const [settledOverride, setSettledOverride] = useState<{
    readonly styleKey: string;
    readonly url: string;
    readonly dimForDark?: boolean;
  } | null>(null);

  const allFrames = useMemo(() => [...frames, finalFrame], [frames, finalFrame]);

  // Находим выделенные пустые слоты рядом с переключателем темы (в Header и NavDrawer).
  useEffect(() => {
    let raf = 0;
    const collect = () => {
      const found = Array.from(
        document.querySelectorAll<HTMLElement>('[data-part="theme-toggle-slot"]'),
      ).filter((el) => el.isConnected);
      setToggleSlots((prev) =>
        prev.length === found.length && prev.every((el, idx) => el === found[idx]) ? prev : found,
      );
    };
    const scheduleCollect = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        collect();
      });
    };
    collect();
    const shell = document.querySelector('[data-site-shell]');
    if (!shell) return;
    const mo = new MutationObserver(scheduleCollect);
    mo.observe(shell, { childList: true, subtree: true });
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      mo.disconnect();
    };
  }, [pathname]);

  // 1. Вводная серия прыжков, скролл-смена и кинорежим показа по кнопке.
  useEffect(() => {
    const html = document.documentElement;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const targetWidth = Math.round(window.innerWidth * Math.min(window.devicePixelRatio || 1, 2));

    let expectedThemeAttr: string | null = html.getAttribute('data-theme');
    let hasTemporaryTheme = false;
    let savedThemeBeforeFlash: string | null = null;
    let userOverrodeTheme = false;
    let effectDisposed = false;
    let runId = 0;
    let rafId = 0;
    let fadeTimer = 0;
    let showcaseReturnTimer = 0;
    let showcaseCleanup: (() => void) | null = null;
    let activeRunner: BurnRunner | null = null;

    const applyThemeAttr = (nextAttr: string | null) => {
      expectedThemeAttr = nextAttr;
      if (nextAttr) html.setAttribute('data-theme', nextAttr);
      else html.removeAttribute('data-theme');
    };

    const restoreTemporaryTheme = () => {
      if (!hasTemporaryTheme) return;
      hasTemporaryTheme = false;
      if (!userOverrodeTheme) applyThemeAttr(savedThemeBeforeFlash);
    };

    const beginShowcaseReturn = (immediate = false) => {
      window.clearTimeout(showcaseReturnTimer);
      if (!html.hasAttribute(SHOWCASE_ATTR)) return;
      if (immediate) {
        html.removeAttribute(SHOWCASE_ATTR);
        return;
      }
      // Переводим в `returning`, чтобы 850ms-фейд плавно вернул панели, и только потом снимаем атрибут.
      html.setAttribute(SHOWCASE_ATTR, 'returning');
      showcaseReturnTimer = window.setTimeout(() => {
        if (html.getAttribute(SHOWCASE_ATTR) === 'returning') {
          html.removeAttribute(SHOWCASE_ATTR);
        }
      }, SHOWCASE_RETURN_UI_MS);
    };

    const stopCurrentAnimation = (immediateUiReturn = false) => {
      runId++;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(fadeTimer);
      activeRunner?.destroy();
      activeRunner = null;
      showcaseCleanup?.();
      showcaseCleanup = null;
      restoreTemporaryTheme();
      beginShowcaseReturn(immediateUiReturn);
      animBusyRef.current = false;
      setShowcaseRunning(false);
      setCanvasPhase('hidden');
    };

    const syncOverrideToTheme = (isDarkNow: boolean) => {
      const styleKey = currentStyleRef.current;
      if (styleKey === finalFrame.styleKey) {
        setSettledOverride(null);
        currentDimRef.current = false;
        currentUrlRef.current = isDarkNow
          ? pickRenditionUrl(finalFrame.dark, finalFrame.fallbackDark, targetWidth)
          : pickRenditionUrl(finalFrame.light, finalFrame.fallbackLight, targetWidth);
        return;
      }
      const matched = resolveStyleForTheme(allFrames, styleKey, isDarkNow, targetWidth);
      if (matched) {
        currentUrlRef.current = matched.url;
        currentDimRef.current = matched.dimForDark;
        setSettledOverride({ styleKey, url: matched.url, dimForDark: matched.dimForDark });
      } else {
        currentStyleRef.current = finalFrame.styleKey;
        currentDimRef.current = false;
        currentUrlRef.current = isDarkNow
          ? pickRenditionUrl(finalFrame.dark, finalFrame.fallbackDark, targetWidth)
          : pickRenditionUrl(finalFrame.light, finalFrame.fallbackLight, targetWidth);
        setSettledOverride(null);
      }
    };

    const observer = new MutationObserver(() => {
      const nowAttr = html.getAttribute('data-theme');
      if (nowAttr === expectedThemeAttr) return;
      expectedThemeAttr = nowAttr;
      if (animBusyRef.current) {
        userOverrodeTheme = true;
        hasTemporaryTheme = false;
        stopCurrentAnimation();
      }
      syncOverrideToTheme(nowAttr === 'dark');
    });
    observer.observe(html, { attributes: true, attributeFilter: ['data-theme'] });

    // Синхронизируем settledOverride с фактической темой при переходе между страницами.
    syncOverrideToTheme(html.getAttribute('data-theme') === 'dark');

    // 2. Смена стиля на начале жеста скролла (крутанул колёсико -> сразу реакция -> ждёт паузы).
    let lastScrollY = window.scrollY;
    let gestureDist = 0;
    let scrollArmed = true;
    let scrollIdleTimer = 0;
    let lastScrollJumpAt = 0;

    const waitForCanvas = (myRun: number): Promise<HTMLCanvasElement | null> =>
      new Promise((resolve) => {
        let attempts = 0;
        const probe = () => {
          if (effectDisposed || myRun !== runId) {
            resolve(null);
            return;
          }
          if (canvasRef.current) {
            resolve(canvasRef.current);
            return;
          }
          if (++attempts >= 16) {
            resolve(null);
            return;
          }
          rafId = window.requestAnimationFrame(probe);
        };
        rafId = window.requestAnimationFrame(probe);
      });

    const waitForSettledPaint = (expectedUrl: string | null, myRun: number): Promise<void> =>
      new Promise((resolve) => {
        let attempts = 0;
        const finishOnTwoFrames = () => {
          rafId = window.requestAnimationFrame(() => {
            if (effectDisposed || myRun !== runId) {
              resolve();
              return;
            }
            rafId = window.requestAnimationFrame(() => resolve());
          });
        };
        const probe = () => {
          if (effectDisposed || myRun !== runId) {
            resolve();
            return;
          }
          if (!expectedUrl) {
            finishOnTwoFrames();
            return;
          }
          const img = settledImgRef.current;
          if (
            img &&
            img.getAttribute('src') === expectedUrl &&
            img.complete &&
            img.naturalWidth > 0
          ) {
            if (typeof img.decode === 'function') {
              img.decode().then(finishOnTwoFrames, finishOnTwoFrames);
            } else {
              finishOnTwoFrames();
            }
            return;
          }
          if (++attempts >= 24) {
            resolve();
            return;
          }
          rafId = window.requestAnimationFrame(probe);
        };
        rafId = window.requestAnimationFrame(probe);
      });

    const triggerScrollBurn = async (direction: 'up' | 'down') => {
      if (effectDisposed || animBusyRef.current || reducedMotion) return;
      const myRun = ++runId;
      const isDarkNow = html.getAttribute('data-theme') === 'dark';
      const w = Math.round(window.innerWidth * Math.min(window.devicePixelRatio || 1, 2));
      const scrollSeed = nextEntropySeed();
      const next = pickNextScrollFrame(
        allFrames,
        currentStyleRef.current,
        isDarkNow,
        w,
        scrollSeed,
        prevStyleRef.current,
      );
      const resolvedFrom = resolveStyleForTheme(allFrames, currentStyleRef.current, isDarkNow, w);
      const fromUrl = currentUrlRef.current ?? resolvedFrom?.url ?? null;
      const fromDim = currentDimRef.current || Boolean(resolvedFrom?.dimForDark);
      if (!next || !fromUrl || next.url === fromUrl) return;

      animBusyRef.current = true;
      const [fromImg, toImg] = await Promise.all([
        loadCachedImage(fromUrl),
        loadCachedImage(next.url),
      ]);
      if (effectDisposed || myRun !== runId || !fromImg || !toImg) {
        if (myRun === runId) animBusyRef.current = false;
        return;
      }

      setCanvasPhase('active');
      const canvasEl = await waitForCanvas(myRun);
      if (!canvasEl) {
        if (myRun === runId) {
          animBusyRef.current = false;
          setCanvasPhase('hidden');
        }
        return;
      }

      const runner = createBurnRunner(canvasEl, scrollSeed);
      if (!runner) {
        animBusyRef.current = false;
        setCanvasPhase('hidden');
        return;
      }
      activeRunner = runner;
      runner.preSample([fromImg, toImg]);

      const noise = buildBurnNoiseField(NOISE_W, NOISE_H, scrollSeed, direction);
      const startedAt = performance.now();
      let lastTick = startedAt;

      const tickScroll = (now: number) => {
        if (effectDisposed || myRun !== runId) return;
        const dtMs = Math.max(1, now - lastTick);
        lastTick = now;
        const elapsed = now - startedAt;

        if (elapsed >= SCROLL_BURN_MS) {
          const left = runner.renderTail(toImg, dtMs, Boolean(next.dimForDark));
          if (elapsed >= SCROLL_BURN_MS + TAIL_DUST_MS || left === 0) {
            runner.drawStill(toImg, Boolean(next.dimForDark));
            runner.destroy();
            if (activeRunner === runner) activeRunner = null;
            const darkNow = html.getAttribute('data-theme') === 'dark';
            let expectedImgUrl: string | null = null;
            if (darkNow === (next.theme === 'dark')) {
              prevStyleRef.current = currentStyleRef.current;
              currentStyleRef.current = next.styleKey;
              currentUrlRef.current = next.url;
              currentDimRef.current = Boolean(next.dimForDark);
              writeStoredStyleKey(next.styleKey);
              if (next.styleKey === finalFrame.styleKey) {
                setSettledOverride(null);
              } else {
                expectedImgUrl = next.url;
                setSettledOverride({
                  styleKey: next.styleKey,
                  url: next.url,
                  dimForDark: Boolean(next.dimForDark),
                });
              }
            } else {
              syncOverrideToTheme(darkNow);
            }
            // Ждём, пока нижний <img> реально отрисуется на GPU под непрозрачным <canvas> — 0 кадров моргания.
            void waitForSettledPaint(expectedImgUrl, myRun).then(() => {
              if (effectDisposed || myRun !== runId) return;
              animBusyRef.current = false;
              lastScrollJumpAt = performance.now();
              setCanvasPhase('hidden');
            });
            return;
          }
          rafId = window.requestAnimationFrame(tickScroll);
          return;
        }

        runner.renderTransition(
          fromImg,
          toImg,
          noise,
          elapsed / SCROLL_BURN_MS,
          isDarkNow && !fromDim,
          isDarkNow,
          dtMs,
          fromDim,
          Boolean(next.dimForDark),
        );
        rafId = window.requestAnimationFrame(tickScroll);
      };

      rafId = window.requestAnimationFrame(tickScroll);
    };

    const onScroll = () => {
      const y = window.scrollY;
      const dy = y - lastScrollY;
      lastScrollY = y;
      if (dy === 0 || reducedMotion) return;

      gestureDist += Math.abs(dy);
      // После паузы без прокрутки (450ms) снова взводим триггер на следующее движение колёсика.
      window.clearTimeout(scrollIdleTimer);
      scrollIdleTimer = window.setTimeout(() => {
        scrollArmed = true;
        gestureDist = 0;
      }, SCROLL_IDLE_RESET_MS);

      if (animBusyRef.current) return;
      const cooldownDone =
        lastScrollJumpAt === 0 || performance.now() - lastScrollJumpAt >= SCROLL_COOLDOWN_MS;
      if (!cooldownDone) return;

      const shouldFire =
        (scrollArmed && gestureDist >= SCROLL_GESTURE_START_PX) ||
        gestureDist >= SCROLL_CONTINUOUS_PX;
      if (!shouldFire) return;

      scrollArmed = false;
      gestureDist = 0;
      lastScrollJumpAt = performance.now();
      // Крутишь вниз -> новая реальность набегает снизу вверх навстречу; вверх -> сверху вниз.
      void triggerScrollBurn(dy >= 0 ? 'up' : 'down');
    };

    if (enableScrollJump) {
      window.addEventListener('scroll', onScroll, { passive: true });
    }

    // 3. Общий проигрыватель полной серии реальностей (вводное интро, первый кинорежим и запуск по кнопке).
    const playSeries = async (mode: 'intro' | 'first-showcase' | 'showcase') => {
      const isManualShowcase = mode === 'showcase';
      const isFirstShowcase = mode === 'first-showcase';
      const hideUi = isManualShowcase || isFirstShowcase;

      if (isManualShowcase) {
        stopCurrentAnimation(true);
      } else if (hasPlayedIntroRef.current) {
        return;
      }

      const myRun = ++runId;
      userOverrodeTheme = false;
      const startThemeAttr = html.getAttribute('data-theme');
      const startDark = startThemeAttr === 'dark';
      const w = Math.round(window.innerWidth * Math.min(window.devicePixelRatio || 1, 2));
      const sessionSeed = nextEntropySeed();

      const plan = buildJumpPlan({
        frames,
        finalFrame,
        initialDark: startDark,
        darkFlashCount,
        targetWidth: w,
        seed: sessionSeed,
        shuffle: true,
        avoidEndStyleKey: isManualShowcase ? currentStyleRef.current : null,
      });

      if (plan.length < 2) return;

      animBusyRef.current = true;

      const restoreStartTheme = () => {
        restoreTemporaryTheme();
      };
      const setTemporaryTheme = (theme: 'light' | 'dark') => {
        if (startDark || userOverrodeTheme) return;
        if (theme === 'dark') {
          if (!hasTemporaryTheme) {
            savedThemeBeforeFlash = startThemeAttr;
            hasTemporaryTheme = true;
          }
          applyThemeAttr('dark');
        } else {
          restoreTemporaryTheme();
        }
      };

      const finishShowcase = () => {
        if (myRun !== runId) return;
        stopCurrentAnimation();
        const fadeRun = runId;
        syncOverrideToTheme(startDark);
        setCanvasPhase('fading');
        fadeTimer = window.setTimeout(() => {
          if (fadeRun !== runId) return;
          lastScrollJumpAt = performance.now();
          if (!effectDisposed) setCanvasPhase('hidden');
        }, FADE_OUT_MS);
      };

      let uiFadeDone: Promise<void> = Promise.resolve();
      const resolvedShowcaseStart = hideUi
        ? resolveStyleForTheme(allFrames, currentStyleRef.current, startDark, w)
        : null;
      const showcaseStartUrl = hideUi
        ? (currentUrlRef.current ?? resolvedShowcaseStart?.url ?? null)
        : null;
      const showcaseStartDim = hideUi
        ? currentDimRef.current || Boolean(resolvedShowcaseStart?.dimForDark)
        : false;
      const effectivePlan =
        hideUi && showcaseStartUrl && plan[0]?.url !== showcaseStartUrl
          ? [
              {
                styleKey: currentStyleRef.current,
                url: showcaseStartUrl,
                theme: (startDark ? 'dark' : 'light') as 'light' | 'dark',
                dimForDark: showcaseStartDim,
              },
              ...plan,
            ]
          : plan;

      if (hideUi) {
        setShowcaseRunning(true);
        window.clearTimeout(showcaseReturnTimer);
        // Сначала вешаем `entering`, на следующем кадре — `active`: браузер гарантированно запускает 850ms-фейд.
        html.setAttribute(SHOWCASE_ATTR, 'entering');
        window.requestAnimationFrame(() => {
          if (
            !effectDisposed &&
            myRun === runId &&
            html.getAttribute(SHOWCASE_ATTR) === 'entering'
          ) {
            html.setAttribute(SHOWCASE_ATTR, 'active');
          }
        });

        const keyArmedAt = isManualShowcase ? performance.now() + 300 : performance.now();
        const clickArmedAt = isManualShowcase
          ? performance.now() + SHOWCASE_HIDE_UI_MS
          : performance.now() + 250;
        const onEarlyExitKey = (e: KeyboardEvent) => {
          if (e.key === 'Escape' && performance.now() >= keyArmedAt) {
            e.preventDefault();
            finishShowcase();
          }
        };
        const onEarlyExitClick = () => {
          if (performance.now() >= clickArmedAt) finishShowcase();
        };
        window.addEventListener('keydown', onEarlyExitKey, true);
        window.addEventListener('pointerdown', onEarlyExitClick, true);
        showcaseCleanup = () => {
          window.removeEventListener('keydown', onEarlyExitKey, true);
          window.removeEventListener('pointerdown', onEarlyExitClick, true);
        };
        uiFadeDone = new Promise<void>((resolve) => {
          window.setTimeout(() => {
            if (!effectDisposed && myRun === runId) {
              if (isFirstShowcase) markShowcaseSeen();
              // Теперь оболочка полностью прозрачна — тихо закрываем NavDrawer кастомным событием
              // (без фейкового Escape, который иначе дёргал бы SidePanel и history.back()).
              if (isManualShowcase) {
                window.dispatchEvent(new CustomEvent('whg:nav-drawer-close'));
              }
            }
            resolve();
          }, SHOWCASE_HIDE_UI_MS);
        });
      }

      // Запускаем потоковую подгрузку сценария: для старта ждём только первые 2 кадра,
      // остальные шаги сценария догружаются параллельно в фоне по мере показа.
      const loadedSlots: Array<LoadedStep | null> = Array.from(
        { length: effectivePlan.length },
        () => null,
      );
      const stepDone: boolean[] = Array.from({ length: effectivePlan.length }, () => false);
      let activeRunnerForPresample: BurnRunner | null = null;

      const loadStepAt = (idx: number): Promise<LoadedStep | null> => {
        const step = effectivePlan[idx]!;
        return loadCachedImage(step.url).then((img) => {
          stepDone[idx] = true;
          if (!img) return null;
          const entry: LoadedStep = { step, img };
          loadedSlots[idx] = entry;
          if (activeRunnerForPresample && !effectDisposed && myRun === runId) {
            activeRunnerForPresample.preSample([img]);
          }
          return entry;
        });
      };

      const headPromises = [loadStepAt(0), loadStepAt(1)];
      const [headLoaded] = await Promise.all([Promise.all(headPromises), uiFadeDone]);

      if (effectDisposed || myRun !== runId) return;

      const firstEntry = headLoaded[0];
      const secondEntry = headLoaded[1];
      if (!firstEntry || !secondEntry) {
        if (hideUi) finishShowcase();
        else animBusyRef.current = false;
        return;
      }

      // Первые 2 кадра готовы — сразу запускаем параллельную догрузку остальных шагов сценария.
      const tailPromises = effectivePlan.slice(2).map((_, offset) => loadStepAt(offset + 2));

      setCanvasPhase('active');
      const canvasEl = await waitForCanvas(myRun);
      if (!canvasEl) {
        if (myRun === runId) {
          if (hideUi) finishShowcase();
          else {
            animBusyRef.current = false;
            setCanvasPhase('hidden');
          }
        }
        return;
      }

      const runner = createBurnRunner(canvasEl, sessionSeed);
      if (!runner) {
        if (hideUi) finishShowcase();
        else {
          animBusyRef.current = false;
          setCanvasPhase('hidden');
        }
        return;
      }
      if (!isManualShowcase) hasPlayedIntroRef.current = true;
      if (isFirstShowcase) markShowcaseSeen();
      activeRunner = runner;
      activeRunnerForPresample = runner;
      // Сэмплируем уже загруженные кадры до первого кадра анимации; догружаемые — по приходу.
      runner.preSample(
        loadedSlots.filter((item): item is LoadedStep => item !== null).map((item) => item.img),
      );

      const tempoScale = isManualShowcase ? SHOWCASE_TEMPO_SCALE : Math.max(0.5, stepMs / 680);
      const transitions = effectivePlan.length - 1;
      const curve = buildTransitionCurve(transitions, tempoScale);
      const stepEnds: number[] = [];
      let totalAnimMs = 0;
      for (const seg of curve) {
        totalAnimMs += seg.durationMs;
        stepEnds.push(totalAnimMs);
      }
      // На старте короткий вдох, чтобы разгон начинался сразу.
      const holdStartMs = hideUi ? 80 : 120;
      const holdEndMs = hideUi ? SHOWCASE_HOLD_END_MS : 0;
      const noiseFields = Array.from({ length: transitions }, (_, idx) =>
        buildBurnNoiseField(NOISE_W, NOISE_H, (sessionSeed + idx * 7919) >>> 0),
      );

      let activeTheme: 'light' | 'dark' = firstEntry.step.theme;
      setTemporaryTheme(activeTheme);
      runner.drawStill(firstEntry.img, Boolean(firstEntry.step.dimForDark));

      const findLastLoaded = (upTo: number): LoadedStep => {
        for (let i = Math.min(upTo, loadedSlots.length - 1); i >= 0; i--) {
          const entry = loadedSlots[i];
          if (entry) return entry;
        }
        return firstEntry;
      };

      const startedAt = performance.now();
      let lastTick = startedAt;
      let waitingForTailFinish = false;

      const tick = (now: number) => {
        if (effectDisposed || myRun !== runId) return;
        const dtMs = Math.max(1, now - lastTick);
        lastTick = now;
        const elapsed = now - startedAt;

        if (elapsed < holdStartMs) {
          runner.drawStill(firstEntry.img, Boolean(firstEntry.step.dimForDark));
          rafId = window.requestAnimationFrame(tick);
          return;
        }

        const animElapsed = elapsed - holdStartMs;
        if (animElapsed >= totalAnimMs) {
          delete canvasEl.dataset['hyperjump'];
          // Если последний кадр ещё догружается на медленной сети — коротко дожидаемся его без моргания.
          const lastIdx = effectivePlan.length - 1;
          if (!stepDone[lastIdx] && !waitingForTailFinish) {
            waitingForTailFinish = true;
            void Promise.race([
              Promise.allSettled(tailPromises),
              new Promise<void>((r) => window.setTimeout(r, 1500)),
            ]).then(() => {
              if (!effectDisposed && myRun === runId) {
                rafId = window.requestAnimationFrame(tick);
              }
            });
            return;
          }
          const last = findLastLoaded(lastIdx);
          restoreStartTheme();
          const lastDim = Boolean(last.step.dimForDark);
          const left = runner.renderTail(last.img, dtMs, lastDim);
          const doneTail = animElapsed >= totalAnimMs + Math.max(TAIL_DUST_MS, holdEndMs);
          if (doneTail || (left === 0 && animElapsed >= totalAnimMs + holdEndMs)) {
            runner.drawStill(last.img, lastDim);
            runner.destroy();
            if (activeRunner === runner) activeRunner = null;
            activeRunnerForPresample = null;
            showcaseCleanup?.();
            showcaseCleanup = null;
            beginShowcaseReturn();
            setShowcaseRunning(false);
            prevStyleRef.current = null;
            currentStyleRef.current = last.step.styleKey;
            currentUrlRef.current = last.step.url;
            currentDimRef.current = lastDim;
            writeStoredStyleKey(last.step.styleKey);
            // Закрепляем выпавший финальный стиль и снимаем <canvas> только после его отрисовки на GPU.
            const expectedImgUrl =
              last.step.styleKey === finalFrame.styleKey ? null : last.step.url;
            setSettledOverride(
              expectedImgUrl
                ? { styleKey: last.step.styleKey, url: expectedImgUrl, dimForDark: lastDim }
                : null,
            );
            void waitForSettledPaint(expectedImgUrl, myRun).then(() => {
              if (effectDisposed || myRun !== runId) return;
              animBusyRef.current = false;
              lastScrollJumpAt = 0;
              scrollArmed = true;
              gestureDist = 0;
              setCanvasPhase('hidden');
            });
            return;
          }
          rafId = window.requestAnimationFrame(tick);
          return;
        }

        let stepIdx = transitions - 1;
        let stepStart = 0;
        for (let i = 0; i < transitions; i++) {
          if (animElapsed < stepEnds[i]!) {
            stepIdx = i;
            break;
          }
          stepStart = stepEnds[i]!;
        }
        const segment = curve[stepIdx]!;
        const progress = Math.min(1, (animElapsed - stepStart) / segment.durationMs);
        const from = findLastLoaded(stepIdx);
        const to = loadedSlots[stepIdx + 1];

        if (!to) {
          // Следующий кадр ещё догружается по сети — держим текущий без скачков.
          runner.renderTail(from.img, dtMs, Boolean(from.step.dimForDark));
          rafId = window.requestAnimationFrame(tick);
          return;
        }

        if (segment.kind === 'cut') {
          if (canvasEl.dataset['hyperjump'] !== 'true') {
            canvasEl.dataset['hyperjump'] = 'true';
          }
          if (activeTheme !== to.step.theme) {
            activeTheme = to.step.theme;
            setTemporaryTheme(activeTheme);
          }
          runner.renderTail(to.img, dtMs, Boolean(to.step.dimForDark));
        } else {
          if (canvasEl.dataset['hyperjump']) {
            delete canvasEl.dataset['hyperjump'];
          }
          if (progress >= 0.45 && activeTheme !== to.step.theme) {
            activeTheme = to.step.theme;
            setTemporaryTheme(activeTheme);
          }
          runner.renderTransition(
            from.img,
            to.img,
            noiseFields[stepIdx]!,
            progress,
            from.step.theme === 'dark' && !from.step.dimForDark,
            activeTheme === 'dark',
            dtMs,
            Boolean(from.step.dimForDark),
            Boolean(to.step.dimForDark),
          );
        }
        rafId = window.requestAnimationFrame(tick);
      };

      rafId = window.requestAnimationFrame(tick);
    };

    const applySingleMatrixStep = () => {
      if (hasPlayedIntroRef.current) return;
      hasPlayedIntroRef.current = true;
      const isDarkNow = html.getAttribute('data-theme') === 'dark';
      const baseStyle = readStoredStyleKey() ?? currentStyleRef.current;
      const next = pickNextScrollFrame(
        allFrames,
        baseStyle,
        isDarkNow,
        targetWidth,
        nextEntropySeed(),
      );
      if (!next) return;
      prevStyleRef.current = baseStyle;
      currentStyleRef.current = next.styleKey;
      currentUrlRef.current = next.url;
      currentDimRef.current = Boolean(next.dimForDark);
      writeStoredStyleKey(next.styleKey);
      if (next.styleKey === finalFrame.styleKey) {
        setSettledOverride(null);
      } else {
        setSettledOverride({
          styleKey: next.styleKey,
          url: next.url,
          dimForDark: Boolean(next.dimForDark),
        });
      }
    };

    triggerShowcaseRef.current = () => {
      void playSeries('showcase');
    };

    const initialMode = resolveInitialJumpMode({
      pathname,
      scope,
      reducedMotion,
      stepCount: allFrames.length,
      hasSeenShowcase: readHasSeenShowcase(),
      viewportWidth: window.innerWidth,
    });
    if (initialMode === 'single-step') {
      applySingleMatrixStep();
    } else if (initialMode !== 'none') {
      void playSeries(initialMode);
    }

    return () => {
      effectDisposed = true;
      triggerShowcaseRef.current = null;
      stopCurrentAnimation(true);
      window.clearTimeout(showcaseReturnTimer);
      window.clearTimeout(scrollIdleTimer);
      if (enableScrollJump) {
        window.removeEventListener('scroll', onScroll);
      }
      observer.disconnect();
    };
  }, [pathname, frames, finalFrame, allFrames, stepMs, scope, darkFlashCount, enableScrollJump]);

  return (
    <>
      {toggleSlots
        .filter((slot) => slot.isConnected)
        .map((slot, idx) =>
          createPortal(
            <button
              key={idx}
              type="button"
              data-part="backdrop-showcase-trigger"
              onClick={() => triggerShowcaseRef.current?.()}
              disabled={showcaseRunning}
              aria-label="Показать смену реальностей фона"
              title="Показать смену реальностей фона"
              className="icon-button opacity-40 hover:opacity-100 focus-visible:opacity-100 transition-opacity"
            >
              <Sparkles size={16} />
            </button>,
            slot,
          ),
        )}
      {settledOverride && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={settledImgRef}
            src={settledOverride.url}
            alt=""
            decoding="sync"
            onLoad={(e) => {
              e.currentTarget.style.opacity = '';
            }}
            onError={(e) => {
              e.currentTarget.style.opacity = '0';
            }}
            data-part="page-backdrop-settled"
            data-style-key={settledOverride.styleKey}
            data-dim-dark={settledOverride.dimForDark ? 'true' : undefined}
            className="pointer-events-none absolute inset-0 h-full w-full max-w-none bg-transparent object-cover"
          />
          {settledOverride.dimForDark && (
            <div
              data-part="page-backdrop-dark-veil"
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-page-bg/70"
            />
          )}
        </>
      )}
      {canvasPhase !== 'hidden' && (
        <canvas
          ref={canvasRef}
          data-part="page-backdrop-jump"
          aria-hidden
          className="pointer-events-none absolute inset-0 h-full w-full"
          style={{ opacity: canvasPhase === 'fading' ? 0 : 1 }}
        />
      )}
    </>
  );
}
