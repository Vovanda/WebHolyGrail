import type { BlockNode, MediaRef, SiteSettings } from 'contracts';
import { fileKindOf } from 'contracts';

import { CardRows } from '@/blocks/arrangements/CardRows';
import { resolveMediaUrl } from '@/lib/media';
import { MediaImage } from '@/blocks/primitives/Media';

/**
 * DocumentList — документы для скачивания.
 *
 * @remarks
 * Server-only (R14): ссылки на файлы, состояния нет.
 *
 * Плитка показывает первую страницу документа — превью собирается при загрузке
 * PDF, готовить картинку отдельно не нужно. Если превью нет (не PDF или рендер
 * не удался), плитка не ломается: остаётся заголовок с типом и размером файла.
 *
 * Размер подписан у каждой ссылки: человек на мобильном интернете должен
 * заранее понимать, во что ввязывается.
 */
export interface DocumentItem {
  readonly file?: MediaRef | null;
  readonly title?: string;
  readonly note?: string;
}

export interface DocumentListData {
  readonly heading?: string;
  readonly description?: string;
  readonly items?: readonly DocumentItem[];
  readonly layout?: 'cards' | 'list';
  /** Раскладка плиток именами областей. Пусто - фигура считается сама. */
  readonly tileLayout?: string | null | undefined;
  readonly tileLayoutMd?: string | null | undefined;
  readonly tileLayoutSm?: string | null | undefined;
}

type MediaLike = {
  filename?: string;
  filesize?: number;
  mimeType?: string;
  preview?: unknown;
};

function humanSize(bytes: number | undefined): string | undefined {
  if (!bytes || bytes <= 0) return undefined;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(mb >= 10 ? 0 : 1)} МБ`;
  return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
}

export function DocumentList({
  node,
}: {
  readonly node: BlockNode & { data?: DocumentListData };
  readonly settings: SiteSettings;
}) {
  const data = node.data ?? {};
  const items = (data.items ?? []).filter((item) => item.file);
  if (items.length === 0) return null;

  const asCards = (data.layout ?? 'cards') === 'cards';

  return (
    <section className="block-space bg-bg">
      <div className="mx-auto max-w-wide px-4 md:px-6">
        {data.heading && (
          <h2
            data-part="title"
            className="font-display text-2xl font-semibold text-ink md:text-3xl"
          >
            {data.heading}
          </h2>
        )}
        {data.description && (
          <p data-part="subtitle" className="mt-2 text-muted">
            {data.description}
          </p>
        )}

        {(() => {
          /*
            Документы разбираются до разметки: без ссылки документ не показывается
            вовсе, а сетке нужно знать точное число плиток - иначе она посчитает
            ряды по тем, которых не будет видно.
          */
          const docs = items
            .map((item) => {
              const media = (typeof item.file === 'object' ? item.file : null) as MediaLike | null;
              return {
                item,
                media,
                href: resolveMediaUrl(item.file) ?? '',
                title: item.title?.trim() || media?.filename || 'Документ',
                meta: [fileKindOf(media?.mimeType), humanSize(media?.filesize)]
                  .filter(Boolean)
                  .join(' · '),
                // Сам документ превью: по нему показ выберет ступень под плитку.
                preview: (media?.preview ?? null) as MediaRef | null,
              };
            })
            .filter((doc) => Boolean(doc.href));

          if (docs.length === 0) return null;

          const card = ({ item, media, href, title, meta, preview }: (typeof docs)[number]) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              data-part="card"
              className="flex h-full flex-col overflow-hidden rounded-xl border border-border bg-surface no-underline transition-colors hover:border-accent"
            >
              {preview ? (
                <MediaImage
                  media={preview}
                  place="(max-width: 768px) 50vw, 300px"
                  alt=""
                  className="aspect-[3/4] w-full border-b border-border bg-surface object-cover object-top dark:brightness-90"
                  /* Плитка ведёт к самому файлу: открывать превью крупно незачем. */
                  zoom={false}
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="flex aspect-[3/4] w-full items-center justify-center border-b border-border bg-accent-soft text-2xl font-semibold uppercase text-accent"
                >
                  {fileKindOf(media?.mimeType)}
                </div>
              )}
              <div className="flex flex-1 flex-col gap-1 p-4">
                <span data-part="card-title" className="font-medium text-ink">
                  {title}
                </span>
                {item.note && (
                  <span data-part="card-subtitle" className="text-sm text-muted">
                    {item.note}
                  </span>
                )}
                <span data-part="card-caption" className="mt-auto pt-2 text-sm text-accent">
                  Скачать · {meta}
                </span>
              </div>
            </a>
          );

          if (asCards) {
            return (
              <CardRows
                as="ul"
                items={docs}
                columns={3}
                gap="sm"
                tileLayout={data.tileLayout}
                tileLayoutMd={data.tileLayoutMd}
                tileLayoutSm={data.tileLayoutSm}
                /*
                  Карточка документа несёт превью страницы 3:4: растянутая
                  на всю колонку, она выходит выше экрана.
                */
                keepColumns
                className="mt-6"
              >
                {(doc) => card(doc)}
              </CardRows>
            );
          }

          return (
            <ul className="mt-6 divide-y divide-border border-y border-border">
              {docs.map(({ item, href, title, meta }, index) => (
                <li key={index} data-part="item">
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-baseline justify-between gap-4 py-3 no-underline transition-colors hover:text-accent"
                  >
                    <span className="text-ink">
                      {title}
                      {item.note && <span className="ml-2 text-sm text-muted">{item.note}</span>}
                    </span>
                    <span className="shrink-0 text-sm text-muted">{meta}</span>
                  </a>
                </li>
              ))}
            </ul>
          );
        })()}
      </div>
    </section>
  );
}
