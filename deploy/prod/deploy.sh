#!/usr/bin/env bash
# Blue-green deploy для Holy Grail site на VPS.
# Запускается локально на VPS (вызывается из GitHub Actions через SSH).
#
# Использование:
#   /opt/sites/site/deploy/prod/deploy.sh [TAG]
#
# TAG = git SHA из GH Actions (default: latest).
#
# Логика:
#   1. Прочитать текущий active color (default blue если первый запуск)
#   2. Pull новых images для inactive color
#   3. Up inactive color на свободных портах
#   4. Healthcheck loop (60 сек total)
#   5. Switch nginx upstream symlink → reload
#   6. Stop старый color (5 сек на in-flight)
#   6.5. Пробег медиатеки у старых файлов (не блокер)
#
# При failure healthcheck — rollback (down inactive, active не трогаем).

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SITE_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
COMPOSE_FILE="$SCRIPT_DIR/compose.bluegreen.yml"
STATE_FILE="$SITE_DIR/ACTIVE_COLOR"

# ── Secrets via Infisical ───────────────────────────────────────────────
# Per-site Universal Auth machine identity. Creds живут в:
#   /etc/infisical/<slug>/client-id      (chmod 600 deploy:deploy)
#   /etc/infisical/<slug>/client-secret  (chmod 600 deploy:deploy)
#
# Скрипт логинит UA → JWT (REST), фетчит все prod-секреты через REST
# (`/api/v3/secrets/raw?...`) → пишет в tmpfs `/dev/shm/infisical-<slug>.env`
# (chmod 600) → каждый `docker compose ...` использует `--env-file <tmp>` чтобы
# секреты летели в env контейнеров без сохранения на диск.
#
# Нет зависимости от `infisical` CLI binary — только curl + jq, оба есть на
# любом Debian/Ubuntu по дефолту.
#
# Multi-site (несколько Holy Grail сайтов на одной VPS) — каждый имеет
# свою папку `/etc/infisical/<slug>/`, изолированную RBAC'ом Infisical.
#
# Slug определяется (по убыванию приоритета): $SITE_SLUG env → basename
# директории сайта. Hostname Infisical instance — $INFISICAL_HOST_URL env.
SITE_SLUG="${SITE_SLUG:-$(basename "$SITE_DIR")}"
INFISICAL_ENV="${INFISICAL_ENV:-prod}"
INFISICAL_HOST_URL="${INFISICAL_HOST_URL:-}"
CREDS_DIR="/etc/infisical/$SITE_SLUG"
INFISICAL_PROJECT_SLUG="${INFISICAL_PROJECT_SLUG:-holygrail-$SITE_SLUG}"

for tool in curl jq flock; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "ERROR: $tool not installed on this host." >&2
    exit 1
  fi
done

# Один деплой на сайт за раз. В workflow стоит `cancel-in-progress: true`: на
# новом пуше SSH-сессия обрывается, а процесс на VPS может разрыв пережить. Без
# лока второй экземпляр параллельно переключает nginx и пишет ACTIVE_COLOR —
# активным остаётся цвет, который конкурент через минуту гасит.
LOCK_FILE="/run/lock/holygrail-$SITE_SLUG.lock"
exec 9>"$LOCK_FILE" || {
  echo "ERROR: cannot create lock file $LOCK_FILE." >&2
  exit 1
}
if ! flock -n 9; then
  echo "ERROR: another deploy for '$SITE_SLUG' is already running (lock: $LOCK_FILE)." >&2
  exit 1
fi
if [ -z "$INFISICAL_HOST_URL" ]; then
  echo "ERROR: INFISICAL_HOST_URL env not set (e.g. https://infisical.example.com)." >&2
  exit 1
fi
if [ ! -r "$CREDS_DIR/client-id" ] || [ ! -r "$CREDS_DIR/client-secret" ]; then
  echo "ERROR: $CREDS_DIR/{client-id,client-secret} not readable." >&2
  echo "Set them up via bootstrap-site-on-vps.sh или вручную через Infisical UI." >&2
  exit 1
fi

echo "→ Infisical UA login via REST (slug=$SITE_SLUG, env=$INFISICAL_ENV, host=$INFISICAL_HOST_URL)"
INFISICAL_TOKEN="$(curl -sS --fail --max-time 15 \
  -X POST "$INFISICAL_HOST_URL/api/v1/auth/universal-auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"clientId\":\"$(cat "$CREDS_DIR/client-id")\",\"clientSecret\":\"$(cat "$CREDS_DIR/client-secret")\"}" \
  | jq -r '.accessToken')"
if [ -z "$INFISICAL_TOKEN" ] || [ "$INFISICAL_TOKEN" = "null" ]; then
  echo "ERROR: Infisical UA login returned empty/null token" >&2
  exit 1
fi

# Найти project id по slug (если slug заканчивается на -xxxx из-за Infisical
# auto-suffix — попадётся через startsWith).
INFISICAL_PROJECT_ID="$(curl -sS --fail --max-time 15 \
  -H "Authorization: Bearer $INFISICAL_TOKEN" \
  "$INFISICAL_HOST_URL/api/v1/workspace" \
  | jq -r --arg slug "$INFISICAL_PROJECT_SLUG" \
      '(.workspaces[] | select(.slug == $slug or (.slug | startswith($slug + "-"))) | .id) // empty' \
  | head -1)"
if [ -z "$INFISICAL_PROJECT_ID" ]; then
  echo "ERROR: Infisical project not found by slug \"$INFISICAL_PROJECT_SLUG\"" >&2
  exit 1
fi
echo "   ✓ project: $INFISICAL_PROJECT_ID"

