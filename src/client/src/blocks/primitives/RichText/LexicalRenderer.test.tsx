import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { extractLexicalHeadings } from 'contracts';

import { LexicalRenderer } from './LexicalRenderer';

describe('LexicalRenderer heading ids', () => {
  it('ставит id на h2/h3 в точном совпадении с extractLexicalHeadings (включая кириллицу и дубли)', () => {
    const value = {
      root: {
        type: 'root',
        children: [
          { type: 'heading', tag: 'h1', children: [{ type: 'text', text: 'Заголовок статьи' }] },
          { type: 'heading', tag: 'h2', children: [{ type: 'text', text: 'Введение' }] },
          {
            type: 'heading',
            tag: 'h3',
            children: [
              { type: 'text', text: 'Шаг ' },
              { type: 'text', text: 'первый' },
            ],
          },
          { type: 'heading', tag: 'h2', children: [{ type: 'text', text: 'Введение' }] },
          { type: 'heading', tag: 'h2', children: [{ type: 'text', text: '   ' }] },
        ],
      },
    };

    const headings = extractLexicalHeadings(value);
    const expectedIds = [
      headings[0]?.href?.slice(1),
      headings[0]?.children?.[0]?.href?.slice(1),
      headings[1]?.href?.slice(1),
    ];

    const html = renderToStaticMarkup(<LexicalRenderer value={value} />);
    const renderedIds = Array.from(html.matchAll(/<h[23][^>]*id="([^"]+)"/g)).map((m) => m[1]);

    expect(renderedIds).toEqual(expectedIds);
    expect(html).not.toMatch(/<h1[^>]*id=/);
    expect(html).toContain('scroll-mt-24');
  });
});
