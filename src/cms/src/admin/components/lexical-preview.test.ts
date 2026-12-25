import { describe, expect, it } from 'vitest';

import { summarizeLexicalPreview } from './lexical-preview';

describe('summarizeLexicalPreview', () => {
  it.each([
    { name: 'null -> пусто', input: null, expected: { snippet: '', words: 0 } },
    {
      name: 'пустой root -> пусто',
      input: { root: { children: [] } },
      expected: { snippet: '', words: 0 },
    },
    {
      name: 'один абзац -> текст и число слов',
      input: {
        root: {
          children: [
            { type: 'paragraph', children: [{ type: 'text', text: 'Короткий текст блока' }] },
          ],
        },
      },
      expected: { snippet: 'Короткий текст блока', words: 3 },
    },
    {
      name: 'вложенные заголовки, ссылки и абзацы -> склейка и подсчёт слов',
      input: {
        root: {
          children: [
            { type: 'heading', children: [{ type: 'text', text: 'Заголовок' }] },
            {
              type: 'paragraph',
              children: [
                { type: 'text', text: 'Первый абзац с' },
                { type: 'link', children: [{ type: 'text', text: 'ссылкой внутри' }] },
              ],
            },
          ],
        },
      },
      expected: { snippet: 'Заголовок Первый абзац с ссылкой внутри', words: 6 },
    },
  ])('$name', ({ input, expected }) => {
    expect(summarizeLexicalPreview(input)).toEqual(expected);
  });

  it('обрезает длинный текст до 72 символов с многоточием', () => {
    const longText = 'Слово '.repeat(25).trim();
    const res = summarizeLexicalPreview({
      root: { children: [{ type: 'paragraph', children: [{ type: 'text', text: longText }] }] },
    });
    expect(res.words).toBe(25);
    expect(res.snippet.endsWith('…')).toBe(true);
    expect(res.snippet.length).toBeLessThanOrEqual(72);
  });
});
