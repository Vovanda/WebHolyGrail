# API-тесты на Bruno (`tests/api/`)

Живая коллекция HTTP-запросов и автотестов в открытом текстовом формате `.bru` по [ADR-008](../adr/008-testing-strategy.md). Открывается в десктопном Bruno GUI для ручной отладки и запускается через `@usebruno/cli` в локальном QA и PR CI без облачных аккаунтов.

## Структура

```text
tests/api/
  bruno.json
  environments/
    local.bru          # локальный QA-стенд (localhost:3000 / :3001)
    ci.bru             # эфемерный стенд в PR CI поверх seed:qa
    prod-readonly.bru  # только read-only smoke и безопасные проверки на проде
  01-smoke/            # 200/404, /api/health, /internal/navigation/slots, robots/sitemap
  02-security/         # 403/400/413 телеметрии, allowlist прокси, черновики 404, закрытые коллекции, ключи HLS
  03-scenarios/        # сквозные цепочки: код QA2027 -> ключ 16B, заказ -> просмотр -> отмена, заявка, телеметрия 202
```

## Запуск

Подготовьте и поднимите QA-стенд (см. [59-qa-stand.md](./59-qa-stand.md)):

```bash
pnpm qa:prepare
```

Запуск коллекции:

```bash
# Полный прогон против локального QA-стенда (01-smoke + 02-security + 03-scenarios)
pnpm test:api

# Прогон в PR CI
pnpm test:api:ci

# Read-only post-deploy smoke против прода (переопределить URL при необходимости)
pnpm test:api:prod -- --env-var clientUrl=https://example.com --env-var siteOrigin=https://example.com
```

## Защита прода (`prod-readonly`)

Раннер `scripts/run-bruno.mjs` не полагается на внимательность оператора:

1. При `--env prod-readonly` (в любом регистре или виде пути) автоматически добавляется `--tags readonly` - запускаются только немодифицирующие запросы, явно помеченные тегом `readonly`.
2. Попытка передать `03-scenarios`, другой тег, `--tags` без значения, `--exclude-tags`, `--env-file`, `--global-env` или повторный `--env` немедленно завершается ошибкой.
3. Потоковый лимит `429` и конкурентные гонки намеренно проверяются в `Vitest` (чтобы не загрязнять окна лимитов на живом стенде); базовый Bruno-контур покрывает `400`/`403`/`404`/`413` и сквозные цепочки.

## Синхронизация и доменные тесты

Каталог `tests/api/` размечен в `template-registry.tsv` как `overlay`, а `tests/api/environments/prod-readonly.bru` - как `skip` (рядом лежит `prod-readonly.bru.example`): базовые `.bru`-проверки приезжают при обновлении шаблона, а доменные проверки сайта и его прод-домен в `prod-readonly.bru` не затираются (R10). При добавлении нового HTTP-эндпоинта в `src/cms` или `src/client/src/app/internal/` добавьте соответствующие `.bru`-файлы в `01-smoke/` и `02-security/`.
