import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { sqliteAdapter } from '@payloadcms/db-sqlite';
import Database from 'libsql';
import { describe, expect, it } from 'vitest';

import { SQLITE_BUSY_TIMEOUT_MS } from './sqlite-options';

const req = createRequire(import.meta.url);
const LIBSQL_PATH = req.resolve('libsql');

function makePayloadStub() {
  return {
    logger: {
      info: () => {},
      warn: () => {},
      error: () => {},
    },
  };
}

describe('sqliteAdapter busyTimeout', () => {
  it('шаблон payload.config.ts задаёт busyTimeout = SQLITE_BUSY_TIMEOUT_MS (15000 мс)', async () => {
    const prevSecret = process.env.PAYLOAD_SECRET;
    process.env.PAYLOAD_SECRET = prevSecret || 'test-secret-for-config-check';
    try {
      const { default: configPromise } = await import('../../payload.config');
      const resolved = await configPromise;
      const adapter = resolved.db.init({ payload: makePayloadStub() as never }) as unknown as {
        busyTimeout: number;
      };
      expect(SQLITE_BUSY_TIMEOUT_MS).toBe(15_000);
      expect(adapter.busyTimeout).toBe(SQLITE_BUSY_TIMEOUT_MS);
    } finally {
      if (prevSecret === undefined) delete process.env.PAYLOAD_SECRET;
      else process.env.PAYLOAD_SECRET = prevSecret;
    }
  });

  it('параллельная запись ждёт снятия блокировки с busyTimeout=15000 и падает при busyTimeout=0', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'whg-sqlite-busy-'));
    const dbPath = path.join(dir, 'test.db');
    const dbUrl = `file:${dbPath}`;

    const makeConnectedAdapter = async (busyTimeout: number) => {
      const entry = sqliteAdapter({
        client: { url: dbUrl },
        busyTimeout,
        push: false,
      });
      const adapter = entry.init({ payload: makePayloadStub() as never }) as unknown as {
        client: {
          execute: (sql: string) => Promise<{ rows: Array<Record<string, unknown>> }>;
          close: () => void;
        };
        connect: (opts?: { hotReload?: boolean }) => Promise<void>;
      };
      await adapter.connect({ hotReload: false });
      return adapter;
    };

    const locker = new Database(dbPath);
    let waitAdapter: Awaited<ReturnType<typeof makeConnectedAdapter>> | undefined;
    let zeroAdapter: Awaited<ReturnType<typeof makeConnectedAdapter>> | undefined;
    let holder: ChildProcess | undefined;

    try {
      locker.pragma('journal_mode = WAL');
      locker.exec('CREATE TABLE items (id INTEGER PRIMARY KEY, val TEXT);');

      waitAdapter = await makeConnectedAdapter(SQLITE_BUSY_TIMEOUT_MS);
      zeroAdapter = await makeConnectedAdapter(0);

      const pragmaRes = await waitAdapter.client.execute('PRAGMA busy_timeout;');
      const timeoutVal = Number(
        pragmaRes.rows[0]?.['timeout'] ?? Object.values(pragmaRes.rows[0] ?? {})[0],
      );
      expect(timeoutVal).toBe(SQLITE_BUSY_TIMEOUT_MS);

      // Блокировку держит отдельный процесс: busy_timeout внутри libsql блокирует
      // главный поток (event loop) того же процесса. Разблокировка по IPC 'release'
      // устраняет гонку под нагрузкой CI.
      const holderScript = `
        import { createRequire } from 'node:module';
        const Database = createRequire(import.meta.url)(process.argv[2]);
        const db = new Database(process.argv[1]);
        db.pragma('journal_mode = WAL');
        db.exec("BEGIN IMMEDIATE; INSERT INTO items (id, val) VALUES (1, 'locker');");
        process.send?.('locked');
        process.once('message', (msg) => {
          if (msg === 'release') {
            setTimeout(() => {
              db.exec('COMMIT;');
              db.close();
              process.exit(0);
            }, 250);
          }
        });
      `;
      holder = spawn(
        process.execPath,
        ['--input-type=module', '-e', holderScript, dbPath, LIBSQL_PATH],
        { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] },
      );
      await new Promise<void>((resolve, reject) => {
        let settled = false;
        holder!.once('message', () => {
          settled = true;
          resolve();
        });
        holder!.once('error', (err) => {
          if (!settled) {
            settled = true;
            reject(err);
          }
        });
        holder!.once('exit', (code) => {
          if (!settled) {
            settled = true;
            reject(new Error(`holder exited before lock with code ${code}`));
          }
        });
      });

      // Без busyTimeout встречная запись обязана мгновенно упасть с SQLITE_BUSY.
      await expect(
        zeroAdapter.client.execute("INSERT INTO items (id, val) VALUES (2, 'zero');"),
      ).rejects.toThrow(/SQLITE_BUSY|database is locked/i);

      // Отправляем сигнал release: holder снимет блокировку через ~250 мс.
      // waitAdapter обязан дождаться COMMIT и записать строку.
      const startedAt = Date.now();
      holder.send('release');
      await expect(
        waitAdapter.client.execute("INSERT INTO items (id, val) VALUES (3, 'wait');"),
      ).resolves.toBeDefined();
      expect(Date.now() - startedAt).toBeGreaterThanOrEqual(200);

      await new Promise<void>((resolve) => {
        if (!holder || holder.exitCode !== null) resolve();
        else holder.once('exit', () => resolve());
      });

      const rows = locker.prepare('SELECT id, val FROM items ORDER BY id').all() as Array<{
        id: number;
        val: string;
      }>;
      expect(rows).toEqual([
        { id: 1, val: 'locker' },
        { id: 3, val: 'wait' },
      ]);
    } finally {
      if (holder && holder.exitCode === null) {
        try {
          holder.kill();
        } catch {
          // Процесс уже завершился.
        }
      }
      for (const close of [
        () => waitAdapter?.client.close(),
        () => zeroAdapter?.client.close(),
        () => locker.close(),
      ]) {
        try {
          close();
        } catch {
          // Закрываем все соединения независимо друг от друга.
        }
      }
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // Windows libsql может освободить дескриптор чуть позже close().
      }
    }
  });
});
