import { existsSync, readFileSync } from 'node:fs';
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
 *
 * Тест самодостаточен: контракт держат встроенные фикстуры, поэтому он бежит
 * в любом репо - в инстансе promote/signatures не ездят, и раньше файл
 * приходилось выводить из синка, чтобы тест не падал там с ENOENT. Живые
 * файлы шаблона сверяются с тем же контрактом там, где они лежат.
 */

/** Скаляры списка: `[a, b]`, `a, b`, кавычки и пробелы вокруг. */
const scalars = (raw: string): string[] =>
  raw
    .replace(/[[\]]/g, '')
    .split(',')
    .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
    .filter(Boolean);

/**
 * Блок YAML по пути ключей: спуск по отступам, children строками.
 *
 * @remarks
 * Без регулярок по значению: блок находится по строке `key:` на своём
 * отступе, кончается первой строкой, вернувшейся на отступ выше (комментарии
 * и пустые строки блок не заканчивают).
 */
const block = (yaml: string, path: string[]): string[] => {
  const lines = yaml.split('\n');
  let from = 0;
  for (let depth = 0; depth < path.length; depth += 1) {
    const prefix = `${' '.repeat(depth * 2)}${path[depth]}:`;
    const at = lines.findIndex((line, i) => i >= from && line.startsWith(prefix));
    if (at === -1) return [];
    from = at + 1;
    if (depth === path.length - 1) {
      const out: string[] = [];
      for (let i = from; i < lines.length; i += 1) {
        const line = lines[i] ?? '';
        if (
          line.trim() !== '' &&
          !line.startsWith(' '.repeat((depth + 1) * 2)) &&
          !line.trimStart().startsWith('#')
        ) {
          break;
        }
        out.push(line);
      }
      return out;
    }
  }
  return [];
};

/** Ветки триггера: inline `[a, b]` или dashed-список. */
const branches = (yaml: string, trigger: string): string[] => {
  const lines = block(yaml, ['on', trigger]).map((line) => line.trim());
  const at = lines.findIndex((line) => line.startsWith('branches:'));
  if (at === -1) return [];
  const inline = (lines[at] ?? '').slice('branches:'.length).trim();
  if (inline) return scalars(inline);
  return lines
    .slice(at + 1)
    .filter((line) => line.startsWith('- '))
    .flatMap((line) => scalars(line.slice(2)));
};

/*
  Фикстуры - выжимка контракта из живых workflow (сами живые файлы сверяются
  ниже, где они лежат - в template-репо).
*/
const CI_TRIGGERS = `name: CI

on:
  # PR приземляются в dev (промоутером служит promote.yml). Прямой push на dev
  # чеков не запускает: правила несёт PR, fast-forward сохраняет прогоны.
  push:
    branches: [main]
  pull_request:
    branches: [dev, trunk, main]

jobs:
  typecheck-test:
    runs-on: ubuntu-latest
`;

const SIGNATURES = `name: Signatures

on:
  push:
    branches: [dev, trunk, main]
  workflow_dispatch:
`;

const PROMOTE = `name: Promote

on:
  workflow_dispatch:
    inputs:
      source:
        required: true
        default: dev
      target:
        required: true
        default: main
      reconcile:
        type: boolean
        default: false

jobs:
  promote:
    name: Check and fast-forward
    steps:
      - name: Условия переноса на голове source
        run: |
          bash "$GITHUB_WORKSPACE/scripts/wait-for-checks.sh" "$GITHUB_REPOSITORY" "$TARGET" "$SOURCE" 40

      - name: Fast-forward приёмника
        run: |
          git merge --ff-only "$src"

  deploy:
    name: Deploy site
    needs: promote
    if: needs.promote.outputs.target == 'main' && needs.promote.outputs.moved == 'true'
    steps:
      - run: gh workflow run deploy.yml -R "$GITHUB_REPOSITORY" --ref main
`;

