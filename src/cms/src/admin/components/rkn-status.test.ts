import { describe, expect, it } from 'vitest';

import { resolveRknStatus } from './rkn-status';

describe('resolveRknStatus', () => {
  it.each([
    { name: 'пусто -> not_sent', input: undefined, expected: 'not_sent' },
    {
      name: 'rknStatus=not_sent без номера -> not_sent',
      input: { rknStatus: 'not_sent' },
      expected: 'not_sent',
    },
    {
      name: 'rknStatus=submitted -> submitted',
      input: {
        rknStatus: 'submitted',
        rknSubmissionNumber: '100560628',
        rknSubmissionKey: '18925702',
      },
      expected: 'submitted',
    },
    {
      name: 'submitted побеждает rknNotified=true пока нет номера реестра',
      input: { rknStatus: 'submitted', rknNotified: true },
      expected: 'submitted',
    },
    {
      name: 'rknRegistryNumber заполнен -> registered',
      input: { rknStatus: 'submitted', rknRegistryNumber: '77-26-000123' },
      expected: 'registered',
    },
    {
      name: 'rknStatus=registered -> registered',
      input: { rknStatus: 'registered' },
      expected: 'registered',
    },
    {
      name: 'legacy rknNotified=true без rknStatus -> registered',
      input: { rknNotified: true },
      expected: 'registered',
    },
    {
      name: 'legacy rknNotified=true при дефолтном rknStatus=not_sent -> registered',
      input: { rknStatus: 'not_sent', rknNotified: true },
      expected: 'registered',
    },
  ])('$name', ({ input, expected }) => {
    expect(resolveRknStatus(input)).toBe(expected);
  });
});
