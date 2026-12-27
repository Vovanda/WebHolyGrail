# Production deployment — blue-green via GH Actions

Один путь: **push → GH Actions → build images → GHCR → SSH deploy.sh → blue-green switch**. Никаких локальных билдов, никакого rsync с dev-машины, никаких ручных nginx-конфигов после первого scaffold.

Stack: Payload CMS + Next 15 client, blue-green за shared host-nginx (`/opt/proxy`), self-host Infisical для секретов, MinIO для media (same-origin `/media/` proxy).

## Что есть в этой папке

| Файл                          | Зачем                                                                                                    |
| ----------------------------- | -------------------------------------------------------------------------------------------------------- |
| `compose.bluegreen.yml`       | Per-color compose (blue=3000/3001, green=3010/3011). Запускается через `deploy.sh`, напрямую не дёргать. |
| `deploy.sh`                   | Скрипт деплоя на VPS. Вызывается через SSH из GH Actions с `TAG=<sha>`. Идемпотентный pre-flight внутри. |
| `backup-db.sh`                | Скрипт горячего бэкапа БД (запускается systemd-таймером на VPS, без GitHub Actions).                     |
| `whg-backup.service.template` | Шаблон systemd service для ежедневного бэкапа одного сайта.                                              |
| `whg-backup.timer.template`   | Шаблон systemd timer (03:00 UTC, разброс до 15 мин, `Persistent=true`).                                  |
| `README.md`                   | Этот файл.                                                                                               |

## VPS prerequisites (один раз)

1. **Шаред-инфра уже работает** — `holygrail-nginx` контейнер на host-network, certbot via `certbot/certbot:latest`, MinIO на `127.0.0.1:9100`, self-host Infisical. См. `deploy/proxy-stack/` и `deploy/infisical/`.

2. **Per-site setup** — один-shot bootstrap скрипт через SSH (идемпотентный):

   ```bash
   # Локально:
   scp scripts/bootstrap-site-on-vps.sh deploy@<vps>:/tmp/

   ssh deploy@<vps> "SLUG=<slug> \
     REPO=https://github.com/<owner>/<repo>.git \
     INFISICAL_HOST_URL=https://infisical.<your-host> \
     INFISICAL_ADMIN_TOKEN=<admin JWT> \
     INFISICAL_ADMIN_ORG_ID=<org uuid> \
     /tmp/bootstrap-site-on-vps.sh"
   ```

   Скрипт делает: git clone в `/opt/sites/<slug>`, создаёт Infisical project `holygrail-<slug>` + UA machine identity, кладёт client-id/secret в `/etc/infisical/<slug>/`. Идемпотентный — повторный запуск ничего не ломает.

   После него:
   - **DNS A record** `<your-domain> → VPS IP` (у регистратора, вне репо)
   - **Значения секретов и переменные репозитория** — одним прогоном, см. «Первый деплой» ниже

3. **GitHub Actions config** — Settings → Secrets and variables → Actions:

   | Тип    | Имя                  | Значение                                                                      |
   | ------ | -------------------- | ----------------------------------------------------------------------------- |
   | secret | `VPS_HOST`           | IP VPS                                                                        |
   | secret | `VPS_SSH_KEY`        | private key для deploy user (хранится в Infisical; см. `whg-infisical` skill) |
   | var    | `VPS_USER`           | `deploy` (optional, default)                                                  |
   | var    | `VPS_PATH`           | `/opt/sites/<slug>`                                                           |
   | var    | `PUBLIC_URL`         | `https://<your-domain>`                                                       |
   | var    | `PRIMARY_DOMAIN`     | `<your-domain>` — для pre-flight (nginx-conf + LE-cert на первом деплое)      |
   | var    | `EXTRA_DOMAINS`      | optional — доп. домены через запятую: временный на период пропагации DNS,     |
   |        |                      | старый домен после переезда. Серт — только на резолвящиеся, остальные позже.  |
   | var    | `IMAGE_NAME_PREFIX`  | optional — override базы имени образов (например `whg` для template repo).    |
   |        |                      | Default = repo name lowercased.                                               |
   | var    | `INFISICAL_HOST_URL` | `https://infisical.<your-host>` — shared self-host instance для всех сайтов   |
   | var    | `PORT_BASE`          | optional, default 3000. Per-site: site-1 3000, site-2 3020, site-3 3040, …    |
   |        |                      | Blue = `PORT_BASE`/+1, green = `PORT_BASE`+100/+101.                          |
   | var    | `GHCR_OWNER`         | optional, default `github.repository_owner`                                   |

4. `.github/workflows/deploy.yml` уже active в template — никаких rename'ов не нужно. Downstream получит его как есть.

## Первый деплой

Один раз на сайт — один прогон:

