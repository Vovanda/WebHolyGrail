import type { MediaDoc } from 'contracts';
import { describe, expect, it } from 'vitest';

import {
  SHOWCASE_SEEN_TTL_MS,
  WHG_STYLE_ORDER,
  WHG_TRANSITION_GRAPH,
  buildBurnNoiseField,
  buildJumpPlan,
  buildStepDurations,
  buildTransitionCurve,
  computeCoverRect,
  computeDoublyStochasticWeights,
  groupBackdropMedia,
  isShowcaseSeen,
  parseBackdropFilename,
  pickNextScrollFrame,
  pickRenditionUrl,
  resolveInitialJumpMode,
  resolveStyleForTheme,
  resolveStyleUrlForTheme,
  shouldRunJump,
  type SerializedBackdropFrame,
} from './backdrop-jump';

function makeFrame(name: string, hasDark = true): SerializedBackdropFrame {
  return {
    styleKey: name,
    light: [
      { url: `https://site.ru/media/${name}-light-1200.webp`, width: 1200 },
      { url: `https://site.ru/media/${name}-light-1920.webp`, width: 1920 },
    ],
    dark: hasDark
      ? [
          { url: `https://site.ru/media/${name}-dark-1200.webp`, width: 1200 },
          { url: `https://site.ru/media/${name}-dark-1920.webp`, width: 1920 },
        ]
      : [],
    fallbackLight: `https://site.ru/media/${name}-light.webp`,
    fallbackDark: hasDark ? `https://site.ru/media/${name}-dark.webp` : null,
  };
}

function makeMediaDoc(id: number, filename: string): MediaDoc {
  return {
    id,
    url: `https://site.ru/media/backgrounds/${filename}`,
    width: 2560,
    height: 1440,
  };
}

describe('parseBackdropFilename', () => {
  it.each([
    ['tiltshift.png', { styleKey: 'tiltshift', theme: 'light' }],
    ['sketch.webp', { styleKey: 'sketch', theme: 'light' }],
    ['whg-jump-concrete-dark.webp', { styleKey: 'concrete', theme: 'dark' }],
    ['whg-bg-letters3-dark.webp', { styleKey: 'glass', theme: 'dark' }],
    ['films-light.webp', { styleKey: 'films', theme: 'light' }],
    ['random-photo.jpg', null],
  ])('%s -> %o', (filename, expected) => {
    expect(parseBackdropFilename(filename)).toEqual(expected);
  });
});

describe('groupBackdropMedia', () => {
  it('упорядочивает стили по эволюции WHG и исключает финальный стиль основного фона', () => {
    const docs = [
      makeMediaDoc(1, 'films-dark.webp'),
      makeMediaDoc(2, 'films-light.webp'),
      makeMediaDoc(3, 'tiltshift.png'),
      makeMediaDoc(4, 'glass-light.png'),
      makeMediaDoc(5, 'glass-dark.png'),
      makeMediaDoc(6, 'concrete-light.png'),
      makeMediaDoc(7, 'concrete-dark.png'),
      makeMediaDoc(8, 'unrelated.png'),
    ];
    const result = groupBackdropMedia(docs, {
      image: makeMediaDoc(4, 'glass-light.png'),
      imageDark: makeMediaDoc(5, 'glass-dark.png'),
    });

    expect(result.map((f) => f.styleKey)).toEqual(['tiltshift', 'concrete', 'films']);
    expect(result[0]?.fallbackDark).toBeNull();
    expect(result[1]?.fallbackDark).toContain('concrete-dark.png');
  });
});

describe('shouldRunJump', () => {
  it.each([
    { pathname: '/', scope: 'home' as const, reducedMotion: false, stepCount: 4, expected: true },
    {
      pathname: '/blog',
      scope: 'home' as const,
      reducedMotion: false,
      stepCount: 4,
      expected: false,
    },
    {
      pathname: '/blog',
      scope: 'all' as const,
      reducedMotion: false,
      stepCount: 4,
      expected: true,
    },
    { pathname: '/', scope: 'home' as const, reducedMotion: true, stepCount: 4, expected: false },
    { pathname: '/', scope: 'all' as const, reducedMotion: false, stepCount: 1, expected: false },
  ])(
    'pathname=$pathname scope=$scope reduced=$reducedMotion -> $expected',
    ({ expected, ...input }) => {
      expect(shouldRunJump(input)).toBe(expected);
    },
  );
});

