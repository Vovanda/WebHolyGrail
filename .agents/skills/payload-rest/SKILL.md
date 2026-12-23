---
name: payload-rest
description: Use when calling the Payload CMS REST API with an API key - collection CRUD, globals, media, status codes.
---

> Этот скилл родился в боевом боте и проверен на живых сайтах. Инструментов `payload_*` здесь нет: те же вызовы делаются `curl` с заголовком `Authorization: users API-Key <ключ>`, ключ берётся из Infisical (скилл `infisical-api`). Протокол, поля и подводные камни ниже действуют без изменений.

# Payload REST с ключом

База: `https://<домен>/api`. Авторизация: `Authorization: users API-Key <ключ>`. Ключ уже в инструменте, руками не подставлять.

Инструменты: `payload_request(method, path, data)` для любого пути; `payload_find`, `payload_get`, `payload_create`, `payload_update`, `payload_upload` для обычных случаев.

## Коллекции

| Что                 | Метод и путь                |
| ------------------- | --------------------------- |
| Список              | `GET /<collection>`         |
| Один документ       | `GET /<collection>/<id>`    |
| Сколько всего       | `GET /<collection>/count`   |
| Создать             | `POST /<collection>`        |
| Изменить по фильтру | `PATCH /<collection>`       |
| Изменить один       | `PATCH /<collection>/<id>`  |
| Удалить по фильтру  | `DELETE /<collection>`      |
| Удалить один        | `DELETE /<collection>/<id>` |

Слаг — kebab-case, латиница. Поля брать из `payload_describe` или из первого документа.

## Глобалы

Глобал нельзя создать или удалить, только прочитать и переписать целиком:

- `GET /globals/<slug>?depth=0`
- `POST /globals/<slug>` — без id, тело целиком

Запись заменяет глобал целиком: сначала прочитать, менять нужное, остальные поля вернуть как были.

Меню сайта в veo55 — глобал `site-settings`, поле `mainNav`: массив `{label, href, external, children?}`. `children` — вложенные пункты с теми же полями. Рядом `footerNav`, `social`, `header`, `contacts` — их не трогать, если не просили.

## Ответ списка

`{"docs": [...], "totalDocs": 128, "limit": 10, "totalPages": 13, "page": 1, "hasNextPage": true}`.

## Ошибки

| Код                   | Значение                                         |
| --------------------- | ------------------------------------------------ |
| 400                   | валидация, в теле `errors[].message` и путь поля |
| 401 / 403             | ключ не подходит или нет прав на действие        |
| 404 `Route not found` | неверный слаг или путь                           |
| 500                   | ошибка сайта, повторять бессмысленно             |

## Медиа

`DELETE media/<id>` инструмент отбивает: у коллекции нет истории версий, откат невозможен. Скрыть файл — `PATCH media/<id>` с `{"visibility":"hidden"}` или `{"access":"private"}`, сверив, как лежат соседние файлы.

`payload_upload` создаёт документ в закрытом состоянии (`access: private`, `visibility: hidden`). Для файла, который пойдёт на страницу, сразу после заливки прочитать его (`GET media/<id>?depth=0`) и одним `PATCH` выставить `public` + `published`.

Ответ `GET`/`PATCH` по медиа разворачивает `uploadedBy` вместе с `apiKey` владельца — в чат этот блок не пересказывать.

## Правила

- Один документ за раз, если владелец не просит массово.
- После записи проверить `GET` и живую страницу.
- **Ответ из одного `{"id": N}` значит, что `select[...]` в query не применился.** Путь верный, но фильтр полей не сработал — перечитать документ без `select` (или через `payload_get`), а не объявлять поля пустыми.
- Ответ «Route not found» на глобал значит, что слаг другой: `GET /globals` списком не отдаётся, сверяться с админкой `/admin/globals/<slug>`.
