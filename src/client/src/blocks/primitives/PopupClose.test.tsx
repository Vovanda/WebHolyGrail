import type { MediaDoc, SiteSettings } from 'contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    readonly href: string;
    readonly children?: React.ReactNode;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('../layout/NavigationProvider', () => ({
  useSiteNavigation: (fallback: unknown) => ({
    navigation: fallback,
    currentPath: '/',
    isPending: false,
  }),
}));

vi.mock('../layout/ThemeToggle', () => ({
  ThemeToggle: () => <button type="button">Тема</button>,
}));

import { NavDrawer } from '../layout/NavDrawer';
import { FeatureModalDialog } from './FeatureGrid';
import { ConfirmDialog } from './Shop/ConfirmDialog';

const settings = {
  siteName: 'Test Site',
  contacts: {},
  mainNav: [{ label: 'Услуги', href: '/services' }],
} as unknown as SiteSettings;

const sampleMedia = (id: number): MediaDoc =>
  ({
    id,
    url: `https://site.ru/media/pic-${id}.webp`,
    alt: `Фото ${id}`,
    width: 800,
    height: 600,
  }) as MediaDoc;

describe('Попапы и выдвижные панели — видимая кнопка закрытия и защита в ландшафте', () => {
  it('NavDrawer: внутри <aside> есть отдельная кнопка закрытия data-part="nav-drawer-close"', () => {
    const html = renderToStaticMarkup(
      <NavDrawer node={{ id: 'nav', blockType: 'nav-drawer', data: {} }} settings={settings} />,
    );
    const asideStart = html.indexOf('<aside');
    expect(asideStart).toBeGreaterThan(0);
    const asideHtml = html.slice(asideStart);
    expect(asideHtml).toContain('data-part="nav-drawer-close"');
    expect(asideHtml).toContain('aria-label="Закрыть меню"');
    expect(asideHtml).toContain('min-w-0 flex-1');
    expect(asideHtml).toContain('truncate');
  });

  it('FeatureModalDialog: крестик закрытия стоит на z-30 с подложкой и 40px тач-целью вне скролла', () => {
    const html = renderToStaticMarkup(
      <FeatureModalDialog
        item={{
          icon: '✨',
          title: 'Абонемент',
          details: 'Подробное описание',
          images: [{ image: sampleMedia(1) }, { image: sampleMedia(2) }],
        }}
        onClose={() => {}}
      />,
    );
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('data-part="modal-close"');
    expect(html).toContain('z-30');
    expect(html).toContain('h-10 w-10');
    expect(html).toContain('max-h-[90dvh]');
  });

  it.each([
    { busy: false, expectDisabled: false },
    { busy: true, expectDisabled: true },
  ])(
    'ConfirmDialog: рендерит крестик закрытия (busy=$busy) и ограничивает max-h-[90dvh]',
    ({ busy, expectDisabled }) => {
      const html = renderToStaticMarkup(
        <ConfirmDialog
          open
          busy={busy}
          title="Подтвердить действие"
          confirmLabel="Да"
          cancelLabel="Отмена"
          onConfirm={() => {}}
          onCancel={() => {}}
        />,
      );
      expect(html).toContain('data-part="dialog-close"');
      expect(html).toContain('aria-label="Закрыть"');
      expect(html).toContain('max-h-[90dvh]');
      if (expectDisabled) {
        expect(html).toMatch(/disabled=""[^>]*data-part="dialog-close"/);
      } else {
        expect(html).not.toMatch(/disabled=""[^>]*data-part="dialog-close"/);
      }
    },
  );
});
