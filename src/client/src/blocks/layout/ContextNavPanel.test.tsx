import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { ResolvedContextPanel } from 'contracts';

import { ContextNavPanel } from './ContextNavPanel';

describe('ContextNavPanel', () => {
  const sampleItems = [{ id: 's1', label: 'Введение', href: '#vvedenie' }];

  it.each([
    {
      name: 'скрыт при visible: false',
      panel: {
        visible: false,
        title: 'Содержание',
        side: 'left',
        items: sampleItems,
      } satisfies ResolvedContextPanel,
      expectedNull: true,
    },
    {
      name: 'скрыт при пустом списке items',
      panel: {
        visible: true,
        title: 'Содержание',
        side: 'left',
        items: [],
      } satisfies ResolvedContextPanel,
      expectedNull: true,
    },
    {
      name: 'рендерит кнопку слева при side: left',
      panel: {
        visible: true,
        title: 'Содержание',
        side: 'left',
        items: sampleItems,
      } satisfies ResolvedContextPanel,
      expectedNull: false,
      expectedClassPart: '--floating-inset-left',
    },
    {
      name: 'рендерит кнопку со сдвигом левее бургера при side: right',
      panel: {
        visible: true,
        title: 'На этой странице',
        side: 'right',
        items: sampleItems,
      } satisfies ResolvedContextPanel,
      expectedNull: false,
      expectedClassPart: '--action-button-size,2.25rem)*2',
    },
  ])('$name', ({ panel, expectedNull, expectedClassPart }) => {
    const html = renderToStaticMarkup(<ContextNavPanel panel={panel} activeHref="/" />);
    if (expectedNull) {
      expect(html).toBe('');
      return;
    }
    expect(html).toContain('data-part="context-nav-toggle"');
    expect(html).toContain(`aria-label="${panel.title}"`);
    if (expectedClassPart) expect(html).toContain(expectedClassPart);
  });
});
