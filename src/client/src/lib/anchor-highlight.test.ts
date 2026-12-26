import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { findJumpHighlightTarget, triggerAnchorJumpHighlight } from './anchor-highlight';

function fakeElement(tagName: string, id: string, innerHeading: HTMLElement | null = null) {
  const attrs = new Map<string, string>();
  return {
    tagName,
    id,
    offsetWidth: 100,
    querySelector: () => innerHeading,
    setAttribute: (k: string, v: string) => attrs.set(k, v),
    removeAttribute: (k: string) => attrs.delete(k),
    getAttribute: (k: string) => attrs.get(k) ?? null,
  } as unknown as HTMLElement;
}

describe('anchor-highlight', () => {
  it('для заголовка и #faq-* возвращает сам элемент, а для секции - первый вложенный заголовок', () => {
    const h2 = fakeElement('H2', 'arch');
    const faq = fakeElement('DIV', 'faq-1');
    const sectionHeading = fakeElement('H2', '');
    const section = fakeElement('DIV', 'stack', sectionHeading);
    const plain = fakeElement('DIV', 'plain', null);

    const map = new Map<string, HTMLElement>([
      ['arch', h2],
      ['faq-1', faq],
      ['stack', section],
      ['plain', plain],
    ]);
    const root = { getElementById: (id: string) => map.get(id) ?? null };

    expect(findJumpHighlightTarget('#arch', root)).toBe(h2);
    expect(findJumpHighlightTarget('#faq-1', root)).toBe(faq);
    expect(findJumpHighlightTarget('#stack', root)).toBe(sectionHeading);
    expect(findJumpHighlightTarget('#plain', root)).toBe(plain);
    expect(findJumpHighlightTarget('#missing', root)).toBeNull();
  });

  it('ставит data-jump-highlight и снимает его по таймеру', () => {
    vi.useFakeTimers();
    const h2 = fakeElement('H2', 'intro');
    const root = { getElementById: (id: string) => (id === 'intro' ? h2 : null) };
    // В node-среде vitest имитируем глобальный document, чтобы triggerAnchorJumpHighlight отработал.
    const prevDoc = globalThis.document;
    (globalThis as unknown as { document: unknown }).document = root;

    try {
      expect(triggerAnchorJumpHighlight('#intro', 1500, root)).toBe(true);
      expect(h2.getAttribute('data-jump-highlight')).toBe('true');

      vi.advanceTimersByTime(1500);
      expect(h2.getAttribute('data-jump-highlight')).toBeNull();
    } finally {
      (globalThis as unknown as { document: unknown }).document = prevDoc;
      vi.useRealTimers();
    }
  });

  it('безопасна при вызове в SSR без document и без переданного root', () => {
    const prevDoc = globalThis.document;
    (globalThis as unknown as { document: unknown }).document = undefined;
    try {
      expect(findJumpHighlightTarget('#intro')).toBeNull();
      expect(triggerAnchorJumpHighlight('#intro')).toBe(false);
    } finally {
      (globalThis as unknown as { document: unknown }).document = prevDoc;
    }
  });

  it('CSS подсветки заголовка SmoothJump использует чистую плашку без вертикальной полосы слева', () => {
    const css = readFileSync(resolve(__dirname, '../styles/globals.css'), 'utf8');
    const start = css.indexOf('@keyframes whg-jump-highlight');
    expect(start).toBeGreaterThan(-1);
    const jumpSection = css.slice(start);
    expect(jumpSection).toContain('var(--color-accent-soft)');
    expect(jumpSection).not.toContain('-4px 0 0');
  });
});
