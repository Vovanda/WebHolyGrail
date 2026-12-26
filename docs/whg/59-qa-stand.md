# Локальный и CI QA-стенд (`seed:qa`)

Единый воспроизводимый стенд для локального смока, API-тестов (`Bruno`) и браузерного регресса (`Playwright`), принятый в [ADR-008](../adr/008-testing-strategy.md). Работает полностью автономно - без `Infisical`, `Docker` и внешнего `MinIO`.

## Быстрый старт

1. Применить миграции и наполнить QA-базу (`src/cms/data/qa.db`):

```bash
pnpm qa:prepare
```

Повторный запуск `pnpm seed:qa` идемпотентен: существующие записи находятся по уникальному ключу (`slug`, `alt`, `caption`, `code`) и не дублируются.

2. Поднять локальный стенд поверх `qa.db` без `Infisical`, `.env.local` и `S3`:

```bash
NO_INFISICAL=1 NO_DOTENV=1 DATABASE_URI=file:./data/qa.db \
  PAYLOAD_SECRET=PLACEHOLDER_QA_SECRET_EXAMPLE_32CH \
  NEXT_PUBLIC_CMS_URL=http://localhost:3001 \
  S3_BUCKET= ./dev.sh
```

При пустом `S3_BUCKET` CMS хранит загруженные файлы локально в `src/cms/media/` и отдаёт их по `/api/media/file/<filename>`, а `/api/health` сообщает `s3: disabled`.

> **Защита от случайного запуска на prod:** `seed:qa` отказывается работать при `NODE_ENV=production` (без `ALLOW_QA_SEED=1`) и с БД, имя файла которой не содержит `qa`/`test` и не `:memory:` (без `ALLOW_QA_SEED_ANY_DB=1`). Скрипт и `qa-stand.spec.ts` относятся к зоне `skip` upstream-шаблона (в downstream-сайты синхронизацией не переносятся).

## Что создаёт `seed:qa`

Все данные явно тестовые (`test-do-not-use`, префикс `qa-`):

- **Администратор:** `qa@example.com` / `qa-password-123` (переопределяется через `ADMIN_INITIAL_EMAIL` / `ADMIN_INITIAL_PASSWORD`).
- **Переключатели:** включены все 6 модулей (`forms`, `shop`, `blog`, `access`, `specialists`, `social`), `ui.smoothJump`, `telemetry.enabled`, `video.layout.vendor`.
- **Медиа без MinIO:** локальные SVG и 4 JPEG из `seed/whg-landing/assets/`, синтетический PDF (`qa-spec.pdf`), открытое и закрытое видео (`hls.status = 'ready'` и завёрнутый `hls.secret`, без запуска очереди `ffmpeg`).
- **Доступ к видео:** плейлист, доступ и многоразовый код `QA2027` (`maxUses: 100`) для проверки `403 -> redeem -> 200` на `/api/video/:id/key`.
- **Блог:** 2 автора (`qa-editor`, `qa-architect`), 4 тега, 3 серии (публичная `qa-series`, скрытая `qa-hidden-series` с `hideFromBlogFeed=true`, черновик `qa-draft-series`) и 5 статей (длинная статья с `h2`/`h3` для оглавления, вторая в серии, скрытая, отдельная и черновик `qa-draft-post`).
- **Магазин:** иерархия разделов `qa-kits -> qa-modules` с характеристиками (`enum`/`number`/`bool`) и 4 позиции (обычная, акционная, штучная `stock: 1`, по запросу `howToBuy: request`).
- **Специалисты:** 2 города (`qa-omsk`, `qa-novosibirsk`) и 2 специалиста (`qa-anna` принимает клиентов, `qa-dmitry` занят).
- **Страницы и FAQ:** 2 FAQ-группы, главная с якорными секциями и фоном, `/roadmap` (`Timeline`), `/docs` + `/docs/getting-started` + `/docs/architecture`, `/faq`, `/privacy` (с заполненным `SiteSettings.personalData`), `/cart`, `/qa-media` (`Carousel` + `Gallery` + `DocumentList`), `/qa-forms` (`RequestForm`), `/qa-specialists` (`SpecialistDirectory`) и черновик `/qa-draft` (`404` для гостя).
- **Навигация:** меню `main` (динамические `pages:prefix`, `blog:threads`, `shop:sections` + подменю на 14 пунктов `> 12`) и `footer`.

## Проверки

```bash
pnpm --filter cms test -- src/seed/qa/helpers.test.ts
QA_STAND=1 pnpm --filter client exec playwright test playwright/qa-stand.spec.ts
```
