#!/usr/bin/env bash
# Ежедневный горячий снимок SQLite/libSQL базы для одного сайта Web Holy Grail на VPS.
#
# Не использует GitHub Actions и не требует sqlite3 на хосте:
# снимок снимается через `pnpm backup:db` (VACUUM INTO) прямо внутри живого
# CMS-контейнера активного цвета — там уже есть DATABASE_URI и, если база
# зашифрована, DATABASE_ENCRYPTION_KEY (файл выходит с припиской `.enc` и
# закрывается AES-256-GCM с заголовком WHGBAK01).
#
# Опциональная выгрузка в S3:
#   Если задан INFISICAL_HOST_URL и читаемы /etc/infisical/<slug>/{client-id,client-secret},
#   скрипт забирает S3-ключи через REST Infisical в tmpfs /dev/shm (chmod 600,
#   удаляется по trap). Если заданы BACKUP_S3_* — используются они, иначе обычные S3_*.
#   Если INFISICAL_HOST_URL не задан или aws CLI отсутствует, снимок сохраняется
#   только локально в BACKUP_DIR с ротацией.
#
# Использование:
#   /opt/sites/<slug>/deploy/prod/backup-db.sh
#   INFISICAL_HOST_URL=https://infisical.example.com /opt/sites/<slug>/deploy/prod/backup-db.sh
#   LOCAL_ONLY=1 /opt/sites/<slug>/deploy/prod/backup-db.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SITE_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
STATE_FILE="$SITE_DIR/ACTIVE_COLOR"

SITE_SLUG="${SITE_SLUG:-$(basename "$SITE_DIR")}"
BACKUP_DIR="${BACKUP_DIR:-/opt/backups/db/$SITE_SLUG}"
LOCAL_KEEP_DAYS="${LOCAL_KEEP_DAYS:-14}"
S3_KEEP_COUNT="${S3_KEEP_COUNT:-7}"
LOCAL_ONLY="${LOCAL_ONLY:-0}"

INFISICAL_ENV="${INFISICAL_ENV:-prod}"
INFISICAL_HOST_URL="${INFISICAL_HOST_URL:-}"
INFISICAL_PROJECT_SLUG="${INFISICAL_PROJECT_SLUG:-holygrail-$SITE_SLUG}"
CREDS_DIR="/etc/infisical/$SITE_SLUG"

for tool in docker flock gzip; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "ERROR: $tool не установлен на хосте." >&2
    exit 1
  fi
done

LOCK_FILE="/run/lock/holygrail-backup-${SITE_SLUG}.lock"
exec 9>"$LOCK_FILE" || {
  echo "ERROR: не удалось создать lock-файл $LOCK_FILE." >&2
  exit 1
}
if ! flock -n 9; then
  echo "ERROR: бэкап для '$SITE_SLUG' уже выполняется ($LOCK_FILE)." >&2
  exit 1
fi

ACTIVE="$(tr -d '[:space:]' < "$STATE_FILE" 2>/dev/null || echo blue)"
CMS_CONTAINER="${CMS_CONTAINER:-${SITE_SLUG}-cms-${ACTIVE}}"

if ! docker inspect --format '{{.State.Running}}' "$CMS_CONTAINER" 2>/dev/null | grep -q '^true$'; then
  echo "ERROR: контейнер $CMS_CONTAINER не запущен." >&2
  exit 1
fi

TS="$(date -u +%Y%m%d-%H%M%SZ)"
REMOTE_BASE="/tmp/whg-backup-${SITE_SLUG}-${TS}.db"
INFISICAL_ENV_FILE="/dev/shm/infisical-backup-${SITE_SLUG}.env"

cleanup() {
  rm -f "$INFISICAL_ENV_FILE"
  docker exec "$CMS_CONTAINER" rm -f "$REMOTE_BASE" "${REMOTE_BASE}.enc" "${REMOTE_BASE}.part" >/dev/null 2>&1 || true
}
trap cleanup EXIT

mkdir -p "$BACKUP_DIR"

echo "→ [$SITE_SLUG] снимок БД из $CMS_CONTAINER"
docker exec "$CMS_CONTAINER" pnpm backup:db "$REMOTE_BASE"

# backup-db.ts пишет `<target>` для открытой базы или `<target>.enc` для зашифрованной.
if docker exec "$CMS_CONTAINER" test -f "${REMOTE_BASE}.enc"; then
  IS_ENC=1
  REMOTE_FILE="${REMOTE_BASE}.enc"
  LOCAL_FILE="$BACKUP_DIR/${SITE_SLUG}-${TS}.db.enc"
