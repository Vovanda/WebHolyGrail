import type { ArrayField, Condition, Field } from 'payload';
import { describe, expect, it } from 'vitest';

import { CarouselBlock } from './Carousel';

function findField(fields: readonly Field[], name: string): Field | undefined {
  for (const field of fields) {
    if ('name' in field && field.name === name) return field;
    if ('fields' in field && Array.isArray(field.fields)) {
      const nested = findField(field.fields, name);
      if (nested) return nested;
    }
  }
  return undefined;
}

describe('CarouselBlock admin fields', () => {
  it('hides cardWidth in single slide mode and shows it in row mode', () => {
    const cardWidth = findField(CarouselBlock.fields, 'cardWidth');
    const condition = cardWidth?.admin?.condition as Condition | undefined;

    expect(condition).toBeTypeOf('function');
    expect(condition?.({}, { mode: 'single' }, {} as never)).toBe(false);
    expect(condition?.({}, { mode: 'row' }, {} as never)).toBe(true);
    expect(condition?.({}, {}, {} as never)).toBe(true);
  });

  it('hides cropFocus when card imageFit is explicitly contain', () => {
    const cards = findField(CarouselBlock.fields, 'cards') as ArrayField | undefined;
    const cropFocus = cards ? findField(cards.fields, 'cropFocus') : undefined;
    const condition = cropFocus?.admin?.condition as Condition | undefined;

    expect(condition).toBeTypeOf('function');
    expect(condition?.({}, { imageFit: 'contain' }, {} as never)).toBe(false);
    expect(condition?.({}, { imageFit: 'cover' }, {} as never)).toBe(true);
    expect(condition?.({}, { imageFit: 'inherit' }, {} as never)).toBe(true);
  });

  it('shows manual cards only when sourceKind is manual', () => {
    const cards = findField(CarouselBlock.fields, 'cards');
    const condition = cards?.admin?.condition as Condition | undefined;

    expect(condition).toBeTypeOf('function');
    expect(condition?.({}, { sourceKind: 'manual' }, {} as never)).toBe(true);
    expect(condition?.({}, { sourceKind: 'articles' }, {} as never)).toBe(false);
    expect(condition?.({}, { sourceKind: 'videos' }, {} as never)).toBe(false);
  });
});
