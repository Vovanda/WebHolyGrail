# Единая система навигации (`Menus`, слоты и `sitemap.xml`)

Навигация сайта сведена к одному типу узла `NavNode`, коллекции `Menus`, реестру провайдеров `SiteNavigationProvider` и четырём потребителям: `Header` (`HeaderNav`), `Footer`, `NavDrawer` и `SideTreePanel` (плюс единый `/sitemap.xml`). Legacy-поля `SiteSettings.mainNav` и `SiteSettings.footerNav` сохранены как фолбэк (R10).

## 1. Архитектура

```mermaid
flowchart LR
    subgraph src["1. Источники"]
        menus["Menus (link + dynamic)"]
        col["Декларативный collection (denylist + overrideAccess: false)"]
        core["Ядро: pages:all, pages:prefix"]
        mods["Модули: shop, blog, specialists + site.ts"]
    end

    subgraph mid["2. Резолвер CMS"]
        res["resolveSiteNavigation / resolveSiteSitemap"]
        slots["SiteSettings.navigationSlots -> Page.navigation"]
    end

    subgraph out["3. Потребители"]
        head["Header + HeaderNav (dropdown, клавиатура)"]
        foot["Footer (колонки из children)"]
        draw["NavDrawer"]
        side["SideTreePanel (CatalogTree и др.)"]
        map["sitemap.ts"]
    end

    menus --> res
    col --> res
    core --> res
    mods --> res
    slots --> res
    res --> head
    res --> foot
    res --> draw
    res --> map
    side -.->|"NavNode[]"| map
```

## 2. Контракт (`contracts/src/navigation.ts`)

- `NavNode`: `{ id, label, href?, external?, badge?, children?, sitemap? }`. `href` необязателен — пункт без ссылки работает как заголовок группы (dropdown в шапке, заголовок колонки в подвале, некликабельная строка в `NavDrawer`).
- Чистые помощники без I/O:
  - `isSafeNavHref` — запрещает `javascript:`, `data:`, `vbscript:` и `//...`;
  - `isIndexableSitemapHref` — допускает только внутренние `/...` без `#`;
  - `legacyNavToNodes` и `resolveNavSlot` — R10-фолбэк на `mainNav` / `footerNav`;
  - `collectSitemapEntries` — рекурсивный обход с нормализацией `/home -> /` и дедупликацией;
  - `buildParentTree` — сборка дерева из плоских записей с защитой от циклов (`visited`) и глубиной `MAX_NAV_DEPTH = 4`;
  - `renderHrefTemplate` — подстановка `{field}` через `encodeURIComponent` с проверкой `isSafeNavHref`;
  - `findActiveTrail` и `pageSlugFromPath`.

## 3. CMS и безопасность

- **Коллекция `Menus`** (`src/cms/src/collections/Menus.ts`): поля `title`, `slug`, `items[]`. Каждый пункт имеет `kind: 'link' | 'dynamic'`. Динамический пункт поддерживает `mode: 'children' | 'inline'`, `limit` и `sourceKey` (`shop:sections`, `blog:threads`, `blog:tags`, `pages:prefix`, `specialists:cities`, `collection`). Селект `sourceKey` в админке содержит только встроенные ключи и универсальный источник `collection` — доменные провайдеры из `site.navigationProviders` подключаются программно и автоматически участвуют в `sitemap.xml`.
- **Слоты (expand-only, `@safe-bluegreen`):**
  - `SiteSettings.navigationSlots`: `headerMenu`, `drawerMenu`, `footerMenu`, `sidebarMenu` и группа `contextPanel` (`side`, `articles`, `threads`, `pages`).
  - `Pages.navigation`: `headerMode`/`headerMenu`, `drawerMode`/`drawerMenu`, `footerMode`/`footerMenu`, `sidebarMode`/`sidebarMenu` (`inherit` | `custom` | `hide`).
- **Контекстные провайдеры (`src/cms/src/lib/navigation/context-providers.ts`):**
  - `article:headings`, `blog:thread-items`, `page:headings` со `scope: 'context'` (в `sitemap.xml` не попадают);
  - `resolveContextPanel` собирает структуру статьи/серии/страницы в `ResolvedContextPanel`, скрываясь на `/shop`, `/video` и `/channel/*`.
