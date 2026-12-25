import { describe, expect, it } from 'vitest';

import {
  ADMIN_STYLE_OPTIONS,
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

  it('по умолчанию стоит compact (стиль WHG) и именно он помечен как рекомендуемый', () => {
    expect(DEFAULT_ADMIN_DENSITY).toBe('compact');
    const recommended = ADMIN_STYLE_OPTIONS.filter((o) => o.recommended);
    expect(recommended).toHaveLength(1);
    expect(recommended[0]?.value).toBe('compact');
    expect(ADMIN_STYLE_OPTIONS.map((o) => o.value)).toEqual(['compact', 'dense', 'comfortable']);
  });
});
