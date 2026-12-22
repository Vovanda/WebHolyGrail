#!/usr/bin/env bash
#
# Проваливается, когда коммит, доехавший до защищённой ветки, потерял
# подпись.
#
#   scripts/check-signatures.sh <ветка> <базовый коммит или sha>
#
# PR входит в dev fast-forward-ом, не rebase и не merge-коммитом (CLAUDE.md):
# fast-forward двигает ветку и оставляет каждый коммит как есть, поэтому
# подпись и пробеги чеков остаются с ним. Rebase пересоздаёт каждый коммит -
# новый SHA, нет подписи, нет своих прогонов CI - а diff тот же, так что
# ничего, что смотрит на PR, потери не видит: к моменту нажатия кнопки
# приехавшие коммиты - уже не те, что проверялись.
#
# GitHub не может запретить это из ruleset: правило PR обязано назвать хотя
# бы один метод слияния, линейная история запрещает merge-коммит, а rebase и
# squash в репо разрешены и пересоздают каждый коммит - остаётся кнопка,
# которая создаёт новый SHA. Поэтому потеря ловится здесь, после пуша, и
# красный прогон - сигнал, что случился rebase/squash-merge.
#
#   scripts/check-signatures.sh dev origin/dev~5    пять коммитов, приехавших на dev последними
#   scripts/check-signatures.sh dev <base-sha>       всё после этого коммита
set -euo pipefail

branch="$1" base="$2"

commits=$(git rev-list "$base..origin/$branch" 2>/dev/null || git rev-list "$base..$branch")
[ -n "$commits" ] || { echo "на $branch после $base проверять нечего"; exit 0; }

unsigned=""
while read -r sha; do
    [ -n "$sha" ] || continue
    # Вопрос - несёт ли коммит подпись, читается из самого объекта. `%G?`
    # отвечает на другой: может ли эта машина её проверить. У CI-раннера нет
    # keyring и файла allowed signers, ssh-подпись там сообщается как
    # отсутствующая вовсе, а git пишет "gpg.ssh.allowedSignersFile needs to
    # be configured".
    # Объект читается в переменную: пайп в grep -q даёт cat-file SIGPIPE на
    # большом сообщении, и pipefail роняет проверку ложным «без подписи».
    object=$(git cat-file commit "$sha")
    if ! grep -qi '^gpgsig' <<< "$object"; then
        unsigned+="    ${sha:0:7} $(git log -1 --format='%s' "$sha")"$'\n'
    fi
done <<< "$commits"

if [ -n "$unsigned" ]; then
    echo "::error::$branch несёт коммиты без подписи:"
    printf '%s' "$unsigned"
    echo "PR входит в $branch fast-forward-ом, не rebase (CLAUDE.md): rebase пересоздаёт каждый коммит, и подпись с пробегами чеков теряются вместе со старым SHA."
    echo "Правило PR обязано позволить хоть один метод слияния, линейная история запрещает merge-коммит, а rebase и squash пересоздают коммит - кнопку убрать нельзя. Вливай следующий PR fast-forward-ом, через promote.yml."
    exit 1
fi

echo "$branch: каждый коммит после $base сохраняет подпись"