# Fetch all prod secrets → tmpfs .env file (chmod 600). docker compose --env-file его читает.
INFISICAL_ENV_FILE="/dev/shm/infisical-${SITE_SLUG}.env"
trap 'rm -f "$INFISICAL_ENV_FILE"' EXIT
umask 077
curl -sS --fail --max-time 15 \
  -H "Authorization: Bearer $INFISICAL_TOKEN" \
  "$INFISICAL_HOST_URL/api/v3/secrets/raw?workspaceId=$INFISICAL_PROJECT_ID&environment=$INFISICAL_ENV&secretPath=/" \
  | jq -r '.secrets[] | "\(.secretKey)=\(.secretValue)"' > "$INFISICAL_ENV_FILE"
SECRET_COUNT=$(wc -l < "$INFISICAL_ENV_FILE")
echo "   ✓ fetched $SECRET_COUNT secrets → $INFISICAL_ENV_FILE (chmod 600)"

# Единый ключ внутреннего транспорта телеметрии client -> cms.
# Если не задан явно (или пустой) в Infisical, выводим детерминированный HMAC от
# PAYLOAD_SECRET (сам PAYLOAD_SECRET в контейнер client при этом не передаётся).
if ! grep -Eq '^WHG_TELEMETRY_INGEST_KEY=[^[:space:]]+' "$INFISICAL_ENV_FILE"; then
  sed -i '/^WHG_TELEMETRY_INGEST_KEY=/d' "$INFISICAL_ENV_FILE"
  PAYLOAD_SECRET_VAL=$(grep '^PAYLOAD_SECRET=' "$INFISICAL_ENV_FILE" | head -1 | cut -d= -f2- | xargs)
  if [ -n "$PAYLOAD_SECRET_VAL" ]; then
    DERIVED_TELEMETRY_KEY=$(printf '%s' "whg-telemetry-ingest-v1" \
      | openssl dgst -sha256 -mac HMAC -macopt "key:$PAYLOAD_SECRET_VAL" 2>/dev/null \
      | awk '{print $NF}')
    if [ -n "$DERIVED_TELEMETRY_KEY" ]; then
      printf 'WHG_TELEMETRY_INGEST_KEY=%s\n' "$DERIVED_TELEMETRY_KEY" >> "$INFISICAL_ENV_FILE"
    fi
  fi
fi

# Helper: оборачивает `docker compose ...` чтобы секреты подмешивались как --env-file.
INFISICAL_RUN=(docker compose --env-file "$INFISICAL_ENV_FILE")

# Выкладки разных сайтов идут по очереди.
#
# Схлопывание прогонов у сайта своё и работает как задумано: катится последний
# коммит, очереди внутри сайта нет. Но группа эта живёт внутри репозитория, а
# репозиторий у каждого сайта свой - и на общий хост четыре выкладки приходят
# разом. Образы у них собраны из одних слоёв, и containerd рвался на распаковке:
# «failed to extract layer … no such file or directory», а сайт оставался на
# прежней версии. Поймано 31.08.2026 на sng74 и veo55.
#
# Замок один на хост и берётся на всю выкладку: сосед ждёт, а не лезет в те же
# слои. Ожидание - минуты; на «десять коммитов подряд, через пять минут свежее
# на проде» это не влияет, потому что внутри сайта лишние прогоны по-прежнему
# отменяются, а до замка доходит только последний.
#
# Ждём долго и намеренно: упереться в занятый замок и выйти значило бы то же
# самое, что упасть на распаковке.
DEPLOY_LOCK="/tmp/whg-deploy.lock"
exec 9>"$DEPLOY_LOCK"
if ! flock -w 1800 9; then
  echo "✗ Полчаса ждали своей очереди на выкладку - на хосте что-то застряло." >&2
  exit 1
fi
echo "   ✓ очередь выкладки свободна"

TAG="${1:-latest}"
ACTIVE="$(cat "$STATE_FILE" 2>/dev/null || echo blue)"
INACTIVE=$([ "$ACTIVE" = blue ] && echo green || echo blue)

# Per-site port allocation — несколько Holy Grail сайтов на одной VPS.
# Blue на $PORT_BASE (+1 для cms), green на $PORT_BASE + $GREEN_OFFSET (default 100).
# Так blue=30xx / green=31xx — видно цвет по диапазону. Per-site offset 20:
# site-1 PORT_BASE=3000 → blue 3000/3001 + green 3100/3101.
# site-2 PORT_BASE=3020 → blue 3020/3021 + green 3120/3121.
# site-3 PORT_BASE=3040 → blue 3040/3041 + green 3140/3141.
PORT_BASE="${PORT_BASE:-3000}"
GREEN_OFFSET="${GREEN_OFFSET:-100}"
if [ "$INACTIVE" = blue ]; then
  INACTIVE_CLIENT_PORT=$PORT_BASE
  INACTIVE_CMS_PORT=$((PORT_BASE + 1))
else
  INACTIVE_CLIENT_PORT=$((PORT_BASE + GREEN_OFFSET))
  INACTIVE_CMS_PORT=$((PORT_BASE + GREEN_OFFSET + 1))
fi

echo "═══════════════════════════════════════════════════════"
echo " Deploy $SITE_SLUG"
echo "   active   : $ACTIVE"
echo "   inactive : $INACTIVE (cms=$INACTIVE_CMS_PORT, client=$INACTIVE_CLIENT_PORT)"
echo "   image tag: $TAG"
echo "═══════════════════════════════════════════════════════"

cd "$SCRIPT_DIR"

# Убедимся что external network существует (per-site, согласно compose.bluegreen.yml)
docker network inspect "$SITE_SLUG-net" >/dev/null 2>&1 || docker network create "$SITE_SLUG-net"