describe('isShowcaseSeen', () => {
  const now = 1_800_000_000_000;
  it.each([
    { stored: null, expected: false, label: 'пусто' },
    { stored: '1', expected: false, label: 'устаревший булевый маркер' },
    { stored: 'not-a-ts', expected: false, label: 'битое значение' },
    { stored: String(now - 60_000), expected: true, label: 'минуту назад' },
    {
      stored: String(now - (SHOWCASE_SEEN_TTL_MS - 1000)),
      expected: true,
      label: 'почти 30 дней назад',
    },
    {
      stored: String(now - SHOWCASE_SEEN_TTL_MS),
      expected: false,
      label: 'ровно 30 дней назад (истёк)',
    },
    {
      stored: String(now - SHOWCASE_SEEN_TTL_MS - 86_400_000),
      expected: false,
      label: '31 день назад',
    },
  ])('$label -> $expected', ({ stored, expected }) => {
    expect(isShowcaseSeen(stored, now)).toBe(expected);
  });
});

describe('resolveInitialJumpMode', () => {
  it.each([
    {
      pathname: '/',
      scope: 'home' as const,
      reducedMotion: false,
      stepCount: 5,
      hasSeenShowcase: false,
      expected: 'first-showcase',
    },
    {
      pathname: '/',
      scope: 'home' as const,
      reducedMotion: false,
      stepCount: 5,
      hasSeenShowcase: true,
      viewportWidth: 1440,
      expected: 'intro',
    },
    {
      pathname: '/',
      scope: 'home' as const,
      reducedMotion: false,
      stepCount: 5,
      hasSeenShowcase: true,
      viewportWidth: 1360,
      expected: 'single-step',
    },
    {
      pathname: '/',
      scope: 'home' as const,
      reducedMotion: false,
      stepCount: 5,
      hasSeenShowcase: true,
      viewportWidth: 390,
      expected: 'single-step',
    },
    {
      pathname: '/',
      scope: 'home' as const,
      reducedMotion: false,
      stepCount: 5,
      hasSeenShowcase: false,
      viewportWidth: 390,
      expected: 'first-showcase',
    },
    {
      pathname: '/blog',
      scope: 'home' as const,
      reducedMotion: false,
      stepCount: 5,
      hasSeenShowcase: false,
      expected: 'none',
    },
    {
      pathname: '/',
      scope: 'home' as const,
      reducedMotion: true,
      stepCount: 5,
      hasSeenShowcase: false,
      expected: 'none',
    },
    {
      pathname: '/',
      scope: 'home' as const,
      reducedMotion: false,
      stepCount: 1,
      hasSeenShowcase: false,
      expected: 'none',
    },
  ])(
    'pathname=$pathname seen=$hasSeenShowcase reduced=$reducedMotion -> $expected',
    ({ expected, ...input }) => {
      expect(resolveInitialJumpMode(input)).toBe(expected);
    },
  );
});

