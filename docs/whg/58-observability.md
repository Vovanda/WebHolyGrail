# Наблюдаемость, логи и телеметрия (ADR-009)

В Web Holy Grail из коробки встроен единый стандарт структурированного логирования, перехвата ошибок, покомпонентного `/api/health`, клиентской телеметрии без кук и двухуровневого алертинга.

## Три потока JSON-логов

Ядро живёт в `contracts/src/observability/` (без `node:*` зависимостей, работает в Edge, Node и браузере). Все серверные записи идут в `stdout` в формате JSON (или `pretty` для локальной разработки) со строгим разделением потоков:

| Поток        | Сервис                                | Что пишет                                                                                                                                                                                                                                                                                                                                                |
| ------------ | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `client-ux`  | `client` (`POST /internal/telemetry`) | Ошибки `error.tsx` / `global-error.tsx`, `window.onerror`, `unhandledrejection`, `MediaReveal` (`error`/`slow`), битые якоря `SmoothJump`, ошибки HLS-ключей, Core Web Vitals (`TTFB`/`FCP`/`LCP`/`INP`/`CLS`), `route_change`, воронка (`form_submit`, `cart_*`, `checkout_submit`, `invoice_*`, `access_redeem`, `catalog_search`, клики по контактам) |
| `client-ssr` | `client` (Next.js SSR)                | `instrumentation.ts` (`onRequestError`), `cmsFetch` (`warn > 300ms`, `error` на 5xx/обрыв), `FALLBACK_SITE_SETTINGS`, медленный `RootLayout > 800ms`                                                                                                                                                                                                     |
| `cms`        | `cms` (Payload)                       | `instrumentation.ts` (`onRequestError`), деградации `/api/health`, медленный `resolveSiteNavigation > 300ms`, аудит мутаций (`page_publish`, `settings_update`, `toggle_change`)                                                                                                                                                                         |

### Канонические поля записи

`ts`, `level` (`debug` | `info` | `warn` | `error`), `stream`, `service`, `site`, `module`, `component`, `event`, `message`, `correlation_id`, `route`, `status`, `durationMs`, `repeat_count`, `repeat_first_ts`, `repeat_last_ts`, `repeat_rate_s`, `error`, `meta`.

Сквозной `X-Request-Id` генерируется на `nginx` (`$whg_request_id` в `deploy/proxy-stack/nginx/nginx.conf`), пробрасывается через `src/client/src/middleware.ts` и `cmsFetch` до `src/cms`, и возвращается клиенту в заголовке ответа.

### Маскировка и дедупликация

- Форматтер (`contracts/src/observability/redact.ts`) до сериализации заменяет на `[REDACTED]` PEM-ключи, пароли в URI, заголовки `Bearer`/`Basic`, JWT, токены провайдеров (`sk-*`, `AIza*`, `gh*`, `re_*`, Telegram bot token), значения чувствительных ключей (`password`, `secret`, `token`, `email`, `phone`, `cookie` и т. п.) и значения секретных env-переменных.
- `LogDeduplicator` (LRU 256 ключей) пропускает первое событие сразу, а повторы с тем же нормализованным отпечатком схлопывает в сводку с `repeat_count` и `repeat_rate_s`.

## Переменные окружения и флаги

| Переменная / флаг                                             | По умолчанию                              | Назначение                                                                           |
| ------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------ |
| `WHG_LOG_LEVEL`                                               | `info`                                    | Общий минимальный уровень логов (`debug`/`info`/`warn`/`error`)                      |
| `WHG_LOG_LEVEL_CLIENT_UX`                                     | из `WHG_LOG_LEVEL`                        | Уровень потока `client-ux`                                                           |
| `WHG_LOG_LEVEL_CLIENT_SSR`                                    | из `WHG_LOG_LEVEL`                        | Уровень потока `client-ssr`                                                          |
| `WHG_LOG_LEVEL_CMS`                                           | из `WHG_LOG_LEVEL`                        | Уровень потока `cms`                                                                 |
| `WHG_LOG_FORMAT`                                              | `json`                                    | `json` для продакшена, `pretty` для локальной отладки                                |
| `WHG_ALERT_TELEGRAM_BOT_TOKEN` / `WHG_ALERT_TELEGRAM_CHAT_ID` | пусто                                     | Доставка алертов Уровня 1 в Telegram владельца                                       |
| `WHG_ALERT_WEBHOOK_URL`                                       | пусто                                     | Доставка алертов Уровня 1 на HTTP webhook                                            |
| `WHG_TELEMETRY_INGEST_KEY`                                    | HMAC от `PAYLOAD_SECRET`                  | Ключ внутреннего транспорта `client -> cms` (`POST /api/observability/ingest`)       |
| `WHG_TELEMETRY_DB_PATH`                                       | рядом с `DATABASE_URI` (`*.telemetry.db`) | Путь к отдельной SQLite WAL базе телеметрии                                          |
| `feature-toggles`: `telemetry.enabled`                        | `true`                                    | Включение базовой клиентской телеметрии P1                                           |
| `feature-toggles`: `telemetry.extended`                       | `false`                                   | Включение опциональных сигналов P2 (`scroll_depth`, `rage_click`, `longtask > 50ms`) |

