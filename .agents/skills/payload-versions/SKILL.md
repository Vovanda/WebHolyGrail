---
name: payload-versions
description: Use when reading or restoring Payload CMS document history - versions endpoints, drafts, what has history and what does not.
---

> Этот скилл родился в боевом боте и проверен на живых сайтах. Инструментов `payload_*` здесь нет: те же вызовы делаются `curl` с заголовком `Authorization: users API-Key <ключ>`, ключ берётся из Infisical (скилл `infisical-api`). Протокол, поля и подводные камни ниже действуют без изменений.

# История версий Payload

История включается в конфиге коллекции или глобала (`versions: true` или `{drafts: true}`). Если не включена — эндпоинт отвечает `404 Route not found`, и откатить правку нечем.

## Проверка, есть ли история

`GET /<collection>/versions?limit=1` — `404` значит выключена. Для глобала: `GET /globals/<slug>/versions?limit=1`.

## Эндпоинты

| Что              | Метод и путь                         |
| ---------------- | ------------------------------------ |
| Версии коллекции | `GET /<collection>/versions`         |
| Одна версия      | `GET /<collection>/versions/<id>`    |
| Откатить         | `POST /<collection>/versions/<id>`   |
| Версии глобала   | `GET /globals/<slug>/versions`       |
| Версия глобала   | `GET /globals/<slug>/versions/<id>`  |
| Откатить глобал  | `POST /globals/<slug>/versions/<id>` |

История документа: `GET /pages/versions?where[parent][equals]=7&sort=-createdAt&limit=5&depth=0`. В каждой записи `version` — полный документ на тот момент, `createdAt` — когда.

## Откат

`POST` на версию возвращает документ, приведённый к этому состоянию. Это правка, а не отдельная сущность: текущее содержимое заменяется, прежнее остаётся в истории. Перед откатом назвать владельцу, к какому моменту откатываешь.

## Где история есть в veo55

Включена: `pages`, `articles`, `dogs`, `litters`, `faq-groups`, `reusable-blocks`.

Выключена: `site-settings` (меню, шапка, футер) и `media`. Там правка необратима: меню — записывать только по прочитанному текущему значению, медиа — не удалять.

## Черновики

Если в коллекции `versions.drafts`, `draft=true` в запросе показывает неопубликованное, `_status` — `"published"` или `"draft"`. Откат на версию-черновик оставляет документ черновиком.