```bash
pnpm setup-infisical -- --site <slug> \
  --from-env .env.production --env prod \
  --github --vps-host <vps-ip> --domain <domain> --port-base 3020
```

Заливает значения секретов в prod, генерирует CI-ключ (`~/.ssh/ci-<slug>`), авторизует его на VPS и заводит vars/secrets репозитория. Идемпотентно — повторный прогон безопасен.

Проверка: `gh variable list && gh secret list` — обе выдают непустой список.

```bash
git push origin main
```

Дальше:

1. GH Actions билдит cms+client images → push в `ghcr.io/<owner>/<repo>-{cms,client}:<sha>`.
2. SSH на VPS вызывает `deploy.sh <sha>` с env'ом.
3. `deploy.sh` pre-flight: создаёт MinIO bucket `<slug>-media`, генерирует nginx-conf из template (с `/media/` location), выпускает LE-cert через certbot, поднимает inactive color, гоняет healthcheck, прогоняет миграции, переключает nginx upstream symlink.
4. Verify шаг проверяет `$PUBLIC_URL/api/health` отдаёт ожидаемый SHA.

## Regular deploys

То же самое — `git push`. Pre-flight шаги pre-flight идемпотентны (bucket уже есть, nginx-conf уже есть, cert валиден → skip).

## Rollback

```bash
# Re-deploy предыдущий SHA через workflow_dispatch с input tag:
gh workflow run deploy.yml -f tag=<previous-sha>
```

Или ручной:

```bash
ssh deploy@<vps> "TAG=<previous-sha> GHCR_OWNER=<owner> /opt/sites/<slug>/deploy/prod/deploy.sh <previous-sha>"
```

## Backup

- **DB (SQLite/libSQL)** — локальный скрипт `deploy/prod/backup-db.sh` на VPS (без GitHub Actions). Он вызывает `pnpm backup:db` (`VACUUM INTO`) прямо внутри живого CMS-контейнера, поэтому безопасен при WAL и поддерживает зашифрованные базы (`DATABASE_ENCRYPTION_KEY`, файл `.db.enc` с заголовком `WHGBAK01`). Для выгрузки в S3 берёт `BACKUP_S3_*` (или обычные `S3_*`) из Infisical через REST в tmpfs `/dev/shm` и удаляет временный файл по `trap`. Ротация: локально `LOCAL_KEEP_DAYS=14`, в S3 `S3_KEEP_COUNT=7` последних версий (переопределяется env).

  Подключение systemd-таймера на сайте:

  ```bash
  SLUG=<slug>
  HOST=https://infisical.<your-host>
  sudo sed -e "s|__SITE_SLUG__|$SLUG|g" -e "s|__INFISICAL_HOST_URL__|$HOST|g" \
    /opt/sites/$SLUG/deploy/prod/whg-backup.service.template \
    > /etc/systemd/system/whg-backup-$SLUG.service
  sudo sed -e "s|__SITE_SLUG__|$SLUG|g" \
    /opt/sites/$SLUG/deploy/prod/whg-backup.timer.template \
    > /etc/systemd/system/whg-backup-$SLUG.timer
  sudo systemctl daemon-reload
  sudo systemctl enable --now whg-backup-$SLUG.timer
  ```

  Ручная проверка без S3: `LOCAL_ONLY=1 /opt/sites/<slug>/deploy/prod/backup-db.sh`.

- **Media** — в MinIO bucket `<slug>-media`. Через `mc mirror local/<slug>-media s3://offsite-backup/` (offsite TODO).
- **Secrets** — в Infisical, project per site. Export через `infisical secrets export`.

## Troubleshooting

| Symptom                                            | Причина                                                 | Fix                                                                                       |
| -------------------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| GH Actions падает на `Sync site directory` step    | На VPS `/opt/sites/<slug>` не clone'ан или mismatch     | `ssh deploy@<vps> "cd /opt/sites/<slug> && git remote -v"` — проверить                    |
| `pre-flight ... ERROR: PRIMARY_DOMAIN env not set` | GH variable не задана                                   | Settings → variables → `PRIMARY_DOMAIN=<your-domain>`                                     |
| Картинки 404 на `/media/...`                       | Bucket пуст или nginx-conf без `/media/` location       | `docker exec minio mc ls local/<slug>-media`, перепроверь `site.conf.template`            |
| `cms healthcheck failed`                           | Миграции не накатились или env-переменные не подцеплены | `docker logs <slug>-cms-<color>` + `infisical secrets list --env=prod --domain=$HOST_URL` |

## TODO (post-v0.1.0)

- [ ] Off-site backup (rclone S3-mirror)
- [ ] Monitoring (Uptime Kuma minimum)
- [ ] SQLite → Postgres swap path
- [ ] Multi-stage GH workflow (preview env на PR)
