import { describe, expect, it } from 'vitest';

import { isSpecializedSidebarPath, normalizeContextNavPath } from './context-nav';

describe('context-nav helpers', () => {
  it.each([
    { input: undefined, expected: '/' },
    { input: '', expected: '/' },
    { input: '/', expected: '/' },
    { input: '/home', expected: '/' },
    { input: '/blog/video-block/', expected: '/blog/video-block' },
    { input: '/shop?page=2#top', expected: '/shop' },
    { input: '//evil.example/path', expected: '/' },
    { input: 'https://evil.example', expected: '/' },
  ])('normalizeContextNavPath($input) -> $expected', ({ input, expected }) => {
    expect(normalizeContextNavPath(input)).toBe(expected);
  });

  it.each([
    { path: '/shop', expected: true },
    { path: '/shop/books', expected: true },
    { path: '/video', expected: true },
    { path: '/video/demo', expected: true },
    { path: '/channel/main', expected: true },
    { path: '/', expected: false },
    { path: '/blog/video-block', expected: false },
    { path: '/blog/thread/components', expected: false },
    { path: '/faq', expected: false },
  ])('isSpecializedSidebarPath($path) -> $expected', ({ path, expected }) => {
    expect(isSpecializedSidebarPath(path)).toBe(expected);
  });
});