# ── Pre-flight: ensure-site-infra ────────────────────────────────────────
# Идемпотентно (no-op если всё уже на месте). Делает то, что забыли вручную при
# первом деплое нового сайта: MinIO bucket, nginx site-conf, LE-cert. Без этого
# первый деплой выходит с 502 / 404 на media / placeholder без серта.
#
# Требует на VPS:
#   - PRIMARY_DOMAIN env (или из vhost сайта если уже есть)
#   - EXTRA_DOMAINS env (опц.) — доп. домены сайта через запятую/пробел
#   - REDIRECT_DOMAINS env (опц.) — домены, которые отдают 301 на PRIMARY_DOMAIN
#     с тем же путём и query; www каждого из них перенаправляется тоже
#   - admin email для certbot — $CERTBOT_EMAIL env (fallback noreply@$PRIMARY_DOMAIN)
#   - shared host-nginx container `holygrail-nginx` (host-network mode)
#   - MinIO container `minio` доступен на 127.0.0.1:9100
#
# Несколько доменов на сайт — штатный сценарий: сайт запускается на временном
# домене, пока DNS основного ещё не доехал (покупка / смена NS / пропагация).
# Все домены слушаются сразу, серт выпускается только на резолвящиеся, остальные
# добираются на следующем деплое через --expand. Ручных шагов не требуется.
PRIMARY_DOMAIN="${PRIMARY_DOMAIN:-}"
EXTRA_DOMAINS="${EXTRA_DOMAINS:-}"
REDIRECT_DOMAINS="${REDIRECT_DOMAINS:-}"
NGINX_CONFD="/opt/proxy/nginx/conf.d"
NGINX_SNIPPETS="/opt/proxy/nginx/snippets"
CERTS_ROOT="/opt/proxy/certs"
WEBROOT="/opt/proxy/nginx/webroot"

# Конфиги прокси лежат под root с правами 600: без sudo чтение молча даёт пустоту,
# и сверка «изменилось ли» всегда видит расхождение. Пустота - только для
# отсутствующего файла.
read_root() { sudo cat "$1" 2>/dev/null || true; }

