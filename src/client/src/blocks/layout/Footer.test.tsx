import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  FOOTER_CREDITS_KEY,
  FOOTER_ENGINE_CREDIT_KEY,
  type FooterSettings,
  type SiteSettings,
} from 'contracts';

import { Footer, resolveFooterCredits, shouldShowEngineCredit } from './Footer';

const BASE_SETTINGS = { siteName: 'Вкус&Ко', contacts: {}, mainNav: [] } as unknown as SiteSettings;

describe('resolveFooterCredits', () => {
  it.each([
    {
      name: 'флаг не задан -> пусто',
      footer: {
        credits: [{ name: 'SawKing Tech', url: 'https://sawking.tech' }],
      } as FooterSettings,
      toggles: undefined,
      expected: [],
    },
    {
      name: 'флаг выключен -> пусто даже с записями',
      footer: {
        credits: [{ label: 'Дизайн -', name: 'Ольга', url: 'https://example.com' }],
      } as FooterSettings,
      toggles: { [FOOTER_CREDITS_KEY]: false },
      expected: [],
    },
    {
      name: 'флаг включён, список пуст -> пусто',
      footer: undefined,
      toggles: { [FOOTER_CREDITS_KEY]: true },
      expected: [],
    },
    {
      name: '2 записи (дизайнер + студия)',
      footer: {
        credits: [
          { label: 'Дизайн -', name: 'Ольга Молодова', url: 'https://design.example' },
          { label: 'Разработка -', name: 'SawKing Tech', url: 'https://sawking.tech' },
        ],
      } as FooterSettings,
      toggles: { [FOOTER_CREDITS_KEY]: true },
      expected: [
        { label: 'Дизайн -', name: 'Ольга Молодова', href: 'https://design.example' },
        { label: 'Разработка -', name: 'SawKing Tech', href: 'https://sawking.tech' },
      ],
    },
    {
      name: 'пропускает пустые и чистит javascript: ссылки',
      footer: {
        credits: [
          { label: 'Пустая', name: '', url: '' },
          { name: 'Evil', url: 'javascript:alert(1)' },
          { url: 'https://sawking.tech' },
        ],
      } as FooterSettings,
      toggles: { [FOOTER_CREDITS_KEY]: true },
      expected: [
        { label: null, name: 'Evil', href: null },
        { label: null, name: 'https://sawking.tech', href: 'https://sawking.tech' },
      ],
    },
  ])('$name', ({ footer, toggles, expected }) => {
    expect(resolveFooterCredits(footer, toggles)).toEqual(expected);
  });
});

describe('shouldShowEngineCredit', () => {
  it.each([
    { name: 'по умолчанию -> true', toggles: undefined, engineCredit: undefined, expected: true },
    {
      name: 'флаг footer.engineCredit=false -> false',
      toggles: { [FOOTER_ENGINE_CREDIT_KEY]: false },
      engineCredit: undefined,
      expected: false,
    },
    {
      name: 'legacy engineCredit=false -> false',
      toggles: { [FOOTER_ENGINE_CREDIT_KEY]: true },
      engineCredit: false,
      expected: false,
    },
  ])('$name', ({ toggles, engineCredit, expected }) => {
    expect(shouldShowEngineCredit(toggles, engineCredit)).toBe(expected);
  });
});

