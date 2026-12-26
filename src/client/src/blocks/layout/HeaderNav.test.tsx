import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { NavNode, SiteSettings } from 'contracts';

import { Header } from './Header';
import { HeaderNav } from './HeaderNav';
import { NavDrawer } from './NavDrawer';
import { NavigationProvider } from './NavigationProvider';

const ITEMS: NavNode[] = [
  { id: 'flat', label: 'Видео', href: '/video' },
  {
    id: 'linked-group',
    label: 'Каталог',
    href: '/shop',
    children: [{ id: 'tools', label: 'Инструмент', href: '/shop/tools' }],
  },
  {
    id: 'button-group',
    label: 'О компании',
    children: [{ id: 'faq', label: 'FAQ', href: '/faq' }],
  },
];

describe('HeaderNav', () => {
  it('рендерит плоскую ссылку, группу со ссылкой + кнопкой раскрытия и группу-кнопку без href', () => {
    const html = renderToStaticMarkup(<HeaderNav items={ITEMS} />);

    expect(html).toContain('href="/video"');
    expect(html).toContain('href="/shop"');
    expect(html).toContain('aria-label="Раскрыть раздел Каталог"');
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('О компании');
    // Подменю закрыто до нажатия (не рендерится открытым)
    expect(html).not.toContain('role="menu"');
  });

  it('не рисует кнопку раскрытия и выпадающее меню, если у всех подпунктов нет href', () => {
    const html = renderToStaticMarkup(
      <HeaderNav
        items={[
          {
            id: 'empty-group',
            label: 'Пустая группа',
            href: '/empty',
            children: [{ id: 'c1', label: 'Без ссылки' }],
          },
          {
            id: 'empty-button',
            label: 'Без href вовсе',
            children: [{ id: 'c2', label: 'Тоже без ссылки' }],
          },
        ]}
      />,
    );

    expect(html).toContain('href="/empty"');
    expect(html).not.toContain('aria-haspopup="menu"');
    expect(html).not.toContain('Без href вовсе');
    expect(html).not.toContain('role="menu"');
  });
});

describe('Header', () => {
  it('скрывает шапку, когда слот header.visible=false', () => {
    const settings = {
      siteName: 'WHG',
      contacts: {},
      mainNav: [{ label: 'Главная', href: '/' }],
      navigation: {
        header: { visible: false, items: [] },
        drawer: { visible: true, items: [] },
        footer: { visible: true, items: [] },
      },
    } as unknown as SiteSettings;

    const html = renderToStaticMarkup(
      <Header node={{ blockType: 'header', id: 'h1', data: {} }} settings={settings} />,
    );
    expect(html).toBe('');
  });

  it('подсвечивает текущую страницу и родительский пункт с активным подпунктом в HeaderNav', () => {
    const html = renderToStaticMarkup(
      <NavigationProvider initialNavigation={null} initialPathname="/shop/tools">
        <HeaderNav items={ITEMS} />
      </NavigationProvider>,
    );
    // Каталог — родитель активного /shop/tools, должен получить активную полоску after:bg-accent
    expect(html).toContain('after:bg-accent');
    const htmlExact = renderToStaticMarkup(
      <NavigationProvider initialNavigation={null} initialPathname="/video">
        <HeaderNav items={ITEMS} />
      </NavigationProvider>,
    );
    expect(htmlExact).toContain('aria-current="page"');
  });

  it.each([
    {
      name: 'при включённом NavDrawer прячет дубли ThemeToggle/GitHub на <sm',
      drawerVisible: true,
      expectHidden: true,
    },
    {
      name: 'при выключенном NavDrawer оставляет ThemeToggle/GitHub видными на мобилке',
      drawerVisible: false,
      expectHidden: false,
    },
  ])('$name', ({ drawerVisible, expectHidden }) => {
    const settings = {
      siteName: 'Web Holy Grail',
      contacts: {},
      mainNav: [{ label: 'Главная', href: '/' }],
      navigation: {
        header: { visible: true, items: [{ id: '1', label: 'Главная', href: '/' }] },
        drawer: { visible: drawerVisible, items: [{ id: '1', label: 'Главная', href: '/' }] },
        footer: { visible: true, items: [] },
      },
    } as unknown as SiteSettings;

    const html = renderToStaticMarkup(
      <Header
        node={{
          blockType: 'header',
          id: 'h1',
          data: { githubUrl: 'https://github.com/Vovanda/WebHolyGrail' },
        }}
        settings={settings}
      />,
    );
    if (expectHidden) expect(html).toContain('hidden sm:inline-flex');
    else expect(html).not.toContain('hidden sm:inline-flex');
  });
});

describe('NavDrawer', () => {
  it('сворачивает неактивные подменю по умолчанию, раскрывает активную ветку и режет >12 подпунктов ссылкой «Остальные»', () => {
    const manyChildren: NavNode[] = Array.from({ length: 16 }, (_, idx) => ({
      id: `cat-${idx + 1}`,
      label: `Категория ${idx + 1}`,
      href: `/shop/cat-${idx + 1}`,
    }));
    const settings = {
      siteName: 'WHG',
      contacts: {},
      mainNav: [],
      navigation: {
        header: { visible: true, items: [] },
        drawer: {
          visible: true,
          items: [
            {
              id: 'shop',
              label: 'Магазин',
              href: '/shop',
              children: manyChildren,
            },
            {
              id: 'docs',
              label: 'Документация',
              href: '/docs',
              children: [{ id: 'intro', label: 'Введение', href: '/docs/intro' }],
            },
          ],
        },
        footer: { visible: true, items: [] },
      },
    } as unknown as SiteSettings;

    const html = renderToStaticMarkup(
      <NavigationProvider initialNavigation={settings.navigation!} initialPathname="/shop/cat-15">
        <NavDrawer node={{ blockType: 'nav-drawer', id: 'nd1', data: {} }} settings={settings} />
      </NavigationProvider>,
    );

    // Активная ветка Магазин раскрыта, неактивная Документация свёрнута.
    expect(html).toContain('aria-label="Свернуть раздел Магазин"');
    expect(html).toContain('aria-label="Раскрыть раздел Документация"');
    expect(html).not.toContain('href="/docs/intro"');
    // Глубокий активный пункт поднят в срез, остальные 4 уведены в ссылку на источник /shop.
    expect(html).toContain('href="/shop/cat-15"');
    expect(html).toContain('Остальные (4) →');
    // Активный пункт подсвечен чистой плашкой, без боковых вертикальных акцентных полосок.
    expect(html).toContain('bg-accent-soft font-semibold text-accent-ink');
    expect(html).not.toContain('w-1 bg-accent');
    expect(html).not.toContain('before:bg-accent');
  });

  it('в исходниках HeaderNav и NavDrawer нет боковых вертикальных акцентных полосок', () => {
    const headerNavSrc = readFileSync(resolve(__dirname, 'HeaderNav.tsx'), 'utf8');
    const navDrawerSrc = readFileSync(resolve(__dirname, 'NavDrawer.tsx'), 'utf8');
    expect(headerNavSrc).not.toMatch(/before:w-(?:0\.5|1)\b|before:bg-accent/);
    expect(navDrawerSrc).not.toMatch(
      /w-(?:0\.5|1) bg-accent|before:w-(?:0\.5|1)\b|before:bg-accent/,
    );
  });
});
