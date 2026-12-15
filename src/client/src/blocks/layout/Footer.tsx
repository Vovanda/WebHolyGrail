import Link from 'next/link';
import { Github } from 'lucide-react';
import { type BlockNode, siteNav, type SiteSettings } from 'contracts';

import { RowSlitGlow } from '@/blocks/primitives/RowSlitGlow';

/**
 * Footer — минималистичный нижний слой template'а.
 *
 * @remarks
 * 3-колоночный grid (wordmark+desc / Документация / Проект) + bottom-bar
 * с copy и license. Цвета через токены (адаптируется к light/dark).
 *
 * Опциональные поля из `node.data`:
 *   - `githubUrl?: string` — ссылка на GitHub репо для иконки в bottom-bar
 *   - `tagline?: string` — короткая строка под wordmark (1 предложение)
 *   - `docsLinks?: { label, href }[]` — кастомные ссылки в колонку "Документация"
 *   - `projectLinks?: { label, href }[]` — кастомные ссылки в колонку "Проект"
 *
 *   - `legal?: string` — приписка рядом с копирайтом
 *
 * Если `docsLinks` / `projectLinks` не заданы — футер показывает пункты меню
 * (`footerNav`, иначе `mainNav`). Никаких ссылок на движок в дефолте: сайт на
 * WHG не должен выглядеть как витрина WHG. Единственное упоминание — подпись
 * «Built on Web Holy Grail» в нижней строке, как это делают Ghost и прочие
 * платформы; снимается через `engineCredit: false`.
 */

export interface FooterData {
  readonly githubUrl?: string;
  readonly tagline?: string;
  readonly docsLinks?: readonly { readonly label: string; readonly href: string }[];
  readonly projectLinks?: readonly { readonly label: string; readonly href: string }[];
  /** Приписка рядом с копирайтом: «MIT License», «ИП Иванов», «18+». */
  readonly legal?: string;
  /**
   * Подпись «Built on Web Holy Grail» в нижней строке. По умолчанию показывается —
   * это стандартная атрибуция движка. Убирается осознанно, явным `false`:
   * например когда заказчик не хочет упоминания платформы на своём сайте.
   */
  readonly engineCredit?: boolean;
}

