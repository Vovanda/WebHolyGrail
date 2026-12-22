import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

/**
 * Слияние зон общего 00-limits.conf (scripts/lib/limits-merge.sh).
 *
 * @remarks
 * Тест держит правила слияния, от которых зависят живые сайты VPS:
 * - существующие зоны и limit_req_status не дублируются (слияние - тождество);
 * - имя зоны матчится целиком: дефис и подчёркивание - часть имени, и близкое
 *   имя (media против media-files) чужую зону не подменяет;
 * - комментарии с упоминанием zone= объявлением не считаются ни в шаблоне,
 *   ни в current - раньше они молча подавляли дописывание;
 * - чужие строки current сохраняются байт в байт, недостающее - в хвост.
 */
const LIB = resolve(__dirname, '../../scripts/lib/limits-merge.sh');

const dir = mkdtempSync(resolve(tmpdir(), 'limits-merge-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Пишет шаблон в файл во временную папку и сливает с current как есть. */
const merge = (template: string, current: string): string => {
  const file = resolve(dir, `t-${Math.random().toString(36).slice(2)}.conf`);
  const cur = resolve(dir, `c-${Math.random().toString(36).slice(2)}.conf`);
  writeFileSync(file, template);
  writeFileSync(cur, current);
  return execFileSync('bash', [LIB, file, cur], { encoding: 'utf8' });
};

const zone = (name: string): string =>
  `limit_req_zone $binary_remote_addr zone=${name}:10m rate=30r/s;\n`;

describe('limits-merge: слияние зон общего 00-limits.conf', () => {
  it('пустой VPS-файл получает все зоны и limit_req_status из шаблона', () => {
    const template = zone('hls') + zone('api_files') + 'limit_req_status 429;\n';
    expect(merge(template, '')).toBe(template);
  });

  it('существующие зоны и статус не дублируются: слияние - тождество', () => {
    const current = zone('hls') + zone('api_files') + 'limit_req_status 429;\n';
    expect(merge(current, current)).toBe(current);
  });

  it.each([
    ['media-files', 'media'],
    ['media_files', 'media'],
    ['hls-low', 'hls'],
  ])('близкое имя не подменяет точное: %s не подавляется %s', (name, other) => {
    const current = zone(other);
    expect(merge(zone(name), current)).toBe(current + zone(name));
  });

  it.each([['media-files'], ['media_files'], ['hls']])(
    'зона матчится по полному имени и не дублируется: %s',
    (name) => {
      const current = zone(name);
      expect(merge(zone(name), current)).toBe(current);
    },
  );

  it('комментарий с упоминанием zone= не считается объявлением в шаблоне', () => {
    const commented = '# зона для видео: zone=hls:10m - описана в README\n';
    expect(merge(commented, '')).toBe('');
  });

  it('комментарий с упоминанием zone= в current не подавляет дописывание', () => {
    const current = '# здесь будет зона hls: пока не заведена\n';
    expect(merge(zone('hls'), current)).toBe(current + zone('hls'));
  });

  it('чужие строки current сохраняются байт в байт, недостающая зона - в хвост', () => {
    const current = '# лимиты VPS\n' + zone('api_files') + '\nserver_tokens off;\n';
    expect(merge(zone('hls'), current)).toBe(current + zone('hls'));
  });

  it('объявление с хвостовым комментарием переносится байт в байт', () => {
    const line = 'limit_req_zone $binary_remote_addr zone=hls:10m rate=30r/s; # видео\n';
    expect(merge(line, '')).toBe(line);
  });

  it('current без завершающего перевода строки: между блоками вставляется перевод', () => {
    const current = zone('api_files').trimEnd();
    expect(merge(zone('hls'), current)).toBe(current + '\n' + zone('hls'));
  });

  it('хвостовые переводы строк нормализуются к одному: повторный прогон стабилен', () => {
    const once = merge(zone('hls'), '');
    expect(merge(zone('hls'), once)).toBe(once);
    expect(once.endsWith('\n')).toBe(true);
    expect(once.endsWith('\n\n')).toBe(false);
  });

  it('повторный прогон по своему же выводу ничего не добавляет (идемпотентность)', () => {
    const template = zone('hls') + 'limit_req_status 429;\n';
    const once = merge(template, '');
    expect(merge(template, once)).toBe(once);
  });
});