describe('разбор триггеров', () => {
  it.each([
    ['inline-список', 'branches: [dev, trunk, main]', ['dev', 'trunk', 'main']],
    ['dashed-список', 'branches:\n      - main\n      - dev', ['main', 'dev']],
    ['кавычки и пробелы', `branches: [ 'main' , "dev" ]`, ['main', 'dev']],
  ])('%s разбирается в список веток', (_name, snippet, want) => {
    const yaml = `on:\n  push:\n    ${snippet}\n`;
    expect(branches(yaml, 'push')).toEqual(want);
  });

  it('нет триггера - пустой список', () => {
    expect(branches('on:\n  workflow_dispatch:\n', 'push')).toEqual([]);
  });

  it('комментарии между ключами не ломают спуск по блокам', () => {
    const yaml = `on:\n  # между триггерами бывают комментарии\n  push:\n    branches: [main]\n\njobs: {}\n`;
    expect(branches(yaml, 'push')).toEqual(['main']);
  });
});

describe('контракт трёхветочной схемы (по фикстурам - самодостаточно)', () => {
  it('PR-гейт на все три ветки, push остался только на main', () => {
    expect(branches(CI_TRIGGERS, 'pull_request')).toEqual(['dev', 'trunk', 'main']);
    expect(branches(CI_TRIGGERS, 'push')).toEqual(['main']);
  });

  it('promote проверяет голову source до ff и двигает только fast-forward', () => {
    expect(PROMOTE.indexOf('scripts/wait-for-checks.sh')).toBeGreaterThan(-1);
    expect(PROMOTE.indexOf('scripts/wait-for-checks.sh')).toBeLessThan(
      PROMOTE.indexOf('git merge --ff-only'),
    );
    expect(PROMOTE).toContain('merge --ff-only');
  });

  it('выкладку main дёргает promote сам, только когда main реально сдвинулся', () => {
    expect(PROMOTE).toContain('gh workflow run deploy.yml');
    expect(PROMOTE).toContain("needs.promote.outputs.target == 'main'");
    expect(PROMOTE).toContain("needs.promote.outputs.moved == 'true'");
  });

  it('signatures следит за приземлением на все три ветки', () => {
    expect(branches(SIGNATURES, 'push')).toEqual(['dev', 'trunk', 'main']);
  });
});

describe('живые файлы шаблона', () => {
  const WORKFLOWS = resolve(__dirname, '../../../../.github/workflows');
  const real = (name: string): string | null =>
    existsSync(resolve(WORKFLOWS, name)) ? readFileSync(resolve(WORKFLOWS, name), 'utf8') : null;

  // ci.yml ездит в инстансы (mirror), поэтому живой файл есть везде.
  const ci = readFileSync(resolve(WORKFLOWS, 'ci.yml'), 'utf8');
  it('ci.yml: гейты на месте и гоняют тесты пакетов', () => {
    expect(branches(ci, 'pull_request')).toEqual(['dev', 'trunk', 'main']);
    expect(branches(ci, 'push')).toEqual(['main']);
    expect(ci).toContain('typecheck-test:');
    expect(ci).toContain('pnpm -r test');
  });

  const promote = real('promote.yml');
  it.skipIf(!promote)('promote.yml: перенос без переписывания истории', () => {
    const yaml = promote as string;
    expect(yaml).toContain('workflow_dispatch:');
    expect(yaml).toContain('workflow_call:');
    expect(yaml.indexOf('scripts/wait-for-checks.sh')).toBeLessThan(
      yaml.indexOf('git merge --ff-only'),
    );
    expect(yaml).toContain('gh workflow run deploy.yml');
    expect(yaml).toContain("needs.promote.outputs.target == 'main'");
    expect(yaml).toContain("needs.promote.outputs.moved == 'true'");
  });

  const signatures = real('signatures.yml');
  it.skipIf(!signatures)('signatures.yml: подпись коммита не теряется', () => {
    const yaml = signatures as string;
    expect(branches(yaml, 'push')).toEqual(['dev', 'trunk', 'main']);
    expect(yaml).toContain('scripts/check-signatures.sh');
    expect(yaml).toContain('fetch-depth: 0');
  });
});
