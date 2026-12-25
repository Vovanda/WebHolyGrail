/**
 * Чистая геометрия органической вертикальной линии Безье для Property Inspector.
 *
 * @remarks
 * Вынесена отдельно от React/DOM (R11): соседние строки с близкой длиной ключа
 * объединяются в максимальные группы с одной ровной вертикалью `x` вплотную к
 * тексту, а переходы между группами разной ширины соединяются кубической
 * S-кривой Безье. Если между строками вставлен разрыв больше `MAX_GAP_PX`
 * (например пара карточек `Primary CTA / Secondary CTA`), сегмент прерывается.
 */

export interface SpineRowInput {
  readonly top: number;
  readonly bottom: number;
  readonly naturalWidth: number;
}

export interface SpineGroup {
  readonly startIndex: number;
  readonly endIndex: number;
  readonly top: number;
  readonly bottom: number;
  readonly x: number;
}

export interface SpineLayout {
  readonly groups: readonly SpineGroup[];
  readonly rowWidths: readonly number[];
  readonly svgPath: string;
}

export const MIN_KEY_COL = 72;
export const MAX_KEY_COL = 240;
export const KEY_PAD_PX = 14;
export const GROUP_TOLERANCE_PX = 40;
export const SMALL_STEP_MERGE_PX = 22;
export const MAX_GAP_PX = 24;
export const CURVE_RADIUS_PX = 22;
export const CURVE_TENSION = 0.62;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function roundCoord(value: number): string {
  return String(Math.round(value * 10) / 10);
}

/** Максимальная ширина колонки ключа для текущей ширины контейнера. */
export function resolveKeyColCeiling(containerWidth?: number): number {
  if (
    typeof containerWidth !== 'number' ||
    !Number.isFinite(containerWidth) ||
    containerWidth <= 0
  ) {
    return MAX_KEY_COL;
  }
  return Math.min(MAX_KEY_COL, Math.max(124, Math.floor(containerWidth * 0.32)));
}

/**
 * Жадно объединяет подряд идущие строки в максимальные группы с близкой шириной
 * ключа (`max - min <= GROUP_TOLERANCE_PX`) и малым вертикальным зазором.
 */
export function groupSpineRows(
  rows: readonly SpineRowInput[],
  containerWidth?: number,
): readonly SpineGroup[] {
  if (rows.length === 0) return [];
  const ceiling = resolveKeyColCeiling(containerWidth);
  const desired = rows.map((row) =>
    Math.ceil(clamp(row.naturalWidth + KEY_PAD_PX, MIN_KEY_COL, ceiling)),
  );

  const groups: SpineGroup[] = [];
  let startIndex = 0;
  let minW = desired[0]!;
  let maxW = desired[0]!;

  for (let i = 1; i < rows.length; i += 1) {
    const prev = rows[i - 1]!;
    const curr = rows[i]!;
    const w = desired[i]!;
    const gap = curr.top - prev.bottom;
    const nextMin = Math.min(minW, w);
    const nextMax = Math.max(maxW, w);

    if (gap > MAX_GAP_PX || nextMax - nextMin > GROUP_TOLERANCE_PX) {
      groups.push({
        startIndex,
        endIndex: i - 1,
        top: rows[startIndex]!.top,
        bottom: prev.bottom,
        x: maxW,
      });
      startIndex = i;
      minW = w;
      maxW = w;
    } else {
      minW = nextMin;
      maxW = nextMax;
    }
  }

  groups.push({
    startIndex,
    endIndex: rows.length - 1,
    top: rows[startIndex]!.top,
    bottom: rows[rows.length - 1]!.bottom,
    x: maxW,
  });

  return smoothSpineGroups(groups);
}

/**
 * Сглаживает первичные группы: сливает мелкие ступеньки и убирает 1-строчные
 * «впадины»-пузыри между близкими по ширине соседями без большого разрыва.
 */
