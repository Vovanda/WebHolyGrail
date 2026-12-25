import { describe, expect, it } from 'vitest';

import { computePagination, summarizeCodePreview } from './list-pagination';

describe('list-pagination', () => {
  it.each([
    [0, 1, 8, { page: 1, totalPages: 1, start: 0, end: 0, needsPagination: false }],
    [5, 1, 8, { page: 1, totalPages: 1, start: 0, end: 5, needsPagination: false }],
    [8, 1, 8, { page: 1, totalPages: 1, start: 0, end: 8, needsPagination: false }],
    [9, 1, 8, { page: 1, totalPages: 2, start: 0, end: 8, needsPagination: true }],
    [9, 2, 8, { page: 2, totalPages: 2, start: 8, end: 9, needsPagination: true }],
    [28, 4, 8, { page: 4, totalPages: 4, start: 24, end: 28, needsPagination: true }],
    [28, 99, 8, { page: 4, totalPages: 4, start: 24, end: 28, needsPagination: true }],
    [28, 0, 8, { page: 1, totalPages: 4, start: 0, end: 8, needsPagination: true }],
    [28, -5, 8, { page: 1, totalPages: 4, start: 0, end: 8, needsPagination: true }],
    [25, 2, 12, { page: 2, totalPages: 3, start: 12, end: 24, needsPagination: true }],
    [-3, 1, 8, { page: 1, totalPages: 1, start: 0, end: 0, needsPagination: false }],
  ])('computePagination(%i, %i, %i)', (total, page, pageSize, expected) => {
    expect(computePagination(total, page, pageSize)).toEqual(expected);
  });

  it.each([
    [null, { lines: 0, firstLine: '' }],
    [undefined, { lines: 0, firstLine: '' }],
    ['   \n\t  ', { lines: 0, firstLine: '' }],
    ['<div>hi</div>', { lines: 1, firstLine: '<div>hi</div>' }],
    [
      '\n  <div class="lb-demo">\n    <h2>Title</h2>\n  </div>',
      { lines: 4, firstLine: '<div class="lb-demo">' },
    ],
    [
      '<div class="very-long-class-name-that-clearly-exceeds-sixty-characters-limit"></div>',
      { lines: 1, firstLine: '<div class="very-long-class-name-that-clearly-exceeds-sixty…' },
    ],
  ])('summarizeCodePreview(%j)', (raw, expected) => {
    expect(summarizeCodePreview(raw)).toEqual(expected);
  });
});
