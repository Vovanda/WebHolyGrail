# Стек наблюдаемости для VPS (VictoriaLogs + Vector + Umami)

Готовый `docker-compose.yml` для централизованного сбора JSON-логов всех WHG-сайтов на одном VPS и безкуковой веб-аналитики (152-ФЗ).

Каждый сайт WHG при этом продолжает работать автономно со встроенным дашбордом `/admin/observability` на собственной `*.telemetry.db`. Этот стек нужен, когда на сервере крутится несколько сайтов и требуется межсайтовый поиск по логам (`VictoriaLogs`) и статистика визитов/источников без cookie-баннера (`Umami`).

## Развёртывание

```bash
cd /srv/observability
cp .env.example .env
# Задайте UMAMI_DB_PASSWORD и UMAMI_APP_SECRET (openssl rand -hex 32)
docker compose up -d
```

Порты `9428` (`VictoriaLogs`) и `9430` (`Umami`) слушаются строго на `127.0.0.1` (вне диапазона `3000–3199` blue-green сайтов).

## Публикация через nginx

- `VictoriaLogs` (`127.0.0.1:9428`): проксировать на служебный поддомен (например, `logs.<domain>`) строго за TLS и `auth_basic` (или VPN/IP-allowlist) — встроенной авторизации у `VictoriaLogs` нет.
- `Umami` (`127.0.0.1:9430`): проксировать на поддомен статистики (например, `stats.<domain>`) за TLS. Сразу после первого входа (`admin` / `umami`) сменить пароль администратора.
- Подключение сайта в `SiteSettings.analytics.counters`: добавить счётчик типа `umami` с `websiteId` и `scriptUrl: https://stats.<domain>/script.js`.
- Ссылки на `VictoriaLogs` и `Umami` можно прописать прямо в `/admin/observability` в блоке «Политика хранения и внешние панели», чтобы переходить в них в один клик из админки сайта.

## Алерты и стресс-тест

- Правила `vmalert`: `deploy/observability/vmalert-rules.yml`.
- Стресс-профиль `k6`: `deploy/observability/k6-smoke.js`.
