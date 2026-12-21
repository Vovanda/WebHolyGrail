import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { SiteNotice } from 'contracts';

import { NoticeBar } from './NoticeBar';

describe('NoticeBar', () => {
  it.each([undefined, null, {}, { text: '' }, { text: '   ' }])(
    'не рисуется без текста (%j)',
    (notice) => {
      const html = renderToStaticMarkup(<NoticeBar notice={notice as SiteNotice | null} />);
      expect(html).toBe('');
    },
  );

  it.each([
    { tone: undefined, expectedBg: 'bg-accent' },
    { tone: 'accent' as const, expectedBg: 'bg-accent' },
    { tone: 'neutral' as const, expectedBg: 'bg-surface' },
  ])('применяет тон $tone', ({ tone, expectedBg }) => {
    const notice: SiteNotice = tone ? { text: 'Демо-режим', tone } : { text: 'Демо-режим' };
    const html = renderToStaticMarkup(<NoticeBar notice={notice} />);
    expect(html).toContain('data-part="notice-bar"');
    expect(html).toContain('role="region"');
    expect(html).toContain(expectedBg);
    expect(html).toContain('Демо-режим');
  });

  it('рендерит внутренние и внешние ссылки и отфильтровывает неполные', () => {
    const html = renderToStaticMarkup(
      <NoticeBar
        notice={{
          text: 'Демо SawKing Tech',
          tone: 'accent',
          links: [
            { label: 'О ценах', href: '/sites', external: false },
            { label: 'Все демо', href: 'https://sawking.tech/demo', external: true },
            { label: 'Без адреса', href: '   ' },
            { label: '   ', href: '/empty' },
          ],
        }}
      />,
    );

    expect(html).toContain('href="/sites"');
    expect(html).not.toMatch(/href="\/sites"[^>]*target="_blank"/);
    expect(html).toContain('href="https://sawking.tech/demo"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).not.toContain('Без адреса');
    expect(html).not.toContain('/empty');
  });
});