# Fallback: достать домен из уже существующего vhost этого сайта.
if [ -z "$PRIMARY_DOMAIN" ]; then
  for cand in "$NGINX_CONFD/${SITE_SLUG}.conf" "$NGINX_CONFD"/*.conf; do
    [ -f "$cand" ] || continue
    grep -q "${SITE_SLUG}-upstream-active" "$cand" 2>/dev/null || continue
    PRIMARY_DOMAIN="$(awk '/server_name/ && !/www\./ {print $2; exit}' "$cand" | tr -d ';')"
    [ -n "$PRIMARY_DOMAIN" ] && break
  done
fi
if [ -z "$PRIMARY_DOMAIN" ]; then
  echo "ERROR: PRIMARY_DOMAIN env not set and не удалось вывести из nginx-conf." >&2
  echo "Set: PRIMARY_DOMAIN=<your-domain> $0 $TAG" >&2
  exit 1
fi
CERTBOT_EMAIL="${CERTBOT_EMAIL:-noreply@${PRIMARY_DOMAIN}}"

# Полный список доменов: primary первым, дальше EXTRA_DOMAINS (запятая/точка с
# запятой/пробел — любой разделитель), дубли отбрасываем.
ALL_DOMAINS="$PRIMARY_DOMAIN"
for d in $(echo "$EXTRA_DOMAINS" | tr ',;' '  '); do
  [ -n "$d" ] || continue
  case " $ALL_DOMAINS " in *" $d "*) continue ;; esac
  ALL_DOMAINS="$ALL_DOMAINS $d"
done

# Перенаправляемые домены: старый адрес после переезда и купленные для защиты
# имени. Каждый вместе со своим www отдаёт 301 на основной, чтобы поиск не видел
# дублей. Имя, которое уже отдаёт сайт, сюда не попадает - иначе nginx получит
# одно имя в двух server-блоках.
REDIRECT_NAMES=""
for d in $(echo "$REDIRECT_DOMAINS" | tr ',;' '  '); do
  [ -n "$d" ] || continue
  for n in "$d" "www.${d#www.}"; do
    case " $ALL_DOMAINS www.$PRIMARY_DOMAIN $REDIRECT_NAMES " in *" $n "*) continue ;; esac
    REDIRECT_NAMES="$REDIRECT_NAMES $n"
  done
done
REDIRECT_NAMES="${REDIRECT_NAMES# }"

# nginx и certbot понимают только ASCII: кириллический домен задаётся punycode.
for d in $ALL_DOMAINS $REDIRECT_NAMES; do
  if printf '%s' "$d" | LC_ALL=C grep -q '[^A-Za-z0-9.-]'; then
    echo "ERROR: домен '$d' не в ASCII - задай его в punycode (xn--...)." >&2
    exit 1
  fi
done

# Имя LE-lineage. Новые сайты — по слагу: смена основного домена не должна рвать
# пути к серту внутри vhost. Сайты с уже выпущенным lineage-по-домену остаются на нём.
if [ -d "$CERTS_ROOT/live/$PRIMARY_DOMAIN" ]; then
  CERT_NAME="$PRIMARY_DOMAIN"
else
  CERT_NAME="$SITE_SLUG"
fi

echo
echo "→ Pre-flight ensure-site-infra"
echo "   primary : $PRIMARY_DOMAIN"
[ "$ALL_DOMAINS" != "$PRIMARY_DOMAIN" ] && echo "   domains : $ALL_DOMAINS"
[ -n "$REDIRECT_NAMES" ] && echo "   301     : $REDIRECT_NAMES"
echo "   cert    : $CERT_NAME"

# Порты сайта заняты чужим контейнером? Внятная ошибка вместо
# "bind: address already in use" из недр docker compose.
# Каждому сайту на хосте назначается своя PORT_BASE (шаг +20) — какая свободна,
# знает тот, кто ставит сайт; здесь только предупреждаем о коллизии.
for p in "$INACTIVE_CLIENT_PORT" "$INACTIVE_CMS_PORT"; do
  holder="$(docker ps --format '{{.Names}} {{.Ports}}' \
             | awk -v pat=":${p}->" '$0 ~ pat {print $1; exit}')"
  if [ -n "$holder" ] && [ "${holder#"${SITE_SLUG}"-}" = "$holder" ]; then
    echo "ERROR: порт $p уже занят контейнером '$holder' — это другой сайт." >&2
    echo "       PORT_BASE=$PORT_BASE конфликтует; выбери свободную базу (шаг +20)." >&2
    exit 1
  fi
done

# 1. MinIO bucket для media (same-origin proxy через /media/).
BUCKET="${SITE_SLUG}-media"
if ! docker exec minio mc ls "local/${BUCKET}" >/dev/null 2>&1; then
  echo "   • create MinIO bucket: $BUCKET"
  docker exec minio mc mb "local/${BUCKET}" >/dev/null
fi
docker exec minio mc anonymous set download "local/${BUCKET}" >/dev/null 2>&1 || true

# 2. nginx upstream snippets per-color с per-site portами (см. PORT_BASE / GREEN_OFFSET выше).
TEMPLATE_DIR="$(cd "$SCRIPT_DIR/../proxy-stack/nginx" && pwd)"
# Снипет пишется не только когда его нет, но и когда порты в нём разошлись
# с расчётными. Прежде существующий файл считался верным навсегда, и сайт,
# заведённый при другом шаге портов, продолжал звать порты, которых уже никто
# не слушает. Замечается это лишь при переключении цвета: неактивная половина
# лежит без дела, пока не станет активной, и тогда сайт отвечает пустотой
# (поймано на veo55: снипет звал 3010 при живом 3100).
for color in blue green; do
  snip="$NGINX_SNIPPETS/${SITE_SLUG}-upstream-${color}.conf"
  if [ "$color" = blue ]; then
    C_CLIENT=$PORT_BASE; C_CMS=$((PORT_BASE + 1))
  else
    C_CLIENT=$((PORT_BASE + GREEN_OFFSET)); C_CMS=$((PORT_BASE + GREEN_OFFSET + 1))
  fi

  WANTED="$(sed -e "s/<SITE_SLUG>/${SITE_SLUG}/g" \
                -e "s/<CMS_PORT>/${C_CMS}/g" \
                -e "s/<CLIENT_PORT>/${C_CLIENT}/g" \
              "$TEMPLATE_DIR/snippets/site-upstream-${color}.conf.template")"

  if [ ! -f "$snip" ]; then
    printf '%s\n' "$WANTED" | sudo tee "$snip" >/dev/null
    echo "   • generated $snip (cms=$C_CMS, client=$C_CLIENT)"
  elif [ "$(read_root "$snip")" != "$WANTED" ]; then
    printf '%s\n' "$WANTED" | sudo tee "$snip" >/dev/null
    echo "   • обновлён $snip: порты разошлись, стало cms=$C_CMS, client=$C_CLIENT"
  fi
done
# active symlink (blue по умолчанию для первого деплоя — deploy.sh ниже переключит).
if [ ! -L "$NGINX_SNIPPETS/${SITE_SLUG}-upstream-active.conf" ]; then
  sudo ln -sf "${SITE_SLUG}-upstream-blue.conf" "$NGINX_SNIPPETS/${SITE_SLUG}-upstream-active.conf"
fi

# 3. nginx site vhost. Имя файла — по слагу; сайты, заведённые до появления
# мультидоменности, продолжают жить на своём файле-по-домену.
if [ -f "$NGINX_CONFD/${PRIMARY_DOMAIN}.conf" ]; then
  vhost="$NGINX_CONFD/${PRIMARY_DOMAIN}.conf"
else
  vhost="$NGINX_CONFD/${SITE_SLUG}.conf"
fi
CERT_LIVE="$CERTS_ROOT/live/$CERT_NAME"

# Общие счётчики частоты (00-limits.conf) - не сайта, а VPS: файл один на все
# сайты в /opt/proxy/nginx/conf.d, и шаблоны vhost'ов на зоны из него ссылаются
# (zone=hls, ...). Копировать его из каждого сайта нельзя: деплой сайта на
# старой версии шаблона откатил бы файл к своим зонам, и чужой vhost перестал
# бы грузиться - nginx не принял бы конфиг целиком, легли бы все сайты разом.
#
# Поэтому сайт только дописывает недостающие ему зоны: объявлений зоны, которых
# ещё нет в общем файле, взять негде, а лишние строки vhost'ам не мешают. Сам
# файл на VPS ставится из deploy/proxy-stack (см. README) и здесь не
# уменьшается. Слияние - чистая функция из scripts/lib/limits-merge.sh
# (юнит-тесты в contracts/src/limits-merge.test.ts), запись атомарная:
# временный файл в той же папке и mv - rename не оставит наполовину
# дописанный конфиг при обрыве сессии.
if [ -f "$TEMPLATE_DIR/conf.d/00-limits.conf" ]; then
  shared_limits="$NGINX_CONFD/00-limits.conf"
  limits_lib="$SITE_DIR/scripts/lib/limits-merge.sh"
  if [ ! -f "$limits_lib" ]; then
    echo "ERROR: $limits_lib not found - обновите шаблон целиком (sync-template)." >&2
    exit 1
  fi
  # shellcheck source=../../scripts/lib/limits-merge.sh
  . "$limits_lib"
  current_limits="$(sudo cat "$shared_limits" 2>/dev/null || true)"
  # command substitution срезает хвостовые переводы строк у обеих сторон -
  # сравнение честное по содержимому, а один \n дописывается при записи.
  merged_limits="$(limits_merge_zones "$(cat "$TEMPLATE_DIR/conf.d/00-limits.conf")" "$current_limits")"
  if [ "$merged_limits" != "$current_limits" ]; then
    tmp_limits="$(sudo mktemp "$NGINX_CONFD/.00-limits.XXXXXX")"
    if ! printf '%s\n' "$merged_limits" | sudo tee "$tmp_limits" >/dev/null; then
      sudo rm -f "$tmp_limits"
      echo "ERROR: cannot write $tmp_limits" >&2
      exit 1
    fi
    sudo chmod 644 "$tmp_limits"
    sudo mv -f "$tmp_limits" "$shared_limits"
    echo "   • 00-limits.conf: дописаны зоны, которых не было на VPS"
  fi
fi

# /opt/proxy/certs и conf.d принадлежат root — от пользователя deploy обычный
# `[ -f ]` возвращает false даже когда файл есть. Без sudo скрипт «не видит»
# свежевыпущенный серт и оставляет сайт на http-only vhost: домен отвечает
# чужим сертификатом, потому что nginx отдаёт первый server-блок.
cert_file_exists() { sudo test -f "$1"; }
vhost_has_tls() { sudo grep -q 'ssl_certificate' "$vhost" 2>/dev/null; }

# Пока серта нет, TLS-vhost класть нельзя — nginx не стартует без файла серта.
# Временный HTTP-only vhost отдаёт ACME-челлендж и проксирует сайт как есть,
# чтобы он был доступен по http:// уже с первого деплоя.
write_http_only_vhost() {
  sudo tee "$vhost" >/dev/null <<EOF
# Временный vhost сайта ${SITE_SLUG}: серт ещё не выпущен.
# deploy.sh заменит его на TLS-версию, как только certbot отработает.
include /etc/nginx/snippets/${SITE_SLUG}-upstream-active.conf;

server {
    listen 80;
    listen [::]:80;
    server_name ${ALL_DOMAINS} www.${PRIMARY_DOMAIN};

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
        try_files \$uri =404;
    }

    location = /api/health {
        include /etc/nginx/snippets/proxy-upstream.conf;
        proxy_pass http://${SITE_SLUG}_client;
    }
    location /admin {
        include /etc/nginx/snippets/proxy-upstream.conf;
        proxy_pass http://${SITE_SLUG}_cms;
    }
    location /api {
        include /etc/nginx/snippets/proxy-upstream.conf;
        proxy_pass http://${SITE_SLUG}_cms;
    }
    location / {
        include /etc/nginx/snippets/proxy-upstream.conf;
        proxy_pass http://${SITE_SLUG}_client;
    }
}
EOF
  # Без серта перенаправляем по http: https на этих именах ещё не отвечает.
  if [ -n "$REDIRECT_NAMES" ]; then
    sudo tee -a "$vhost" >/dev/null <<EOF

# redirect-names: ${REDIRECT_NAMES}
server {
    listen 80;
    listen [::]:80;
    server_name ${REDIRECT_NAMES};

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
        try_files \$uri =404;
    }

    location / {
        return 301 http://${PRIMARY_DOMAIN}\$request_uri;
    }
}
EOF
  fi
}

# Полный TLS-vhost из шаблона; перенаправления дописываются вторым шаблоном.
write_tls_vhost() {
  {
    render_template "$TEMPLATE_DIR/conf.d/site.conf.template"
    if [ -n "$REDIRECT_NAMES" ]; then
      echo
      render_template "$TEMPLATE_DIR/conf.d/site-redirect.conf.template"
    fi
  } | sudo tee "$vhost" >/dev/null
}

render_template() {
  sed -e "s/<ALL_SERVER_NAMES>/${ALL_DOMAINS}/g" \
      -e "s/<REDIRECT_SERVER_NAMES>/${REDIRECT_NAMES}/g" \
      -e "s/<PRIMARY_DOMAIN>/${PRIMARY_DOMAIN}/g" \
      -e "s/<CERT_NAME>/${CERT_NAME}/g" \
      -e "s/<SITE_SLUG>/${SITE_SLUG}/g" \
      "$1"
}

# Набор доменов в текущем vhost — чтобы поймать добавление/смену домена.
# Без этого vhost, созданный один раз, навсегда остаётся со старым server_name.
# Перенаправления сверяются по строке redirect-names: у vhost без них её нет,
# и пустой список совпадает с пустым - старые сайты не переписываются.
vhost_text="$(read_root "$vhost")"
current_names="$(awk '/^[[:space:]]*server_name/ {sub(/;.*/,""); sub(/^[[:space:]]*server_name[[:space:]]*/,""); print; exit}' <<<"$vhost_text")"
current_names="$current_names | $(sed -n '0,/^# redirect-names: /s/^# redirect-names: //p' <<<"$vhost_text")"
want_names="$ALL_DOMAINS www.${PRIMARY_DOMAIN} | $REDIRECT_NAMES"

