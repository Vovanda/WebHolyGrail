import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * Трёхветочная схема CI: где бегут гейты и как устроен перенос.
 *
 * @remarks
 * Тест держит контракт схемы, который легко потерять правкой триггера:
 * - PR-гейт `typecheck-test` бежит на PR во все три ветки;
 * - пуш в dev/trunk чеков не запускает (их несёт PR, fast-forward сохраняет
 *   прогон с головы), иначе после каждого promote на ветке висел бы лишний
 *   прогон;
 * - promote проверяет голову source через wait-for-checks и двигает только
 *   fast-forward; после движения main выкладку дёргает он сам, потому что
 *   пуш с GITHUB_TOKEN workflow не запускает.
 */
const ROOT = resolve(__dirname, '../../../../.github/workflows');
const read = (name: string): string => readFileSync(resolve(ROOT, name), 'utf8');

/**
 * Ветки из блока `on:` - по строкам, потому что между триггерами бывают
 * комментарии, а порядок ключей свободный.
 */
const triggers = (yaml: string): { push: string[]; pr: string[] } => {
  const lines = yaml.split('\n');
  const out = { push: [] as string[], pr: [] as string[] };
  let current: 'push' | 'pr' | null = null;
  for (const line of lines) {
    const top = line.match(/^  (\w+):/);
    if (top) {
      current = top[1] === 'push' ? 'push' : top[1] === 'pull_request' ? 'pr' : null;
      continue;
    }
    if (!current) continue;
    const branches = line.match(/^    branches:\s*\[([^\]]*)\]/);
    if (branches?.[1]) {
      out[current] = branches[1].split(',').map((s) => s.trim());
      current = null;
    } else if (/^  \S/.test(line)) {
      current = null;
    }
  }
  return out;
};

describe('ci.yml: где бегут гейты', () => {
  it('PR-гейт на все три ветки схемы', () => {
    expect(triggers(read('ci.yml')).pr).toEqual(['dev', 'trunk', 'main']);
  });

  it('push-триггер остался только на main', () => {
    expect(triggers(read('ci.yml')).push).toEqual(['main']);
  });

  it('обязательный чек typecheck-test на месте и гоняет тесты пакетов', () => {
    const ci = read('ci.yml');
    expect(ci).toContain('typecheck-test:');
    expect(ci).toContain('pnpm -r test');
  });
});

describe('promote.yml: перенос без переписывания истории', () => {
  const promote = read('promote.yml');

  it('ручной запуск с source/target и вызов из workflow', () => {
    expect(promote).toContain('workflow_dispatch:');
    expect(promote).toContain('workflow_call:');
    expect(promote).toMatch(/source:/);
    expect(promote).toMatch(/target:/);
  });

  it('условия переноса проверяет wait-for-checks до ff', () => {
    expect(promote).toContain('scripts/wait-for-checks.sh');
    // Первый шаг с wait-for-checks (шаг проверки) стоит раньше первого ff.
    expect(promote.indexOf('bash "$GITHUB_WORKSPACE/scripts/wait-for-checks.sh"')).toBeGreaterThan(
      -1,
    );
    expect(promote.indexOf('bash "$GITHUB_WORKSPACE/scripts/wait-for-checks.sh"')).toBeLessThan(
      promote.indexOf('git merge --ff-only'),
    );
    expect(promote).toContain('merge --ff-only');
  });

  it('выкладку main дёргает promote, только когда main реально сдвинулся', () => {
    expect(promote).toContain('gh workflow run deploy.yml');
    expect(promote).toContain("needs.promote.outputs.target == 'main'");
    expect(promote).toContain("needs.promote.outputs.moved == 'true'");
  });
});

describe('signatures.yml: подпись коммита не теряется', () => {
  it('следит за приземлением на все три ветки и зовёт check-signatures', () => {
    const sig = read('signatures.yml');
    expect(triggers(sig).push).toEqual(['dev', 'trunk', 'main']);
    expect(sig).toContain('scripts/check-signatures.sh');
    expect(sig).toContain('fetch-depth: 0');
  });
});
