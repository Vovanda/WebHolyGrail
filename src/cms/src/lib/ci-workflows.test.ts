import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { classifyChanges } from '../../../../scripts/lib/ci-scope.mjs';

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
 * Живые workflow сверяются там, где они лежат: ci.yml едет в инстансы, а
 * promote/signatures остаются в template-репо - там их проверки пропускаются,
 * ENOENT в инстансе нет.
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

describe('живые файлы шаблона', () => {
  const WORKFLOWS = resolve(__dirname, '../../../../.github/workflows');
  const real = (name: string): string | null =>
    existsSync(resolve(WORKFLOWS, name)) ? readFileSync(resolve(WORKFLOWS, name), 'utf8') : null;

  // ci.yml ездит в инстансы (mirror), поэтому живой файл есть везде.
  const ci = readFileSync(resolve(WORKFLOWS, 'ci.yml'), 'utf8');
  it('ci.yml: гейты на месте и гоняют тесты пакетов, сборку, Bruno и Playwright', () => {
    expect(branches(ci, 'pull_request')).toEqual(['dev', 'trunk', 'main']);
    expect(branches(ci, 'push')).toEqual(['main']);
    expect(ci).toContain('changes:');
    expect(ci).toContain('typecheck-test:');
    expect(ci).toContain('build-api-e2e:');
    expect(ci).toContain('gitleaks');
    expect(ci).toContain('prettier --check');
    expect(ci).toContain('pnpm -r test -- --coverage');
    expect(ci).toContain('pnpm --filter client run build');
    expect(ci).toContain('pnpm test:api:ci');
    expect(ci).toContain('PLAYWRIGHT_WEBKIT=1');
  });

  it.each([
    { files: ['docs/whg/61-ci-pipeline.md', 'README.md'], code: false, matched: [] },
    { files: ['docs\\кириллица.md', '.vscode/settings.json', 'LICENSE'], code: false, matched: [] },
    { files: ['.agents/skills/whg-plan/SKILL.md', 'design/mock.png'], code: false, matched: [] },
    {
      files: ['docs/whg/61-ci-pipeline.md', 'src/client/src/app/page.tsx'],
      code: true,
      matched: ['src/client/src/app/page.tsx'],
    },
    { files: ['docs-extra/a.ts'], code: true, matched: ['docs-extra/a.ts'] },
    { files: ['README.md.ts'], code: true, matched: ['README.md.ts'] },
    { files: ['.github/workflows/ci.yml'], code: true, matched: ['.github/workflows/ci.yml'] },
    { files: ['package.json'], code: true, matched: ['package.json'] },
    {
      files: ['tests/api/01-smoke/01-client-health.bru'],
      code: true,
      matched: ['tests/api/01-smoke/01-client-health.bru'],
    },
    { files: [], code: true, matched: [] },
    { files: ['   '], code: true, matched: [] },
  ])('classifyChanges($files) -> code=$code', ({ files, code, matched }) => {
    const res = classifyChanges(files);
    expect(res.code).toBe(code);
    expect(res.docsOnly).toBe(!code);
    expect(res.matchedCodeFiles).toEqual(matched);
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
