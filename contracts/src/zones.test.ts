import { describe, expect, it } from 'vitest';

import { classify } from '../../scripts/lib/zones.mjs';

/**
 * Зоны шаблона: что едет в инстансы, а что остаётся у template-репо.
 *
 * @remarks
 * Тест держит два правила, от которых зависят живые сайты:
 * - трёхветочная машина релизов (promote, signatures, скрипты к ним) не
 *   попадает в инстанс: у него один main, выкладка идёт push-ом;
 * - файлы, которых нет в шаблоне, молча не едут никуда (skip) - новое правило
 *   в mirror уносит чужие настройки только осознанно.
 */
describe('zones: классификация файлов шаблона', () => {
  it.each([
    ['.github/workflows/promote.yml', 'skip'],
    ['.github/workflows/signatures.yml', 'skip'],
    ['scripts/wait-for-checks.sh', 'skip'],
    ['scripts/check-signatures.sh', 'skip'],
    ['src/cms/src/lib/ci-workflows.test.ts', 'skip'],
  ])('машина релизов остаётся в template-репо: %s', (rel, zone) => {
    expect(classify(rel)).toBe(zone);
  });

  it.each([
    '.github/workflows/ci.yml',
    '.github/workflows/deploy.yml',
    'scripts/zones.mjs',
    'scripts/lib/zones.mjs',
    'deploy/proxy-stack/nginx/conf.d/00-limits.conf',
    'deploy/proxy-stack/nginx/conf.d/site.conf.template',
  ])('общее едет в инстансы: %s', (rel) => {
    expect(classify(rel)).toBe('mirror');
  });

  it('файл из середины пути с тем же именем - не в skip', () => {
    expect(classify('docs/promote.yml.example')).not.toBe('skip');
  });

  it('скрипты с похожим именем - не в skip', () => {
    expect(classify('scripts/wait-for-checks.sh.bak')).toBe('mirror');
  });
});
