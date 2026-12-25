// @safe-bluegreen — expand-only: linkToken у заказов и получатель СБП/карты в настройках сайта
import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite';

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`orders\` ADD \`link_token\` text;`);
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`shop_sbp_recipient\` text;`);
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`shop_card_recipient\` text;`);
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`orders\` DROP COLUMN \`link_token\`;`);
  await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`shop_sbp_recipient\`;`);
  await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`shop_card_recipient\`;`);
}
