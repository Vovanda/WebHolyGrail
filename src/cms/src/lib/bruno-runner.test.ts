import { describe, expect, it } from 'vitest';

import { buildBrunoArgs } from '../../../../scripts/lib/bruno-args.mjs';

describe('buildBrunoArgs (ADR-008 prod-readonly guard)', () => {
  it('по умолчанию включает -r и --env local', () => {
    const res = buildBrunoArgs([]);
    expect(res.env).toBe('local');
    expect(res.args).toEqual(['run', '-r', '--env', 'local']);
  });

  it('вырезает standalone-разделитель "--" от pnpm run ... -- ...', () => {
    const res = buildBrunoArgs([
      '--env',
      'prod-readonly',
      '--',
      '--env-var',
      'clientUrl=https://example.com',
    ]);
    expect(res.args).toEqual([
      'run',
      '-r',
      '--tags',
      'readonly',
      '--env',
      'prod-readonly',
      '--env-var',
      'clientUrl=https://example.com',
    ]);
  });

  it('для --env prod-readonly принудительно добавляет --tags readonly', () => {
    const res = buildBrunoArgs(['--env', 'prod-readonly']);
    expect(res.env).toBe('prod-readonly');
    expect(res.args).toContain('--tags');
    expect(res.args).toContain('readonly');
  });

  it.each([
    ['03-scenarios', '--env', 'prod-readonly'],
    ['./03-scenarios', '--env', 'prod-readonly'],
    ['01-smoke', '03-scenarios', '--env', 'prod-readonly'],
    ['03-scenarios/05-shop-place-order.bru', '--env=prod-readonly'],
    ['--env', 'prod-readonly', '--tags', 'write'],
    ['--env', 'prod-readonly', '--tags=readonly,write'],
    ['--env', 'prod-readonly', '--tags', 'readonly', '--tags', 'write'],
    ['--env', 'prod-readonly', '--tags'],
    ['--env', 'local', '--env', 'prod-readonly'],
    ['--env', 'PROD-READONLY', '03-scenarios'],
    ['--env', './prod-readonly', '03-scenarios'],
    ['--env-file', 'environments/prod-readonly.bru'],
    ['--env', 'prod-readonly', '--global-env', 'prod'],
    ['--env', 'prod-readonly', '--exclude-tags', 'readonly'],
  ])('блокирует обходы предохранителя против prod-readonly (%s)', (...argv) => {
    expect(() => buildBrunoArgs(argv)).toThrow();
  });

  it('разрешает передавать подпапку и репортёры для ci', () => {
    const res = buildBrunoArgs(['--env', 'ci', '--reporter-junit', 'results.xml']);
    expect(res.env).toBe('ci');
    expect(res.args).toEqual(['run', '-r', '--env', 'ci', '--reporter-junit', 'results.xml']);
  });
});
