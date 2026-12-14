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

import { AchievementBanner } from './AchievementBanner';
import { FeatureGrid } from './FeatureGrid';
import { Icon } from './Icon';
import { Timeline } from './Timeline';

const settings = { siteName: 'Сайт', contacts: {}, mainNav: [] } as unknown as SiteSettings;
const media = {
  id: 'm1',
  url: 'https://site.ru/media/pic.webp',
  alt: 'Карточка',
  width: 800,
  height: 450,
} as MediaDoc;

describe('Icon', () => {
  it('renders Lucide SVG instead of raw text for camelCase icon names and emojis', () => {
    const byName = renderToStaticMarkup(<Icon icon="CheckCircle2" label="Ок" size={36} />);
    const byEmoji = renderToStaticMarkup(<Icon icon="🏆" label="Приз" size={36} />);

    expect(byName).toContain('<svg');
    expect(byName).not.toContain('CheckCircle2');
    expect(byEmoji).toContain('<svg');
  });

  it('clamps unknown multi-character ASCII identifiers inside the box', () => {
    const html = renderToStaticMarkup(
      <Icon icon="UnknownIconLongName" label="Неизвестно" size={36} />,
    );
    expect(html).toContain('overflow-hidden');
    expect(html).not.toContain('UnknownIconLongName');
    expect(html).toContain('>UN<');
  });

  it('uses always-dark ink on light logo-plate background so icons stay visible in dark theme', () => {
    const html = renderToStaticMarkup(
      <Icon icon="Code2" label="TypeScript" background="logo-plate" size={48} />,
    );
    expect(html).toContain('text-dark-block');
    expect(html).not.toContain('text-ink/85');
  });
});

describe('AchievementBanner', () => {
  it('renders Lucide icon and keeps semantic theme tokens without hardcoded light hex/rgb', () => {
    const amber = renderToStaticMarkup(
      <AchievementBanner
        node={
          {
            id: 'ab-1',
            type: 'achievement-banner',
            data: { icon: 'Award', title: 'Статус', accent: 'amber' },
          } as never
        }
        settings={settings}
      />,
    );
    const info = renderToStaticMarkup(
      <AchievementBanner
        node={
          {
            id: 'ab-2',
            type: 'achievement-banner',
            data: { icon: 'ShieldCheck', title: 'Инфо', accent: 'info' },
          } as never
        }
        settings={settings}
      />,
    );

    expect(amber).toContain('<svg');
    expect(amber).not.toContain('#F7E29F');
    expect(amber).toContain('break-words');
    expect(info).not.toContain('rgb(232_242_255)');
  });
});

describe('Timeline', () => {
  it('omits icon spacer when entry icon is empty and renders Lucide icon cleanly when set', () => {
    const html = renderToStaticMarkup(
      <Timeline
        node={
          {
            id: 'tl-1',
            type: 'timeline',
            data: {
              entries: [
                { year: '2026', icon: 'Wrench', body: 'Событие с иконкой' },
                { year: '2025', body: 'Событие без иконки' },
              ],
            },
          } as never
        }
        settings={settings}
      />,
    );

    expect(html).not.toContain('>Wrench<');
    expect(html.match(/role="img"/g)?.length ?? 0).toBe(1);
  });
});

describe('FeatureGrid', () => {
  it('scopes the card action overlay to the text area below multi-image carousel so pointer center is unobstructed', () => {
    const html = renderToStaticMarkup(
      <FeatureGrid
        node={
          {
            id: 'fg-1',
            type: 'feature-grid',
            data: {
              items: [
                {
                  icon: 'LayoutGrid',
                  title: 'Карточка с деталями и несколькими фото',
                  details: 'Подробности',
                  images: [{ image: media }, { image: media }],
                },
              ],
            },
          } as never
        }
        settings={settings}
      />,
    );

    const mediaPos = html.indexOf('data-part="card-media"');
    const contentPos = html.indexOf('data-part="card-content"');
    const buttonPos = html.indexOf(
      'aria-label="Подробнее: Карточка с деталями и несколькими фото"',
    );

    expect(mediaPos).toBeGreaterThan(-1);
    expect(contentPos).toBeGreaterThan(mediaPos);
    expect(buttonPos).toBeGreaterThan(contentPos);
  });
});
