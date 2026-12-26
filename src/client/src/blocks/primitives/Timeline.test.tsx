import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { SiteSettings } from 'contracts';

import { Timeline } from './Timeline';

const SETTINGS = { siteName: 'WHG', toggles: {} } as unknown as SiteSettings;

const ENTRIES = [
  { year: '2026 Q4', body: 'Запись 1' },
  { year: '2026 Q3', body: 'Запись 2' },
  { year: '2026 Q2', body: 'Запись 3' },
  { year: '2026 Q1', body: 'Запись 4' },
];

describe('Timeline', () => {
  it.each([
    {
      visibleCount: 0,
      expectedCount: 4,
      expectToggle: false,
      label: 'visibleCount=0 -> все сразу',
    },
    {
      visibleCount: -2,
      expectedCount: 4,
      expectToggle: false,
      label: 'visibleCount<0 -> все сразу',
    },
    {
      visibleCount: 2,
      expectedCount: 2,
      expectToggle: true,
      label: 'visibleCount=2 -> 2 + кнопка',
    },
    {
      visibleCount: undefined,
      expectedCount: 3,
      expectToggle: true,
      label: 'дефолт -> 3 + кнопка',
    },
    {
      visibleCount: 10,
      expectedCount: 4,
      expectToggle: false,
      label: 'visibleCount>=len -> все без кнопки',
    },
  ])('$label', ({ visibleCount, expectedCount, expectToggle }) => {
    const html = renderToStaticMarkup(
      <Timeline
        node={{
          blockType: 'timeline',
          id: 'tl-1',
          data: {
            heading: 'Дорожная карта',
            entries: ENTRIES,
            ...(visibleCount !== undefined ? { visibleCount } : {}),
          },
        }}
        settings={SETTINGS}
      />,
    );

    const renderedTitles = html.match(/data-part="entry-title"/g)?.length ?? 0;
    expect(renderedTitles).toBe(expectedCount);
    if (expectToggle) {
      expect(html).toContain('aria-expanded="false"');
    } else {
      expect(html).not.toContain('aria-expanded=');
    }
  });
});
