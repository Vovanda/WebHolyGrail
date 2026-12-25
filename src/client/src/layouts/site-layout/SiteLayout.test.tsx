import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { SiteLayoutConfig, SiteSettings } from 'contracts';

import { SiteLayout } from './SiteLayout';

/**
 * Раскладка одна на весь сайт, поэтому отбор панелей по адресу решает, что
 * человек увидит на странице. Ошибка здесь либо уносит панель оттуда, где её
 * ждут, либо вешает её везде.
 */

const settings = { siteName: 'Проверка' } as SiteSettings;

function layoutWith(
  routes?: ReadonlyArray<string>,
  excludeRoutes?: ReadonlyArray<string>,
): SiteLayoutConfig {
  return {
    grid: { template: 'classic-site' },
    panels: [
      {
        id: 'везде',
        slot: 'top',
        content: { kind: 'block', node: { blockType: 'header', id: 'h', data: {} } },
      },
      {
        id: 'только-видео',
        slot: 'bottom',
        content: { kind: 'block', node: { blockType: 'footer', id: 'f', data: {} } },
        ...(routes ? { routes } : {}),
        ...(excludeRoutes ? { excludeRoutes } : {}),
      },
    ],
  };
}

function panelsOn(
  pathname: string | null,
  routes?: ReadonlyArray<string>,
  excludeRoutes?: ReadonlyArray<string>,
): string[] {
  const html = renderToStaticMarkup(
    <SiteLayout config={layoutWith(routes, excludeRoutes)} settings={settings} pathname={pathname}>
      <main>содержимое</main>
    </SiteLayout>,
  );
  return [...html.matchAll(/data-panel-id="([^"]+)"/g)].map((m) => m[1] as string);
}

describe('отбор панелей по адресу', () => {
  it('без масок панель показывается везде', () => {
    expect(panelsOn('/blog')).toContain('только-видео');
  });

  it('на своём адресе панель на месте', () => {
    expect(panelsOn('/video', ['/video'])).toContain('только-видео');
  });

  it('на чужом адресе панели нет, остальные остаются', () => {
    const panels = panelsOn('/blog', ['/video']);
    expect(panels).not.toContain('только-видео');
    expect(panels).toContain('везде');
  });

  it('маска со звёздочкой берёт вложенные адреса', () => {
    expect(panelsOn('/@whg/p/ZGVTAYZ', ['/@*/p/*'])).toContain('только-видео');
  });

  it('адрес неизвестен - панель показывается', () => {
    expect(panelsOn(null, ['/video'])).toContain('только-видео');
  });

  it('excludeRoutes скрывает панель на исключённом маршруте и оставляет на остальных', () => {
    expect(panelsOn('/shop/catalog', undefined, ['/shop/*'])).not.toContain('только-видео');
    expect(panelsOn('/blog', undefined, ['/shop/*'])).toContain('только-видео');
  });
});

describe('порядок крыльев при SSR-стриминге', () => {
  it('выводит оба крыла до центра в SiteLayout, Header и Footer, чтобы контент не прижимался вправо', () => {
    const html = renderToStaticMarkup(
      <SiteLayout config={layoutWith()} settings={settings} pathname="/">
        <main>содержимое</main>
      </SiteLayout>,
    );

    const centerLeft = html.indexOf('data-wing="left" class="center-side');
    const centerRight = html.indexOf('data-wing="right" class="center-side');
    const centerSlot = html.indexOf('data-slot="center"');
    expect(centerLeft).toBeGreaterThan(-1);
    expect(centerRight).toBeGreaterThan(centerLeft);
    expect(centerSlot).toBeGreaterThan(centerRight);
    expect(html).toContain('center-side order-1');
    expect(html).toContain('center-side order-3');
    expect(html).toContain('data-slot="center" class="order-2');

    const headerLeft = html.indexOf('data-wing="left" class="header-side');
    const headerRight = html.indexOf('data-wing="right" class="header-side');
    const headerCenter = html.indexOf('class="header-center');
    expect(headerLeft).toBeGreaterThan(-1);
    expect(headerRight).toBeGreaterThan(headerLeft);
    expect(headerCenter).toBeGreaterThan(headerRight);
    expect(html).toContain('header-side order-1');
    expect(html).toContain('header-side order-3');
    expect(html).toContain('header-center order-2');

    const footerLeft = html.indexOf('data-wing="left" class="footer-side');
    const footerRight = html.indexOf('data-wing="right" class="footer-side');
    const footerCenter = html.indexOf('class="footer-center');
    expect(footerLeft).toBeGreaterThan(-1);
    expect(footerRight).toBeGreaterThan(footerLeft);
    expect(footerCenter).toBeGreaterThan(footerRight);
    expect(html).toContain('footer-side order-1');
    expect(html).toContain('footer-side order-3');
    expect(html).toContain('footer-center order-2');
  });
});
