#!/usr/bin/env bash
# Слияние зон частоты обращений: общий 00-limits.conf VPS дополняется зонами
# сайта, которых в нём ещё нет. Чистые функции - без записи, sudo и nginx:
# deploy/prod/deploy.sh зовёт limits_merge_zones и сам пишет результат
# атомарно, юнит-тесты (contracts/src/limits-merge.test.ts) гоняют их через
# прямой вызов файла.
#
# Объявление - строка, начинающаяся с директивы limit_req_zone или
# limit_req_status. Строки с # в начале - комментарии, ключами не считаются:
# комментарий «# зона hls: ...» раньше подавлял дописывание настоящей зоны.
# Имя зоны - целиком между zone= и следующим двоеточием, дефис и подчёркивание
# внутри имени - часть имени (media-files != media).
#
# Использование (прямой вызов):
#   limits-merge.sh <template> <current>   # печатает слитый файл в stdout

set -euo pipefail

# Ключ объявления: имя зоны для limit_req_zone, имя директивы для остальных.
limits_declaration_key() {
  local line="$1"
  case "$line" in
    limit_req_zone*)
      sed -n 's/.*[[:space:]]zone=\([A-Za-z0-9_-]*\):.*/\1/p' <<< "$line"
      ;;
    limit_req_status*)
      printf 'limit_req_status'
      ;;
    *) return 1 ;;
  esac
}

# Есть ли в тексте current объявление с таким ключом (комментарии не в счёт).
limits_has_declaration() {
  local current="$1" key="$2" line trimmed k
  while IFS= read -r line || [ -n "$line" ]; do
    trimmed="${line#"${line%%[![:space:]]*}"}"
    case "$trimmed" in
      '' | '#'*) continue ;;
      limit_req_zone* | limit_req_status*) ;;
      *) continue ;;
    esac
    k="$(limits_declaration_key "$line")" || continue
    [ -n "$k" ] || continue
    if [ "$k" = "$key" ]; then
      return 0
    fi
  done <<< "$current"
  return 1
}

# Слитый файл в stdout: current как есть, недостающие объявления шаблона - в
# хвост, с переводом строки между блоками, если current его не держал.
limits_merge_zones() {
  local template="$1" current="$2" line trimmed key missing=""
  # command substitution срезает хвостовые переводы строк: нормализуем, чтобы
  # повторный прогон по своему же выводу был идемпотентен и не терял \n в конце.
  while [ -n "$current" ] && [ "${current: -1}" = $'\n' ]; do
    current="${current%$'\n'}"
  done
  while IFS= read -r line || [ -n "$line" ]; do
    trimmed="${line#"${line%%[![:space:]]*}"}"
    case "$trimmed" in
      '' | '#'*) continue ;;
      limit_req_zone* | limit_req_status*) ;;
      *) continue ;;
    esac
    key="$(limits_declaration_key "$line")" || continue
    [ -n "$key" ] || continue
    if ! limits_has_declaration "$current" "$key"; then
      missing+="$line"$'\n'
    fi
  done <<< "$template"
  if [ -n "$current" ]; then
    printf '%s\n' "$current"
  fi
  if [ -n "$missing" ]; then
    printf '%s' "$missing"
  fi
}

# Слияние файлов на диске: limits_merge_zones_file <template-file> <current-file>
limits_merge_zones_file() {
  limits_merge_zones "$(cat "$1")" "$(cat "$2")"
}

# Прямой вызов: limits-merge.sh <template-file> <current-file>
if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  if [ "$#" -ne 2 ]; then
    echo "usage: limits-merge.sh <template> <current>" >&2
    exit 64
  fi
  limits_merge_zones_file "$1" "$2"
fi
