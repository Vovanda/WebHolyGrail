#!/usr/bin/env bash
# Run the dev stack (CMS :3001 + Client :3000).
#
# Secrets resolution chain (только для local dev — prod через deploy/prod/deploy.sh,
# там Infisical обязателен hard):
#
#   1. Infisical CLI + .infisical.json (любой инстанс):
#      a) VPS shared instance ($INFISICAL_HOST_URL из .infisical.json/env) —
#         приоритет, тот же state что у других разработчиков, prod-like
#      b) local container на dev-машине (если поднят `docker compose` локально)
#   2. .env.local — minimal fallback (см. .env.local.example), когда нет ни
#      VPS-доступа, ни поднятого local Infisical контейнера. Без centralized
#      rotation, без audit — всё руками. Подходит для quick start / offline.
#   3. fail-fast если ни (1), ни (2) недоступны

set -e
cd "$(dirname "$0")"

INFISICAL_OK=0
if [ "${NO_INFISICAL:-0}" != "1" ] && command -v infisical >/dev/null 2>&1 && [ -f .infisical.json ]; then
  # health-check: infisical run с пустой командой проверяет connectivity + auth
  if infisical run --env=dev --command='true' >/dev/null 2>&1; then
    INFISICAL_OK=1
  fi
fi

# Подгружаем .env.local если есть (даже когда Infisical OK — оттуда могут идти
# locally-overriden порты CMS_PORT/CLIENT_PORT). Заданное перед вызовом главнее
# файла — включая явно пустые значения вроде `S3_BUCKET=`: иначе локальный стенд
# на другой базе или без S3 молча подхватывает значения из .env.local.
# `NO_DOTENV=1` полностью отключает чтение .env.local (удобно для изолированного QA-стенда).
if [ "${NO_DOTENV:-0}" != "1" ] && [ -f .env.local ]; then
  BEFORE_ENV=$(mktemp)
  while IFS= read -r line; do
    case "$line" in
      ''|'#'*) continue ;;
    esac
    name=${line%%=*}
    case "$name" in
      *[!A-Za-z0-9_]*|'') continue ;;
    esac
    # eval вместо ${!name}: в dash косвенного разыменования нет.
    # Проверяем именно факт задания (`+1`), чтобы пустой `S3_BUCKET=` тоже сохранился.
    eval "is_set=\${$name+1}"
    if [ -n "$is_set" ]; then
      eval "value=\${$name}"
      printf '%s=%s\n' "$name" "$value" >>"$BEFORE_ENV"
    fi
  done <.env.local

  set -a
  # shellcheck disable=SC1091
  . ./.env.local
  set +a

  # Возвращаем всё, что было задано снаружи (включая пустые строки).
  while IFS= read -r pair; do
    [ -n "$pair" ] && eval "export $(printf '%s' "${pair%%=*}")=\"\${pair#*=}\""
  done <"$BEFORE_ENV"
  rm -f "$BEFORE_ENV"
fi

# Хранилище файлов. По умолчанию его нет вовсе: CMS складывает залитое у себя
# и сама раздаёт - стенд поднимается на чистой машине без докера.
#
# Внешнее хранилище включается одной настройкой: задан S3_BUCKET - значит стенд
# работает на нём, и локальное хранилище поднимается заранее. Без неё докер
# не трогается: у того, кто взял шаблон, его может не быть вовсе, а образы
# тянутся не везде.
#
# Проверка стоит после чтения настроек: до него значение ещё не известно
# ни из файла, ни из хранилища секретов.
BUCKET="${S3_BUCKET:-}"
if [ -z "$BUCKET" ] && [ "$INFISICAL_OK" = "1" ]; then
  BUCKET=$(infisical secrets get S3_BUCKET --env=dev --plain 2>/dev/null || echo "")
fi

if [ -n "$BUCKET" ]; then
  if command -v docker >/dev/null 2>&1; then
    if ! docker ps --format '{{.Names}}' 2>/dev/null | grep -q 'holygrail-minio'; then
      echo "  → Задано хранилище $BUCKET, поднимаю локальное..."
      docker compose --profile minio -f deploy/local/docker-compose.yml up -d minio minio-init >/dev/null 2>&1 || {
        echo "  ⚠ Не удалось поднять хранилище. Запусти вручную: pnpm minio:up"
      }
    fi
  else
    echo "  ⚠ Задано хранилище $BUCKET, но докера нет - файлы отдаваться не будут."
    echo "    Убери S3_* из настроек, и CMS будет хранить их у себя."
  fi
fi

CMS_PORT="${CMS_PORT:-3001}"
CLIENT_PORT="${CLIENT_PORT:-3000}"

# Payload importMap — сгенерён только при build. После fresh clone отсутствует,
# и /admin падает с "Module not found: '../importMap.js'". Генерим при первом
# запуске. Файл в .gitignore, не коммитим.
IMPORTMAP="src/cms/src/app/(payload)/admin/importMap.js"
if [ ! -f "$IMPORTMAP" ]; then
  echo "  → importMap.js отсутствует, генерирую..."
  if [ "$INFISICAL_OK" = "1" ]; then
    infisical run --env=dev -- pnpm --dir src/cms exec payload generate:importmap >/dev/null 2>&1 || {
      echo "  ⚠ generate:importmap упал. /admin может вернуть 500 — запусти вручную:"
      echo "      pnpm --filter cms generate:importmap"
    }
  else
    pnpm --dir src/cms exec payload generate:importmap >/dev/null 2>&1 || {
      echo "  ⚠ generate:importmap упал. /admin может вернуть 500 — запусти вручную:"
      echo "      pnpm --filter cms generate:importmap"
    }
  fi
fi

echo ""
echo "  dev stack"
echo "  CMS    → http://localhost:$CMS_PORT"
echo "  Admin  → http://localhost:$CMS_PORT/admin"
echo "  Client → http://localhost:$CLIENT_PORT"
echo ""
echo "  Override ports: CMS_PORT=4011 CLIENT_PORT=4010 ./dev.sh (или в .env.local)"
echo ""

if [ "$INFISICAL_OK" = "1" ]; then
  echo "  ✓ secrets: Infisical (env=dev)"
  echo ""
  exec infisical run --env=dev --recursive -- \
    pnpm exec concurrently \
      --names "cms,client" \
      --prefix-colors "yellow,cyan" \
      --kill-others-on-fail \
      "pnpm --dir src/cms exec cross-env NODE_OPTIONS=--no-deprecation PORT=$CMS_PORT next dev" \
      "pnpm --dir src/client exec cross-env PORT=$CLIENT_PORT next dev --turbopack"
elif [ -f .env.local ] || [ -n "${PAYLOAD_SECRET:-}" ]; then
  if [ "${NO_INFISICAL:-0}" = "1" ]; then
    echo "  ✓ secrets: env / .env.local (NO_INFISICAL=1)"
  else
    echo "  ⚠ Infisical недоступен, fallback на .env.local (только для offline dev)"
  fi
  echo ""
  exec pnpm exec concurrently \
    --names "cms,client" \
    --prefix-colors "yellow,cyan" \
    --kill-others-on-fail \
    "pnpm --dir src/cms exec cross-env NODE_OPTIONS=--no-deprecation PORT=$CMS_PORT next dev" \
    "pnpm --dir src/client exec cross-env PORT=$CLIENT_PORT next dev --turbopack"
else
  echo "  ERROR: нет ни Infisical, ни .env.local."
  echo ""
  echo "  Варианты:"
  echo "    A) Настроить Infisical: ./dev-setup.sh"
  echo "    B) Создать .env.local из .env.local.example (offline)"
  echo ""
  exit 1
fi
