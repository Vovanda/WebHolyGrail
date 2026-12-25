import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  usePathname: () => '/shop',
}));

import { WhgDemoCartGuard } from './WhgDemoCartGuard';
import {
  isWhgDemoShopPath,
  WHG_SHOP_DEMO_NOTICE_TEXT,
  WhgShopDemoNoticeBar,
} from './WhgShopDemoNoticeBar';

describe('isWhgDemoShopPath', () => {
  it.each([
    ['/shop', true],
    ['/shop/electronics', true],
    ['/shop/item/demo-sku', true],
    ['/cart', true],
    ['/', false],
    ['/docs', false],
    ['/blog', false],
    ['/shop-extra', false],
    ['/cart/extra', false],
    [null, false],
    [undefined, false],
  ])('pathname %s -> %s', (pathname, expected) => {
    expect(isWhgDemoShopPath(pathname)).toBe(expected);
  });
});

describe('WhgShopDemoNoticeBar', () => {
  it('рендерит плашку со ссылками на sawking.tech на /shop и /cart', () => {
    const shopHtml = renderToStaticMarkup(<WhgShopDemoNoticeBar pathnameOverride="/shop" />);
    expect(shopHtml).toContain('data-part="demo-notice-bar"');
    expect(shopHtml).toContain(WHG_SHOP_DEMO_NOTICE_TEXT);
    expect(shopHtml).toContain('https://sawking.tech/demo');
    expect(shopHtml).toContain('https://sawking.tech/sites');

    const cartHtml = renderToStaticMarkup(<WhgShopDemoNoticeBar pathnameOverride="/cart" />);
    expect(cartHtml).toContain('data-part="demo-notice-bar"');
  });

  it('не рендерится на обычных страницах сайта', () => {
    expect(renderToStaticMarkup(<WhgShopDemoNoticeBar pathnameOverride="/" />)).toBe('');
    expect(renderToStaticMarkup(<WhgShopDemoNoticeBar pathnameOverride="/docs" />)).toBe('');
  });
});

describe('WhgDemoCartGuard', () => {
  it('оборачивает корзину предупреждением про не оферту и ПДн', () => {
    const html = renderToStaticMarkup(
      <WhgDemoCartGuard>
        <div data-testid="inner-cart">cart</div>
      </WhgDemoCartGuard>,
    );
    expect(html).toContain('data-part="demo-cart-notice"');
    expect(html).toContain('437 ГК РФ');
    expect(html).toContain('https://sawking.tech/sites');
    expect(html).toContain('data-testid="inner-cart"');
  });
});