if [ ! -f "$vhost" ]; then
  write_http_only_vhost
  echo "   • generated $vhost (http-only, серт ещё не выпущен)"
  docker exec holygrail-nginx nginx -s reload >/dev/null 2>&1 || true
elif [ "$current_names" != "$want_names" ]; then
  echo "   • набор доменов изменился: [$current_names] → [$want_names]"
  if cert_file_exists "$CERT_LIVE/fullchain.pem"; then
    write_tls_vhost
  else
    write_http_only_vhost
  fi
  docker exec holygrail-nginx nginx -s reload >/dev/null 2>&1 || true
fi

# 4. LE-cert через certbot/certbot docker (webroot challenge).
# Выпускаем только на домены, которые уже резолвятся: ACME http-01 требует,
# чтобы имя указывало на этот хост. Остальные пропускаем с предупреждением —
# они доедут сами на следующем деплое, когда обновится DNS.
CERT_DOMAINS=""
CERT_SKIPPED=""
for d in $ALL_DOMAINS "www.$PRIMARY_DOMAIN" $REDIRECT_NAMES; do
  if getent hosts "$d" >/dev/null 2>&1; then
    CERT_DOMAINS="$CERT_DOMAINS $d"
  else
    CERT_SKIPPED="$CERT_SKIPPED $d"
  fi