elif docker exec "$CMS_CONTAINER" test -f "$REMOTE_BASE"; then
  IS_ENC=0
  REMOTE_FILE="$REMOTE_BASE"
  LOCAL_FILE="$BACKUP_DIR/${SITE_SLUG}-${TS}.db"
else
  echo "ERROR: backup-db.ts не создал файл снимка." >&2
  exit 1
fi

docker cp "${CMS_CONTAINER}:${REMOTE_FILE}" "$LOCAL_FILE"

if [ ! -s "$LOCAL_FILE" ]; then
  echo "ERROR: локальная копия пуста: $LOCAL_FILE" >&2
  exit 1
fi

if [ "$IS_ENC" -eq 1 ]; then
  MAGIC="$(head -c 8 "$LOCAL_FILE")"
  if [ "$MAGIC" != "WHGBAK01" ]; then
    echo "ERROR: неверный заголовок зашифрованного снимка (ожидался WHGBAK01)." >&2
    exit 1
  fi
  FINAL_FILE="$LOCAL_FILE"
else
  MAGIC="$(head -c 15 "$LOCAL_FILE" | tr -d '\0')"
  if [ "$MAGIC" != "SQLite format 3" ]; then
    echo "ERROR: файл не похож на SQLite (magic header не совпал)." >&2
    exit 1
  fi
  gzip -f "$LOCAL_FILE"
  FINAL_FILE="${LOCAL_FILE}.gz"
  gzip -t "$FINAL_FILE"
fi

chmod 600 "$FINAL_FILE"
echo "   ✓ локально: $FINAL_FILE ($(du -h "$FINAL_FILE" | awk '{print $1}'))"

# Ротация локальных снимков.
find "$BACKUP_DIR" -maxdepth 1 -type f \( -name "${SITE_SLUG}-*.db.gz" -o -name "${SITE_SLUG}-*.db.enc" \) -mtime +"$LOCAL_KEEP_DAYS" -delete

if [ "$LOCAL_ONLY" = "1" ]; then
  echo "   ✓ LOCAL_ONLY=1, выгрузка в S3 пропущена"
  exit 0
fi

# Выгрузка в S3 через секреты Infisical (те же креды, что у deploy.sh).
if [ -z "$INFISICAL_HOST_URL" ]; then
  echo "   ! INFISICAL_HOST_URL не задан — выгрузка в S3 пропущена (только локально)."
  exit 0
fi
if ! command -v aws >/dev/null 2>&1 || ! command -v curl >/dev/null 2>&1 || ! command -v jq >/dev/null 2>&1; then
  echo "   ! нет aws/curl/jq — выгрузка в S3 пропущена (только локально)." >&2
  exit 1
fi
if [ ! -r "$CREDS_DIR/client-id" ] || [ ! -r "$CREDS_DIR/client-secret" ]; then
  echo "ERROR: $CREDS_DIR/{client-id,client-secret} недоступны для чтения." >&2
  exit 1
fi

echo "→ [$SITE_SLUG] получаем S3-ключи из Infisical ($INFISICAL_PROJECT_SLUG/$INFISICAL_ENV)"
INFISICAL_TOKEN="$(curl -sS --fail --max-time 15 \
  -X POST "$INFISICAL_HOST_URL/api/v1/auth/universal-auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"clientId\":\"$(cat "$CREDS_DIR/client-id")\",\"clientSecret\":\"$(cat "$CREDS_DIR/client-secret")\"}" \
  | jq -r '.accessToken')"
if [ -z "$INFISICAL_TOKEN" ] || [ "$INFISICAL_TOKEN" = "null" ]; then
  echo "ERROR: Infisical UA login вернул пустой токен." >&2
  exit 1
fi

INFISICAL_PROJECT_ID="$(curl -sS --fail --max-time 15 \
  -H "Authorization: Bearer $INFISICAL_TOKEN" \
  "$INFISICAL_HOST_URL/api/v1/workspace" \
  | jq -r --arg slug "$INFISICAL_PROJECT_SLUG" \
      '(.workspaces[] | select(.slug == $slug or (.slug | startswith($slug + "-"))) | .id) // empty' \
  | head -1)"
if [ -z "$INFISICAL_PROJECT_ID" ]; then
  echo "ERROR: Infisical проект не найден: $INFISICAL_PROJECT_SLUG" >&2
  exit 1
fi

umask 077
curl -sS --fail --max-time 15 \
  -H "Authorization: Bearer $INFISICAL_TOKEN" \
  "$INFISICAL_HOST_URL/api/v3/secrets/raw?workspaceId=$INFISICAL_PROJECT_ID&environment=$INFISICAL_ENV&secretPath=/" \
  | jq -r '.secrets[] | "\(.secretKey)=\(.secretValue)"' > "$INFISICAL_ENV_FILE"

