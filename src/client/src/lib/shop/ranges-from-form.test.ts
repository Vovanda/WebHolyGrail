import { cleanCharacteristics } from 'contracts';
import { describe, expect, it } from 'vitest';

import { applyRangePairs, normalizeRangeInput, rangesFromForm } from './catalog-href';

const chars = cleanCharacteristics([
  { key: 'hours', title: 'Часы', kind: 'number' },
  { key: 'format', title: 'Формат', kind: 'enum' },
]);

describe('поля диапазона в адрес фильтра', () => {
  it('без полей формы адрес уже канонический', () => {
    expect(rangesFromForm({ format: 'онлайн', q: 'сила' }, chars)).toBeNull();
  });

  it('пара полей сворачивается в min..max, остальное сохраняется', () => {
    const out = new URLSearchParams(
      rangesFromForm({ 'hours.min': ' 10 ', 'hours.max': '40', format: 'онлайн' }, chars)!,
    );
    expect(out.get('hours')).toBe('10..40');
    expect(out.get('format')).toBe('онлайн');
    expect(out.has('hours.min')).toBe(false);
  });

  it('открытая граница остаётся пустой', () => {
    expect(
      new URLSearchParams(rangesFromForm({ 'hours.min': '', 'hours.max': '5' }, chars)!).get(
        'hours',
      ),
    ).toBe('..5');
  });

  it('пустая форма снимает прежний диапазон', () => {
    expect(rangesFromForm({ hours: '10..40', 'hours.min': '', 'hours.max': '' }, chars)).toBe('');
  });

  it('перевёрнутый диапазон выравнивается перед записью в адрес', () => {
    const out = new URLSearchParams(
      rangesFromForm({ 'hours.min': '5000', 'hours.max': '100' }, chars)!,
    );
    expect(out.get('hours')).toBe('100..5000');
  });

  it('normalizeRangeInput чистит запятые, ограничивает неотрицательные и меняет перевёрнутые', () => {
    expect(normalizeRangeInput(' 10,5 ', ' -5 ', true)).toEqual({ min: '0', max: '10.5' });
    expect(normalizeRangeInput('-20', '-5', false)).toEqual({ min: '-20', max: '-5' });
  });

  it('applyRangePairs применяет несколько диапазонов разом и определяет changed', () => {
    const initial = { format: { values: ['онлайн'] } };
    const { nextState, changed } = applyRangePairs(initial, [
      { key: 'price', rawMin: '1000', rawMax: '5000', nonNegative: true },
      { key: 'hours', rawMin: '20', rawMax: '', nonNegative: true },
    ]);
    expect(changed).toBe(true);
    expect(nextState).toEqual({
      format: { values: ['онлайн'] },
      price: { min: 1000, max: 5000 },
      hours: { min: 20 },
    });

    const repeat = applyRangePairs(nextState, [
      { key: 'price', rawMin: '1000', rawMax: '5000', nonNegative: true },
      { key: 'hours', rawMin: '20', rawMax: '', nonNegative: true },
    ]);
    expect(repeat.changed).toBe(false);
  });
});
