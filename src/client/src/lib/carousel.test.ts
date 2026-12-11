import { describe, expect, it } from 'vitest';

import { cardPlace, formatAspectCss, parseAspect } from './carousel';

describe('место кадра карточки карусели', () => {
  it('одиночный слайд идёт во всю ширину колонки', () => {
    expect(cardPlace({ mode: 'single' })).toBe('(max-width: 768px) 100vw, 1200px');
  });

  it('ширина карточки в единицах браузера и есть место', () => {
    expect(cardPlace({ cardWidth: '22rem' })).toBe('22rem');
  });

  it('доля от стороннего, пробелы и пустое дают ширину по умолчанию', () => {
    expect(cardPlace({ cardWidth: '30%' })).toBe('min(18rem, 80vw)');
    expect(cardPlace({ cardWidth: '   ' })).toBe('min(18rem, 80vw)');
    expect(cardPlace({})).toBe('min(18rem, 80vw)');
  });
});

describe('пропорции карточки карусели', () => {
  it('разбирает стандартные записи через слэш, двоеточие и числом', () => {
    expect(parseAspect('16 / 9')).toEqual({ width: 16, height: 9 });
    expect(parseAspect('3:2')).toEqual({ width: 3, height: 2 });
    expect(parseAspect('1.5')).toEqual({ width: 1.5, height: 1 });
    expect(parseAspect('')).toBeUndefined();
    expect(parseAspect('0 / 9')).toBeUndefined();
    expect(parseAspect('abc')).toBeUndefined();
  });

  it('форматирует CSS aspect-ratio без искажений', () => {
    expect(formatAspectCss({ width: 4, height: 3 })).toBe('4 / 3');
  });
});
