#!/usr/bin/env tsx
/**
 * Seed: qa — единая локальная и CI QA-база со всеми сущностями движка (ADR-008).
 *
 * @remarks
 * Работает автономно без Infisical и без MinIO (`S3_BUCKET=""`):
 * файлы хранятся локально в `src/cms/media/`, база SQLite — по `DATABASE_URI`
 * (по умолчанию `file:./data/qa.db`).
 *
 * Повторный запуск полностью идемпотентен: существующие записи находятся по
 * уникальному ключу (slug / alt / caption / code) и не дублируются.
 *
 * Запуск из корня репозитория:
 *   pnpm qa:prepare          # migrate + seed:qa на src/cms/data/qa.db
 *   pnpm seed:qa             # только seed:qa (DATABASE_URI/PAYLOAD_SECRET из env или дефолты QA)
 */

import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { getPayload } from 'payload';

import { createInitialAdmin } from '../minimal/createInitialAdmin.js';
import {
  QA_ADMIN_EMAIL,
  QA_ADMIN_NAME,
  QA_ADMIN_PASSWORD,
  QA_DEFAULT_PAYLOAD_SECRET,
} from './constants.js';
import { assertSafeQaTarget, localSqliteFilePath } from './helpers.js';
import { seedQaAccess } from './access.js';
import { seedQaBlog } from './blog.js';
import { seedQaMedia } from './media.js';
import { seedQaNavigationAndSettings } from './navigation.js';
import { seedQaPages } from './pages.js';
import { seedQaShop } from './shop.js';
import { seedQaSpecialists } from './specialists.js';
import { seedQaToggles } from './toggles.js';

function ensureQaEnvDefaults(): void {
  if (!process.env['DATABASE_URI']) {
    process.env['DATABASE_URI'] = 'file:./data/qa.db';
  }
  assertSafeQaTarget(process.env);
  if (!process.env['PAYLOAD_SECRET']) {
    process.env['PAYLOAD_SECRET'] = QA_DEFAULT_PAYLOAD_SECRET;
  }
  const filePath = localSqliteFilePath(process.env['DATABASE_URI']);
  if (filePath) {
    mkdirSync(dirname(resolve(filePath)), { recursive: true });
  }
}

async function main(): Promise<void> {
  ensureQaEnvDefaults();

  // Динамический импорт конфига после установки дефолтных env (DATABASE_URI/PAYLOAD_SECRET).
  const { default: config } = await import('../../payload.config.js');

  const email = process.env['ADMIN_INITIAL_EMAIL'] ?? QA_ADMIN_EMAIL;
  const password = process.env['ADMIN_INITIAL_PASSWORD'] ?? QA_ADMIN_PASSWORD;
  const name = process.env['ADMIN_INITIAL_NAME'] ?? QA_ADMIN_NAME;

  console.log(
    `→ seed:qa booting Payload (db=${process.env['DATABASE_URI']}, s3=${process.env['S3_BUCKET'] ? 'on' : 'local'})...`,
  );
  const payload = await getPayload({ config });

  const admin = await createInitialAdmin(payload, { email, password, name });
  console.log(
    admin.created
      ? `  ✓ admin created (${email}, id=${admin.id})`
      : `  · admin exists (${email}, id=${admin.id})`,
  );

  const toggles = await seedQaToggles(payload);
  console.log(`  ✓ toggles: created=${toggles.created}, updated=${toggles.updated}`);

  const media = await seedQaMedia(payload, admin.id);
  console.log(`  ✓ media: created=${media.created} (privateVideoId=${media.privateVideoId})`);

  const blog = await seedQaBlog(payload, media);
  console.log(`  ✓ blog: created=${blog.created}`);

  const shop = await seedQaShop(payload, media);
  console.log(`  ✓ shop: created=${shop.created} (offers=${shop.offerIds.length})`);

  const specialists = await seedQaSpecialists(payload, media);
  console.log(`  ✓ specialists: created=${specialists.created}`);

  const access = await seedQaAccess(payload, admin.id, media);
  console.log(`  ✓ access: created=${access.created} (code=${access.code})`);

  const pages = await seedQaPages(payload, media, shop.offerIds);
  console.log(`  ✓ pages & faq: created=${pages.created}`);

  const nav = await seedQaNavigationAndSettings(payload, media);
  console.log(`  ✓ navigation & site-settings: created=${nav.created}`);

  console.log(`\nDone. QA Admin: ${email} | Access code: ${access.code}`);
  process.exit(0);
}

main().catch((err) => {
  console.error('\nFATAL seed:qa:', err instanceof Error ? err.stack : err);
  process.exit(1);
});
