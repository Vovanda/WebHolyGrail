import { describe, expect, it } from 'vitest';

import {
  DEFAULT_ADMIN_DENSITY,
  nextAdminDensity,
  parseAdminDensity,
  type AdminDensity,
} from './admin-density';

describe('admin-density', () => {
  it.each<[string | null | undefined, AdminDensity]>([
    ['compact', 'compact'],
    ['dense', 'dense'],
    ['comfortable', 'comfortable'],
    ['', DEFAULT_ADMIN_DENSITY],
    [null, DEFAULT_ADMIN_DENSITY],
    [undefined, DEFAULT_ADMIN_DENSITY],
    ['giant', DEFAULT_ADMIN_DENSITY],
  ])('parseAdminDensity(%s) -> %s', (raw, expected) => {
    expect(parseAdminDensity(raw)).toBe(expected);
  });

  it.each<[AdminDensity, AdminDensity]>([
    ['compact', 'dense'],
    ['dense', 'comfortable'],
    ['comfortable', 'compact'],
  ])('nextAdminDensity(%s) -> %s', (current, expected) => {
    expect(nextAdminDensity(current)).toBe(expected);
  });
});
