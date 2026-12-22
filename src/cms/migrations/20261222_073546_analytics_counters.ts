// @safe-bluegreen - только новая пустая таблица: прежняя версия её не читает.
import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite';

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE \`site_settings_analytics_counters\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`provider\` text DEFAULT 'yandex_metrika' NOT NULL,
  	\`counter_id\` text NOT NULL,
  	\`category\` text DEFAULT 'analytics' NOT NULL,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`site_settings\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `);
  await db.run(
    sql`CREATE INDEX \`site_settings_analytics_counters_order_idx\` ON \`site_settings_analytics_counters\` (\`_order\`);`,
  );
  await db.run(
    sql`CREATE INDEX \`site_settings_analytics_counters_parent_id_idx\` ON \`site_settings_analytics_counters\` (\`_parent_id\`);`,
  );
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP TABLE \`site_settings_analytics_counters\`;`);
}
