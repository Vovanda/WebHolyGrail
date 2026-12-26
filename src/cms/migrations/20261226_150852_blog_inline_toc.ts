// @safe-bluegreen — expand-only: добавляет флаг showInlineToc в SiteSettings.blog и Articles.displayOverrides
import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-sqlite';

import { addColumnIfMissing, hasColumn, hasTable } from '../src/lib/migrations/columns';

export async function up({ db }: MigrateUpArgs): Promise<void> {
  if (await hasTable(db, 'articles')) {
    await addColumnIfMissing(db, 'articles', 'display_overrides_show_inline_toc', 'integer');
  }
  if (await hasTable(db, '_articles_v')) {
    await addColumnIfMissing(
      db,
      '_articles_v',
      'version_display_overrides_show_inline_toc',
      'integer',
    );
  }
  if (await hasTable(db, 'site_settings')) {
    await addColumnIfMissing(db, 'site_settings', 'blog_show_inline_toc', 'integer DEFAULT false');
  }
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  if (
    (await hasTable(db, 'articles')) &&
    (await hasColumn(db, 'articles', 'display_overrides_show_inline_toc'))
  ) {
    await db.run(sql`ALTER TABLE \`articles\` DROP COLUMN \`display_overrides_show_inline_toc\`;`);
  }
  if (
    (await hasTable(db, '_articles_v')) &&
    (await hasColumn(db, '_articles_v', 'version_display_overrides_show_inline_toc'))
  ) {
    await db.run(
      sql`ALTER TABLE \`_articles_v\` DROP COLUMN \`version_display_overrides_show_inline_toc\`;`,
    );
  }
  if (
    (await hasTable(db, 'site_settings')) &&
    (await hasColumn(db, 'site_settings', 'blog_show_inline_toc'))
  ) {
    await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`blog_show_inline_toc\`;`);
  }
}