function smoothSpineGroups(input: readonly SpineGroup[]): readonly SpineGroup[] {
  const groups = input.map((g) => ({ ...g }));
  let changed = true;

  while (changed) {
    changed = false;

    for (let i = 0; i < groups.length - 1; i += 1) {
      const prev = groups[i]!;
      const curr = groups[i + 1]!;
      if (curr.top - prev.bottom > MAX_GAP_PX) continue;
      if (Math.abs(curr.x - prev.x) <= SMALL_STEP_MERGE_PX) {
        groups.splice(i, 2, {
          startIndex: prev.startIndex,
          endIndex: curr.endIndex,
          top: prev.top,
          bottom: curr.bottom,
          x: Math.max(prev.x, curr.x),
        });
        changed = true;
        break;
      }
    }
    if (changed) continue;

    for (let i = 1; i < groups.length - 1; i += 1) {
      const prev = groups[i - 1]!;
      const mid = groups[i]!;
      const next = groups[i + 1]!;
      if (mid.top - prev.bottom > MAX_GAP_PX || next.top - mid.bottom > MAX_GAP_PX) continue;
      if (
        mid.startIndex === mid.endIndex &&
        mid.x < prev.x &&
        mid.x < next.x &&
        Math.abs(prev.x - next.x) <= SMALL_STEP_MERGE_PX
      ) {
        groups.splice(i - 1, 3, {
          startIndex: prev.startIndex,
          endIndex: next.endIndex,
          top: prev.top,
          bottom: next.bottom,
          x: Math.max(prev.x, next.x),
        });
        changed = true;
        break;
      }
    }
  }

  return groups;
}

function curveSpan(group: SpineGroup): number {
  return Math.min(CURVE_RADIUS_PX, Math.max(0, group.bottom - group.top) * 0.46);
}

/**
 * Строит SVG-путь: ровные вертикали по группам и плавные кубические S-кривые
 * Безье на переходах между соседними группами без большого вертикального разрыва.
 */
export function buildSpineSvgPath(groups: readonly SpineGroup[], offsetX = 0): string {
  if (groups.length === 0) return '';

  const commands: string[] = [];

  for (let i = 0; i < groups.length; i += 1) {
    const curr = groups[i]!;
    const prev = i > 0 ? groups[i - 1] : undefined;
    const next = i < groups.length - 1 ? groups[i + 1] : undefined;

    const closeFromPrev = Boolean(prev && curr.top - prev.bottom <= MAX_GAP_PX);
    const closeToNext = Boolean(next && next.top - curr.bottom <= MAX_GAP_PX);
    const curveFromPrev = Boolean(closeFromPrev && prev && Math.abs(curr.x - prev.x) >= 2);
    const curveToNext = Boolean(closeToNext && next && Math.abs(next.x - curr.x) >= 2);

    const span = curveSpan(curr);
    const startY = curveFromPrev ? curr.top + span : curr.top;
    const endY = curveToNext ? curr.bottom - span : curr.bottom;
    const currX = curr.x + offsetX;

    if (!closeFromPrev || !prev) {
      commands.push(`M ${roundCoord(currX)} ${roundCoord(curr.top)}`);
    } else if (!curveFromPrev) {
      commands.push(`L ${roundCoord(currX)} ${roundCoord(curr.top)}`);
    } else {
      const prevX = prev.x + offsetX;
      const prevEndY = prev.bottom - curveSpan(prev);
      const dy = startY - prevEndY;
      const c1y = prevEndY + dy * CURVE_TENSION;
      const c2y = startY - dy * CURVE_TENSION;
      commands.push(
        `C ${roundCoord(prevX)} ${roundCoord(c1y)}, ${roundCoord(currX)} ${roundCoord(c2y)}, ${roundCoord(currX)} ${roundCoord(startY)}`,
      );
    }

    commands.push(`L ${roundCoord(currX)} ${roundCoord(Math.max(startY, endY))}`);
  }

  return commands.join(' ');
}

export interface SpineMutationCheck {
  readonly type: 'attributes' | 'childList' | 'characterData';
  readonly insideIgnoredSubtree: boolean;
  readonly isCollapsibleOrModal: boolean;
  readonly hasChildDelta: boolean;
}

/**
 * Чистый фильтр мутаций DOM для `InspectorSpineOverlay`: отсеивает шум
 * (таблицы, медиапикер, поповеры, Live Preview, собственные SVG) и пропускает
 * только реальные изменения структуры формы и раскрытие секций/модалок.
 */
export function isRelevantSpineMutation(check: SpineMutationCheck): boolean {
  if (check.insideIgnoredSubtree) return false;
  if (check.type === 'attributes') return check.isCollapsibleOrModal;
  if (check.type === 'childList') return check.hasChildDelta;
  return false;
}

/** Полный расчёт группировки, ширин для каждой строки и SVG-кривой. */
export function computeSpineLayout(
  rows: readonly SpineRowInput[],
  containerWidth?: number,
): SpineLayout {
  if (rows.length === 0) return { groups: [], rowWidths: [], svgPath: '' };
  const groups = groupSpineRows(rows, containerWidth);
  const rowWidths = new Array<number>(rows.length).fill(MIN_KEY_COL);
  for (const group of groups) {
    for (let i = group.startIndex; i <= group.endIndex; i += 1) {
      rowWidths[i] = group.x;
    }
  }
  return {
    groups,
    rowWidths,
    svgPath: buildSpineSvgPath(groups),
  };
}
