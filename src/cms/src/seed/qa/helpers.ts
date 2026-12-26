import type { CollectionSlug, Payload } from 'payload';

/**
 * Чистые утилиты для `seed:qa`: сборка Lexical AST, синтетические медиабуферы
 * и идемпотентный upsert записей без дублирования.
 */

type LexicalTextNode = {
  type: 'text';
  text: string;
  format: number;
  detail: number;
  mode: 'normal';
  style: '';
  version: 1;
};

type LexicalParagraphNode = {
  type: 'paragraph';
  format: '';
  indent: 0;
  version: 1;
  textFormat: 0;
  children: LexicalTextNode[];
  direction: null;
};

type LexicalHeadingNode = {
  type: 'heading';
  tag: 'h2' | 'h3';
  format: '';
  indent: 0;
  version: 1;
  children: LexicalTextNode[];
  direction: null;
};

type LexicalQuoteNode = {
  type: 'quote';
  format: '';
  indent: 0;
  version: 1;
  children: LexicalTextNode[];
  direction: null;
};

export type RichBlock =
  | { kind: 'h2' | 'h3'; text: string }
  | { kind: 'p'; text: string }
  | { kind: 'quote'; text: string };

export type RichLexicalDoc = {
  root: {
    type: 'root';
    format: '';
    indent: 0;
    version: 1;
    direction: null;
    children: Array<LexicalParagraphNode | LexicalHeadingNode | LexicalQuoteNode>;
  };
};

function makeText(text: string): LexicalTextNode {
  return { type: 'text', text, format: 0, detail: 0, mode: 'normal', style: '', version: 1 };
}

/** Собирает валидный Lexical JSON из плоского списка заголовков, абзацев и цитат. */
export function buildRichDoc(blocks: readonly RichBlock[]): RichLexicalDoc {
  return {
    root: {
      type: 'root',
      format: '',
      indent: 0,
      version: 1,
      direction: null,
      children: blocks.map((block) => {
        if (block.kind === 'h2' || block.kind === 'h3') {
          return {
            type: 'heading',
            tag: block.kind,
            format: '',
            indent: 0,
            version: 1,
            direction: null,
            children: [makeText(block.text)],
          };
        }
        if (block.kind === 'quote') {
          return {
            type: 'quote',
            format: '',
            indent: 0,
            version: 1,
            direction: null,
            children: [makeText(block.text)],
          };
        }
        return {
          type: 'paragraph',
          format: '',
          indent: 0,
          version: 1,
          textFormat: 0,
          direction: null,
          children: [makeText(block.text)],
        };
      }),
    },
  };
}

/**
 * Минимальный валидный контейнер MP4 (`ftyp` + `moov`) без бинарников в git.
 * Подходит для проверки загрузки и прав доступа к видео без ffmpeg/MinIO.
 */
export function buildMinimalMp4(): Buffer {
  const ftyp = Buffer.from([
    0x00,
    0x00,
    0x00,
    0x18, // box size 24
    0x66,
    0x74,
    0x79,
    0x70, // 'ftyp'
    0x69,
    0x73,
    0x6f,
    0x6d, // major brand 'isom'
    0x00,
    0x00,
    0x02,
    0x00, // minor version
    0x69,
    0x73,
    0x6f,
    0x6d, // compatible 'isom'
    0x6d,
    0x70,
    0x34,
    0x31, // compatible 'mp41'
  ]);
  const moov = Buffer.from([
    0x00,
    0x00,
    0x00,
    0x08, // box size 8
    0x6d,
    0x6f,
    0x6f,
    0x76, // 'moov'
  ]);
  return Buffer.concat([ftyp, moov]);
}

