import { describe, expect, it, vi } from 'vitest';
import { reservedRoute } from 'contracts';

import { normalizeAccessCode } from '../../lib/video/access-code';
import {
  QA_ACCESS_CODE,
  QA_DRAFT_PAGE_SLUG,
  QA_LARGE_SUBMENU_COUNT,
  QA_PUBLISHED_PAGE_SLUGS,
  QA_VIDEO_SECRET_PLAIN,
} from './constants';
import {
  assertSafeQaTarget,
  buildLargeSubmenu,
  buildMinimalMp4,
  buildMinimalPdf,
  buildRichDoc,
  localSqliteFilePath,
  upsertByKey,
} from './helpers';

describe('seed:qa constants & pure helpers', () => {
  it.each([...QA_PUBLISHED_PAGE_SLUGS, QA_DRAFT_PAGE_SLUG])(
    'slug страницы "%s" не пересекается с зарезервированными маршрутами модулей',
    (slug) => {
      expect(reservedRoute(slug)).toBeNull();
    },
  );

  it('QA_ACCESS_CODE соответствует Crockford Base32 (без I/L/O/U) и QA_VIDEO_SECRET_PLAIN = 16 байт', () => {
    expect(QA_ACCESS_CODE).toMatch(/^[0-9A-HJ-KM-NP-TV-Z]{6,8}$/);
    expect(normalizeAccessCode(QA_ACCESS_CODE)).toBe(QA_ACCESS_CODE);
    expect(Buffer.from(QA_VIDEO_SECRET_PLAIN, 'utf8').length).toBe(16);
  });

  it('buildRichDoc строит валидный Lexical AST с заголовками, абзацами и цитатами', () => {
    const doc = buildRichDoc([
      { kind: 'h2', text: 'Раздел 1' },
      { kind: 'h3', text: 'Подраздел 1.1' },
      { kind: 'p', text: 'Абзац' },
      { kind: 'quote', text: 'Цитата' },
    ]);
    expect(doc.root.type).toBe('root');
    expect(doc.root.children).toHaveLength(4);
    expect(doc.root.children[0]).toMatchObject({ type: 'heading', tag: 'h2' });
    expect(doc.root.children[1]).toMatchObject({ type: 'heading', tag: 'h3' });
    expect(doc.root.children[2]).toMatchObject({ type: 'paragraph' });
    expect(doc.root.children[3]).toMatchObject({ type: 'quote' });
  });

  it('buildMinimalMp4 и buildMinimalPdf возвращают непустые буферы с валидными сигнатурами', () => {
    const mp4 = buildMinimalMp4();
    expect(mp4.subarray(4, 8).toString('ascii')).toBe('ftyp');
    expect(mp4.includes(Buffer.from('moov', 'ascii'))).toBe(true);

    const pdf = buildMinimalPdf('Test (Кириллица)\nLine2');
    const text = pdf.toString('utf8');
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('(Test Line2) Tj');
    expect(text).toContain('\nxref\n');
    expect(text).toContain('\nstartxref\n');
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
  });

  it('buildLargeSubmenu генерирует > 12 уникальных живых пунктов и безопасно обрабатывает 0', () => {
    const items = buildLargeSubmenu(QA_LARGE_SUBMENU_COUNT);
    expect(items.length).toBeGreaterThan(12);
    expect(new Set(items.map((i) => i.label)).size).toBe(items.length);
    expect(items.every((i) => i.href.startsWith('/'))).toBe(true);
    expect(buildLargeSubmenu(0)).toEqual([]);
  });

  it.each([
    { uri: 'file:./data/qa.db', expected: './data/qa.db' },
    { uri: 'file:./data/qa.db?mode=rwc', expected: './data/qa.db' },
    { uri: ':memory:', expected: null },
    { uri: 'file::memory:', expected: null },
    { uri: 'libsql://prod.turso.io', expected: null },
    { uri: 'https://example.com/db', expected: null },
    { uri: '', expected: null },
  ])('localSqliteFilePath("$uri") -> $expected', ({ uri, expected }) => {
    expect(localSqliteFilePath(uri)).toBe(expected);
  });

  it.each([
    { env: { NODE_ENV: 'production', DATABASE_URI: 'file:./data/qa.db' }, ok: false },
    {
      env: { NODE_ENV: 'production', ALLOW_QA_SEED: '1', DATABASE_URI: 'file:./data/qa.db' },
      ok: true,
    },
    { env: { NODE_ENV: 'development', DATABASE_URI: 'file:./data/site.db' }, ok: false },
    {
      env: {
        NODE_ENV: 'development',
        DATABASE_URI: 'file:./data/site.db',
        ALLOW_QA_SEED_ANY_DB: '1',
      },
      ok: true,
    },
    { env: { NODE_ENV: 'development', DATABASE_URI: 'file:./data/qa.db' }, ok: true },
    { env: { NODE_ENV: 'test', DATABASE_URI: ':memory:' }, ok: true },
  ])('assertSafeQaTarget блокирует prod и не-QA БД ($#)', ({ env, ok }) => {
    if (ok) {
      expect(() => assertSafeQaTarget(env)).not.toThrow();
    } else {
      expect(() => assertSafeQaTarget(env)).toThrow();
    }
  });

  it('upsertByKey идемпотентен: создаёт при отсутствии, пропускает при наличии, обновляет при force=true', async () => {
    const mockPayload = {
      find: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    };

    mockPayload.find.mockResolvedValueOnce({ docs: [] });
    mockPayload.create.mockResolvedValueOnce({ id: 42 });
    const first = await upsertByKey(mockPayload, 'tags', 'slug', 'qa-ui', { label: 'UI' });
    expect(first).toEqual({ id: 42, created: true });
    expect(mockPayload.create).toHaveBeenCalledTimes(1);

    mockPayload.find.mockResolvedValueOnce({ docs: [{ id: 42 }] });
    const second = await upsertByKey(mockPayload, 'tags', 'slug', 'qa-ui', { label: 'UI 2' });
    expect(second).toEqual({ id: 42, created: false });
    expect(mockPayload.create).toHaveBeenCalledTimes(1);
    expect(mockPayload.update).not.toHaveBeenCalled();

    mockPayload.find.mockResolvedValueOnce({ docs: [{ id: 42 }] });
    mockPayload.update.mockResolvedValueOnce({ id: 42 });
    const forced = await upsertByKey(
      mockPayload,
      'tags',
      'slug',
      'qa-ui',
      { label: 'UI 3' },
      { force: true },
    );
    expect(forced).toEqual({ id: 42, created: false });
    expect(mockPayload.update).toHaveBeenCalledTimes(1);
  });
});