export function Footer({
  node,
  settings,
}: {
  readonly node: BlockNode & { data?: FooterData };
  readonly settings: SiteSettings;
}) {
  const data = node.data ?? {};
  const siteName = settings.siteName ?? 'Сайт';
  const githubUrl = data.githubUrl;
  const tagline = data.tagline;
  const docs = data.docsLinks ?? [];
  const project = data.projectLinks ?? [];
  // settings-based fallback: если в node.data нет docsLinks/projectLinks,
  // используем SiteSettings.footerNav (или mainNav как fallback) — даёт
  // контент-менеджеру управление footer-nav через CMS без правки кода.
  const settingsNav = settings.footerNav?.length ? settings.footerNav : siteNav(settings);
  const year = new Date().getFullYear();
  const version = process.env.NEXT_PUBLIC_WHG_VERSION;
  /*
    Отпечаток сборки - тот самый, что вшит в образ и отдаётся проверкой
    здоровья: он показывает коммит, который реально собрался, а не тот,
    что собирались собрать. Подвал рисуется на сервере, поэтому читается
    в рантайме, без подстановки на сборке.
  */
  const commit = process.env.BUILD_SHA?.slice(0, 7);

  const hasDocs = docs.length > 0;
  const hasProject = project.length > 0;
  const hasSettingsNav = !hasDocs && !hasProject && settingsNav.length > 0;
  const columns = 1 + (hasDocs ? 1 : 0) + (hasProject ? 1 : 0) + (hasSettingsNav ? 1 : 0);

  return (
    <footer className="relative text-ink">
      <div className="relative flex w-full">
        <RowSlitGlow
          outerColor="var(--footer-bg)"
          innerColor="var(--footer-bg)"
          bottomColor="var(--footer-bg)"
        />
        <div
          aria-hidden="true"
          data-wing="left"
          className="footer-side flex-1 min-w-0 overflow-hidden border-t border-border"
        />
        <div
          className={[
            // mobile = 2 cols (wordmark занимает full-width через col-span-2 ниже);
            // sm+ = 2 cols (wordmark тоже full-width на узких sm-tablets);
            // md+ = равные 1/2/3 cols
            'footer-center mx-auto w-full max-w-wide shrink-0 border-t border-border px-4 md:px-6 py-10 md:py-14 grid gap-6 md:gap-12 grid-cols-2',
            columns === 3 ? 'md:grid-cols-3' : columns === 2 ? 'md:grid-cols-2' : 'md:grid-cols-1',
          ].join(' ')}
        >
          {/* Col 1 — wordmark + tagline. Full-width на mobile/sm (col-span-2),
            на md+ занимает свою равную колонку. */}
          <div className="col-span-2 md:col-span-1">
            <div className="font-display text-lg font-semibold text-ink">{siteName}</div>
            {tagline && (
              <p className="mt-3 text-sm text-muted leading-relaxed max-w-xs">{tagline}</p>
            )}
            {githubUrl && (
              <a
                href={githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${siteName} on GitHub`}
                className="icon-button icon-button--outlined mt-4"
              >
                <Github size={16} />
              </a>
            )}
          </div>

          {/* Col 2 — Документация (если есть) */}
          {hasDocs && (
            <nav>
              <div className="font-display font-semibold text-ink text-sm mb-3">Документация</div>
              <ul className="space-y-2">
                {docs.map((item) => (
                  <li key={item.href}>
                    <FooterLink href={item.href} label={item.label} />
                  </li>
                ))}
              </ul>
            </nav>
          )}

          {/* Col 3 — Проект (если есть) */}
          {hasProject && (
            <nav>
              <div className="font-display font-semibold text-ink text-sm mb-3">Проект</div>
              <ul className="space-y-2">
                {project.map((item) => (
                  <li key={item.href}>
                    <FooterLink href={item.href} label={item.label} />
                  </li>
                ))}
              </ul>
            </nav>
          )}

          {/* Fallback: если node.data не задал docsLinks/projectLinks — показываем
            SiteSettings.footerNav (или mainNav) единой колонкой "Навигация". */}
          {hasSettingsNav && (
            <nav>
              <div className="font-display font-semibold text-ink text-sm mb-3">Навигация</div>
              <ul className="space-y-2">
                {settingsNav.map((item) => (
                  <li key={item.href}>
                    <FooterLink href={item.href} label={item.label} />
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </div>
        <div
          aria-hidden="true"
          data-wing="right"
          className="footer-side flex-1 min-w-0 overflow-hidden border-t border-border"
        />
      </div>

      {/* Bottom bar — цельная полоса копирайта (z-19) над утопленной панелью */}
      <div className="footer-bottom relative z-[19] border-t border-border bg-page-bg">
        <div className="mx-auto max-w-wide px-4 md:px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
          {/* MIT — лицензия движка, а не сайта на нём. По умолчанию только
              копирайт; приписку вроде «ИП Иванов» редактор задаёт в data.legal. */}
          <div>
            © {year} {siteName}
            {data.legal ? ` · ${data.legal}` : ''}
          </div>
          {data.engineCredit !== false && (
            <div>
              Built on{' '}
              {/* Ведём на сайт движка, а не в репозиторий: посетителю чужого
                  сайта нужен рассказ о платформе, а не исходники. */}
              <a
                href="https://whg.sawking.tech/"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-ink transition-colors underline-offset-2 hover:underline"
              >
                Web Holy Grail
              </a>
              {/* Версия платформы и отпечаток сборки: по ним видно, что именно
                  выложено, без чтения журнала выкладки. */}
              {version && <span> · {version}</span>}
              {commit && <span className="opacity-70"> · {commit}</span>}
            </div>
          )}
        </div>
      </div>
    </footer>
  );
}

function FooterLink({ href, label }: { readonly href: string; readonly label: string }) {
  const external = href.startsWith('http');
  return (
    <Link
      href={href}
      target={external ? '_blank' : undefined}
      rel={external ? 'noopener noreferrer' : undefined}
      className="text-sm text-muted hover:text-ink transition-colors"
    >
      {label}
    </Link>
  );
}
