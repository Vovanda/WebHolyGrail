import { describe, expect, it } from 'vitest';

import { shouldCloseOnClaim } from './usePanelYield';

describe('shouldCloseOnClaim', () => {
  it.each([
    {
      name: 'другая панель на той же левой стороне -> закрывается',
      detail: { side: 'left' as const, id: 'panel-b' },
      own: { side: 'left' as const, id: 'panel-a' },
      expected: true,
    },
    {
      name: 'другая панель на той же правой стороне -> закрывается',
      detail: { side: 'right' as const, id: 'panel-b' },
      own: { side: 'right' as const, id: 'panel-a' },
      expected: true,
    },
    {
      name: 'свой же claim -> не закрывается',
      detail: { side: 'left' as const, id: 'panel-a' },
      own: { side: 'left' as const, id: 'panel-a' },
      expected: false,
    },
    {
      name: 'панель на противоположной стороне -> не закрывается через claim',
      detail: { side: 'right' as const, id: 'panel-b' },
      own: { side: 'left' as const, id: 'panel-a' },
      expected: false,
    },
    {
      name: 'пустой detail -> не закрывается',
      detail: null,
      own: { side: 'left' as const, id: 'panel-a' },
      expected: false,
    },
  ])('$name', ({ detail, own, expected }) => {
    expect(shouldCloseOnClaim(detail, own)).toBe(expected);
  });
});
