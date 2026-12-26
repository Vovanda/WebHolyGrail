import type { BlogAuthor } from 'contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { AuthorBadge } from './AuthorBadge';

const authorWithAvatar: BlogAuthor = {
  id: 2,
  slug: 'sawking-tech',
  name: 'SawKing Tech',
  role: 'Студия',
  avatar: {
    id: 54,
    url: 'https://sawking.tech/media/logo-square-v1.webp',
    alt: 'SawKing Tech',
    width: 400,
    height: 400,
  },
};

describe('AuthorBadge — отсутствие вложенных <a> (причина React #418)', () => {
  it.each(['compact', 'full'] as const)(
    'variant="%s": рендерит ровно один тег <a> и отключает zoom на аватаре',
    (variant) => {
      const html = renderToStaticMarkup(
        <AuthorBadge author={authorWithAvatar} variant={variant} />,
      );
      const anchorMatches = html.match(/<a\b/g) ?? [];
      expect(anchorMatches).toHaveLength(1);
      expect(html).not.toContain('data-zoom-link');
      expect(html).toContain('href="/blog/author/sawking-tech"');
    },
  );
});
