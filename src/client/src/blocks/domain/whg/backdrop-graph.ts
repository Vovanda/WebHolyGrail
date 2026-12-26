import { pickRenditionUrl, type SerializedBackdropFrame } from './backdrop-media';
import { createSeededRng } from './backdrop-noise';

/** Один конкретный шаг серии прыжков. */
export interface JumpStep {
  readonly styleKey: string;
  readonly url: string;
  readonly theme: 'light' | 'dark';
  /** Нет собственной тёмной пары — кадр в тёмной теме накрывается дополнительной тёмной вуалью. */
  readonly dimForDark?: boolean;
}

export interface JumpPlanInput {
  readonly frames: readonly SerializedBackdropFrame[];
  readonly finalFrame: SerializedBackdropFrame;
  /** Если гость уже зашёл с тёмной темой — показываем тёмные кадры (одиночные — под тёмной вуалью). */
  readonly initialDark: boolean;
  /** Число случайных промежуточных шагов, переключающих светлый сайт в тёмную тему. */
  readonly darkFlashCount: number;
  /** Целевая ширина экрана в физических пикселях (`innerWidth * dpr`). */
  readonly targetWidth: number;
  /** Зерно ГПСЧ для детерминированного выбора порядка и тёмных вспышек. */
  readonly seed: number;
  /** Перемешивать ли маршрут по семантическому графу (по умолчанию true). */
  readonly shuffle?: boolean;
  /** Стиль, который нежелательно ставить финальным (например, текущий при перезапуске кнопкой). */
  readonly avoidEndStyleKey?: string | null;
}

export interface JumpEligibilityInput {
  readonly pathname: string;
  readonly scope: 'home' | 'all';
  readonly reducedMotion: boolean;
  readonly stepCount: number;
}

export type InitialJumpMode = 'none' | 'intro' | 'single-step' | 'first-showcase';

/**
 * Порог ширины экрана, ниже или равно которому центральный лист перекрывает
 * боковые поля фона (на повторном входе вместо серии берём 1 шаг по матрице).
 */
export const BACKDROP_COMPACT_MAX_WIDTH = 1360;

export interface InitialJumpModeInput extends JumpEligibilityInput {
  /** Видел ли уже этот браузер первый полноэкранный кинорежим (`localStorage`). */
  readonly hasSeenShowcase: boolean;
  /** Текущая ширина окна браузера в CSS px (опциональна; по умолчанию считается широким ПК). */
  readonly viewportWidth?: number | undefined;
}

/** Один сегмент темпа серии: плавное сгорание (`burn`) или резкий кадр гиперпрыжка (`cut`). */
export interface TransitionSegment {
  readonly durationMs: number;
  readonly kind: 'burn' | 'cut';
}

/**
 * Симметричный граф визуального и семантического родства 8 стилей WHG
 * по оси детализации: от абстрактных узлов/линий через каркасы и схемы
 * к архитектуре, реальным домам и 3D-буквам (бетон -> стекло).
 */
export const WHG_TRANSITION_GRAPH: Readonly<Record<string, readonly string[]>> = {
  points: ['edges', 'cubes'],
  edges: ['points', 'cubes', 'sketch'],
  cubes: ['points', 'edges', 'films', 'glass'],
  films: ['cubes', 'sketch', 'glass'],
  sketch: ['edges', 'films', 'tiltshift', 'concrete'],
  tiltshift: ['sketch', 'concrete'],
  concrete: ['tiltshift', 'sketch', 'glass'],
  glass: ['concrete', 'films', 'cubes'],
};

/**
 * Строит дважды стохастическую матрицу переходов (сумма по каждой строке
 * и каждому столбцу = 1) поверх симметричного графа близости методом Синкхорна–Кноппа.
 */
