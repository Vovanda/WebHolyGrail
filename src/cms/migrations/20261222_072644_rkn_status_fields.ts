// @safe-bluegreen - только добавление колонок: прежняя версия их не читает.
import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite';

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(
    sql`ALTER TABLE \`site_settings\` ADD \`personal_data_rkn_status\` text DEFAULT 'not_sent';`,
  );
  await db.run(
    sql`ALTER TABLE \`site_settings\` ADD \`personal_data_rkn_submission_number\` text;`,
  );
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`personal_data_rkn_submission_key\` text;`);
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`personal_data_rkn_status\`;`);
  await db.run(
    sql`ALTER TABLE \`site_settings\` DROP COLUMN \`personal_data_rkn_submission_number\`;`,
  );
  await db.run(
    sql`ALTER TABLE \`site_settings\` DROP COLUMN \`personal_data_rkn_submission_key\`;`,
  );
}