## Покомпонентный `/api/health`

- `GET /api/health` на `cms` проверяет `sqlite`, `s3` (если задан `S3_BUCKET`) и `mail` (конфигурация) с жёстким таймаутом `1000ms` на каждый чек (`ok` / `timeout` / `disabled` / `down: причина`).
- `GET /api/health` на `client` сохраняет R10-совместимые поля (`ok`, `sha`, `fullSha`, `builtAt`, `color`, `hostname`, `now`) и добавляет `status` (`ok` / `degraded`) и `components` (`cms`, `sqlite`, `s3`, `mail`). По умолчанию отдаёт `200` для blue-green liveness; `GET /api/health?strict=1` отдаёт `503` при `status !== 'ok'`.

## `/internal/telemetry` и безкуковая аналитика

- `POST /internal/telemetry` принимает батчи до 50 событий (`application/json` и `text/plain` для `navigator.sendBeacon`), проверяет same-origin (`403`), лимит тела `32 КБ` (`413`), rate-limit `60 req / 60s` по IP (`429` + `Retry-After`) и схему (`400`).
- В `contracts` и `AnalyticsScripts` поддержаны безкуковые провайдеры `umami` и `rybbit` (с полем `scriptUrl`): они грузятся сразу без cookie-баннера по 152-ФЗ (схема UI-формы админки `SiteSettings` расширяется при подключении внешнего провайдера).

## Встроенный дашборд `/admin/observability`

Каждый сайт из коробки содержит экран `/admin/observability` (группа «Настройки» -> «Наблюдаемость»):

- **Изолированная база `*.telemetry.db`** (SQLite WAL): не трогает `site.db`, не требует миграций Payload и не мешает бэкапам.
- **Срезы периода:** `24ч`, `7д`, `30д`, `90д`, `1 год`. Сырые записи хранятся `rawRetentionDays` (по умолчанию `30` дней, настраивается от `1` до `730`, лимит размера `10–2048` МБ), а лёгкие суточные агрегаты `telemetry_daily` хранятся `dailyRetentionDays` (по умолчанию `365` дней, до `5` лет).
- **Блоки экрана:** живой статус `/api/health`, динамика событий по дням, Core Web Vitals (`LCP`, `INP`, `CLS`, `TTFB`, `FCP`, `route_change`, p50/p95 и медленные страницы), воронка (формы, корзина, заказы, счета, коды доступа, пустые поиски по каталогу), фильтруемый журнал логов и форма политики хранения (изменение и ручная очистка — только для `admin`).
- **Ручки API:** `POST /api/observability/ingest` (внутренний ключ), `GET /api/observability/summary`, `GET /api/observability/events` (редакторы), `PATCH /api/observability/config` и `POST /api/observability/prune` (администраторы).

## Стек для VPS (VictoriaLogs + Vector + Umami), алерты и стресс-тест

- В `deploy/prod/compose.bluegreen.yml` для `cms` и `client` включён `logging: driver: json-file` (`max-size: 10m`, `max-file: 3`).
- Готовый стек для VPS-флота: `deploy/observability/docker-compose.yml` (`VictoriaLogs` + `Vector` + `Umami` + `PostgreSQL`), конфиг `deploy/observability/vector.toml` и инструкция `deploy/observability/README.md`.
- Готовые правила для `vmalert` поверх `VictoriaLogs`: `deploy/observability/vmalert-rules.yml`.
- Воспроизводимый профиль стресс-теста `Grafana k6`: `deploy/observability/k6-smoke.js`.