export function computeDoublyStochasticWeights(
  keys: readonly string[],
  graph: Readonly<Record<string, readonly string[]>> = WHG_TRANSITION_GRAPH,
): ReadonlyMap<string, ReadonlyArray<{ readonly key: string; readonly weight: number }>> {
  const n = keys.length;
  const idxOf = new Map(keys.map((k, i) => [k, i]));
  const m = Array.from({ length: n }, () => new Float64Array(n));

  for (let i = 0; i < n; i++) {
    const neighbors = graph[keys[i]!] ?? [];
    for (const nb of neighbors) {
      const j = idxOf.get(nb);
      if (j !== undefined && j !== i) m[i]![j] = 1;
    }
  }

  for (let iter = 0; iter < 120; iter++) {
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = 0; j < n; j++) s += m[i]![j]!;
      if (s > 0) for (let j = 0; j < n; j++) m[i]![j]! /= s;
    }
    for (let j = 0; j < n; j++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += m[i]![j]!;
      if (s > 0) for (let i = 0; i < n; i++) m[i]![j]! /= s;
    }
  }

  const out = new Map<string, Array<{ readonly key: string; readonly weight: number }>>();
  for (let i = 0; i < n; i++) {
    const row: Array<{ readonly key: string; readonly weight: number }> = [];
    for (let j = 0; j < n; j++) {
      const w = m[i]![j]!;
      if (w > 1e-6) row.push({ key: keys[j]!, weight: w });
    }
    out.set(keys[i]!, row);
  }
  return out;
}

export function shouldRunJump({
  pathname,
  scope,
  reducedMotion,
  stepCount,
}: JumpEligibilityInput): boolean {
  if (reducedMotion || stepCount < 2) return false;
  if (scope === 'all') return true;
  return pathname === '/' || pathname === '';
}

/** Срок хранения отметки о просмотре первого полноэкранного показа (30 дней). */
export const SHOWCASE_SEEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Проверяет, действует ли сохранённая в `localStorage` отметка о первом просмотре.
 * Возвращает `false`, если запись отсутствует, повреждена или старше `ttlMs` (30 дней).
 */
export function isShowcaseSeen(
  storedValue: string | null | undefined,
  nowMs: number,
  ttlMs: number = SHOWCASE_SEEN_TTL_MS,
): boolean {
  if (!storedValue) return false;
  const ts = Number(storedValue);
  if (!Number.isFinite(ts) || ts <= 1_000_000_000_000) return false;
  const age = nowMs - ts;
  return age >= 0 && age < ttlMs;
}

export function resolveInitialJumpMode(input: InitialJumpModeInput): InitialJumpMode {
  if (!shouldRunJump(input)) return 'none';
  if (!input.hasSeenShowcase) return 'first-showcase';
  if (input.viewportWidth !== undefined && input.viewportWidth <= BACKDROP_COMPACT_MAX_WIDTH) {
    return 'single-step';
  }
  return 'intro';
}

/**
 * Строит трёхактную кривую прыжка «Автостопом по галактике» / «Всё везде и сразу»:
 * разгон (`burn` 580 -> 340ms) -> быстрый гиперпрыжок (`cut` 105-180ms без сгорания и тёмных вспышек)
 * -> торможение и посадка (`burn` 520 -> 960ms).
 */
export function buildTransitionCurve(transitionCount: number, scale = 1): TransitionSegment[] {
  const n = Math.max(0, Math.floor(transitionCount));
  if (n === 0) return [];
  const s = Number.isFinite(scale) && scale > 0 ? scale : 1;

  if (n === 1) return [{ durationMs: Math.round(920 * s), kind: 'burn' }];
  if (n === 2) {
    return [
      { durationMs: Math.round(540 * s), kind: 'burn' },
      { durationMs: Math.round(940 * s), kind: 'burn' },
    ];
  }
  if (n === 3) {
    return [
      { durationMs: Math.round(520 * s), kind: 'burn' },
      { durationMs: Math.round(180 * s), kind: 'cut' },
      { durationMs: Math.round(940 * s), kind: 'burn' },
    ];
  }
  if (n === 4) {
    return [
      { durationMs: Math.round(560 * s), kind: 'burn' },
      { durationMs: Math.round(170 * s), kind: 'cut' },
      { durationMs: Math.round(480 * s), kind: 'burn' },
      { durationMs: Math.round(960 * s), kind: 'burn' },
    ];
  }

  const out: TransitionSegment[] = [
    { durationMs: Math.round(580 * s), kind: 'burn' },
    { durationMs: Math.round(340 * s), kind: 'burn' },
  ];
  const cutCount = n - 4;
  for (let i = 0; i < cutCount; i++) {
    const rel = cutCount === 1 ? 0 : Math.abs((i / (cutCount - 1)) * 2 - 1);
    const ms = 105 + rel * rel * 75;
    out.push({ durationMs: Math.round(ms * s), kind: 'cut' });
  }
  out.push(
    { durationMs: Math.round(520 * s), kind: 'burn' },
    { durationMs: Math.round(960 * s), kind: 'burn' },
  );
  return out;
}

