import { describe, expect, it, vi } from 'vitest';

import { createEscapeKeyHandler, MODAL_OVERLAY_SELECTOR } from './useEscapeClose';

describe('useEscapeClose', () => {
  it.each([
    ['Escape без открытого модала закрывает панель', 'Escape', false, 1],
    ['Escape при открытом модале/лайтбоксе не закрывает панель', 'Escape', true, 0],
    ['Enter не закрывает панель', 'Enter', false, 0],
    ['Tab не закрывает панель', 'Tab', false, 0],
    ['обычная клавиша не закрывает панель', 'a', false, 0],
  ] as const)('%s', (_name, key, modalOpen, expectedCalls) => {
    const close = vi.fn();
    const onKey = createEscapeKeyHandler({ close, hasOpenModal: () => modalOpen });

    onKey({ key });

    expect(close).toHaveBeenCalledTimes(expectedCalls);
  });

  it('MODAL_OVERLAY_SELECTOR покрывает портал лайтбокса, корень YARL и модальный диалог', () => {
    const parts = MODAL_OVERLAY_SELECTOR.split(',').map((s) => s.trim());
    expect(parts).toEqual(
      expect.arrayContaining([
        '.yarl__portal',
        '.yarl__root',
        '[role="dialog"][aria-modal="true"]',
      ]),
    );
  });
});
