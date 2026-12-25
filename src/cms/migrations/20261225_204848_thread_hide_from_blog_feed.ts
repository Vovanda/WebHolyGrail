// @safe-bluegreen — expand-only: добавляет hide_from_blog_feed (default false) в threads
import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite';

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`threads\` ADD \`hide_from_blog_feed\` integer DEFAULT false;`);
  await db.run(
    sql`CREATE INDEX \`threads_hide_from_blog_feed_idx\` ON \`threads\` (\`hide_from_blog_feed\`);`,
  );
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP INDEX \`threads_hide_from_blog_feed_idx\`;`);
  await db.run(sql`ALTER TABLE \`threads\` DROP COLUMN \`hide_from_blog_feed\`;`);
}
