import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { NavNode, SiteSettings } from 'contracts';

import { Header } from './Header';
import { HeaderNav } from './HeaderNav';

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
});
