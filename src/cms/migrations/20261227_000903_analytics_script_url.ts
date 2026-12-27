// @safe-bluegreen - expand-only: добавляется nullable-колонка script_url, старый код её не читает.
import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite';

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`site_settings_analytics_counters\` ADD \`script_url\` text;`);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`site_settings_analytics_counters\` DROP COLUMN \`script_url\`;`);
}
