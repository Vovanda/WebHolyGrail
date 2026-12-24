/**
 * Общие параметры соединения SQLite для Payload и CLI-скриптов миграций.
 *
 * @remarks
 * `PRAGMA busy_timeout` задаётся на каждое соединение, а не сохраняется в файле
 * базы. Без него параллельная запись в рантайме или при сине-зелёной выкладке
 * мгновенно падает с `SQLITE_BUSY` / `database is locked`.
 */
export const SQLITE_BUSY_TIMEOUT_MS = 15_000;
