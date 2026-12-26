#!/usr/bin/env node
/**
 * Кроссплатформенный запуск API-тестов Bruno (`tests/api/`).
 *
 * Примеры:
 *   pnpm test:api                          # локальный QA-стенд (все папки)
 *   pnpm test:api:ci                       # эфемерный стенд в PR CI
 *   pnpm test:api:prod                     # только read-only smoke/security на prod
 *   node scripts/run-bruno.mjs 01-smoke    # одна папка
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildBrunoArgs } from './lib/bruno-args.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = resolve(__dirname, '..');
const COLLECTION_DIR = resolve(ROOT, 'tests/api');

const require = createRequire(import.meta.url);
const BRU_JS = require.resolve('@usebruno/cli/bin/bru.js');

const { env, args } = buildBrunoArgs(process.argv.slice(2));
console.log(`→ bruno (${env}): bru ${args.join(' ')}`);

// Запускаем bru.js напрямую через Node без shell: безопасно при пробелах и спецсимволах на Windows.
const res = spawnSync(process.execPath, [BRU_JS, ...args], {
  cwd: COLLECTION_DIR,
  stdio: 'inherit',
});

if (res.error) {
  console.error(res.error.message);
  process.exit(1);
}

process.exit(res.status ?? 1);