export function buildStepDurations(transitionCount: number, scale = 1): number[] {
  return buildTransitionCurve(transitionCount, scale).map((seg) => seg.durationMs);
}

function pickDarkFlashIndices(
  eligible: readonly number[],
  desiredCount: number,
  seed: number,
): ReadonlySet<number> {
  const count = Math.max(0, Math.min(Math.floor(desiredCount), eligible.length));
  if (count === 0) return new Set();

  const rng = createSeededRng(seed);
  const preferred = eligible.filter((i) => i > 0);
  const pool = [...(preferred.length >= count ? preferred : eligible)];

  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i]!;
    pool[i] = pool[j]!;
    pool[j] = tmp;
  }

  const picked = new Set<number>();
  for (const idx of pool) {
    if (picked.size >= count) break;
    if (!picked.has(idx - 1) && !picked.has(idx + 1)) picked.add(idx);
  }
  for (const idx of pool) {
    if (picked.size >= count) break;
    picked.add(idx);
  }
  return picked;
}

function shuffleFrames<T>(items: readonly T[], seed: number): T[] {
  const copy = [...items];
  const rng = createSeededRng((seed ^ 0x85ebca6b) >>> 0);
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

function findFullSemanticPath(
  eligibleKeys: readonly string[],
  endKey: string,
  seed: number,
): string[] | null {
  if (eligibleKeys.length < 2 || !WHG_TRANSITION_GRAPH[endKey]) return null;
  const set = new Set(eligibleKeys);
  if (!set.has(endKey)) return null;
  const total = set.size;

  const paths: string[][] = [];
  const maxPaths = 64;

  const dfs = (curr: string, visited: Set<string>, path: string[]) => {
    if (paths.length >= maxPaths) return;
    if (path.length === total) {
      if (curr === endKey) paths.push([...path]);
      return;
    }
    const neighbors = WHG_TRANSITION_GRAPH[curr] ?? [];
    for (const next of neighbors) {
      if (!set.has(next) || visited.has(next)) continue;
      if (next === endKey && path.length + 1 < total) continue;
      visited.add(next);
      path.push(next);
      dfs(next, visited, path);
      path.pop();
      visited.delete(next);
    }
  };

  for (const start of eligibleKeys) {
    if (start === endKey) continue;
    dfs(start, new Set([start]), [start]);
  }

  if (paths.length === 0) return null;
  const rng = createSeededRng((seed ^ 0x85ebca6b) >>> 0);
  return paths[Math.floor(rng() * paths.length)]!;
}

function extendPrefixAlongGraph(
  tailKeys: readonly string[],
  eligibleSet: ReadonlySet<string>,
  extraSteps: number,
  seed: number,
): string[] {
  if (extraSteps <= 0 || tailKeys.length === 0) return [...tailKeys];
  const rng = createSeededRng((seed ^ 0x27d4eb2d) >>> 0);
  const revPrefix: string[] = [];
  let curr = tailKeys[0]!;
  let prev: string | null = tailKeys[1] ?? null;

  for (let i = 0; i < extraSteps; i++) {
    const rawNeighbors = (WHG_TRANSITION_GRAPH[curr] ?? []).filter((k) => eligibleSet.has(k));
    const candidates =
      rawNeighbors.length > 0 ? rawNeighbors : Array.from(eligibleSet).filter((k) => k !== curr);
    const noBack = prev ? candidates.filter((k) => k !== prev) : candidates;
    const pool = noBack.length > 0 ? noBack : candidates;
    if (pool.length === 0) break;
    const picked = pool[Math.floor(rng() * pool.length)]!;
    revPrefix.push(picked);
    prev = curr;
    curr = picked;
  }

  return [...revPrefix.reverse(), ...tailKeys];
}

/**
 * Строит план шагов прыжка между реальностями с учётом исходной темы гостя.
 */
export function buildJumpPlan({
  frames,
  finalFrame,
  initialDark,
  darkFlashCount,
  targetWidth,
  seed,
  shuffle = true,
  avoidEndStyleKey = null,
}: JumpPlanInput): JumpStep[] {
  const combined: SerializedBackdropFrame[] = [];
  const seenKeys = new Set<string>();
  for (const f of [...frames, finalFrame]) {
    if (seenKeys.has(f.styleKey)) continue;
    seenKeys.add(f.styleKey);
    combined.push(f);
  }

  const eligible = combined.filter((f) =>
    initialDark
      ? Boolean(
          pickRenditionUrl(f.dark, f.fallbackDark, targetWidth) ??
          pickRenditionUrl(f.light, f.fallbackLight, targetWidth),
        )
      : Boolean(pickRenditionUrl(f.light, f.fallbackLight, targetWidth)),
  );
  if (eligible.length === 0) return [];

  let ordered: readonly SerializedBackdropFrame[] = eligible;
  if (shuffle && eligible.length >= 2) {
    const endPool =
      avoidEndStyleKey && eligible.some((f) => f.styleKey !== avoidEndStyleKey)
        ? eligible.filter((f) => f.styleKey !== avoidEndStyleKey)
        : eligible;
    const endRng = createSeededRng((seed ^ 0xc2b2ae35) >>> 0);
    const chosenEnd = endPool[Math.floor(endRng() * endPool.length)]!;
    const eligibleKeys = eligible.map((f) => f.styleKey);
    const eligibleSet = new Set(eligibleKeys);
    const semanticOrder = findFullSemanticPath(eligibleKeys, chosenEnd.styleKey, seed);
    if (semanticOrder) {
      const extraSteps = eligible.length >= 7 ? 5 : 0;
      const expandedKeys = extendPrefixAlongGraph(semanticOrder, eligibleSet, extraSteps, seed);
      const byKey = new Map(eligible.map((f) => [f.styleKey, f]));
      ordered = expandedKeys
        .map((k) => byKey.get(k))
        .filter((f): f is SerializedBackdropFrame => f !== undefined);
    } else {
      const rest = shuffleFrames(
        eligible.filter((f) => f.styleKey !== chosenEnd.styleKey),
        seed,
      );
      ordered = [...rest, chosenEnd];
    }
  }

  const rawSteps: JumpStep[] = [];

  if (initialDark) {
    for (const frame of ordered) {
      const darkUrl = pickRenditionUrl(frame.dark, frame.fallbackDark, targetWidth);
      if (darkUrl) {
        rawSteps.push({ styleKey: frame.styleKey, url: darkUrl, theme: 'dark', dimForDark: false });
      } else {
        const lightUrl = pickRenditionUrl(frame.light, frame.fallbackLight, targetWidth);
        if (lightUrl) {
          rawSteps.push({
            styleKey: frame.styleKey,
            url: lightUrl,
            theme: 'dark',
            dimForDark: true,
          });
        }
      }
    }
  } else {
    const resolved = ordered.map((frame) => ({
      styleKey: frame.styleKey,
      lightUrl: pickRenditionUrl(frame.light, frame.fallbackLight, targetWidth),
      darkUrl: pickRenditionUrl(frame.dark, frame.fallbackDark, targetWidth),
    }));

    const lastIdx = resolved.length - 1;
    const transitions = Math.max(0, resolved.length - 1);
    const curve = buildTransitionCurve(transitions, 1);
    const fastCutTargets = new Set<number>();
    curve.forEach((seg, idx) => {
      if (seg.kind === 'cut') fastCutTargets.add(idx + 1);
    });
    const darkEligible: number[] = [];
    resolved.forEach((item, idx) => {
      if (idx > 0 && idx < lastIdx && !fastCutTargets.has(idx) && item.darkUrl) {
        darkEligible.push(idx);
      }
    });

    const flashSet = pickDarkFlashIndices(darkEligible, darkFlashCount, seed);

    resolved.forEach((item, idx) => {
      if (flashSet.has(idx) && item.darkUrl) {
        rawSteps.push({ styleKey: item.styleKey, url: item.darkUrl, theme: 'dark' });
      } else if (item.lightUrl) {
        rawSteps.push({ styleKey: item.styleKey, url: item.lightUrl, theme: 'light' });
      }
    });
  }

  const deduped: JumpStep[] = [];
  for (const step of rawSteps) {
    const prev = deduped.at(-1);
    if (!prev || prev.url !== step.url || prev.theme !== step.theme) {
      deduped.push(step);
    }
  }
  return deduped;
}

/**
 * Выбирает следующий стиль при скролле по дважды стохастической матрице близости.
 */
export function pickNextScrollFrame(
  allFrames: readonly SerializedBackdropFrame[],
  currentStyleKey: string,
  isDark: boolean,
  targetWidth: number,
  seed: number,
  prevStyleKey?: string | null,
): JumpStep | null {
  const byKey = new Map<string, JumpStep>();
  for (const frame of allFrames) {
    if (isDark) {
      const darkUrl = pickRenditionUrl(frame.dark, frame.fallbackDark, targetWidth);
      if (darkUrl) {
        byKey.set(frame.styleKey, {
          styleKey: frame.styleKey,
          url: darkUrl,
          theme: 'dark',
          dimForDark: false,
        });
      } else {
        const lightUrl = pickRenditionUrl(frame.light, frame.fallbackLight, targetWidth);
        if (lightUrl) {
          byKey.set(frame.styleKey, {
            styleKey: frame.styleKey,
            url: lightUrl,
            theme: 'dark',
            dimForDark: true,
          });
        }
      }
    } else {
      const lightUrl = pickRenditionUrl(frame.light, frame.fallbackLight, targetWidth);
      if (lightUrl) {
        byKey.set(frame.styleKey, {
          styleKey: frame.styleKey,
          url: lightUrl,
          theme: 'light',
          dimForDark: false,
        });
      }
    }
  }
  const availableKeys = Array.from(byKey.keys());
  if (availableKeys.length < 2) return null;

  const matrix = computeDoublyStochasticWeights(availableKeys);
  const weightedNeighbors = (matrix.get(currentStyleKey) ?? [])
    .map((entry) => {
      const step = byKey.get(entry.key);
      return step ? { step, weight: entry.weight } : null;
    })
    .filter((x): x is { readonly step: JumpStep; readonly weight: number } => x !== null);

  let pool =
    weightedNeighbors.length > 0
      ? weightedNeighbors
      : availableKeys
          .filter((k) => k !== currentStyleKey)
          .map((k) => ({ step: byKey.get(k)!, weight: 1 }));

  if (prevStyleKey) {
    const nonBack = pool.filter((x) => x.step.styleKey !== prevStyleKey);
    if (nonBack.length > 0) pool = nonBack;
  }

  const totalWeight = pool.reduce((sum, item) => sum + item.weight, 0);
  const rng = createSeededRng(seed);
  let r = rng() * totalWeight;
  for (const item of pool) {
    r -= item.weight;
    if (r <= 0) return item.step;
  }
  return pool.at(-1)?.step ?? null;
}
