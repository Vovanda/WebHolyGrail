#!/usr/bin/env bash
#
# Проваливает перенос, если fast-forward <source> в <target> нельзя делать:
# проверяется каждый коммит переноса, а не только последний.
#
#   scripts/wait-for-checks.sh <репозиторий> <target-ветка> <source-ветка> [<минут>]
#
# Требование - чеки, названные защитой target, и читаются они с той ветки:
# пять зелёных из двадцати двух - не зелёная голова. Защита читается по
# target, поэтому правило, верное для dev и не верное для main, применяется
# там, где оно есть.
#
# Коммит, у которого все обязательные чеки отчитались и все зелёные, -
# зелёный. Коммит, где часть зелёные, а часть skipped, - skipped: skip
# говорит, что коммит не трогал то, что проверяет чек, и сам по себе он не
# стоит. Доверие идёт по цепочке: от головы вниз первый зелёный коммит
# поручается за skipped-коммиты над ним, и больше никто. Красный, или
# обязательный чек, который так и не отчитался, останавливает перенос на
# коммите, где это случилось.
#
# Прохождение короткое по умыслу: десять коммитов подряд с одними skipped -
# ветка не проходила через PR, и на десяти это перестаёт быть случайностью.
# Дальше сообщение говорит, что делать: PR на ветке прогонит чеки, и
# следующий перенос их найдёт.
#
# Пуш с GITHUB_TOKEN не проходит через защиту ветки, поэтому этот скрипт -
# барьер, на который опирается fast-forward, а не второе мнение о защите,
# которую GitHub уже применил.
set -euo pipefail

repository="$1" target="$2" source="$3" minutes="${4:-40}"

# Сколько коммитов подряд с одними skipped у обязательных чеков допустимо,
# прежде чем цепочка перестанет внушать доверие.
limit=10

fail() { echo "::error::$1"; exit 1; }

# Одна строка на чек коммита: "<имя>\t<статус>\t<итог>"; у незапущенного
# итога нет.
checks() {
    gh api "repos/$repository/commits/$1/check-runs?per_page=100" --paginate 2>/dev/null \
        | jq -r -s '.[].check_runs[] | "\(.name)\t\(.status)\t\(.conclusion // "-")"' \
        | tr -d '\r'
}

git fetch -q origin "+refs/heads/$target:refs/remotes/origin/$target" "+refs/heads/$source:refs/remotes/origin/$source" \
    || fail "не читаются $target и $source из origin"
git merge-base --is-ancestor "origin/$target" "origin/$source" \
    || fail "$target не предок $source: перенос не будет fast-forward; влей $target в $source"

mapfile -t commits < <(git rev-list --reverse "origin/$target..origin/$source")
[ "${#commits[@]}" -gt 0 ] || fail "$source не несёт ничего, чего нет в $target"

echo "$source несёт ${#commits[@]} коммит(а) в $target"

