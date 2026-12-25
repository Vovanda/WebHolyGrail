import { describe, expect, it } from 'vitest';

import {
  CURVE_TENSION,
  KEY_PAD_PX,
  MAX_KEY_COL,
  MIN_KEY_COL,
  buildSpineSvgPath,
  computeSpineLayout,
  isRelevantSpineMutation,
  resolveKeyColCeiling,
} from './inspector-spine';

describe('inspector-spine', () => {
  it('возвращает пустую раскладку для пустого списка строк', () => {
    expect(computeSpineLayout([])).toEqual({ groups: [], rowWidths: [], svgPath: '' });
    expect(buildSpineSvgPath([])).toBe('');
  });

  it('строит одну вертикальную линию для одиночной строки и клампит границы', () => {
    const narrow = computeSpineLayout([{ top: 0, bottom: 32, naturalWidth: 18 }]);
    expect(narrow.groups).toHaveLength(1);
    expect(narrow.rowWidths).toEqual([MIN_KEY_COL]);
    expect(narrow.svgPath).toBe(`M ${MIN_KEY_COL} 0 L ${MIN_KEY_COL} 32`);

    const wide = computeSpineLayout([{ top: 0, bottom: 32, naturalWidth: 420 }]);
    expect(wide.rowWidths).toEqual([MAX_KEY_COL]);
  });

  it('объединяет соседние близкие по ширине ключи в одну ровную группу', () => {
    const layout = computeSpineLayout([
      { top: 0, bottom: 30, naturalWidth: 90 },
      { top: 30, bottom: 60, naturalWidth: 108 },
      { top: 60, bottom: 90, naturalWidth: 96 },
      { top: 90, bottom: 120, naturalWidth: 112 },
    ]);
    expect(layout.groups).toHaveLength(1);
    expect(layout.rowWidths).toEqual([
      112 + KEY_PAD_PX,
      112 + KEY_PAD_PX,
      112 + KEY_PAD_PX,
      112 + KEY_PAD_PX,
    ]);
    expect(layout.svgPath).not.toContain(' C ');
  });

  it('разбивает при резком скачке ширины и соединяет группы плавной S-кривой Безье', () => {
    const layout = computeSpineLayout([
      { top: 0, bottom: 36, naturalWidth: 68 },
      { top: 36, bottom: 72, naturalWidth: 74 },
      { top: 72, bottom: 108, naturalWidth: 168 },
      { top: 108, bottom: 144, naturalWidth: 174 },
    ]);
    expect(layout.groups).toHaveLength(2);
    expect(layout.groups[0]?.x).toBe(74 + KEY_PAD_PX);
    expect(layout.groups[1]?.x).toBe(174 + KEY_PAD_PX);
    expect(layout.rowWidths).toEqual([
      74 + KEY_PAD_PX,
      74 + KEY_PAD_PX,
      174 + KEY_PAD_PX,
      174 + KEY_PAD_PX,
    ]);
    expect(layout.svgPath).toContain(' C ');
    expect((layout.svgPath.match(/M /g) ?? []).length).toBe(1);

    const curveMatch = layout.svgPath.match(/L \S+ (\S+) C \S+ (\S+), \S+ (\S+), \S+ (\S+)/);
    expect(curveMatch).not.toBeNull();
    const prevEndY = Number(curveMatch![1]);
    const c1y = Number(curveMatch![2]);
    const c2y = Number(curveMatch![3]);
    const startY = Number(curveMatch![4]);
    expect(startY - prevEndY).toBeGreaterThan(20);
    if (CURVE_TENSION > 0.5) {
      expect(c1y).toBeGreaterThan(c2y);
    }
  });

  it('убирает 1-строчный пузырь в кейсе «Меню на странице» (2 группы вместо 4)', () => {
    const layout = computeSpineLayout([
      { top: 0, bottom: 34, naturalWidth: 40 },
      { top: 34, bottom: 68, naturalWidth: 114 },
      { top: 68, bottom: 102, naturalWidth: 46 },
      { top: 102, bottom: 136, naturalWidth: 100 },
    ]);
    expect(layout.groups).toHaveLength(2);
    expect(layout.rowWidths).toEqual([MIN_KEY_COL, 128, 128, 128]);
    expect((layout.svgPath.match(/ C /g) ?? []).length).toBe(1);
  });

  it('схлопывает 1-строчную впадину между близкими соседями в одну ровную группу', () => {
    const layout = computeSpineLayout([
      { top: 0, bottom: 34, naturalWidth: 126 },
      { top: 34, bottom: 68, naturalWidth: 40 },
      { top: 68, bottom: 102, naturalWidth: 118 },
    ]);
    expect(layout.groups).toHaveLength(1);
    expect(layout.rowWidths).toEqual([140, 140, 140]);
    expect(layout.svgPath).not.toContain(' C ');
  });

  it.each([
    [Number.NaN, 32],
    [-40, 32],
    [80, 12],
    [180, 12],
  ])(
    'корректно обрабатывает граничную строку width=%s height=%i без инверсии Y',
    (naturalWidth, h) => {
      const layout = computeSpineLayout([
        { top: 0, bottom: h, naturalWidth },
        { top: h, bottom: h * 2, naturalWidth: 170 },
      ]);
      expect(layout.svgPath).not.toContain('NaN');
      const coords = [...layout.svgPath.matchAll(/L \S+ (\S+)/g)].map((m) => Number(m[1]));
      for (let i = 1; i < coords.length; i += 1) {
        expect(coords[i]!).toBeGreaterThanOrEqual(coords[i - 1]!);
      }
    },
  );

  it('разрывает линию на большом вертикальном промежутке (например карточки CTA)', () => {
    const layout = computeSpineLayout([
      { top: 0, bottom: 30, naturalWidth: 80 },
      { top: 120, bottom: 150, naturalWidth: 84 },
    ]);
    expect(layout.groups).toHaveLength(2);
    expect((layout.svgPath.match(/M /g) ?? []).length).toBe(2);
    expect(layout.svgPath).not.toContain(' C ');
  });

  it.each([
    [undefined, MAX_KEY_COL],
    [0, MAX_KEY_COL],
    [360, 124],
    [520, 166],
    [900, MAX_KEY_COL],
  ])('resolveKeyColCeiling(%s) -> %i', (width, expected) => {
    expect(resolveKeyColCeiling(width)).toBe(expected);
  });

  it.each([
    [
      {
        type: 'childList',
        insideIgnoredSubtree: true,
        isCollapsibleOrModal: false,
        hasChildDelta: true,
      },
      false,
    ],
    [
      {
        type: 'attributes',
        insideIgnoredSubtree: true,
        isCollapsibleOrModal: true,
        hasChildDelta: false,
      },
      false,
    ],
    [
      {
        type: 'attributes',
        insideIgnoredSubtree: false,
        isCollapsibleOrModal: false,
        hasChildDelta: false,
      },
      false,
    ],
    [
      {
        type: 'attributes',
        insideIgnoredSubtree: false,
        isCollapsibleOrModal: true,
        hasChildDelta: false,
      },
      true,
    ],
    [
      {
        type: 'childList',
        insideIgnoredSubtree: false,
        isCollapsibleOrModal: false,
        hasChildDelta: true,
      },
      true,
    ],
    [
      {
        type: 'childList',
        insideIgnoredSubtree: false,
        isCollapsibleOrModal: false,
        hasChildDelta: false,
      },
      false,
    ],
    [
      {
        type: 'characterData',
        insideIgnoredSubtree: false,
        isCollapsibleOrModal: false,
        hasChildDelta: false,
      },
      false,
    ],
  ] as const)('isRelevantSpineMutation(%o) -> %s', (input, expected) => {
    expect(isRelevantSpineMutation(input)).toBe(expected);
  });
});