done
[ -n "$CERT_SKIPPED" ] && echo "   • DNS ещё не резолвится, серт без них:$CERT_SKIPPED"

if [ -z "$CERT_DOMAINS" ]; then
  echo "   ! ни один домен сайта не резолвится — серт не выпускаем, сайт по http://"
else
  # Что уже покрыто текущим сертом (SAN-список).
  cert_san=""
  if cert_file_exists "$CERT_LIVE/cert.pem"; then
    cert_san="$(sudo openssl x509 -in "$CERT_LIVE/cert.pem" -noout -text 2>/dev/null \
                 | tr ',' '\n' | sed -n 's/.*DNS://p' | tr -d ' ' | tr '\n' ' ')"
  fi
  need_issue=0
  for d in $CERT_DOMAINS; do
    case " $cert_san " in *" $d "*) ;; *) need_issue=1 ;; esac
  done

  if [ "$need_issue" = 1 ]; then
    echo "   • issuing LE cert '$CERT_NAME' for:$CERT_DOMAINS"
    cert_args=""
    for d in $CERT_DOMAINS; do cert_args="$cert_args -d $d"; done
    # shellcheck disable=SC2086
    if sudo docker run --rm \
        -v "$CERTS_ROOT:/etc/letsencrypt" \
        -v "$WEBROOT:/var/www/certbot" \
        certbot/certbot:latest certonly \
        --webroot --webroot-path=/var/www/certbot \
        --cert-name "$CERT_NAME" $cert_args --expand \
        --email "$CERTBOT_EMAIL" --agree-tos --no-eff-email --non-interactive \
        --keep-until-expiring; then
      echo "   ✓ cert ok"
    else
      # Не валим деплой: контейнеры поднимутся, сайт останется на http://
      # до следующего прогона. Иначе недоехавший DNS блокирует релиз кода.
      echo "   ! certbot не смог выпустить серт — деплой продолжается по http://" >&2
    fi
  fi

  # Серт на месте, а vhost ещё http-only → переставить на TLS.
  if cert_file_exists "$CERT_LIVE/fullchain.pem" && ! vhost_has_tls; then
    write_tls_vhost
    echo "   • vhost переключён на TLS"
  fi
fi

# 5. Reload nginx чтобы подцепить vhost / новый серт (idempotent).
docker exec holygrail-nginx nginx -t >/dev/null 2>&1 && \
  docker exec holygrail-nginx nginx -s reload >/dev/null 2>&1 || true
echo "   ✓ infra ready"

# Idempotency — skip если запрошенный SHA уже задеплоен на active.
# (актуально при workflow rerun / повторных triggers того же commit'а)
#
# Стоит после подготовки инфраструктуры, а не до неё: смена доменов в переменных
# без нового коммита тоже должна доехать. Подготовка идемпотентна - на неизменных
# доменах ничего не трогает, а контейнеры пропуск по-прежнему не пересоздаёт.
#
# FORCE_REDEPLOY=1 отменяет пропуск. Нужен, когда изменился не код, а секреты:
# ротация ключа или новая переменная в Infisical доезжают до приложения только
# при пересоздании контейнеров, а нового коммита при этом нет.
if [ "${FORCE_REDEPLOY:-}" = "1" ]; then
  echo
  echo "→ FORCE_REDEPLOY=1 — перекатываем тот же SHA (обычно ради новых секретов)"
elif [ "$TAG" != "latest" ] && [ "$ACTIVE" != "" ]; then
  if [ "$ACTIVE" = blue ]; then
    ACTIVE_CLIENT_PORT=$PORT_BASE
  else
    ACTIVE_CLIENT_PORT=$((PORT_BASE + GREEN_OFFSET))
  fi
  CURRENT_SHA=$(curl -sf --max-time 3 "http://localhost:$ACTIVE_CLIENT_PORT/api/health" 2>/dev/null \
                 | jq -r '.sha' 2>/dev/null || echo "")
  EXPECTED_SHORT=$(echo "$TAG" | cut -c1-7)
  if [ -n "$CURRENT_SHA" ] && [ "$CURRENT_SHA" = "$EXPECTED_SHORT" ]; then
    echo
    echo "✓ SHA $EXPECTED_SHORT уже задеплоен на $ACTIVE — skip"
    exit 0
  fi
fi

# 1. Pull новых images
echo
echo "→ Pulling images (tag=$TAG)..."
SITE_SLUG=$SITE_SLUG \
COLOR=$INACTIVE \
CMS_PORT=$INACTIVE_CMS_PORT \
CLIENT_PORT=$INACTIVE_CLIENT_PORT \
TAG=$TAG \
  "${INFISICAL_RUN[@]}" -p "$SITE_SLUG-$INACTIVE" -f "$COMPOSE_FILE" pull

# 2. Up inactive
echo
echo "→ Starting $INACTIVE..."
SITE_SLUG=$SITE_SLUG \
COLOR=$INACTIVE \
CMS_PORT=$INACTIVE_CMS_PORT \
CLIENT_PORT=$INACTIVE_CLIENT_PORT \
TAG=$TAG \
  "${INFISICAL_RUN[@]}" -p "$SITE_SLUG-$INACTIVE" -f "$COMPOSE_FILE" up -d

# 3. Healthcheck loop — 60 секунд total (30 итераций × 2 сек)
echo
echo "→ Healthcheck loop (max 60s)..."
HEALTHY=false
for i in $(seq 1 30); do
  if curl -sf --max-time 3 "http://localhost:$INACTIVE_CMS_PORT/api/access" >/dev/null 2>&1 && \
     curl -sf --max-time 3 "http://localhost:$INACTIVE_CLIENT_PORT/api/health" >/dev/null 2>&1; then
    echo "   ✓ $INACTIVE healthy (after $((i*2))s)"
    HEALTHY=true
    break
  fi
  sleep 2
