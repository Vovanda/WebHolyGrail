import type { MediaDoc } from 'contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { MediaImage } from './MediaImage';
import { applyMediaOutcome } from './MediaReveal';

const photo = {
  id: '39',
  url: 'https://site.ru/media/IMG_2198.webp?v=1',
  alt: 'Чистое помещение',
  width: 5712,
  height: 4284,
  sizes: {
    thumbnail: { url: 'https://site.ru/media/IMG-400x300.webp', width: 400, height: 300 },
    card: { url: 'https://site.ru/media/IMG-768x576.webp', width: 768, height: 576 },
    hero: { url: 'https://site.ru/media/IMG-1920x1440.webp', width: 1920, height: 1440 },
  },
} as MediaDoc;

/** Файл без копий: размывать нечего, кадр идёт без рамки. */
const bare = {
  id: '40',
  url: 'https://site.ru/media/IMG_2198.webp?v=1',
  alt: 'Чистое помещение',
  width: 5712,
  height: 4284,
} as MediaDoc;

describe('MediaImage', () => {
  it('отдаёт браузеру list вариантов и место показа', () => {
    const html = renderToStaticMarkup(
      <MediaImage media={photo} place="(max-width: 768px) 100vw, 768px" />,
    );

    expect(html).toContain('IMG-400x300.webp 400w');
    expect(html).toContain('IMG-768x576.webp 768w');
    expect(html).toContain('IMG-1920x1440.webp 1920w');
    expect(html).toContain('sizes="(max-width: 768px) 100vw, 768px"');
  });

  it('в разметке идёт весь набор: на обычной сети кадр приходит одним запросом', () => {
    const html = renderToStaticMarkup(<MediaImage media={photo} />);
    const list = /srcSet="([^"]*)"/.exec(html)?.[1] ?? '';

    expect(list).toContain('IMG-400x300.webp 400w');
    expect(list).toContain('IMG-768x576.webp 768w');
    expect(list).toContain('IMG-1920x1440.webp 1920w');
    // Место показа - правда о вёрстке; сужает его помощник, когда видит слабую сеть.
    expect(html).toContain('sizes="100vw"');
  });

  it('оригинал доступен в ленте и отдельной кнопкой, но не в разметке страницы', () => {
    const html = renderToStaticMarkup(<MediaImage media={photo} />);
    const shown = /srcSet="([^"]*)"/.exec(html)?.[1] ?? '';
    const lane = /data-zoom="([^"]*)"/.exec(html)?.[1] ?? '';

    expect(shown).not.toContain('IMG_2198.webp');
    expect(lane).toContain('IMG_2198.webp?v=1 5712w');
    expect(html).toContain('data-zoom-full="https://site.ru/media/IMG_2198.webp?v=1"');
  });

  it('тип файла уходит в разметку, чтобы лента отличала запись от снимка', () => {
    const html = renderToStaticMarkup(
      <MediaImage media={{ ...photo, mimeType: 'video/mp4' } as MediaDoc} />,
    );
    expect(html).toContain('data-zoom-mime="video/mp4"');
    // Снимок без типа признак не несёт.
    expect(renderToStaticMarkup(<MediaImage media={photo} />)).not.toContain('data-zoom-mime');
  });

  it('переопределение zoomVideo кладёт в ленту mp4 вместо стоп-кадра', () => {
    const html = renderToStaticMarkup(
      <MediaImage
        media={photo}
        zoomVideo={{ src: 'https://site.ru/media/rec.mp4', mimeType: 'video/mp4' }}
      />,
    );
    expect(html).toContain('data-zoom-full="https://site.ru/media/rec.mp4"');
    expect(html).toContain('data-zoom-mime="video/mp4"');
  });

  it('внешний ролик кладёт в разметку embed-адрес, нарезка - HLS-манифест', () => {
    const embed = renderToStaticMarkup(
      <MediaImage
        media={photo}
        zoomPlay={{ embedUrl: 'https://vk.com/video_ext.php?oid=-1&id=1' }}
      />,
    );
    expect(embed).toContain('data-zoom-embed="https://vk.com/video_ext.php?oid=-1&amp;id=1"');

    const hls = renderToStaticMarkup(
      <MediaImage
        media={photo}
        zoomPlay={{ stream: '/internal/video/manifest/7', src: 'rec.mp4', mimeType: 'video/mp4' }}
      />,
    );
    expect(hls).toContain('data-zoom-hls="/internal/video/manifest/7"');
  });

  it('zoomPlay с сырым видеофайлом без stream/embedUrl кладёт data-zoom-full и data-zoom-mime', () => {
    const rawVideo = renderToStaticMarkup(
      <MediaImage
        media={photo}
        zoomPlay={{ src: 'https://site.ru/media/rec.mp4', mimeType: 'video/mp4' }}
      />,
    );
    expect(rawVideo).toContain('data-zoom-full="https://site.ru/media/rec.mp4"');
    expect(rawVideo).toContain('data-zoom-mime="video/mp4"');
    expect(rawVideo).not.toContain('data-zoom-hls');
    expect(rawVideo).not.toContain('data-zoom-embed');
  });

  it('файл без вариантов показывает самим файлом, без перечня', () => {
    const { sizes: _cut, ...bare } = photo;
    const html = renderToStaticMarkup(<MediaImage media={bare} />);

    expect(html).toContain('src="https://site.ru/media/IMG_2198.webp?v=1"');
    expect(html).not.toContain('srcset');
  });

  it('подпись берёт у файла, а своя главнее', () => {
    expect(renderToStaticMarkup(<MediaImage media={photo} />)).toContain('alt="Чистое помещение"');
    expect(renderToStaticMarkup(<MediaImage media={photo} alt="Этап 7" />)).toContain(
      'alt="Этап 7"',
    );
  });

  it('размер кадра проставляет, чтобы страница не прыгала при загрузке', () => {
    const html = renderToStaticMarkup(<MediaImage media={photo} />);

    expect(html).toContain('width="5712"');
    expect(html).toContain('height="4284"');
  });

  it('размечен частью, чтобы вид блока до него дотянулся', () => {
    expect(renderToStaticMarkup(<MediaImage media={photo} />)).toContain('data-part="media-image"');
  });

  it('голый номер вместо документа не рисует ничего', () => {
    expect(renderToStaticMarkup(<MediaImage media="39" />)).toBe('');
    expect(renderToStaticMarkup(<MediaImage media={null} />)).toBe('');
  });

  it('по умолчанию грузится лениво, а главный кадр - shown', () => {
    expect(renderToStaticMarkup(<MediaImage media={photo} />)).toContain('loading="lazy"');

    const hero = renderToStaticMarkup(
      <MediaImage media={photo} loading="eager" fetchPriority="high" />,
    );
    expect(hero).toContain('loading="eager"');
    expect(hero).toContain(String.raw`fetchPriority="high"`);
  });
});

