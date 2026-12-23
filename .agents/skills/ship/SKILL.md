---
name: ship
description: Продвижение кода в 3-ветковой схеме WHG (dev -> trunk -> main) через PR ради CI и fast-forward, с проверкой подписи, обязательного чека typecheck-test и откатом брака в буфере. Триггерить перед любым переносом ветки в dev, trunk или main.
---

# Продвижение кода через `dev` -> `trunk` -> `main`

Код движется строго линейно: рабочая ветка -> `dev` -> `trunk` -> `main`. `main` двигает только `promote.yml`, и всё, что доехало до `main`, выкладывается на прод (`deploy.yml` дёргает сам promote: пуш с `GITHUB_TOKEN` workflows не запускает). Прямой push в `main` и `gh pr merge` запрещены.

## Роли веток и защита

- `dev` - буфер без `non_fast_forward` (ruleset 30206496): историю выше `trunk` можно откатить при браке, не ломая основную линию.
- `trunk` - защищённая линия (30206498): `non_fast_forward`, `deletion`, `required_linear_history`, `required_status_checks`.
- `main` - релизная ветка (30196128): те же правила, правило pull_request снято - его двигает только promote.yml; барьер - `wait-for-checks.sh` внутри promote. Push-триггер CI на main остаётся - барьер от случайного прямого пуша: ruleset требует зелёный `typecheck-test` на голове пуша.

## Порядок продвижения

1. Создай рабочую ветку от актуального `dev`: `git fetch origin && git switch -c <тип>/<тема> origin/dev`.
2. Проверь подписи коммитов в объекте git: `git cat-file commit <sha> | grep -ci '^gpgsig'` должен вернуть `1`. Формат `%G?` в CI непригоден - без keyring и `allowedSignersFile` ssh-подпись читается как `N`.
3. Открой PR в `dev`: чек `typecheck-test` (generate:types + check:schema + zones + lint + `pnpm -r test`) обязан быть зелёным. Метаданные - метки из списка репо (`bug`, `feat`, `chore`, `docs`, `priority:*`, `area:*`); issue-fields у User-аккаунта нет. Многострочное тело в PowerShell - single-quoted here-string `@' ... '@` или `--body-file`.
4. Дождись зелёного `gh pr checks <N>` на точном SHA головы.
5. Слей ветку fast-forward-ом в `dev` штатным promote: `gh workflow run promote.yml -f source=<ветка> -f target=dev`. Прямой push в `dev` и `gh pr merge` не делать: кнопкой rebase теряет подпись, merge-коммит запрещён linear history, а promote к тому же пушит от бота и прогоняет барьер `wait-for-checks.sh`. PR закрывается как MERGED сам.
6. Сверь `dev` после переноса: signatures.yml зелёный на голове, `git log --oneline origin/dev..<ветка>` пуст. Красный прогон - снимай брак в буфере (ниже) и не двигай код дальше.
7. Переноси `dev -> trunk`: `gh workflow run promote.yml -f source=dev -f target=trunk`. Сверь signatures на trunk.
8. Релиз: перенос `trunk -> main` - всегда через promote (`-f source=trunk -f target=main`) и только с явного решения Володи: движение main выкладывает прод (`deploy.yml` дёргает сам promote). После него `promote.yml` уже на main и зарегистрирован навсегда. Релизных требований версии/тегов у WHG нет - источник истины версии `version.json` обновляется в том же переносе.
9. Удали рабочую ветку на remote после успешного переноса: `git push origin --delete <ветка>`.

## Дефолтная ветка репозитория и регистрация `promote.yml`

`gh workflow run promote.yml` работает, только когда файл лежит на **дефолтной ветке** репозитория; иначе GitHub отвечает `404: workflow promote.yml not found on the default branch`. В этом репо (template) дефолтной должна быть `main` - клоны-инстансы берут копию из `main`, а `template-cleanup.yml` слушает push в `main`. Отсюда:

- **Пока `main` отстаёт от `trunk`** (на `main` нет `promote.yml`) - dispatch даёт 404. Временный порядок: сделать дефолт `dev` (`gh repo edit Vovanda/WebHolyGrail --default-branch dev`), прогнать promote `ветка -> dev -> trunk -> main`, вернуть дефолт `main` (`gh repo edit Vovanda/WebHolyGrail --default-branch main`). После этого файл на `main` и `promote.yml` зарегистрирован (видны в `gh workflow list`).
- **Когда дефолт `main`:** каждый PR открывай с явным `--base dev` (`gh pr create --base dev ...`), иначе он уедет в `main`. После promote ветку удалять `git push origin --delete <ветка>`.
- Признак регистрации: `gh workflow list` показывает `Promote active`, `gh workflow run promote.yml ...` не отвечает 404.
- Никогда не подменяй promote прямым `git push` в `dev`/`trunk`/`main` - ни «переходным периодом», ни руками.

## Откат брака в буфере `dev`

`dev` может уходить вперёд `trunk` на несколько коммитов, и дефектный PR обычно лежит сверху. При красной проверке снимается весь последний неправильный PR целиком:

```bash
git push --force-with-lease origin <sha-перед-первым-коммитом-PR>:refs/heads/dev
```

Ruleset dev без `non_fast_forward` это разрешает; нижние зелёные коммиты остаются. Причину брака запиши комментарием в PR, затем повтори цикл с новой веткой и PR до зелёного CI.

## Инстансы WHG

Схема живёт только в template-репо (`Vovanda/WebHolyGrail`): promote/signatures/скрипты не едут в инстансы синком (zones skip). Инстанс (veo55, fitness-mafia, sng74, iso-vent, sawking.tech) живёт на одном `main` и выкладывается push-ом через deploy.yml - там этот скилл не применяется.

## Репозиторий без `promote.yml`

Если в репозитории нет `.github/workflows/promote.yml` или rulesets для `dev`/`trunk`/`main` - не обходи схему молча через `gh pr merge` или прямой push. Сначала настрой их по задаче CI-схемы либо явно согласуй с Володей временный порядок доставки.
