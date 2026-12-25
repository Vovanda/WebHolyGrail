import { describe, expect, it } from 'vitest';

import {
  isPreviewEmbedded,
  shouldBlockPreviewKeydown,
  shouldBlockPreviewNavigation,
} from './preview-link-guard';

function mockTarget(closestResult: object | null): EventTarget {
  return { closest: () => closestResult } as unknown as EventTarget;
}

describe('preview-link-guard', () => {
  it.each([
    ['обычное окно (self === top)', () => ({ self: { id: 1 }, top: undefined }), false],
    ['embedded iframe (self !== top)', () => ({ self: {}, top: {} }), true],
  ])('isPreviewEmbedded: %s', (_label, factory, expected) => {
    const raw = factory();
    const win = raw.top === undefined ? { self: raw.self, top: raw.self } : raw;
    expect(isPreviewEmbedded(win)).toBe(expected);
  });

  it('isPreviewEmbedded возвращает true при SecurityError от cross-origin top', () => {
    const win = {
      self: {},
      get top(): unknown {
        throw new Error('cross-origin');
      },
    };
    expect(isPreviewEmbedded(win)).toBe(true);
  });

  it.each([
    ['null target', null, false],
    ['target без closest', {} as EventTarget, false],
    ['элемент вне ссылки', mockTarget(null), false],
    ['ссылка a[href] или вложенный узел', mockTarget({ tagName: 'A' }), true],
  ])('shouldBlockPreviewNavigation: %s', (_label, target, expected) => {
    expect(shouldBlockPreviewNavigation(target)).toBe(expected);
  });

  it.each([
    ['Enter', mockTarget({ tagName: 'A' }), true],
    ['Space', mockTarget({ tagName: 'A' }), false],
    ['Enter', mockTarget(null), false],
    ['Escape', mockTarget({ tagName: 'A' }), false],
  ])('shouldBlockPreviewKeydown(%s) -> %s', (key, target, expected) => {
    expect(shouldBlockPreviewKeydown(key, target)).toBe(expected);
  });
});