describe('показ ступенями', () => {
  const withPlaceholder = { ...photo, blurData: 'data:image/webp;base64,AAA' } as MediaDoc;

  it('кадр с заготовкой рисуется сразу, чтобы размытие не мигало на обновлении', () => {
    const html = renderToStaticMarkup(<MediaImage media={withPlaceholder} place="768px" />);
    expect(html).toContain('decoding="sync"');
    expect(html).toContain('data-part="media-image-blur"');
  });

  it('кадр без заготовки и копий идёт без рамки и откладывает отрисовку', () => {
    const html = renderToStaticMarkup(<MediaImage media={bare} place="768px" />);
    expect(html).toContain('decoding="async"');
    expect(html).not.toContain('media-image-frame');
    expect(html).not.toContain('media-image-blur');
  });

  it('залитый раньше файл без заготовки размывает наименьшую копию', () => {
    const html = renderToStaticMarkup(<MediaImage media={photo} place="768px" />);
    expect(html).toContain('data-part="media-image-blur"');
    expect(html).toContain(
      'background-image:url(&quot;https://site.ru/media/IMG-400x300.webp&quot;)',
    );
  });

  it('место показа лежит рядом: помощник вернёт его после мелкой ступени', () => {
    const html = renderToStaticMarkup(<MediaImage media={photo} place="832px" />);
    expect(html).toContain('data-place="832px"');
  });

  it('кадр обёрнут ссылкой на файл - нажатие работает и до прихода скрипта', () => {
    const html = renderToStaticMarkup(<MediaImage media={photo} place="768px" />);
    expect(html).toContain('data-zoom-link');
    expect(html).toContain('href="https://site.ru/media/IMG_2198.webp?v=1"');
  });

  it('служебной картинке ссылка не нужна: её лента не открывает', () => {
    const html = renderToStaticMarkup(<MediaImage media={photo} place="64px" zoom={false} />);
    expect(html).not.toContain('data-zoom-link');
  });

  /** Открывающий тег первого элемента с этим признаком. */
  const tagOf = (html: string, marker: string) =>
    html.match(new RegExp(`<[^>]*${marker}[^>]*>`))?.[0] ?? '';

  it('пропорция кадра стоит на элементе с классами места - на снимке без заготовки', () => {
    const tag = tagOf(
      renderToStaticMarkup(<MediaImage media={bare} className="media-single" />),
      'data-part="media-image"',
    );
    expect(tag).toContain('media-single');
    expect(tag).toContain('--media-ratio:1.333');
  });

  it('пропорция кадра стоит на рамке, когда есть заготовка: у рамки нет своей ширины', () => {
    const html = renderToStaticMarkup(
      <MediaImage
        media={{ ...photo, blurData: 'data:image/webp;base64,AA' } as MediaDoc}
        className="media-single"
      />,
    );
    const frame = tagOf(html, 'data-part="media-image-frame"');
    expect(frame).toContain('media-single');
    expect(frame).toContain('--media-ratio:1.333');
  });

  it('форма места главнее формы снимка: рамка 16:9, кадр подрезается', () => {
    const html = renderToStaticMarkup(
      <MediaImage
        media={{ ...photo, blurData: 'data:image/webp;base64,AA' } as MediaDoc}
        aspect={{ width: 16, height: 9 }}
        className="media-single"
      />,
    );
    const frame = tagOf(html, 'data-part="media-image-frame"');
    expect(frame).toContain('aspect-ratio:16 / 9');
    expect(frame).toContain('--media-ratio:1.777');
    expect(tagOf(html, 'data-part="media-image"')).toContain('object-cover');
  });

  it('заготовка подрезается вокруг той же точки, что и снимок', () => {
    const html = renderToStaticMarkup(
      <MediaImage
        media={
          { ...photo, blurData: 'data:image/webp;base64,AA', focalX: 20, focalY: 70 } as MediaDoc
        }
        aspect={{ width: 9, height: 16 }}
      />,
    );
    expect(tagOf(html, 'data-part="media-image-blur"')).toContain('background-position:20% 70%');
    expect(tagOf(html, 'data-part="media-image"')).toContain('object-position:20% 70%');
  });

  it('без заготовки форма места ложится на сам снимок', () => {
    const tag = tagOf(
      renderToStaticMarkup(<MediaImage media={bare} aspect={{ width: 9, height: 16 }} />),
      'data-part="media-image"',
    );
    expect(tag).toContain('aspect-ratio:9 / 16');
    expect(tag).toContain('object-fit:cover');
  });

  it('fit="contain" сохраняет центровку даже при заданной пропорции и точке фокуса', () => {
    const withBlur = renderToStaticMarkup(
      <MediaImage
        media={
          { ...photo, blurData: 'data:image/webp;base64,AA', focalX: 15, focalY: 85 } as MediaDoc
        }
        aspect={{ width: 16, height: 9 }}
        fit="contain"
      />,
    );
    expect(tagOf(withBlur, 'data-part="media-image"')).toContain('object-contain');
    expect(tagOf(withBlur, 'data-part="media-image"')).toContain('object-center');
    expect(tagOf(withBlur, 'data-part="media-image"')).not.toContain('15% 85%');
    expect(tagOf(withBlur, 'data-part="media-image-blur"')).toContain('background-size:contain');
    expect(tagOf(withBlur, 'data-part="media-image-blur"')).toContain('background-position:center');
    expect(tagOf(withBlur, 'data-part="media-image-frame"')).toContain(
      'data-[ready]:bg-transparent',
    );

    const bareContain = tagOf(
      renderToStaticMarkup(
        <MediaImage
          media={{ ...bare, focalX: 15, focalY: 85 } as MediaDoc}
          aspect={{ width: 16, height: 9 }}
          fit="contain"
        />,
      ),
      'data-part="media-image"',
    );
    expect(bareContain).toContain('aspect-ratio:16 / 9');
    expect(bareContain).toContain('object-fit:contain');
    expect(bareContain).not.toContain('15% 85%');
  });

  it('явный focus переопределяет точку фокуса медиатеки при fit="cover"', () => {
    const html = renderToStaticMarkup(
      <MediaImage
        media={
          { ...photo, blurData: 'data:image/webp;base64,AA', focalX: 10, focalY: 10 } as MediaDoc
        }
        aspect={{ width: 3, height: 2 }}
        fit="cover"
        focus="50% 0%"
      />,
    );
    expect(tagOf(html, 'data-part="media-image"')).toContain('object-position:50% 0%');
    expect(tagOf(html, 'data-part="media-image-blur"')).toContain('background-position:50% 0%');
  });

  it('при ошибке загрузки скрывает сломанный img, оставляя блур-заготовку и подпись, а без рамки скрывает сам img', () => {
    const html = renderToStaticMarkup(
      <MediaImage media={{ ...photo, blurData: 'data:image/webp;base64,AAA' } as MediaDoc} />,
    );
    expect(tagOf(html, 'data-part="media-image"')).toContain('[[data-failed]_&amp;]:opacity-0');
    expect(html).toContain('Кадр не догрузился');

    const bareHtml = renderToStaticMarkup(<MediaImage media={bare} />);
    expect(tagOf(bareHtml, 'data-part="media-image"')).toContain('data-[failed]:opacity-0');
  });

  it('подсказка о состоянии сети скрыта от поисковиков и ассистивных технологий', () => {
    const html = renderToStaticMarkup(
      <MediaImage media={{ ...photo, blurData: 'data:image/webp;base64,AAA' } as MediaDoc} />,
    );
    // Служебная надпись про сеть - не описание картинки: бот не должен её читать.
    expect(tagOf(html, 'data-part="media-image-hint"')).toContain('aria-hidden="true"');
  });
});