- **Автоперенос legacy-меню (`src/cms/src/lib/navigation/adopt.ts`):**
  - запускается в `onInit` после `adoptSystemToggles`;
  - если все три `SiteSettings.navigationSlots` пусты и коллекция `menus` пуста, а в `mainNav`/`footerNav` есть пункты — однократно создаёт `main` (через `siteNav`, чтобы сохранить автопункт `/shop` при включённом магазине) и при наличии отдельного `footerNav` создаёт `footer`, затем привязывает их в `navigationSlots`;
  - старые поля `mainNav` и `footerNav` скрыты в UI админки (`admin: { hidden: true }`), но сами колонки в БД и фолбэк в резолвере сохраняются ради R10 и blue-green совместимости.
- **Защита универсального источника `collection` (`src/cms/src/lib/navigation/public-collections.ts`):**
  - чёрный список `PRIVATE_COLLECTIONS` (`users`, `form-submissions`, `orders`, `invoices`, `media-access-*`, `key-usage`, `feature-toggles`, `engine-notices`, `search-misses`, `comments`, `media`, `playlists`, `reusable-blocks`, `menus`, `payload-*`) и проверка префикса `slug.startsWith('payload-')`;
  - запрос всегда выполняется с `overrideAccess: false`;
  - все итоговые ссылки проходят `isSafeNavHref`.
- **Эндпоинты (`src/cms/src/endpoints/navigation.ts`):**
  - `GET /api/navigation/slots?path=<pathname>` → `ResolvedSiteNavigation`;
  - `GET /api/navigation/sitemap` → `{ entries: SitemapEntry[] }`.
- **Доменные источники:** сайт добавляет свои провайдеры через опциональное поле `navigationProviders` в `src/cms/src/site.ts`.

## 4. Клиентские потребители

- **`RootLayout`** загружает `getSiteSettings()` и `getNavigationSlots(pathname)` параллельно. При недоступности CMS-эндпоинта компоненты автоматически используют legacy `mainNav` / `footerNav` (R10). Поскольку `src/client/src/app/layout.tsx` находится в зоне `skip` (`sync-template.sh` его не перезаписывает), существующие сайты продолжают работать без изменений через R10-фолбэк, а для включения слотов `Menus` и `Pages.navigation` добавляют вызов `getNavigationSlots(pathname)` в свой `layout.tsx`.
- **`Header` + `HeaderNav`**: `Header` остаётся SSR (R14), выпадающие меню вынесены в `'use client'` компонент `HeaderNav` с поддержкой `Enter`/`Space`, `Escape` (возврат фокуса на триггер), `ArrowDown`/`ArrowUp` и клика снаружи; контейнер использует `overflow-x-clip overflow-y-visible`.
- **`Footer`**: legacy `docsLinks` / `projectLinks` сохранены; при их отсутствии группы с `children` выводятся отдельными колонками (адаптивно до 4 колонок), плоские ссылки — в колонке «Навигация».
- **`NavDrawer`**: читает слот `drawer`, корректно рендерит группы без `href`.
- **`SideTreePanel`** ([описание примитива](../ux/primitives/side-tree-panel.md)): универсальное дерево поверх push-`SidePanel` (`findActiveTrail`, `<details open>`, `defaultOpenRoots`, нативные `<a href="#...">` для якорей, `aria-current="page"`, автозакрытие на узких экранах). `CatalogTree` переведён на `SideTreePanel` с сохранением `data-part="catalog-*"` и памяти панели.
- **`ContextNavPanel`** ([раскладка панелей](../ux/layout/panels.md)): клиентская обёртка поверх `SideTreePanel` в `SiteLayout` для контекстной панели (`data-part="context-nav-toggle"`). При `side: 'right'` кнопка смещена левее бургера `NavDrawer`. `LexicalRenderer` ставит `id` на `h2`/`h3` через общий `createHeadingIdResolver()` из `contracts`.
- **`sitemap.ts`**: читает `GET /api/navigation/sitemap` (единый реестр провайдеров + назначенные `Menus`), с безопасным фолбэком на `listAllPages()` + `collectSitemapEntries`, исключая `noindex`, `#`-якоря, внешние ссылки и выключенные модули.
