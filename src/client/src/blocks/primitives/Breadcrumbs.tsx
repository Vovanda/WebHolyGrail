import Link from 'next/link';

import { breadcrumbJsonLd } from '@/lib/seo';
import { jsonLd } from '@/lib/seo/json-ld';

import { CopyLinkButton } from './CopyLinkButton';

/**
 * Breadcrumbs — путь до текущей страницы.
 *
 * @remarks
 * Server-only (R14): статичная разметка без состояния.
 *
 * Нужны там, где страница лежит глубже первого уровня: с карточки человека
 * посетитель должен вернуться в каталог одним движением, а не кнопкой «назад»
 * в браузере. Особенно на телефоне, куда часто приходят по прямой ссылке из
 * мессенджера — истории переходов там просто нет.
 *
 * Последний элемент не ссылка: это текущая страница, и делать её кликабельной
 * значит обещать переход, которого не будет.
 *
 * Вертикальные отступы задаёт сам компонент, а не страница вокруг него. Иначе
 * каждая страница отмеряет их по-своему и одна и та же строка висит то под
 * шапкой, то в середине пустого экрана. Родителю остаётся горизонтальный
 * контейнер: по ширине крошки равняются на контент, а он у страниц разный.
 */
export interface Crumb {
  readonly label: string;
  readonly href?: string;
}

export function Breadcrumbs({
  items,
  copyLink = false,
  currentPath,
}: {
  readonly items: readonly Crumb[];
  /** Кнопка «скопировать ссылку» справа от пути. */
  readonly copyLink?: boolean;
  /** Канонический путь страницы: добавляет `BreadcrumbList` JSON-LD. */
  readonly currentPath?: string | undefined;
}) {
  if (items.length === 0) return null;

  return (
    <nav
      aria-label="Хлебные крошки"
      className="flex items-center justify-between gap-3 py-4 text-sm text-muted"
    >
      <ol className="flex min-w-0 flex-nowrap items-center gap-x-2 overflow-hidden sm:flex-wrap sm:gap-y-1 sm:overflow-visible">
        {items.map((item, index) => {
          const last = index === items.length - 1;
          const middle = index > 0 && !last;
          return (
            <li
              key={`${item.label}-${index}`}
              className={
                last
                  ? 'flex min-w-0 items-center gap-2'
                  : 'flex min-w-0 shrink-0 items-center gap-2'
              }
            >
              {item.href && !last ? (
                <Link
                  href={item.href}
                  className={
                    middle
                      ? 'max-w-[10rem] truncate hover:text-ink hover:underline underline-offset-2 sm:max-w-none sm:whitespace-nowrap'
                      : 'whitespace-nowrap hover:text-ink hover:underline underline-offset-2'
                  }
                >
                  {item.label}
                </Link>
              ) : (
                <span
                  className={
                    last
                      ? 'truncate text-ink sm:whitespace-normal sm:overflow-visible'
                      : 'whitespace-nowrap'
                  }
                  aria-current={last ? 'page' : undefined}
                >
                  {item.label}
                </span>
              )}
              {!last && (
                <span aria-hidden="true" className="shrink-0">
                  /
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {copyLink && <CopyLinkButton />}
      {currentPath && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: jsonLd(
              breadcrumbJsonLd(
                items.map((item) => ({
                  name: item.label,
                  url: item.href ?? currentPath,
                })),
              ),
            ),
          }}
        />
      )}
    </nav>
  );
}
