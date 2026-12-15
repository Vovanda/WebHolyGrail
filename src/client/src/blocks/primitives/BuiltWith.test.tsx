import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { SiteSettings } from 'contracts';

import { BuiltWith } from './BuiltWith';

const SETTINGS = { siteName: 'WHG' } as unknown as SiteSettings;

describe('BuiltWith', () => {
  it('дублирует короткий список (2-4 сайта) до >= 8 слайдов для бесшовного marquee-кольца, скрывая клоны от скринридера', () => {
    const html = renderToStaticMarkup(
      <BuiltWith
        node={{
          blockType: 'built-with',
          id: 'bw1',
          data: {
            heading: 'Сайты, которые уже работают',
            items: [
              { siteName: 'Site A', url: 'https://a.example' },
              { siteName: 'Site B', url: 'https://b.example' },
              { siteName: 'Site C', url: 'https://c.example' },
              { siteName: 'Site D', url: 'https://d.example' },
            ],
          },
        }}
        settings={SETTINGS}
      />,
    );

    expect(html.match(/data-part="carousel-item"/g)).toHaveLength(8);
    expect(html.match(/aria-hidden="true"/g)?.length).toBeGreaterThanOrEqual(4);
    expect(html.match(/tabIndex="-1"|tabindex="-1"/g)).toHaveLength(4);
  });

  it('один сайт не дублирует', () => {
    const html = renderToStaticMarkup(
      <BuiltWith
        node={{
          blockType: 'built-with',
          id: 'bw2',
          data: {
            heading: 'Один сайт',
            items: [{ siteName: 'Solo', url: 'https://solo.example' }],
          },
        }}
        settings={SETTINGS}
      />,
    );

    expect(html.match(/data-part="carousel-item"/g)).toHaveLength(1);
  });
});