describe('Footer', () => {
  it('рендерит N авторов в строке копирайта и движок отдельной полоской снизу', () => {
    const html = renderToStaticMarkup(
      <Footer
        node={{ blockType: 'footer', id: 'f1', data: {} }}
        settings={{
          ...BASE_SETTINGS,
          toggles: {
            [FOOTER_ENGINE_CREDIT_KEY]: true,
            [FOOTER_CREDITS_KEY]: true,
          },
          footer: {
            credits: [
              { label: 'Дизайн -', name: 'Ольга Молодова', url: 'https://design.example' },
              { label: 'Разработка -', name: 'SawKing Tech', url: 'https://sawking.tech' },
            ],
          },
        }}
      />,
    );

    const bottomIdx = html.indexOf('footer-bottom');
    const designerIdx = html.indexOf('Ольга Молодова');
    const studioIdx = html.indexOf('SawKing Tech');
    const engineStripIdx = html.indexOf('footer-engine');
    const whgIdx = html.indexOf('https://whg.sawking.tech/');

    expect(bottomIdx).toBeGreaterThan(-1);
    expect(designerIdx).toBeGreaterThan(bottomIdx);
    expect(studioIdx).toBeGreaterThan(designerIdx);
    expect(engineStripIdx).toBeGreaterThan(studioIdx);
    expect(whgIdx).toBeGreaterThan(engineStripIdx);
    expect(html).toContain('href="https://design.example"');
    expect(html).toContain('href="https://sawking.tech"');
    expect(html).toContain('Работает на ');
    expect(html).toContain('>Web Holy Grail</a>');
  });

  it('по умолчанию показывает только полоску движка, авторы выключены', () => {
    const html = renderToStaticMarkup(
      <Footer
        node={{ blockType: 'footer', id: 'f2', data: {} }}
        settings={{
          ...BASE_SETTINGS,
          footer: {
            credits: [{ label: 'Разработка -', name: 'SawKing Tech', url: 'https://sawking.tech' }],
          },
        }}
      />,
    );

    expect(html).toContain('footer-engine');
    expect(html).toContain('https://whg.sawking.tech/');
    expect(html).not.toContain('SawKing Tech');
  });

  it('скрывает полоску движка при footer.engineCredit=false, авторы остаются', () => {
    const html = renderToStaticMarkup(
      <Footer
        node={{ blockType: 'footer', id: 'f3', data: {} }}
        settings={{
          ...BASE_SETTINGS,
          toggles: {
            [FOOTER_ENGINE_CREDIT_KEY]: false,
            [FOOTER_CREDITS_KEY]: true,
          },
          footer: {
            credits: [{ label: 'Разработка -', name: 'SawKing Tech', url: 'https://sawking.tech' }],
          },
        }}
      />,
    );

    expect(html).not.toContain('footer-engine');
    expect(html).not.toContain('Web Holy Grail');
    expect(html).toContain('SawKing Tech');
  });

  it('строит отдельные колонки из NavNode.children, а плоские ссылки собирает в «Навигация»', () => {
    const html = renderToStaticMarkup(
      <Footer
        node={{ blockType: 'footer', id: 'f4', data: {} }}
        settings={{
          ...BASE_SETTINGS,
          navigation: {
            header: { visible: true, items: [] },
            drawer: { visible: true, items: [] },
            footer: {
              visible: true,
              items: [
                {
                  id: 'g-shop',
                  label: 'Каталог',
                  href: '/shop',
                  children: [
                    { id: 'c-tools', label: 'Инструмент', href: '/shop/tools' },
                    { id: 'c-paint', label: 'Краски', href: '/shop/paint' },
                  ],
                },
                {
                  id: 'g-docs',
                  label: 'Справка',
                  children: [{ id: 'c-faq', label: 'FAQ', href: '/faq' }],
                },
                { id: 'flat-1', label: 'Контакты', href: '/contacts' },
              ],
            },
          },
        }}
      />,
    );

    expect(html).toContain('md:grid-cols-4');
    expect(html).toContain('href="/shop"');
    expect(html).toContain('href="/shop/tools"');
    expect(html).toContain('Справка');
    expect(html).toContain('href="/faq"');
    expect(html).toContain('Навигация');
    expect(html).toContain('href="/contacts"');
  });

  it('скрывает подвал при footer.visible=false', () => {
    const html = renderToStaticMarkup(
      <Footer
        node={{ blockType: 'footer', id: 'f5', data: {} }}
        settings={{
          ...BASE_SETTINGS,
          navigation: {
            header: { visible: true, items: [] },
            drawer: { visible: true, items: [] },
            footer: { visible: false, items: [{ id: 'x', label: 'Скрытая', href: '/x' }] },
          },
        }}
      />,
    );
    expect(html).toBe('');
  });

  it('сохраняет R10: legacy docsLinks/projectLinks перекрывают слот footer', () => {
    const html = renderToStaticMarkup(
      <Footer
        node={{
          blockType: 'footer',
          id: 'f6',
          data: {
            docsLinks: [{ label: 'Старая дока', href: '/old-docs' }],
          },
        }}
        settings={{
          ...BASE_SETTINGS,
          navigation: {
            header: { visible: true, items: [] },
            drawer: { visible: true, items: [] },
            footer: {
              visible: true,
              items: [{ id: 'new-1', label: 'Новое меню', href: '/new-menu' }],
            },
          },
        }}
      />,
    );
    expect(html).toContain('Старая дока');
    expect(html).not.toContain('Новое меню');
  });
});
