import { describe, expect, it } from 'vitest';

import { isPublicCollection } from './public-collections';

const REGISTERED = new Set([
  'users',
  'form-submissions',
  'orders',
  'invoices',
  'media-access-codes',
  'media',
  'playlists',
  'reusable-blocks',
  'menus',
  'payload-jobs',
  'payload-locked-documents',
  'payload-custom',
  'pages',
  'catalog-sections',
  'dogs',
]);

describe('isPublicCollection', () => {
  it.each([
    ['users', false],
    ['form-submissions', false],
    ['orders', false],
    ['invoices', false],
    ['media-access-codes', false],
    ['media', false],
    ['playlists', false],
    ['reusable-blocks', false],
    ['menus', false],
    ['payload-jobs', false],
    ['payload-locked-documents', false],
    ['payload-custom', false],
    ['unregistered', false],
    ['', false],
    [null, false],
    ['pages', true],
    ['catalog-sections', true],
    ['dogs', true],
  ])('%s -> %s', (slug, expected) => {
    expect(isPublicCollection(slug, REGISTERED)).toBe(expected);
  });
});