/** Минимальный валидный PDF 1.4 с таблицей xref/startxref для `document-list` без poppler. */
export function buildMinimalPdf(title = 'QA Document'): Buffer {
  // Type1 Helvetica без подгруженного шрифта принимает только печатный ASCII без ()\.
  const safeTitle = title.replace(/[^\x20-\x7E]|[()\\]/g, '').trim() || 'QA Document';
  const stream = `BT /F1 12 Tf 20 80 Td (${safeTitle}) Tj ET`;
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> /Contents 4 0 R >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream\nendobj\n`,
  ];

  const chunks: string[] = ['%PDF-1.4\n'];
  const offsets: number[] = [];
  let cursor = Buffer.byteLength(chunks[0]!, 'utf8');

  for (const obj of objects) {
    offsets.push(cursor);
    chunks.push(obj);
    cursor += Buffer.byteLength(obj, 'utf8');
  }

  const xrefOffset = cursor;
  chunks.push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (const offset of offsets) {
    chunks.push(`${String(offset).padStart(10, '0')} 00000 n \n`);
  }
  chunks.push(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );

  return Buffer.from(chunks.join(''), 'utf8');
}

const LARGE_SUBMENU_TARGETS = [
  { label: 'QA 01 - Медиа и галерея', href: '/qa-media' },
  { label: 'QA 02 - Формы заявок', href: '/qa-forms' },
  { label: 'QA 03 - Специалисты', href: '/qa-specialists' },
  { label: 'QA 04 - Документация', href: '/docs' },
  { label: 'QA 05 - Быстрый старт', href: '/docs/getting-started' },
  { label: 'QA 06 - Архитектура', href: '/docs/architecture' },
  { label: 'QA 07 - Дорожная карта', href: '/roadmap' },
  { label: 'QA 08 - Частые вопросы', href: '/faq' },
  { label: 'QA 09 - Лента блога', href: '/blog' },
  { label: 'QA 10 - Длинная статья', href: '/blog/qa-long-guide' },
  { label: 'QA 11 - Витрина магазина', href: '/shop' },
  { label: 'QA 12 - Корзина', href: '/cart' },
  { label: 'QA 13 - Политика данных', href: '/privacy' },
  { label: 'QA 14 - Главная стенда', href: '/' },
] as const;

/** Генерирует список подпунктов (> 12) с живыми маршрутами QA-стенда. */
export function buildLargeSubmenu(count: number): Array<{ label: string; href: string }> {
  return Array.from({ length: Math.max(0, count) }, (_, idx) => {
    const preset = LARGE_SUBMENU_TARGETS[idx];
    if (preset) return { label: preset.label, href: preset.href };
    const n = idx + 1;
    return { label: `QA ${String(n).padStart(2, '0')} - Документация`, href: '/docs' };
  });
}

/**
 * Извлекает локальный файловый путь SQLite из DATABASE_URI.
 * Возвращает null для `:memory:`, пустой строки и удалённых схем (`libsql://`, `http://`, `https://`).
 */
export function localSqliteFilePath(uri: string | undefined): string | null {
  const raw = (uri ?? '').trim();
  if (!raw || raw === ':memory:') return null;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) return null;
  const withoutScheme = raw.startsWith('file:') ? raw.slice('file:'.length) : raw;
  const clean = withoutScheme.split('?')[0]?.trim() ?? '';
  if (!clean || clean === ':memory:') return null;
  return clean;
}

/**
 * Блокирует случайный запуск `seed:qa` против prod-окружения или боевой БД.
 * Перезаписывать prod-данные, SiteSettings и заводить тестового админа нельзя.
 */
export function assertSafeQaTarget(env: Record<string, string | undefined>): void {
  if (env['NODE_ENV'] === 'production' && env['ALLOW_QA_SEED'] !== '1') {
    throw new Error(
      'seed:qa запрещён при NODE_ENV=production. Для явного запуска передайте ALLOW_QA_SEED=1.',
    );
  }

  const uri = env['DATABASE_URI'] ?? 'file:./data/qa.db';
  if (env['ALLOW_QA_SEED_ANY_DB'] === '1') return;

  const isMemory = uri === ':memory:' || uri === 'file::memory:';
  const filePath = localSqliteFilePath(uri);
  const basename = filePath ? (filePath.split(/[\\/]/).pop() ?? '') : '';
  const looksLikeQaDb = isMemory || /(^|[-_.])(qa|test)([-_.]|$)/i.test(basename);

  if (!looksLikeQaDb) {
    throw new Error(
      `seed:qa отказался писать в "${uri}": имя БД должно содержать "qa" или "test" (либо ALLOW_QA_SEED_ANY_DB=1).`,
    );
  }
}

export interface UpsertResult {
  id: number | string;
  created: boolean;
}

export interface UpsertOptions {
  draft?: boolean;
  force?: boolean;
  context?: Record<string, unknown>;
}

/**
 * Идемпотентно находит запись по уникальному полю или создаёт новую.
 * По умолчанию существующие записи не перезаписывает (`force = false`).
 */
export async function upsertByKey(
  payload: Pick<Payload, 'find' | 'create' | 'update'>,
  collection: CollectionSlug,
  keyField: string,
  keyValue: string,
  data: Record<string, unknown>,
  options: UpsertOptions = {},
): Promise<UpsertResult> {
  const findArgs: Record<string, unknown> = {
    collection,
    where: { [keyField]: { equals: keyValue } },
    limit: 1,
    overrideAccess: true,
  };
  if (options.draft !== undefined) findArgs['draft'] = true;

  const existing = await payload.find(findArgs as never);

  if (existing.docs.length > 0) {
    const doc = existing.docs[0]!;
    if (options.force) {
      const updateArgs: Record<string, unknown> = {
        collection,
        id: doc.id,
        data,
        overrideAccess: true,
      };
      if (options.draft !== undefined) updateArgs['draft'] = options.draft;
      if (options.context !== undefined) updateArgs['context'] = options.context;
      await payload.update(updateArgs as never);
    }
    return { id: doc.id, created: false };
  }

  const createArgs: Record<string, unknown> = {
    collection,
    data,
    overrideAccess: true,
  };
  if (options.draft !== undefined) createArgs['draft'] = options.draft;
  if (options.context !== undefined) createArgs['context'] = options.context;
  const created = await payload.create(createArgs as never);
  return { id: created.id, created: true };
}