describe('MediaReveal (applyMediaOutcome)', () => {
  it('при error ставит data-failed и НЕ ставит data-ready, сохраняя блур под текстом', () => {
    const img = {
      complete: true,
      naturalWidth: 0,
      currentSrc: 'https://cdn.veo55.ru/photo.webp',
      sizes: '400px',
      dataset: { place: '768px' },
    };
    const frameDataset: Record<string, string | undefined> = { slow: '' };

    applyMediaOutcome(img, frameDataset, 'error', 400, null);

    expect(frameDataset['failed']).toBe('');
    expect('slow' in frameDataset).toBe(false);
    expect('ready' in frameDataset).toBe(false);
  });

  it('при монтировании помечает уже упавшую до гидрации картинку как data-failed', () => {
    const img = {
      complete: true,
      naturalWidth: 0,
      currentSrc: 'https://cdn.veo55.ru/broken.webp',
      sizes: '100vw',
      dataset: {},
    };
    const frameDataset: Record<string, string | undefined> = {};

    applyMediaOutcome(img, frameDataset, 'init', 400, null);

    expect(frameDataset['failed']).toBe('');
    expect('ready' in frameDataset).toBe(false);
  });

  it('при успешном load гасит блур-заготовку и возвращает sizes из data-place', () => {
    const img = {
      complete: true,
      naturalWidth: 400,
      currentSrc: 'https://cdn.veo55.ru/ok-400.webp',
      sizes: '400px',
      dataset: { place: '(max-width: 768px) 100vw, 768px' },
    };
    const frameDataset: Record<string, string | undefined> = { slow: '' };

    applyMediaOutcome(img, frameDataset, 'load', 400, null);

    expect(frameDataset['ready']).toBe('fade');
    expect('slow' in frameDataset).toBe(false);
    expect('failed' in frameDataset).toBe(false);
    expect('failed' in img.dataset).toBe(false);
    expect(img.sizes).toBe('(max-width: 768px) 100vw, 768px');
  });

  it('без рамки (PageBackdrop без blurData) помечает data-failed на самом img и снимает при load', () => {
    const img = {
      complete: true,
      naturalWidth: 0,
      currentSrc: 'http://localhost:9000/local-media/media/backgrounds/glass-light.png',
      sizes: '100vw',
      dataset: {} as Record<string, string | undefined>,
    };

    applyMediaOutcome(img, null, 'error', 400, null);
    expect(img.dataset['failed']).toBe('');

    applyMediaOutcome(img, null, 'load', 400, null);
    expect('failed' in img.dataset).toBe(false);
  });
});
