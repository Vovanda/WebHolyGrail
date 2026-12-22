import { describe, expect, it } from 'vitest';

import {
  computeWeeklyPingCron,
  extractPingDomain,
  filterNoticesForVersion,
  matchesNoticeVersion,
  type InstanceNotice,
} from './index';

describe('extractPingDomain', () => {
  it.each([
    {
      name: 'публичный https домен',
      input: 'https://sawking.tech/sites',
      expected: 'sawking.tech',
    },
    { name: 'localhost -> null', input: 'http://localhost:3000', expected: null },
    { name: '127.0.0.1 -> null', input: 'http://127.0.0.1:3001', expected: null },
    { name: 'ci.invalid -> null', input: 'https://ci.invalid', expected: null },
    { name: 'пусто -> null', input: '', expected: null },
    { name: 'битый URL -> null', input: 'not-a-url', expected: null },
  ])('$name', ({ input, expected }) => {
    expect(extractPingDomain(input)).toBe(expected);
  });
});

describe('matchesNoticeVersion', () => {
  it.each([
    { name: '* подходит всем', current: '0.7.0', rule: '*', expected: true },
    { name: 'all подходит всем', current: '1.2.3', rule: 'all', expected: true },
    { name: 'точное совпадение', current: '0.7.0', rule: '0.7.0', expected: true },
    { name: 'точное несовпадение', current: '0.7.1', rule: '0.7.0', expected: false },
    { name: '<=0.7.0 для 0.7.0', current: '0.7.0', rule: '<=0.7.0', expected: true },
    { name: '<=0.7.0 для 0.7.1', current: '0.7.1', rule: '<=0.7.0', expected: false },
    { name: '<0.8.0 для 0.7.9', current: '0.7.9', rule: '<0.8.0', expected: true },
    { name: '>=0.6.0 для 0.5.9', current: '0.5.9', rule: '>=0.6.0', expected: false },
    { name: '0.7.x для 0.7.4', current: '0.7.4', rule: '0.7.x', expected: true },
    { name: '0.7.x для 0.8.0', current: '0.8.0', rule: '0.7.x', expected: false },
  ])('$name', ({ current, rule, expected }) => {
    expect(matchesNoticeVersion(current, rule)).toBe(expected);
  });
});

describe('computeWeeklyPingCron', () => {
  it('детерминированно разводит разные домены по разным слотам недели', () => {
    const a1 = computeWeeklyPingCron('sawking.tech');
    const a2 = computeWeeklyPingCron('sawking.tech');
    const b = computeWeeklyPingCron('veo55.ru');

    expect(a1).toBe(a2);
    expect(a1).not.toBe(b);
    expect(a1).toMatch(/^\d{1,2} \d{1,2} \* \* [0-6]$/);
    expect(b).toMatch(/^\d{1,2} \d{1,2} \* \* [0-6]$/);
  });

  it('для пустого домена возвращает дефолтный еженедельный слот', () => {
    expect(computeWeeklyPingCron(null)).toBe('17 5 * * 1');
  });
});

describe('filterNoticesForVersion', () => {
  it('возвращает общие (*) и подходящие под версию уведомления', () => {
    const notices: InstanceNotice[] = [
      { id: '1', targetVersion: '*', severity: 'info', title: 'All', body: 'All versions' },
      { id: '2', targetVersion: '<=0.7.0', severity: 'warning', title: 'Old', body: 'Update' },
      { id: '3', targetVersion: '>=0.8.0', severity: 'info', title: 'New', body: 'Future' },
    ];

    expect(filterNoticesForVersion(notices, '0.7.0').map((n) => n.id)).toEqual(['1', '2']);
  });
});