# Голова переноса сохраняет подпись: rebase пересоздаёт каждый коммит, и
# пересозданный коммит - тот, на котором чеки не бегали вовсе. Кнопка rebase
# на PR - единственный путь, которым коммит так приезжает, и вопрос здесь не
# в том, кто подписал, а в том, что это вообще тот коммит, который
# проверялся.
#
# Вопрос - несёт ли объект подпись, и читается она из самого объекта. `%G?`
# отвечает на другой вопрос - может ли эта машина её проверить - а у
# CI-раннера нет keyring и нет `gpg.format=ssh`, поэтому ssh-подпись он
# сообщает как отсутствующую. Подпись, которую здесь нельзя проверить, -
# всё равно подпись.
head=${commits[${#commits[@]}-1]}
# Объект читается в переменную: `git cat-file | grep -q` закрывает канал на первом
# совпадении, cat-file получает SIGPIPE, и pipefail роняет проверку ложным «без
# подписи» на коммите с большим сообщением.
head_object=$(git cat-file commit "$head")
if ! grep -qi '^gpgsig' <<< "$head_object"; then
    fail "${head:0:7} не несёт подписи - это не тот коммит, на котором бегали чеки: rebase пересоздаёт коммит и оставляет прогоны CI на старом. Переноси fast-forward-ом, через этот workflow."
fi
echo "голова переноса, ${head:0:7}, несёт подпись"

# Чеки, названные защитой, читаются до всяких суждений: без них «зелёная» не
# отличить от «половина чеков не бегала». Endpoint branch-rules отвечает за
# оба вида защиты - классическое правило и ruleset - правилами, действующими
# на ветке. Классический endpoint защиты отвечает 403 на токен workflow, и
# тело этого ответа читалось бы как список чеков: неответавший вызов роняет
# перенос этими словами, а не мусором из ответа.
if ! required=$(gh api "repos/$repository/rules/branches/$target" \
    --jq '.[] | select(.type == "required_status_checks") | .parameters.required_status_checks[].context' 2>/dev/null); then
    fail "не читаются правила $target: endpoint branch-rules не ответил"
fi
[ -n "$required" ] || fail "защита $target не называет обязательных чеков: зелёную голову не отличить от красной"
echo "защита $target называет $(grep -c . <<< "$required") чек(а)"

# Что есть коммит: "green", "skipped", "red", "incomplete" или "running" -
# и что с ним не так.
verdict() {
    local sha="$1" output missing="" red="" notgreen="" running=0
    output=$(checks "$sha")
    while read -r name; do
        [ -n "$name" ] || continue
        line=$(awk -F'\t' -v n="$name" '$1 == n' <<< "$output" | head -1)
        if [ -z "$line" ]; then
            missing+="    $name: не запущен"$'\n'
            continue
        fi
        status=$(cut -f2 <<< "$line") conclusion=$(cut -f3 <<< "$line")
        if [ "$status" != "completed" ]; then
            running=1
            continue
        fi
        case "$conclusion" in
            success) ;;
            skipped|neutral) notgreen+="    $name: $conclusion"$'\n' ;;
            *) red+="    $name: $conclusion"$'\n' ;;
        esac
    done <<< "$required"

    # Чек, не названный защитой: красный блокирует как обязательный красный.
    # Джобы самого этого workflow - не чеки кода: отменённый или упавший
    # прогон promote оставляет их на коммите, и следующий promote не должен
    # читать собственный мусор как красный чек.
    while IFS=$'\t' read -r name status conclusion; do
        [ -n "$name" ] || continue
        grep -qxF "$name" <<< "$required" && continue
        case "$name" in
            "Check and fast-forward"|"Deploy site") continue ;;
        esac
        if [ "$status" = "completed" ] && [ "$conclusion" != "success" ] && [ "$conclusion" != "skipped" ] && [ "$conclusion" != "neutral" ]; then
            red+="    $name: $conclusion (не обязательный)"$'\n'
        elif [ "$status" != "completed" ]; then
            running=1
        fi
    done <<< "$output"

    [ -n "$red" ] && { printf 'red\n%s' "$red"; return; }
    [ -n "$missing" ] && { printf 'incomplete\n%s' "$missing"; return; }
    [ "$running" -eq 1 ] && { printf 'running\n'; return; }
    [ -n "$notgreen" ] && { printf 'skipped\n%s' "$notgreen"; return; }
    printf 'green\n'
}

# Прохождение: от головы вниз, skipped-коммиты поручаются первым зелёным
# под ними.
span=0
for (( i=${#commits[@]}-1; i>=0; i-- )); do
    sha=${commits[$i]} short=${sha:0:7}

    for minute in $(seq 1 "$minutes"); do
        result=$(verdict "$sha")
        state=${result%%$'\n'*}
        [ "$state" = "running" ] || break
        [ "$minute" -lt "$minutes" ] || fail "чеки $short всё ещё бегут после $minutes минут"
        sleep 60
    done
    detail=${result#*$'\n'}

    case "$state" in
        green)
            echo "$short: зелёный, поручается за $((${#commits[@]} - 1 - i)) коммит(а) над ним"
            exit 0
            ;;
        skipped)
            span=$((span + 1))
            if [ "$span" -gt "$limit" ]; then
                fail "$short skipped, и $span коммит(а) над ним без зелёного чека: слишком длинная цепочка, чтобы ей верить. Открой PR на этой ветке, чтобы чеки пробежали, и запусти снова; атомарная ветка - один-семь коммитов, эта длиннее (git-style)."
            fi
            echo "$short: skipped, смотрю ниже"
            ;;
        red)
            echo "::error::$short не прошёл:"
            printf '%s' "$detail"
            exit 1
            ;;
        incomplete)
            echo "::error::у $short обязательные чеки так и не отчитались:"
            printf '%s' "$detail"
            exit 1
            ;;
    esac
done

fail "ни один коммит $source не несёт зелёного чека: открой PR на ветке, чтобы чеки пробежали, и запусти снова"