describe('buildJumpPlan', () => {
  const series = [
    makeFrame('tiltshift', false),
    makeFrame('sketch', false),
    makeFrame('points', true),
    makeFrame('edges', true),
    makeFrame('concrete', true),
    makeFrame('films', true),
  ];
  const finalGlass = makeFrame('glass', true);

  it('в тёмной теме берёт тёмные пары, а стили без тёмной пары накрывает тёмной вуалью (dimForDark)', () => {
    const plan = buildJumpPlan({
      frames: series,
      finalFrame: finalGlass,
      initialDark: true,
      darkFlashCount: 3,
      targetWidth: 1440,
      seed: 42,
    });

    expect(plan.length).toBeGreaterThanOrEqual(7);
    expect(plan.every((s) => s.theme === 'dark')).toBe(true);
    const tilt = plan.find((s) => s.styleKey === 'tiltshift');
    const edges = plan.find((s) => s.styleKey === 'edges');
    expect(tilt?.dimForDark).toBe(true);
    expect(edges?.dimForDark).toBe(false);
    expect(edges?.url).toContain('-dark-');
  });

  it('выпадает в разные финальные стили по графу близости, расширяет быструю фазу и уважает avoidEndStyleKey', () => {
    const fullSeries = [
      makeFrame('tiltshift', false),
      makeFrame('sketch', true),
      makeFrame('cubes', true),
      makeFrame('points', true),
      makeFrame('edges', true),
      makeFrame('concrete', true),
      makeFrame('films', true),
    ];
    const endings = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const plan = buildJumpPlan({
        frames: fullSeries,
        finalFrame: finalGlass,
        initialDark: false,
        darkFlashCount: 2,
        targetWidth: 1440,
        seed: seed * 1013,
        avoidEndStyleKey: 'glass',
      });
      // 8 уникальных стилей + 5 шагов для плотного гиперпрыжка = 13 кадров (все 8 стилей присутствуют).
      expect(plan).toHaveLength(13);
      expect(new Set(plan.map((s) => s.styleKey)).size).toBe(8);
      expect(plan.at(-1)?.styleKey).not.toBe('glass');
      expect(plan.at(-1)?.theme).toBe('light');
      // Каждый переход в серии идёт строго к семантически близкому соседу из матрицы.
      for (let i = 0; i < plan.length - 1; i++) {
        expect(WHG_TRANSITION_GRAPH[plan[i]!.styleKey]).toContain(plan[i + 1]!.styleKey);
      }
      endings.add(plan.at(-1)!.styleKey);
    }
    // За 40 запусков выпадает практически весь набор стилей.
    expect(endings.size).toBeGreaterThanOrEqual(5);
  });

  it('в светлой теме вставляет тёмные вспышки только на медленных burn-шагах, не в быстрой cut-фазе', () => {
    const plan = buildJumpPlan({
      frames: series,
      finalFrame: finalGlass,
      initialDark: false,
      darkFlashCount: 2,
      targetWidth: 1440,
      seed: 1337,
    });

    expect(plan.length).toBeGreaterThanOrEqual(7);
    expect(plan[0]?.theme).toBe('light');
    expect(plan.at(-1)?.theme).toBe('light');
    const curve = buildTransitionCurve(plan.length - 1, 1);
    // В быстрой cut-фазе ни один шаг не переключает светлый сайт в тёмную тему.
    curve.forEach((seg, idx) => {
      if (seg.kind === 'cut') {
        expect(plan[idx + 1]?.theme).toBe('light');
      }
    });
    expect(plan.filter((s) => s.theme === 'dark').length).toBeGreaterThanOrEqual(1);
  });
});

describe('buildBurnNoiseField', () => {
  it('строит детерминированное поле [0..1] с синхронной по бокам волной снизу вверх', () => {
    const a = buildBurnNoiseField(60, 34, 2828);
    const b = buildBurnNoiseField(60, 34, 2828);
    expect(a).toEqual(b);
    expect(a.length).toBe(60 * 34);

    let min = 1;
    let max = 0;
    for (let i = 0; i < a.length; i++) {
      if (a[i]! < min) min = a[i]!;
      if (a[i]! > max) max = a[i]!;
    }
    expect(min).toBeCloseTo(0, 5);
    expect(max).toBeCloseTo(1, 5);

    let bottomAvg = 0;
    let topAvg = 0;
    for (let x = 0; x < 60; x++) {
      topAvg += a[x]!;
      bottomAvg += a[33 * 60 + x]!;
    }
    expect(bottomAvg / 60).toBeLessThan(topAvg / 60);

    let leftAvg = 0;
    let rightAvg = 0;
    for (let y = 0; y < 34; y++) {
      leftAvg += a[y * 60]!;
      rightAvg += a[y * 60 + 59]!;
    }
    expect(Math.abs(leftAvg / 34 - rightAvg / 34)).toBeLessThan(0.2);

    const down = buildBurnNoiseField(60, 34, 2828, 'down');
    let downTop = 0;
    let downBottom = 0;
    for (let x = 0; x < 60; x++) {
      downTop += down[x]!;
      downBottom += down[33 * 60 + x]!;
    }
    expect(downTop / 60).toBeLessThan(downBottom / 60);
  });
});

describe('buildTransitionCurve & buildStepDurations', () => {
  it('строит трёхактную кривую: разгон (burn) -> быстрый гиперпрыжок (cut) -> торможение (burn)', () => {
    const curve = buildTransitionCurve(7, 1);
    expect(curve).toHaveLength(7);
    expect(curve.map((s) => s.kind)).toEqual(['burn', 'burn', 'cut', 'cut', 'cut', 'burn', 'burn']);
    // Разгон ускоряется к середине.
    expect(curve[0]!.durationMs).toBeGreaterThan(curve[1]!.durationMs);
    expect(curve[1]!.durationMs).toBeGreaterThan(curve[2]!.durationMs);
    // Середина — быстрые резкие кадры (< 220ms).
    expect(curve[3]!.durationMs).toBeLessThan(200);
    // Финал замедляется обратно.
    expect(curve[5]!.durationMs).toBeGreaterThan(curve[4]!.durationMs);
    expect(curve[6]!.durationMs).toBeGreaterThan(curve[5]!.durationMs);
    expect(buildStepDurations(7, 1)).toEqual(curve.map((s) => s.durationMs));
  });
});

