# Дерево в боковой панели (`SideTreePanel`)

> Реализация: `src/client/src/blocks/primitives/SideTreePanel.tsx`. Про устройство
> самой боковой панели — [панели](../layout/panels.md).

## Чем является

Универсальный примитив дерева навигации внутри сдвигающей боковой панели (`SidePanel`).
Одинаково показывает разделы каталога, оглавление статьи, список записей серии и
якоря секций страницы. Сам компонент о предмете не знает: он получает узлы `NavNode[]`,
раскрывает ветку до текущего адреса и помечает активный пункт.

## Свойства

| Группа    | Свойства                             | Зачем                                                               |
| --------- | ------------------------------------ | ------------------------------------------------------------------- |
| Данные    | `nodes`, `activeHref`                | Дерево `NavNode[]` и текущий путь для раскрытия ветки и подсветки   |
| Подписи   | `title`, `ariaLabel`, `partPrefix`   | Заголовок панели, подпись `<nav>` и префикс для `data-part`         |
| Геометрия | `side`, `width`, `keepOpenOnDesktop` | Сторона окна (`left`/`right`), ширина и удержание на широком экране |
| Раскрытие | `defaultOpenRoots`                   | По умолчанию `false`; при `true` раскрывает корневые группы сразу   |
| Состояние | `open`, `onOpenChange`, `trigger`    | Управляемый или внутренний режим открытия и кнопка-триггер снаружи  |

## Инварианты

- При пустом `nodes` компонент ничего не рисует (`null`).
- Разметка частей строится через `partPrefix`: `<nav data-part="${partPrefix}-tree">` и ссылки/заголовки `<data-part="${partPrefix}-node">`.
- Активный пункт получает `aria-current="page"`, а его предки `<details open>` — через `findActiveTrail` из `contracts`.
- Ссылки вида `#...` рендерятся нативным `<a href="#...">`, внешние — с `target="_blank" rel="noopener noreferrer"`, остальные — через `next/link`.
- На экранах уже `1024px` клик по ссылке внутри дерева закрывает панель; на ПК при `keepOpenOnDesktop` панель остаётся открытой.

## Обёртки

- `CatalogTree` (`src/client/src/blocks/primitives/Shop/CatalogTree.tsx`) — дерево разделов магазина справа (`partPrefix="catalog"`), хранит состояние открытия между разделами через `panel-memory.ts`.
- `ContextNavPanel` (`src/client/src/blocks/layout/ContextNavPanel.tsx`) — контекстная панель страницы в `SiteLayout` (`partPrefix="context-nav"`, `defaultOpenRoots`).

## Где применяется

- Каталог магазина `/shop` и `/shop/[section]` (правая панель разделов).
- Статьи блога `/blog/[slug]` и серии `/blog/thread/[slug]` (оглавление и список серии).
- Страницы с якорями секций или выбранным меню в `SiteSettings.navigationSlots.sidebarMenu` / `Pages.navigation.sidebarMenu`.
