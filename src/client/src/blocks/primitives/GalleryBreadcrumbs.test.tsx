import type { MediaRef } from 'contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/test',
}));

const { Breadcrumbs } = await import('./Breadcrumbs');
const { Gallery } = await import('./Gallery');

const MEDIA: MediaRef = {
  id: 1,
  url: '/media/sample.webp',
  width: 1200,
  height: 800,
  alt: 'Тестовый кадр',
};

describe('Gallery & Breadcrumbs alignment (BUG-03, BUG-07, BUG-09)', () => {
  it('Gallery оборачивает заголовок и карусель в ту же сетку block-space / max-w-wide px-6, что и CarouselSection', () => {
    const html = renderToStaticMarkup(
      <Gallery
        node={
          {
            blockType: 'gallery',
            id: 'g1',
            data: { heading: 'Галерея', view: 'carousel', files: [MEDIA] },
          } as never
        }
      />,
    );
    expect(html).toContain('class="block-space"');
    expect(html).toContain('mx-auto w-full max-w-wide px-6');
    expect(html).toContain('data-part="title"');
    expect(html).toContain('aria-label="Галерея"');
  });

  it('Breadcrumbs не переносится на мобильном и отдаёт BreadcrumbList JSON-LD при currentPath', () => {
    const html = renderToStaticMarkup(
      <Breadcrumbs
        items={[
          { label: 'Главная', href: '/' },
          { label: 'Блог', href: '/blog' },
          { label: 'Длинный заголовок статьи для мобильной проверки' },
        ]}
        currentPath="/blog/long-slug"
      />,
    );
    expect(html).toContain('flex-nowrap');
    expect(html).toContain('sm:flex-wrap');
    expect(html).toContain('truncate');
    expect(html).toContain('application/ld+json');
    expect(html).toContain('BreadcrumbList');
  });

  it('запись в галерее помечена play-треугольником, снимок - нет', () => {
    const recording: MediaRef = {
      id: 2,
      url: '/media/sample.mp4',
      mimeType: 'video/mp4',
      width: 1200,
      height: 800,
      preview: MEDIA as MediaRef,
    };
    const withRecording = renderToStaticMarkup(
      <Gallery
        node={
          {
            blockType: 'gallery',
            id: 'g2',
            data: { view: 'tiles', files: [MEDIA, recording] },
          } as never
        }
      />,
    );
    // Треугольник стоит ровно один - поверх записи, снимок им не помечен.
    expect(withRecording.match(/data-part="gallery-play"/g)).toHaveLength(1);
    expect(withRecording).not.toContain('Запись');
  });

  it('запись в карусели занимает всю ширину и не сплющивает play-иконку', () => {
    const recording: MediaRef = {
      id: 2,
      url: '/media/sample.mp4',
      mimeType: 'video/mp4',
      width: 1280,
      height: 720,
      preview: { ...MEDIA, blurData: 'data:image/webp;base64,AAA' } as MediaRef,
    };
    const html = renderToStaticMarkup(
      <Gallery
        node={
          {
            blockType: 'gallery',
            id: 'g3',
            data: { heading: 'Карусель с видео', view: 'carousel', files: [MEDIA, recording] },
          } as never
        }
      />,
    );
    expect(html).toContain('class="relative block min-h-0 flex-1 w-full"');
    expect(html).toContain('object-contain');
    expect(html).toContain('h-14 w-14 shrink-0');
    expect(html).toContain('data-zoom-full="/media/sample.mp4"');
    expect(html).toContain('data-zoom-mime="video/mp4"');
  });

  it('fallback-запись без preview (только previewUrl) в карусели сохраняет object-contain', () => {
    const fallbackRecording: MediaRef = {
      id: 3,
      url: '/media/fallback.mp4',
      mimeType: 'video/mp4',
      width: 1280,
      height: 720,
      previewUrl: '/media/fallback-poster.webp',
    };
    const html = renderToStaticMarkup(
      <Gallery
        node={
          {
            blockType: 'gallery',
            id: 'g4',
            data: { view: 'carousel', files: [fallbackRecording] },
          } as never
        }
      />,
    );
    expect(html).toContain('src="/media/fallback-poster.webp"');
    expect(html).toContain('object-contain');
    expect(html).toContain('h-full w-full');
  });
});
