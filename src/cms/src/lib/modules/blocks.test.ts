import type { Block } from 'payload';
import { describe, expect, it } from 'vitest';

import { groupedByModule } from './blocks';

const blk = (slug: string, group?: string): Block => ({
  slug,
  fields: [],
  ...(group ? { admin: { group } } : {}),
});

describe('groupedByModule', () => {
  it('раскладывает стандартные блоки по категориям в порядке частоты, затем модули и доменные', () => {
    const input = [
      blk('custom-niche'),
      blk('shop-cart'),
      blk('wave-divider'),
      blk('video'),
      blk('gallery'),
      blk('quote'),
      blk('rich-text'),
      blk('cta-banner'),
      blk('hero-split'),
      blk('request-form'),
      blk('dog-card', 'Питомник'),
    ];

    const out = groupedByModule(input);

    expect(out.map((b) => [b.slug, b.admin?.group])).toEqual([
      ['hero-split', 'Экраны и акции'],
      ['cta-banner', 'Экраны и акции'],
      ['rich-text', 'Текст и структура'],
      ['quote', 'Текст и структура'],
      ['gallery', 'Медиа и галереи'],
      ['video', 'Медиа и галереи'],
      ['wave-divider', 'Повтор и оформление'],
      ['request-form', 'Формы'],
      ['shop-cart', 'Магазин'],
      ['dog-card', 'Питомник'],
      ['custom-niche', 'Дополнительные'],
    ]);
  });

  it('не перезаписывает явно заданную группу блока', () => {
    const out = groupedByModule([blk('hero', 'Особые')]);
    expect(out[0]?.admin?.group).toBe('Особые');
  });
});
