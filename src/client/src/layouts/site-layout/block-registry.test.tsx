import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { BlockNode, SiteSettings } from 'contracts';

import { blockAnchor, renderBlockNode } from './block-registry.engine';

const SETTINGS = {
  siteName: 'Test',
  toggles: {},
} as unknown as SiteSettings;

describe('blockAnchor и renderBlockNode', () => {
  it('извлекает латинский slug из blockName или anchor и рендерит id + scroll-mt-24', () => {
    const node: BlockNode = {
      blockType: 'prose',
      id: 'b1',
      data: { blockName: 'stack', body: 'Hello' },
    };
    expect(blockAnchor(node)).toBe('stack');

    const html = renderToStaticMarkup(<>{renderBlockNode(node, SETTINGS)}</>);
    expect(html).toContain('id="stack"');
    expect(html).toContain('scroll-mt-24');
  });

  it('игнорирует произвольные русские подписи с пробелами в blockName', () => {
    const node: BlockNode = {
      blockType: 'prose',
      id: 'b2',
      data: { blockName: 'Первый блок на главной' },
    };
    expect(blockAnchor(node)).toBeUndefined();
  });

  it('не дублирует id для request-form (он ставит id сам)', () => {
    const node: BlockNode = {
      blockType: 'request-form',
      id: 'b3',
      data: { anchor: 'contact', blockName: 'contact' },
    };
    expect(blockAnchor(node)).toBeUndefined();
  });
});
