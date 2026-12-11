// @safe-bluegreen - только добавление колонок: прежняя версия их не читает.
import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-sqlite';

const BLOCK_TABLES = [
  'pages_blocks_carousel',
  '_pages_v_blocks_carousel',
  'reusable_blocks_blocks_carousel',
  '_reusable_blocks_v_blocks_carousel',
  'specialists_blocks_carousel',
];

const CARD_TABLES = [
  'pages_blocks_carousel_cards',
  '_pages_v_blocks_carousel_cards',
  'reusable_blocks_blocks_carousel_cards',
  '_reusable_blocks_v_blocks_carousel_cards',
  'specialists_blocks_carousel_cards',
];

export async function up({ db }: MigrateUpArgs): Promise<void> {
  for (const table of CARD_TABLES) {
    if (!(await hasTable(db, table))) continue;
    if (!(await hasColumn(db, table, 'image_fit'))) {
      await db.run(sql.raw(`ALTER TABLE \`${table}\` ADD \`image_fit\` text DEFAULT 'inherit';`));
    }
    if (!(await hasColumn(db, table, 'crop_focus'))) {
      await db.run(sql.raw(`ALTER TABLE \`${table}\` ADD \`crop_focus\` text DEFAULT 'auto';`));
    }
  }

  for (const table of BLOCK_TABLES) {
    if (!(await hasTable(db, table))) continue;
    if (!(await hasColumn(db, table, 'image_fit'))) {
      await db.run(sql.raw(`ALTER TABLE \`${table}\` ADD \`image_fit\` text DEFAULT 'contain';`));
    }
  }
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  for (const table of CARD_TABLES) {
    if (!(await hasTable(db, table))) continue;
    if (await hasColumn(db, table, 'image_fit')) {
      await db.run(sql.raw(`ALTER TABLE \`${table}\` DROP COLUMN \`image_fit\`;`));
    }
    if (await hasColumn(db, table, 'crop_focus')) {
      await db.run(sql.raw(`ALTER TABLE \`${table}\` DROP COLUMN \`crop_focus\`;`));
    }
  }

  for (const table of BLOCK_TABLES) {
    if (!(await hasTable(db, table))) continue;
    if (await hasColumn(db, table, 'image_fit')) {
      await db.run(sql.raw(`ALTER TABLE \`${table}\` DROP COLUMN \`image_fit\`;`));
    }
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- тип соединения задан библиотекой
async function hasTable(db: any, table: string): Promise<boolean> {
  const found = await db.run(
    sql.raw(`SELECT name FROM sqlite_master WHERE type='table' AND name='${table}' LIMIT 1;`),
  );
  return (found?.rows?.length ?? 0) > 0;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- тип соединения задан библиотекой
async function hasColumn(db: any, table: string, column: string): Promise<boolean> {
  const info = await db.run(sql.raw(`PRAGMA table_info(\`${table}\`);`));
  const rows = (info?.rows ?? []) as ReadonlyArray<{ name?: string }>;
  return rows.some((row) => row.name === column);
}
