import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ResolvedSiteNavigation } from 'contracts';

import {
  NavigationProvider,
  NavSlotVisibility,
  shouldFetchNavigationSlots,
  useSiteNavigation,
} from './NavigationProvider';

const SAMPLE_NAV: ResolvedSiteNavigation = {
  header: { visible: true, items: [{ id: 'h1', label: 'Главная', href: '/' }] },
  drawer: { visible: true, items: [{ id: 'd1', label: 'Блог', href: '/blog' }] },
  footer: { visible: false, items: [] },
  contextPanel: {
    visible: true,
    title: 'На этой странице',
    side: 'left',
    items: [{ id: 'c1', label: 'Секция', href: '#sec' }],
  },
};

function Probe() {
  const ctx = useSiteNavigation();
  return (
    <div
      data-path={ctx.currentPath}
      data-resolved={ctx.resolvedPath}
      data-pending={String(ctx.isPending)}
      data-header-count={String(ctx.navigation?.header.items.length ?? 0)}
    />
  );
}

describe('NavigationProvider', () => {
  it('не запрашивает /internal/navigation/slots, пока маршрут совпадает с SSR', () => {
    expect(shouldFetchNavigationSlots('/', '/')).toBe(false);
    expect(shouldFetchNavigationSlots('/blog', '/blog')).toBe(false);
    expect(shouldFetchNavigationSlots('/blog/post', '/blog')).toBe(true);
  });

  it('раздаёт initialNavigation на SSR без расхождения путей', () => {
    const html = renderToStaticMarkup(
      <NavigationProvider initialNavigation={SAMPLE_NAV} initialPathname="/blog/">
        <Probe />
      </NavigationProvider>,
    );
    expect(html).toContain('data-path="/blog"');
    expect(html).toContain('data-resolved="/blog"');
    expect(html).toContain('data-pending="false"');
    expect(html).toContain('data-header-count="1"');
  });

  it('NavSlotVisibility скрывает слот при visible=false и показывает при visible=true', () => {
    const shown = renderToStaticMarkup(
      <NavigationProvider initialNavigation={SAMPLE_NAV} initialPathname="/">
        <NavSlotVisibility slot="header" fallbackItems={[]}>
          <header>Шапка</header>
        </NavSlotVisibility>
      </NavigationProvider>,
    );
    const hidden = renderToStaticMarkup(
      <NavigationProvider initialNavigation={SAMPLE_NAV} initialPathname="/">
        <NavSlotVisibility slot="footer" fallbackItems={[]}>
          <footer>Подвал</footer>
        </NavSlotVisibility>
      </NavigationProvider>,
    );
    expect(shown).toContain('Шапка');
    expect(hidden).toBe('');
  });
});