describe('pickRenditionUrl & computeCoverRect', () => {
  it('выбирает ближайшую ступень >= targetWidth и корректный cover-кроп', () => {
    expect(
      pickRenditionUrl(
        [
          { url: '/400.webp', width: 400 },
          { url: '/1920.webp', width: 1920 },
        ],
        '/raw.webp',
        1200,
      ),
    ).toBe('/1920.webp');

    const r = computeCoverRect(2562, 1429, 390, 844);
    expect(r.sh).toBe(1429);
    expect(r.sw / r.sh).toBeCloseTo(390 / 844, 3);
  });
});

describe('pickNextScrollFrame & resolveStyleUrlForTheme', () => {
  const all = [
    makeFrame('tiltshift', false),
    makeFrame('sketch', false),
    makeFrame('points', true),
    makeFrame('edges', true),
    makeFrame('glass', true),
  ];

  it('никогда не повторяет текущий стиль, а для одиночных светлых в тёмной теме включает тёмную вуаль', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const next = pickNextScrollFrame(all, 'glass', true, 1440, seed);
      expect(next).not.toBeNull();
      expect(next!.styleKey).not.toBe('glass');
      expect(next!.theme).toBe('dark');
      if (next!.styleKey === 'tiltshift' || next!.styleKey === 'sketch') {
        expect(next!.dimForDark).toBe(true);
      } else {
        expect(next!.dimForDark).toBe(false);
        expect(next!.url).toContain('-dark-');
      }
    }
  });

  it('строит симметричную дважды стохастическую матрицу близости с равномерным стационарным распределением (1/8 и 1/7)', () => {
    // Граф строго симметричен, без петель, каждая вершина достижима.
    for (const style of WHG_STYLE_ORDER) {
      const neighbors = WHG_TRANSITION_GRAPH[style]!;
      expect(neighbors.length).toBeGreaterThanOrEqual(2);
      for (const n of neighbors) {
        expect(WHG_TRANSITION_GRAPH[n]).toContain(style);
      }
    }

    // Проверяем дважды стохастичность (сумма строк и столбцов = 1) для светлой (8) и тёмной (7) матриц.
    for (const subset of [WHG_STYLE_ORDER, WHG_STYLE_ORDER.filter((k) => k !== 'tiltshift')]) {
      const matrix = computeDoublyStochasticWeights(subset);
      const colSums = new Map<string, number>();
      for (const a of subset) {
        const row = matrix.get(a)!;
        const rowSum = row.reduce((s, e) => s + e.weight, 0);
        expect(rowSum).toBeCloseTo(1, 4);
        for (const e of row) {
          colSums.set(e.key, (colSums.get(e.key) ?? 0) + e.weight);
        }
      }
      for (const a of subset) {
        expect(colSums.get(a)).toBeCloseTo(1, 4);
      }
    }

    // Симуляция Монте-Карло на 4000 шагов (без backtrack-сдвига): каждый шаг в соседа, распределение ~1/8.
    const full = WHG_STYLE_ORDER.map((k) => makeFrame(k, k !== 'tiltshift'));
    const counts = new Map<string, number>();
    let curr = 'glass';
    for (let step = 1; step <= 4000; step++) {
      const next = pickNextScrollFrame(full, curr, false, 1440, step * 9973);
      expect(next).not.toBeNull();
      expect(WHG_TRANSITION_GRAPH[curr]).toContain(next!.styleKey);
      curr = next!.styleKey;
      counts.set(curr, (counts.get(curr) ?? 0) + 1);
    }

    expect(counts.size).toBe(8);
    for (const style of WHG_STYLE_ORDER) {
      const c = counts.get(style) ?? 0;
      expect(c).toBeGreaterThan(360);
      expect(c).toBeLessThan(640);
    }
  });

  it('возвращает парный URL при переключении темы и dimForDark для стилей без тёмной пары', () => {
    expect(resolveStyleUrlForTheme(all, 'edges', true, 1440)).toContain('edges-dark-1920');
    expect(resolveStyleUrlForTheme(all, 'edges', false, 1440)).toContain('edges-light-1920');
    expect(resolveStyleUrlForTheme(all, 'tiltshift', true, 1440)).toBeNull();
    expect(resolveStyleForTheme(all, 'tiltshift', true, 1440)).toMatchObject({
      dimForDark: true,
    });
  });
});