done

if [ "$HEALTHY" != true ]; then
  echo
  echo "   ✗ $INACTIVE failed healthcheck after 60s — rolling back"
  echo "   cms logs (last 30):"
  docker logs --tail 30 "$SITE_SLUG-cms-$INACTIVE" 2>&1 | sed 's/^/     /'
  SITE_SLUG=$SITE_SLUG \
  COLOR=$INACTIVE \
  CMS_PORT=$INACTIVE_CMS_PORT \
  CLIENT_PORT=$INACTIVE_CLIENT_PORT \
  TAG=$TAG \
    "${INFISICAL_RUN[@]}" -p "$SITE_SLUG-$INACTIVE" -f "$COMPOSE_FILE" down
  exit 1
fi

rollback_inactive() {
  docker logs --tail 30 "$SITE_SLUG-cms-$INACTIVE" 2>&1 | sed 's/^/     /'
  SITE_SLUG=$SITE_SLUG \
  COLOR=$INACTIVE \
  CMS_PORT=$INACTIVE_CMS_PORT \
  CLIENT_PORT=$INACTIVE_CLIENT_PORT \
  TAG=$TAG \
    "${INFISICAL_RUN[@]}" -p "$SITE_SLUG-$INACTIVE" -f "$COMPOSE_FILE" down
}

# 3.5. Auto-migrate. Идемпотентно: `payload migrate` skip'ает уже применённые.
# Запускается ДО switch nginx — чтобы новый цвет получил актуальную schema до
# того как принять traffic. Старый цвет ещё работает на старой schema; для
# expand-only миграций это safe (см. payload-migration skill, blue-green safety).
# Для несовместимых rename/drop — миграция может временно сломать старый цвет
# (~5-10 сек до switch). Это редкий path, помечать `// @needs-maintenance`.
echo
echo "→ Applying migrations (pnpm migrate)..."
# Вывод миграции сохраняем целиком: при обрезке хвостом текст ошибки терялся,
# и в логе оставался только стек без причины.
MIGRATE_LOG=$(mktemp)
if ! docker exec "$SITE_SLUG-cms-$INACTIVE" pnpm --filter cms migrate >"$MIGRATE_LOG" 2>&1; then
  echo "   ✗ migrate failed — rolling back"
  echo "   ── вывод миграции ──"
  sed 's/^/     /' "$MIGRATE_LOG"
  rm -f "$MIGRATE_LOG"
  rollback_inactive
  exit 1
fi
sed 's/^/     /' "$MIGRATE_LOG"
rm -f "$MIGRATE_LOG"

# 3.5b. Verify: `payload migrate` может тихо выйти с кодом 0 без применения новой
# миграции. Проверяем через `migrate:status`, что в колонке Ran не осталось `No`.
MIGRATE_STATUS_LOG=$(mktemp)
if ! docker exec "$SITE_SLUG-cms-$INACTIVE" pnpm --filter cms migrate:status >"$MIGRATE_STATUS_LOG" 2>&1; then
  echo "   ✗ migrate:status failed — rolling back"
  echo "   ── вывод migrate:status ──"
  sed 's/^/     /' "$MIGRATE_STATUS_LOG"
  rm -f "$MIGRATE_STATUS_LOG"
  rollback_inactive
  exit 1
fi
ESC=$(printf '\033')
PENDING_MIGRATIONS=$(sed "s/${ESC}\[[0-9;]*[A-Za-z]//g" "$MIGRATE_STATUS_LOG" \
  | grep -E '([│|][[:space:]]*No[[:space:]]*[│|]|Pending migrations)' || true)
if [ -n "$PENDING_MIGRATIONS" ]; then
  echo "   ✗ migrate exited 0, but unapplied migrations remain — rolling back"
  echo "   ── неприменённые миграции ──"
  printf '%s\n' "$PENDING_MIGRATIONS" | sed 's/^/     /'
  rm -f "$MIGRATE_STATUS_LOG"
  rollback_inactive
  exit 1
fi
rm -f "$MIGRATE_STATUS_LOG"
echo "   ✓ migrations applied and verified"

# 3.6. Seed — идемпотентный засев стартового контента (home page, initial admin
# если задан ADMIN_INITIAL_PASSWORD). На существующей БД — no-op: home создаётся
# с уникальным { slug: 'home' }, admin skip'ается если уже есть с таким email.
# Non-blocking: seed failure не откатывает deploy, потому что deploy может
# пройти нормально и без seed (например при hotfix'е).
#
# SEED_PRESET выбирает набор: по умолчанию `minimal` — нейтральный старт без
# следов движка (#72). Витрину самого WHG (лендинг + FAQ + брендинг) ставит
# `whg-landing`, и он включается только на whg.sawking.tech — через
# SEED_PRESET=whg-landing в его .env.production.
SEED_PRESET="${SEED_PRESET:-minimal}"
echo
echo "→ Seeding content (preset: $SEED_PRESET, idempotent)..."
if docker exec "$SITE_SLUG-cms-$INACTIVE" pnpm --filter cms run "seed:$SEED_PRESET" 2>&1 | tail -20; then
  echo "   ✓ seed applied"
else
  echo "   ⚠ seed failed — deploy continues (не блокер)"
fi

# 4. Switch nginx upstream symlink (хост путь = bind-mount в nginx container).
# Snippets именованы per-site чтобы несколько Holy Grail сайтов могли стоять
# рядом на одной VPS без конфликтов имён.
echo
echo "→ Switching nginx upstream → $INACTIVE..."
ln -sf "$SITE_SLUG-upstream-$INACTIVE.conf" "/opt/proxy/nginx/snippets/$SITE_SLUG-upstream-active.conf"
docker exec holygrail-nginx nginx -t
docker exec holygrail-nginx nginx -s reload
echo "   ✓ nginx reloaded"

