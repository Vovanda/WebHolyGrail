---
name: payload-query
description: Use when filtering, sorting or paginating Payload CMS documents over REST - where operators, depth, limit, select, drafts.
---

> Этот скилл родился в боевом боте и проверен на живых сайтах. Инструментов `payload_*` здесь нет: те же вызовы делаются `curl` с заголовком `Authorization: users API-Key <ключ>`, ключ берётся из Infisical (скилл `infisical-api`). Протокол, поля и подводные камни ниже действуют без изменений.

# Запросы к Payload REST

Параметры идут в строке запроса: `GET /<collection>?where[field][equals]=value&limit=10`.

## where

`where[поле][оператор]=значение`. Операторы: `equals`, `not_equals`, `in`, `not_in`, `exists`, `greater_than`, `greater_than_equal`, `less_than`, `less_than_equal`, `like`, `contains`, `near`.

Вложенное поле: `where[seo.title][like]=щенок`. Группа условий: `where[or][0][...]`, `where[and][0][...]`.

Через `payload_find` то же самое пишется объектом:
`{"where": {"slug": {"equals": "contract"}}, "limit": 1, "depth": 0}`. Строку можно и короче: `{"slug": "contract"}`.

## Остальное

| Параметр     | Что делает                                            |
| ------------ | ----------------------------------------------------- |
| `sort`       | сортировка, минус впереди для обратного: `-createdAt` |
| `limit`      | размер страницы, по умолчанию 10                      |
| `page`       | номер страницы                                        |
| `depth`      | раскрытие связей: 0 — только id, 1-2 — объекты        |
| `select`     | только нужные поля                                    |
| `draft=true` | увидеть черновики, если в коллекции включены версии   |
| `locale`     | язык для локализованных полей                         |

## Как не разориться на чтении

- `depth=0` по умолчанию: связи приходят id, текст не разбухает.
- `select` вместо чтения всего документа, когда нужен один флаг.
- Страницами по 5-10 документов, а не весь сайт разом.
- `totalDocs` в ответе — сколько всего, по нему считать число страниц.

## Черновики и публикация

`draft=true` показывает неопубликованное. Признак публикации — `_status: "published"` или `"draft"`. Снять с публикации: `PATCH` с `{"_status": "draft"}`.
