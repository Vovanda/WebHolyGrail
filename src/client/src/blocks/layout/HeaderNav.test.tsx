import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { NavNode, SiteSettings } from 'contracts';

import { Header } from './Header';
import { HeaderNav } from './HeaderNav';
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
