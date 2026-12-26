import type { NavNode } from 'contracts';

/**
 * ArticleToc — встроенное оглавление статьи с заголовками (h2) и подзаголовками (h3/h4).
 *
 * @remarks
 * Server-only (R14): чистый `<details>` без клиентского JS. Показывается прямо
 * под шапкой статьи, чтобы читатель на любом устройстве (включая мобильные)
 * видел структуру текста сразу, не разыскивая кнопку бокового меню.
 */
export function ArticleToc({ headings }: { readonly headings: readonly NavNode[] }) {
  const totalCount = countTree(headings);
  if (totalCount < 2) return null;

  return (
    <nav
      aria-label="Содержание статьи"
      data-part="article-toc"
      className="rounded-xl border border-border bg-surface/70 px-4 py-3 md:px-5 md:py-4"
    >
      <details open className="group">
        <summary className="flex min-h-[2.25rem] cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-muted select-none focus-visible:outline-2 focus-visible:outline-accent">
          <span>Содержание статьи</span>
          <span
            aria-hidden="true"
            className="text-base leading-none transition-transform group-open:rotate-90"
          >
            ›
          </span>
        </summary>
        <div className="mt-2.5 border-t border-border/70 pt-2.5">
          <TocList nodes={headings} depth={0} />
        </div>
      </details>
    </nav>
  );
}

function TocList({ nodes, depth }: { readonly nodes: readonly NavNode[]; readonly depth: number }) {
  return (
    <ol
      className={
        depth === 0
          ? 'space-y-1 text-sm'
          : 'mt-1 ml-3 space-y-0.5 border-l border-border/80 pl-3 text-sm'
      }
    >
      {nodes.map((node) => (
        <li key={node.id}>
          {node.href ? (
            <a
              href={node.href}
              className={
                depth === 0
                  ? 'inline-flex min-h-[2rem] items-center font-medium text-ink transition-colors hover:text-accent hover:underline underline-offset-4'
                  : 'inline-flex min-h-[1.85rem] items-center text-muted transition-colors hover:text-ink hover:underline underline-offset-4'
              }
            >
              {node.label}
            </a>
          ) : (
            <span className="text-ink">{node.label}</span>
          )}
          {node.children && node.children.length > 0 && (
            <TocList nodes={node.children} depth={depth + 1} />
          )}
        </li>
      ))}
    </ol>
  );
}

function countTree(nodes: readonly NavNode[]): number {
  let total = 0;
  for (const node of nodes) {
    total += 1;
    if (node.children?.length) total += countTree(node.children);
  }
  return total;
}
