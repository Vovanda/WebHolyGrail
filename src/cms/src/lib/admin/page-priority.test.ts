import { describe, expect, it } from 'vitest';

import { resolveDefaultPagePriority } from './page-priority';

describe('resolveDefaultPagePriority', () => {
  it.each([
    {
      name: 'пусто (undefined) -> берёт id',
      current: undefined,
      docId: 1,
      skip: false,
      expected: 1,
    },
    { name: 'пусто (null) -> берёт id', current: null, docId: 7, skip: false, expected: 7 },
    { name: 'пустая строка -> берёт id', current: '', docId: '12', skip: false, expected: 12 },
    { name: 'явный 0 не перезаписывается', current: 0, docId: 5, skip: false, expected: null },
    {
      name: 'отрицательный приоритет (закрепление сверху) не трогается',
      current: -10,
      docId: 5,
      skip: false,
      expected: null,
    },
    {
      name: 'положительное число не перезаписывается',
      current: 3,
      docId: 9,
      skip: false,
      expected: null,
    },
    {
      name: 'числовая строка не перезаписывается',
      current: '2',
      docId: 9,
      skip: false,
      expected: null,
    },
    { name: 'флаг skip защищает от рекурсии', current: null, docId: 4, skip: true, expected: null },
    {
      name: 'нечисловой id игнорируется',
      current: null,
      docId: 'abc',
      skip: false,
      expected: null,
    },
  ])('$name', ({ current, docId, skip, expected }) => {
    expect(resolveDefaultPagePriority(current, docId, skip)).toBe(expected);
  });
});
