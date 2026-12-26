// @safe-bluegreen — expand-only: добавляет author_id в threads и фильтры по автору в блоки секций блога
import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-sqlite';

import { addColumnIfMissing, hasColumn, hasTable } from '../src/lib/migrations/columns';

const ARTICLES_SECTION_TABLES = [
  'pages_blocks_articles_section',
  '_pages_v_blocks_articles_section',
  'reusable_blocks_blocks_articles_section',
  '_reusable_blocks_v_blocks_articles_section',
  'specialists_blocks_articles_section',
] as const;

const THREADS_SECTION_TABLES = [
  'pages_blocks_threads_section',
  '_pages_v_blocks_threads_section',
  'reusable_blocks_blocks_threads_section',
  '_reusable_blocks_v_blocks_threads_section',
  'specialists_blocks_threads_section',
] as const;

export async function up({ db }: MigrateUpArgs): Promise<void> {
  if (await hasTable(db, 'threads')) {
    await addColumnIfMissing(db, 'threads', 'author_id', 'integer REFERENCES authors(id)');
    await db.run(
      sql`CREATE INDEX IF NOT EXISTS \`threads_author_idx\` ON \`threads\` (\`author_id\`);`,
    );
  }

  for (const table of ARTICLES_SECTION_TABLES) {
    if (!(await hasTable(db, table))) continue;
    await addColumnIfMissing(db, table, 'author_id', 'integer REFERENCES authors(id)');
    await db.run(
      sql.raw(
        `CREATE INDEX IF NOT EXISTS \`${table}_author_idx\` ON \`${table}\` (\`author_id\`);`,
      ),
    );
  }

  for (const table of THREADS_SECTION_TABLES) {
    if (!(await hasTable(db, table))) continue;
    await addColumnIfMissing(db, table, 'author_id', 'integer REFERENCES authors(id)');
    await addColumnIfMissing(db, table, 'include_hidden', 'integer DEFAULT false');
    await addColumnIfMissing(db, table, 'show_author', 'integer DEFAULT true');
    await db.run(
      sql.raw(
        `CREATE INDEX IF NOT EXISTS \`${table}_author_idx\` ON \`${table}\` (\`author_id\`);`,
      ),
    );
  }
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  if (await hasTable(db, 'threads')) {
    await db.run(sql`DROP INDEX IF EXISTS \`threads_author_idx\`;`);
    if (await hasColumn(db, 'threads', 'author_id')) {
      await db.run(sql`ALTER TABLE \`threads\` DROP COLUMN \`author_id\`;`);
    }
  }

  for (const table of ARTICLES_SECTION_TABLES) {
    if (!(await hasTable(db, table))) continue;
    await db.run(sql.raw(`DROP INDEX IF EXISTS \`${table}_author_idx\`;`));
    if (await hasColumn(db, table, 'author_id')) {
      await db.run(sql.raw(`ALTER TABLE \`${table}\` DROP COLUMN \`author_id\`;`));
    }
  }

  for (const table of THREADS_SECTION_TABLES) {
    if (!(await hasTable(db, table))) continue;
    await db.run(sql.raw(`DROP INDEX IF EXISTS \`${table}_author_idx\`;`));
    for (const column of ['show_author', 'include_hidden', 'author_id'] as const) {
      if (await hasColumn(db, table, column)) {
        await db.run(sql.raw(`ALTER TABLE \`${table}\` DROP COLUMN \`${column}\`;`));
      }
    }
  }
}
