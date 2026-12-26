import type { NavNode } from 'contracts';
import { ChevronRight } from 'lucide-react';

/**
 * ArticleToc — встроенное оглавление статьи с заголовками (h2) и подзаголовками (h3/h4).
 *
 * @remarks
 * Server-only (R14): чистый `<details>` без клиентского JS.
 */
export function ArticleToc({ headings }: { readonly headings: readonly NavNode[] }) {
  const totalCount = countTree(headings);
  if (totalCount < 2) return null;

  return (
    <nav
      aria-label="Содержание статьи"
      data-part="article-toc"
      className="rounded-xl border border-border bg-surface px-4 py-3 md:px-5 md:py-4"
    >
      <details open className="group">
        <summary className="flex min-h-[2.25rem] cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-muted select-none focus-visible:outline-2 focus-visible:outline-accent">
          <span>Содержание статьи</span>
          <ChevronRight
            size={14}
            aria-hidden="true"
            className="shrink-0 transition-transform group-open:rotate-90"
          />
        </summary>
        <div className="mt-2.5 border-t border-border pt-2.5">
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
          : 'mt-1 ml-3 space-y-0.5 border-l border-border pl-3 text-sm'
      }
    >
      {nodes.map((node) => (
        <li key={node.id}>
          {node.href ? (
            <a
              href={node.href}
              className={
                depth === 0
                  ? 'inline-flex min-h-[2rem] items-center rounded px-1.5 font-medium text-ink transition-colors hover:bg-surface-hover hover:text-accent-ink active:bg-accent-soft'
                  : 'inline-flex min-h-[1.85rem] items-center rounded px-1.5 text-muted transition-colors hover:bg-surface-hover hover:text-ink active:bg-accent-soft'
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
