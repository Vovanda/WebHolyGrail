import Link from 'next/link';
import { Github } from 'lucide-react';
import {
  type BlockNode,
  FOOTER_CREDITS_KEY,
  FOOTER_ENGINE_CREDIT_KEY,
  type FooterSettings,
  resolveNavSlot,
  siteNav,
  type SiteSettings,
} from 'contracts';

import { RowSlitGlow } from '@/blocks/primitives/RowSlitGlow';

const WHG_SITE_URL = 'https://whg.sawking.tech/';
const WHG_ENGINE_NAME = 'Web Holy Grail';

function isHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

export interface ResolvedFooterCredit {
  readonly label: string | null;
  readonly name: string;
  readonly href: string | null;
}

/**
 * Разбирает список авторов сайта для правой части строки копирайта.
 *
 * @remarks
 * Управляется системным флагом `footer.credits` (по умолчанию выключен).
 * Пустые записи пропускаются; небезопасные схемы (`javascript:` и т.п.) отбрасываются.
 */
export function resolveFooterCredits(
  footer?: FooterSettings,
  toggles?: Readonly<Record<string, boolean>>,
): readonly ResolvedFooterCredit[] {
  if (toggles?.[FOOTER_CREDITS_KEY] !== true) return [];
  const items = footer?.credits ?? [];
  const resolved: ResolvedFooterCredit[] = [];
  for (const item of items) {
    const rawUrl = item.url?.trim() ?? '';
    const href = rawUrl && isHttpUrl(rawUrl) ? rawUrl : null;
    const name = item.name?.trim() || href;
    if (!name) continue;
    const label = item.label?.trim() || null;
    resolved.push({ label, name, href });
  }
  return resolved;
}

/**
 * Показывать ли отдельную нижнюю полоску «Работает на Web Holy Grail».
 *
 * @remarks
 * Управляется системным флагом `footer.engineCredit` (по умолчанию включён).
 * Legacy `engineCredit === false` из layout также скрывает полоску.
 */
export function shouldShowEngineCredit(
  toggles?: Readonly<Record<string, boolean>>,
  engineCredit?: boolean,
): boolean {
  if (engineCredit === false) return false;
  return toggles?.[FOOTER_ENGINE_CREDIT_KEY] ?? true;
}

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
  // используем вычисленный слот footer (или legacy footerNav/mainNav, R10).
  const legacyFallback = settings.footerNav?.length ? settings.footerNav : siteNav(settings);
  const footerSlot = resolveNavSlot(settings.navigation, 'footer', legacyFallback);
  if (!footerSlot.visible) return null;
  const settingsNav = footerSlot.items;
  const navGroups = settingsNav.filter((item) => item.children && item.children.length > 0);
  const flatLinks = settingsNav.filter((item) => !item.children || item.children.length === 0);
  const year = new Date().getFullYear();
  const version = process.env.NEXT_PUBLIC_WHG_VERSION;
  /*
    Отпечаток сборки - тот самый, что вшит в образ и отдаётся проверкой
    здоровья: он показывает коммит, который реально собрался, а не тот,
    что собирались собрать. Подвал рисуется на сервере, поэтому читается
    в рантайме, без подстановки на сборке.
  */
  const commit = process.env.BUILD_SHA?.slice(0, 7);
  const credits = resolveFooterCredits(settings.footer, settings.toggles);
  const showEngine = shouldShowEngineCredit(settings.toggles, data.engineCredit);

  const hasDocs = docs.length > 0;
  const hasProject = project.length > 0;
  const hasSettingsNav = !hasDocs && !hasProject && settingsNav.length > 0;
  const hasGroupedNav = hasSettingsNav && navGroups.length > 0;
  const columns =
    1 +
    (hasDocs ? 1 : 0) +
    (hasProject ? 1 : 0) +
    (hasGroupedNav ? navGroups.length + (flatLinks.length > 0 ? 1 : 0) : hasSettingsNav ? 1 : 0);
  const gridColsClass =
    columns >= 4
      ? 'md:grid-cols-4'
      : columns === 3
        ? 'md:grid-cols-3'
        : columns === 2
          ? 'md:grid-cols-2'
          : 'md:grid-cols-1';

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
          className="footer-side order-1 flex-1 min-w-0 overflow-hidden border-t border-border"
        />
        <div
          aria-hidden="true"
          data-wing="right"
          className="footer-side order-3 flex-1 min-w-0 overflow-hidden border-t border-border"
        />
        <div
          className={[
            // mobile = 2 cols (wordmark занимает full-width через col-span-2 ниже);
            // sm+ = 2 cols (wordmark тоже full-width на узких sm-tablets);
            // md+ = равные 1/2/3 cols
            'footer-center order-2 mx-auto w-full max-w-wide shrink-0 border-t border-border px-4 md:px-6 py-10 md:py-14 grid gap-6 md:gap-12 grid-cols-2',
            gridColsClass,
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
            слот footer (группы с children идут отдельными колонками, плоские — в «Навигация»). */}
          {hasGroupedNav &&
            navGroups.map((group) => (
              <nav key={group.id}>
                <div className="font-display font-semibold text-ink text-sm mb-3">
                  {group.href ? <FooterLink href={group.href} label={group.label} /> : group.label}
                </div>
                <ul className="space-y-2">
                  {group.children?.map((child) =>
                    child.href ? (
                      <li key={child.id}>
                        <FooterLink href={child.href} label={child.label} />
                      </li>
                    ) : null,
                  )}
                </ul>
              </nav>
            ))}
          {hasSettingsNav && (!hasGroupedNav || flatLinks.length > 0) && (
            <nav>
              <div className="font-display font-semibold text-ink text-sm mb-3">Навигация</div>
              <ul className="space-y-2">
                {(hasGroupedNav ? flatLinks : settingsNav).map((item) =>
                  item.href ? (
                    <li key={item.id}>
                      <FooterLink href={item.href} label={item.label} />
                    </li>
                  ) : null,
                )}
              </ul>
            </nav>
          )}
        </div>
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
          {credits.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {credits.map((credit, idx) => (
                <span key={`${credit.name}-${idx}`} className="inline-flex items-center gap-x-1">
                  {idx > 0 && (
                    <span aria-hidden="true" className="mr-1">
                      ·
                    </span>
                  )}
                  {credit.label && <span>{credit.label}</span>}
                  {credit.href ? (
                    <a
                      href={credit.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-ink transition-colors underline-offset-2 hover:underline"
                    >
                      {credit.name}
                    </a>
                  ) : (
                    <span>{credit.name}</span>
                  )}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Отдельная нижняя полоска движка (по центру), как у Тильды */}
      {showEngine && (
        <div className="footer-engine relative z-[19] border-t border-border bg-surface">
          <div className="mx-auto max-w-wide px-4 md:px-6 py-2.5 flex items-center justify-center text-xs text-muted">
            <div>
              Работает на{' '}
              <a
                href={WHG_SITE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-ink transition-colors underline-offset-2 hover:underline"
              >
                {WHG_ENGINE_NAME}
              </a>
              {/* Версия платформы и отпечаток сборки: по ним видно, что именно
                  выложено, без чтения журнала выкладки. */}
              {version && <span> · {version}</span>}
              {commit && <span className="opacity-70"> · {commit}</span>}
            </div>
          </div>
        </div>
      )}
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