read_secret() {
  local key="$1"
  grep "^${key}=" "$INFISICAL_ENV_FILE" | head -1 | cut -d= -f2- || true
}

S3_BUCKET="${BACKUP_S3_BUCKET:-$(read_secret BACKUP_S3_BUCKET)}"
S3_BUCKET="${S3_BUCKET:-$(read_secret S3_BUCKET)}"
S3_REGION="${BACKUP_S3_REGION:-$(read_secret BACKUP_S3_REGION)}"
S3_REGION="${S3_REGION:-$(read_secret S3_REGION)}"
S3_ENDPOINT="${BACKUP_S3_ENDPOINT:-$(read_secret BACKUP_S3_ENDPOINT)}"
S3_ENDPOINT="${S3_ENDPOINT:-$(read_secret S3_ENDPOINT)}"
S3_ACCESS_KEY_ID="${BACKUP_S3_ACCESS_KEY_ID:-$(read_secret BACKUP_S3_ACCESS_KEY_ID)}"
S3_ACCESS_KEY_ID="${S3_ACCESS_KEY_ID:-$(read_secret S3_ACCESS_KEY_ID)}"
S3_SECRET_ACCESS_KEY="${BACKUP_S3_SECRET_ACCESS_KEY:-$(read_secret BACKUP_S3_SECRET_ACCESS_KEY)}"
S3_SECRET_ACCESS_KEY="${S3_SECRET_ACCESS_KEY:-$(read_secret S3_SECRET_ACCESS_KEY)}"

if [ -z "$S3_BUCKET" ] || [ -z "$S3_ENDPOINT" ] || [ -z "$S3_ACCESS_KEY_ID" ] || [ -z "$S3_SECRET_ACCESS_KEY" ]; then
  echo "ERROR: в Infisical не хватает S3-ключей для $SITE_SLUG (локальный снимок сохранён). Добавь BACKUP_S3_* или S3_* в Infisical (не в админку Payload) или задай LOCAL_ONLY=1." >&2
  exit 1
fi

S3_PREFIX="backups/db/${SITE_SLUG}/${TS:0:4}/${TS:4:2}"
S3_KEY="${S3_PREFIX}/$(basename "$FINAL_FILE")"

AWS_ACCESS_KEY_ID="$S3_ACCESS_KEY_ID" \
AWS_SECRET_ACCESS_KEY="$S3_SECRET_ACCESS_KEY" \
AWS_DEFAULT_REGION="${S3_REGION:-ru-msk}" \
aws --endpoint-url="$S3_ENDPOINT" s3 cp "$FINAL_FILE" "s3://${S3_BUCKET}/${S3_KEY}" --only-show-errors

echo "   ✓ S3: s3://${S3_BUCKET}/${S3_KEY}"

# Ротация в S3: оставляем последние S3_KEEP_COUNT снимков по имени ключа (UTC timestamp).
if [ "$S3_KEEP_COUNT" -gt 0 ] 2>/dev/null; then
  S3_ROOT_PREFIX="backups/db/${SITE_SLUG}/"
  mapfile -t S3_KEYS < <(
    AWS_ACCESS_KEY_ID="$S3_ACCESS_KEY_ID" \
    AWS_SECRET_ACCESS_KEY="$S3_SECRET_ACCESS_KEY" \
    AWS_DEFAULT_REGION="${S3_REGION:-ru-msk}" \
    aws --endpoint-url="$S3_ENDPOINT" s3api list-objects-v2 \
      --bucket "$S3_BUCKET" \
      --prefix "$S3_ROOT_PREFIX" \
      --query 'Contents[].Key' \
      --output text 2>/dev/null \
    | tr '\t' '\n' \
    | grep -E '\.(db\.gz|db\.enc)$' \
    | sort -r
  )
  if [ "${#S3_KEYS[@]}" -gt "$S3_KEEP_COUNT" ]; then
    for old_key in "${S3_KEYS[@]:$S3_KEEP_COUNT}"; do
      AWS_ACCESS_KEY_ID="$S3_ACCESS_KEY_ID" \
      AWS_SECRET_ACCESS_KEY="$S3_SECRET_ACCESS_KEY" \
      AWS_DEFAULT_REGION="${S3_REGION:-ru-msk}" \
      aws --endpoint-url="$S3_ENDPOINT" s3 rm "s3://${S3_BUCKET}/${old_key}" --only-show-errors
      echo "   ✓ удалён старый снимок S3: $old_key"
    done
  fi
fi
