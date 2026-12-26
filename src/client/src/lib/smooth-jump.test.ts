import { describe, expect, it, vi } from 'vitest';
import { isSmoothJumpEnabled, SMOOTH_JUMP_KEY } from 'contracts';

import { resolveSamePageHashFragment } from '@/blocks/primitives/SmoothJump';

import {
  clampJumpTarget,
  computeElementJumpTop,
  createSmoothJumper,
  easeInCubic,
  easeInOutCubic,
  easeOutCubic,
  shouldUseJumpBlur,
} from './smooth-jump';

describe('smooth-jump', () => {
  it.each([
    { toggles: undefined, expected: true, label: 'без toggles -> включено по умолчанию' },
    { toggles: {}, expected: true, label: 'без ключа ui.smoothJump -> включено по умолчанию' },
    { toggles: { [SMOOTH_JUMP_KEY]: true }, expected: true, label: 'явно true -> включено' },
    { toggles: { [SMOOTH_JUMP_KEY]: false }, expected: false, label: 'явно false -> выключено' },
  ])('[JUMP-I3] isSmoothJumpEnabled: $label', ({ toggles, expected }) => {
    expect(isSmoothJumpEnabled(toggles)).toBe(expected);
  });

  it.each([
    { distance: 0, h: 800, expected: false },
    { distance: 800, h: 800, expected: false },
    { distance: 1600, h: 800, expected: false },
    { distance: -1600, h: 800, expected: false },
    { distance: 1601, h: 800, expected: true },
    { distance: -2400, h: 800, expected: true },
    { distance: 5000, h: 0, expected: false },
  ])(
    '[JUMP-S2][JUMP-S3] shouldUseJumpBlur($distance, $h) -> $expected',
    ({ distance, h, expected }) => {
      expect(shouldUseJumpBlur(distance, h)).toBe(expected);
    },
  );

  it.each([
    {
      name: 'window: учитывает текущий scrollY и scroll-margin-top',
      input: {
        scrollerIsWindow: true,
        scrollerScrollTop: 400,
        scrollerTop: 0,
        targetTop: 900,
        margin: 84,
      },
      expected: 1216,
    },
    {
      name: 'внутренний HTMLElement: вычитает top контейнера и учитывает его scrollTop',
      input: {
        scrollerIsWindow: false,
        scrollerScrollTop: 300,
        scrollerTop: 120,
        targetTop: 520,
        margin: 16,
      },
      expected: 684,
    },
  ])('[JUMP-I1] computeElementJumpTop ($name)', ({ input, expected }) => {
    expect(computeElementJumpTop(input)).toBe(expected);
  });

  it('[JUMP-I1] ограничивает координату прыжка в пределах [0, maxScroll] и держит граничные значения кривых', () => {
    expect(clampJumpTarget(-50, 2000)).toBe(0);
    expect(clampJumpTarget(500, 2000)).toBe(500);
    expect(clampJumpTarget(9999, 2000)).toBe(2000);
    expect(clampJumpTarget(100, -10)).toBe(0);

    expect(easeInCubic(0)).toBe(0);
    expect(easeInCubic(1)).toBe(1);
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBe(0.5);
    expect(easeInOutCubic(1)).toBe(1);
  });

  it('[JUMP-S0][JUMP-S1][JUMP-I2] два независимых инстанса createSmoothJumper работают с разными контейнерами без взаимного перебивания', async () => {
    const makeScroller = () => {
      const state = { scrollTop: 0, scrollHeight: 4000, clientHeight: 500 };
      const el = {
        get scrollTop() {
          return state.scrollTop;
        },
        get scrollHeight() {
          return state.scrollHeight;
        },
        get clientHeight() {
          return state.clientHeight;
        },
        scrollTo: vi.fn(({ top }: { top: number }) => {
          state.scrollTop = top;
        }),
        getBoundingClientRect: () => ({ top: 0, left: 0, width: 320, height: 500 }),
      } as unknown as HTMLElement;
      return { el, state };
    };

    const a = makeScroller();
    const b = makeScroller();
    const jumperA = createSmoothJumper(a.el, { half: 0 });
    const jumperB = createSmoothJumper(b.el, { half: 0 });

    const [okA, okB] = await Promise.all([jumperA.jumpTo(1200), jumperB.jumpTo(2800)]);
    expect(okA).toBe(true);
    expect(okB).toBe(true);
    expect(a.state.scrollTop).toBe(1200);
    expect(b.state.scrollTop).toBe(2800);

    // [JUMP-S0] Повторный прыжок в ту же точку — мгновенный no-op без вызова scrollTo.
    (a.el.scrollTo as ReturnType<typeof vi.fn>).mockClear();
    expect(await jumperA.jumpTo(1200)).toBe(true);
    expect(a.el.scrollTo).not.toHaveBeenCalled();

    jumperA.dispose();
    jumperB.dispose();
  });

  it.each([
    { raw: '#growth', href: 'http://localhost:3000/#growth', path: '/', expected: 'growth' },
    { raw: '/#growth', href: 'http://localhost:3000/#growth', path: '/', expected: 'growth' },
    {
      raw: '/home#growth',
      href: 'http://localhost:3000/home#growth',
      path: '/',
      expected: 'growth',
    },
    { raw: '/docs#api', href: 'http://localhost:3000/docs#api', path: '/docs/', expected: 'api' },
    { raw: '/#growth', href: 'http://localhost:3000/#growth', path: '/docs', expected: null },
    {
      raw: '/docs?tab=1#api',
      href: 'http://localhost:3000/docs?tab=1#api',
      path: '/docs',
      expected: null,
    },
    {
      raw: 'https://other.test/#growth',
      href: 'https://other.test/#growth',
      path: '/',
      expected: null,
    },
    { raw: '#', href: 'http://localhost:3000/#', path: '/', expected: null },
  ])(
    '[JUMP-I3] resolveSamePageHashFragment($raw на $path) -> $expected',
    ({ raw, href, path, expected }) => {
      expect(
        resolveSamePageHashFragment(raw, href, {
          origin: 'http://localhost:3000',
          pathname: path,
          search: '',
        }),
      ).toBe(expected);
    },
  );

  it('[JUMP-T1] отменяет активный прыжок при пользовательском wheel и снимает слушатели', async () => {
    const listeners = new Map<string, Set<() => void>>();
    const state = { scrollTop: 0, scrollHeight: 4000, clientHeight: 500 };
    const el = {
      get scrollTop() {
        return state.scrollTop;
      },
      get scrollHeight() {
        return state.scrollHeight;
      },
      get clientHeight() {
        return state.clientHeight;
      },
      scrollTo: vi.fn(({ top }: { top: number }) => {
        state.scrollTop = top;
      }),
      getBoundingClientRect: () => ({ top: 0, left: 0, width: 320, height: 500 }),
      addEventListener: (type: string, fn: () => void) => {
        const set = listeners.get(type) ?? new Set();
        set.add(fn);
        listeners.set(type, set);
      },
      removeEventListener: (type: string, fn: () => void) => {
        listeners.get(type)?.delete(fn);
      },
    } as unknown as HTMLElement;

    const scheduledFrames: Array<(now: number) => void> = [];
    const cancelSpy = vi.fn();
    const prevWindow = globalThis.window;
    (globalThis as unknown as { window: unknown }).window = {
      requestAnimationFrame: (cb: (now: number) => void) => {
        scheduledFrames.push(cb);
        return 42;
      },
      cancelAnimationFrame: cancelSpy,
      matchMedia: () => ({ matches: false }),
    };

    try {
      const jumper = createSmoothJumper(el, { half: 300 });
      const pending = jumper.jumpTo(400);
      expect(listeners.get('wheel')?.size).toBe(1);

      // Пользователь крутит колесо — прыжок отменяется, rAF отменяется, слушатели сняты,
      // а промис немедленно резолвится в false без ожидания следующего кадра.
      for (const fn of listeners.get('wheel') ?? []) fn();
      expect(cancelSpy).toHaveBeenCalledWith(42);
      expect(listeners.get('wheel')?.size).toBe(0);
      expect(await pending).toBe(false);
      // Даже если бы кадр случайно долетел позже, повторных скроллов нет.
      scheduledFrames[0]?.(performance.now() + 50);
    } finally {
      (globalThis as unknown as { window: unknown }).window = prevWindow;
    }
  });

  it('[JUMP-S3][JUMP-S4] дальний прыжок (> 2H) создаёт вуаль .whg-jump-blur, проходит 2 фазы и удаляет её из DOM', async () => {
    const state = { scrollTop: 0, scrollHeight: 4000, clientHeight: 500 };
    const el = {
      get scrollTop() {
        return state.scrollTop;
      },
      get scrollHeight() {
        return state.scrollHeight;
      },
      get clientHeight() {
        return state.clientHeight;
      },
      scrollTo: vi.fn(({ top }: { top: number }) => {
        state.scrollTop = top;
      }),
      getBoundingClientRect: () => ({ top: 0, left: 0, width: 320, height: 500 }),
    } as unknown as HTMLElement;

    let veilAppended = false;
    let veilRemoved = false;
    const veilStyle: Record<string, unknown> = {
      setProperty(k: string, v: string) {
        this[k] = v;
      },
    };
    const fakeVeil = {
      className: '',
      style: veilStyle,
      setAttribute: vi.fn(),
      remove: vi.fn(() => {
        veilRemoved = true;
      }),
    };

    const frames: Array<(now: number) => void> = [];
    const prevWindow = globalThis.window;
    const prevDoc = globalThis.document;
    (globalThis as unknown as { window: unknown }).window = {
      requestAnimationFrame: (cb: (now: number) => void) => {
        frames.push(cb);
        return frames.length;
      },
      cancelAnimationFrame: vi.fn(),
      matchMedia: () => ({ matches: false }),
    };
    (globalThis as unknown as { document: unknown }).document = {
      hidden: false,
      createElement: () => fakeVeil,
      body: {
        append: () => {
          veilAppended = true;
        },
      },
    };

    try {
      const jumper = createSmoothJumper(el, { half: 200 });
      const pending = jumper.jumpTo(2500);
      expect(veilAppended).toBe(true);
      expect(fakeVeil.className).toBe('whg-jump-blur');

      // Завершаем фазу 1 (разгон) -> запускается фаза 2 (посадка).
      frames.shift()?.(performance.now() + 250);
      await Promise.resolve();
      // Завершаем фазу 2 -> цель достигнута и вуаль удалена из DOM.
      frames.shift()?.(performance.now() + 500);
      expect(await pending).toBe(true);
      expect(state.scrollTop).toBe(2500);
      expect(veilRemoved).toBe(true);
    } finally {
      (globalThis as unknown as { window: unknown }).window = prevWindow;
      (globalThis as unknown as { document: unknown }).document = prevDoc;
    }
  });
});
