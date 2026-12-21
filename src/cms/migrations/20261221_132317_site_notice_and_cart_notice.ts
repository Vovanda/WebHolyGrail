// @safe-bluegreen — только добавление колонок и таблицы: старая версия их не читает.
import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite';

const SHOP_CART_TABLES = [
  'pages_blocks_shop_cart',
  '_pages_v_blocks_shop_cart',
  'reusable_blocks_blocks_shop_cart',
  '_reusable_blocks_v_blocks_shop_cart',
  'specialists_blocks_shop_cart',
];

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE IF NOT EXISTS \`site_settings_notice_links\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`label\` text NOT NULL,
  	\`href\` text NOT NULL,
  	\`external\` integer,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`site_settings\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `);
  await db.run(
    sql`CREATE INDEX IF NOT EXISTS \`site_settings_notice_links_order_idx\` ON \`site_settings_notice_links\` (\`_order\`);`,
  );
  await db.run(
    sql`CREATE INDEX IF NOT EXISTS \`site_settings_notice_links_parent_id_idx\` ON \`site_settings_notice_links\` (\`_parent_id\`);`,
  );

  for (const table of SHOP_CART_TABLES) {
    if (!(await hasTable(db, table))) continue;
    if (!(await hasColumn(db, table, 'checkout_notice'))) {
      await db.run(sql.raw(`ALTER TABLE \`${table}\` ADD \`checkout_notice\` text;`));
    }
  }

  if (await hasTable(db, 'site_settings')) {
    if (!(await hasColumn(db, 'site_settings', 'notice_text'))) {
      await db.run(sql`ALTER TABLE \`site_settings\` ADD \`notice_text\` text;`);
    }
    if (!(await hasColumn(db, 'site_settings', 'notice_tone'))) {
      await db.run(sql`ALTER TABLE \`site_settings\` ADD \`notice_tone\` text DEFAULT 'accent';`);
    }
  }
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP TABLE IF EXISTS \`site_settings_notice_links\`;`);

  for (const table of SHOP_CART_TABLES) {
    if (!(await hasTable(db, table))) continue;
    if (await hasColumn(db, table, 'checkout_notice')) {
      await db.run(sql.raw(`ALTER TABLE \`${table}\` DROP COLUMN \`checkout_notice\`;`));
    }
  }

  if (await hasTable(db, 'site_settings')) {
    if (await hasColumn(db, 'site_settings', 'notice_text')) {
      await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`notice_text\`;`);
    }
    if (await hasColumn(db, 'site_settings', 'notice_tone')) {
      await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`notice_tone\`;`);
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
