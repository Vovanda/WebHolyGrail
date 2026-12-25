// @safe-bluegreen — expand-only: добавляет nullable priority в pages и _pages_v и заполняет значением id
import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite';

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`pages\` ADD \`priority\` numeric;`);
  await db.run(sql`CREATE INDEX \`pages_priority_idx\` ON \`pages\` (\`priority\`);`);
  await db.run(sql`ALTER TABLE \`_pages_v\` ADD \`version_priority\` numeric;`);
  await db.run(
    sql`CREATE INDEX \`_pages_v_version_version_priority_idx\` ON \`_pages_v\` (\`version_priority\`);`,
  );
  await db.run(sql`UPDATE \`pages\` SET \`priority\` = \`id\` WHERE \`priority\` IS NULL;`);
  await db.run(
    sql`UPDATE \`_pages_v\` SET \`version_priority\` = \`parent_id\` WHERE \`version_priority\` IS NULL AND \`parent_id\` IS NOT NULL;`,
  );
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP INDEX \`pages_priority_idx\`;`);
  await db.run(sql`ALTER TABLE \`pages\` DROP COLUMN \`priority\`;`);
  await db.run(sql`DROP INDEX \`_pages_v_version_version_priority_idx\`;`);
  await db.run(sql`ALTER TABLE \`_pages_v\` DROP COLUMN \`version_priority\`;`);
}
