import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * Лимиты nginx proxy-stack: пачка превью поиска не режется общим /api.
 *
 * @remarks
 * Страница поиска тянет 40+ превью разом. Общий `/api` (burst=20) отдавал
 * 429, поэтому у файлов медиатеки свой счётчик. Тест держит три вещи, которые
 * легко потерять молча:
 * - слагаемое `media_files` объявлено в 00-limits.conf (иначе nginx не примет
 *   конфиг, и упадут все сайты разом);
 * - у `/api/media/file/` свой лимит с запасом больше общего, и он стоит до
 *   `location /api` (и с `^~`, чтобы регулярные локации его не перебили);
 * - общий `/api` остался строгим - мутации и всё прочее по-прежнему
 *   ограничены.
 */
const NGINX = resolve(__dirname, '../../../../deploy/proxy-stack/nginx');
const LIMITS = readFileSync(resolve(NGINX, 'conf.d/00-limits.conf'), 'utf8');
const SITE = readFileSync(resolve(NGINX, 'conf.d/site.conf.template'), 'utf8');

const zoneOf = (name: string): { rate: string; declared: boolean } => {
  const m = LIMITS.match(new RegExp(`limit_req_zone\\s+\\S+\\s+zone=${name}:\\S+\\s+rate=(\\S+);`));
  return { rate: m?.[1] ?? '', declared: Boolean(m) };
};

const location = (prefix: string): { body: string; index: number } => {
  const start = SITE.indexOf(prefix);
  if (start < 0) return { body: '', index: -1 };
  const open = SITE.indexOf('{', start);
  const close = SITE.indexOf('}', open);
  return { body: SITE.slice(start, close + 1), index: start };
};

const num = (text: string, pattern: RegExp): number => {
  const m = text.match(pattern);
  return m ? Number(m[1]) : NaN;
};

describe('лимиты nginx: файлы медиатеки против общего /api', () => {
  it('зона media_files объявлена и быстрее общей api', () => {
    const media = zoneOf('media_files');
    const api = zoneOf('api');
    expect(media.declared).toBe(true);
    expect(api.declared).toBe(false); // api объявляется в общем nginx.conf VPS
    expect(Number.parseFloat(media.rate)).toBeGreaterThan(30);
  });

  it('location /api/media/file/ свой, до общего /api и с ^~', () => {
    const media = location('location ^~ /api/media/file/');
    const api = location('location /api {');
    expect(media.index).toBeGreaterThan(-1);
    expect(api.index).toBeGreaterThan(media.index);
    expect(media.body).toContain('limit_req zone=media_files');
    expect(media.body).toContain('proxy_pass');
  });

  it('burst у медиа больше общего, общий /api остался строгим', () => {
    const media = location('location ^~ /api/media/file/');
    const api = location('location /api {');
    expect(num(media.body, /burst=(\d+)/)).toBeGreaterThan(num(api.body, /burst=(\d+)/));
    expect(num(media.body, /burst=(\d+)/)).toBeGreaterThanOrEqual(100);
    expect(api.body).toContain('limit_req zone=api burst=20');
  });

  it('каждая зона из шаблона объявлена в 00-limits.conf или общем nginx.conf', () => {
    const nginx = readFileSync(resolve(NGINX, 'nginx.conf'), 'utf8');
    const used = [...SITE.matchAll(/limit_req\s+zone=(\w+)/g)]
      .map((m) => m[1])
      .filter((z): z is string => Boolean(z));
    expect(used.length).toBeGreaterThan(0);
    for (const zone of new Set(used)) {
      const declared = zoneOf(zone).declared || nginx.includes(`zone=${zone}`);
      expect(declared, `зона ${zone} используется в шаблоне, но нигде не объявлена`).toBe(true);
    }
  });
});