# 5. Save state
echo "$INACTIVE" > "$STATE_FILE"

# 6. Wait + stop old color (если был ranee active)
if [ "$ACTIVE" != "$INACTIVE" ] && docker ps --format '{{.Names}}' | grep -q "$SITE_SLUG-cms-$ACTIVE"; then
  echo
  echo "→ Draining old $ACTIVE (5s grace)..."
  sleep 5
  if [ "$ACTIVE" = blue ]; then
    OLD_CLIENT_PORT=$PORT_BASE
    OLD_CMS_PORT=$((PORT_BASE + 1))
  else
    OLD_CLIENT_PORT=$((PORT_BASE + GREEN_OFFSET))
    OLD_CMS_PORT=$((PORT_BASE + GREEN_OFFSET + 1))
  fi
  SITE_SLUG=$SITE_SLUG \
  COLOR=$ACTIVE \
  CMS_PORT=$OLD_CMS_PORT \
  CLIENT_PORT=$OLD_CLIENT_PORT \
  TAG=$TAG \
    "${INFISICAL_RUN[@]}" -p "$SITE_SLUG-$ACTIVE" -f "$COMPOSE_FILE" down
  echo "   ✓ $ACTIVE stopped"
fi

# 6.5. Пробег медиатеки: заготовка кадра и ступени у файлов, залитых раньше.
# Хук снимает их только при заливке, поэтому после обновления показа старые
# снимки оставались без размытия и с прежними ступенями, пока пробег не запустят
# руками. Идёт после переключения: сайт уже на новой версии, а пробег трогает
# только неполные файлы - на обычной выкладке он ничего не пересобирает.
# Не блокер: неудача не откатывает выкладку. Отключить: RESTOCK_MEDIA=0.
if [ "${RESTOCK_MEDIA:-1}" != "0" ]; then
  echo
  echo "→ Restocking media (заготовка и ступени у старых файлов)..."
  if timeout 1800 docker exec "$SITE_SLUG-cms-$INACTIVE" pnpm -s --filter cms restock:media --apply 2>&1 | tail -3; then
    echo "   ✓ media restock done"
  else
    echo "   ⚠ media restock failed — deploy continues (не блокер)"
  fi
fi

# 7. Post-success housekeeping — удалить unused images / containers / buildx-
# cache. Делается после успешного switch чтобы освободить место под следующий
# deploy. Активные blue/green контейнеры удерживают свои images — они НЕ будут
# затронуты. `docker image prune -af` удалит только unused (старые SHA-теги,
# базовые слои не attached). buildx prune --keep-storage 2GB — компромисс между
# скоростью кэша и распуханием. На VPS с 5+ сайтами в будущем это обязательная
# дисциплина — без неё 80 GB забьются за 10-15 deploy'ев.
echo
echo "→ Post-deploy cleanup (свои образы, свои контейнеры, общий кэш)..."
# Уборка после переключения не должна ронять прогон: сайт уже на новой версии,
# и красный прогон здесь означает лишь то, что удалять было нечего - `grep`
# без совпадений возвращает единицу, а `set -e` считает это провалом деплоя.
# Поймано 31.08.2026 на fitness-mafia: сайт выложен и здоров, прогон красный.
#
# Убираем по владению, а не по возрасту. Хост общий: пока один сайт убирает за
# собой, соседний создаёт свои контейнеры и тянет образы. Уборка «всё, что
# старше двух часов» сносила их прямо из-под него - выкладка падала на «нет
# такого контейнера», а сайт оставался на прежней версии. Возраст тут вообще не
# та мера: образ соседа может быть недельным и всё равно рабочим.
#
# Своё узнаётся по имени: образы `<реестр>/<владелец>/<слаг>-{cms,client}`,
# контейнеры `<слаг>-*`. Чужое не трогаем ни при каком возрасте.

# Образы, которые держат живые контейнеры - и свои, и чужие. Сравнение идёт по
# полному отпечатку: `docker ps` показывает то тег, то идентификатор, и по имени
# такое сравнение промахивается.
#
# Имена переменных здесь латиницей не по привычке: оболочка на прод-хосте
# кириллические имена не принимает и падает на «not a valid identifier», унося
# с собой прогон выкладки.
busy_images=$(docker ps -aq | xargs -r docker inspect --format '{{.Image}}' 2>/dev/null | sort -u || true)

docker images --no-trunc --format '{{.Repository}}:{{.Tag}} {{.ID}}' |
  grep -E "/${SITE_SLUG}-(cms|client):" |
  while read -r ref digest; do
    if echo "$busy_images" | grep -qxF "$digest"; then continue; fi
    # Образ этой самой выкладки не трогаем, даже если контейнер ещё не поднят:
    # вторая выкладка того же сайта успевает собрать его, пока первая убирает.
    case "$ref" in *:"$TAG") continue ;; esac
    docker rmi "$ref" >/dev/null 2>&1 && echo "   убран свой образ: $ref" || true
  done

# Свои остановленные контейнеры прошлых цветов. Живой цвет сюда не попадает: он
# в состоянии running.
docker ps -a --filter "name=^${SITE_SLUG}-" --filter "status=exited" -q |
  xargs -r docker rm >/dev/null 2>&1 || true

# Безымянные слои и кэш сборки ничьи - вот их и чистим по возрасту.
docker image prune -f --filter "until=2h" 2>&1 | grep -E "Total reclaimed" | tail -1 | sed 's/^/   /' || true
docker buildx prune -af --keep-storage 2GB --filter "until=2h" 2>&1 | grep -E "Total" | tail -1 | sed 's/^/   /' || true
echo "   Disk: $(df -h / | tail -1 | awk '{print $3" used / "$2" ("$5")"}')"

echo
echo "═══════════════════════════════════════════════════════"
echo " ✓ Deploy done. Active: $INACTIVE, tag: $TAG"
echo "═══════════════════════════════════════════════════════"
