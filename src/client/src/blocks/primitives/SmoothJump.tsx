'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

import { triggerAnchorJumpHighlight } from '@/lib/anchor-highlight';
import { trackClientEvent } from '@/lib/observability/client-telemetry';
import { normalizeMenuPath } from '@/lib/menu-limits';
import { createSmoothJumper, type SmoothJumpBox } from '@/lib/smooth-jump';

/** Кастомное событие на `window` при старте якорного прыжка (синхронизирует `SideTreePanel`). */
export const SMOOTH_JUMP_EVENT = 'whg:smooth-jump';

function measureSiteCenterBox(): SmoothJumpBox {
  const columnEl = document.querySelector<HTMLElement>('[data-slot="center"]') ?? document.body;
  const column = columnEl.getBoundingClientRect();
  // Учитываем только реально липкую шапку: уехавшая наверх обычная шапка не должна
  // оставлять неразмытую полосу в верхней части экрана.
  const stickyTopEl = document.querySelector<HTMLElement>('[data-slot="top"][data-sticky]');
  const barBottom = stickyTopEl ? Math.max(0, stickyTopEl.getBoundingClientRect().bottom) : 0;
  return {
    top: barBottom,
    left: column.left,
    width: column.width,
    height: Math.max(1, window.innerHeight - barBottom),
  };
}

/**
 * [JUMP-I3] Извлекает сырой фрагмент (без `#`), если ссылка ведёт на якорь на текущей странице:
 * как `#section`, так и `/#section` или `/docs#section` при совпадении текущего пути и query.
 */
export function resolveSamePageHashFragment(
  rawHref: string,
  linkHref: string,
  currentLocation: Pick<Location, 'origin' | 'pathname' | 'search'>,
): string | null {
  if (!rawHref || !rawHref.includes('#')) return null;
  if (rawHref.startsWith('#')) {
    const frag = rawHref.slice(1);
    return frag.length > 0 ? frag : null;
  }
  try {
    const url = new URL(linkHref, currentLocation.origin);
    if (url.origin !== currentLocation.origin) return null;
    if (url.search !== currentLocation.search) return null;
    if (normalizeMenuPath(url.pathname) !== normalizeMenuPath(currentLocation.pathname)) {
      return null;
    }
    const frag = url.hash.slice(1);
    return frag.length > 0 ? frag : null;
  } catch {
    return null;
  }
}

/**
 * Единый адаптер якорных переходов (`#section` и same-page `/#section`) для `SiteLayout`.
 *
 * @remarks
 * Слушает `click` на capture-фазе ВСЕГДА (независимо от флага `ui.smoothJump`), чтобы
 * перехватывать любые same-page якорные ссылки по всему сайту (шапка, `NavDrawer`, подвал,
 * `Hero`, `RichText`, карточки) до роутера Next.js — иначе `<Link href="/#section">`
 * запускает лишний RSC-запрос `fetchServerResponse` на текущую страницу.
 *
 * - Когда `enabled === true` (`ui.smoothJump` включён, по умолчанию): плавный прыжок
 *   через независимое ядро `@/lib/smooth-jump` + перенос фокуса + подсветка заголовка.
 * - Когда `enabled === false`: штатный мгновенный скролл браузера (`scrollIntoView`)
 *   + перенос фокуса + подсветка заголовка, по-прежнему без лишних RSC-запросов.
 * - При переходе с другой страницы на `/path#section`: подсвечивает целевой заголовок
 *   после монтирования страницы.
 */
export function SmoothJump({ enabled }: { readonly enabled: boolean }) {
  const pathname = usePathname();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hash = window.location.hash;
    if (!hash || hash.length < 2 || hash === '#top') return;
    const raf = window.requestAnimationFrame(() => {
      triggerAnchorJumpHighlight(hash);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [pathname]);

  useEffect(() => {
    if (enabled) {
      document.documentElement.setAttribute('data-smooth-jump', 'true');
    } else {
      document.documentElement.removeAttribute('data-smooth-jump');
    }
    const jumper = enabled ? createSmoothJumper(window, { getBox: measureSiteCenterBox }) : null;

    const onClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href*="#"]');
      if (!link) return;
      if (link.hasAttribute('download')) return;
      if (link.target && link.target !== '_self') return;

      const rawHref = link.getAttribute('href') ?? '';
      const rawFragment = resolveSamePageHashFragment(rawHref, link.href, window.location);
      if (!rawFragment) return;

      // Любая same-page якорная ссылка обрабатывается локально — не пускаем её в Next.js <Link>
      // и `fetchServerResponse`, даже если целевой элемент отсутствует в DOM.
      event.preventDefault();

      let decoded = rawFragment;
      try {
        decoded = decodeURIComponent(rawFragment);
      } catch {
        // оставляем исходный фрагмент
      }
      const isTop = decoded === 'top';
      const target = isTop
        ? null
        : (document.getElementById(decoded) ?? document.getElementById(rawFragment));

      const hash = `#${rawFragment}`;
      const nextUrl = `${window.location.pathname}${window.location.search}${hash}`;
      if (hash === window.location.hash) {
        window.history.replaceState(null, '', nextUrl);
      } else {
        window.history.pushState(null, '', nextUrl);
      }

      if (!isTop && !target) {
        trackClientEvent(
          'warn',
          'navigation',
          'smooth_jump_missing_anchor',
          'Anchor target not found',
          {
            component: 'SmoothJump',
            meta: { anchor: decoded.slice(0, 64) },
          },
        );
        return;
      }

      window.dispatchEvent(new CustomEvent(SMOOTH_JUMP_EVENT, { detail: { hash } }));

      if (target) {
        if (!target.matches('a, button, input, select, textarea, [tabindex]')) {
          target.setAttribute('tabindex', '-1');
          target.setAttribute('data-jump-target', 'true');
        }
        target.focus({ preventScroll: true });
      }

      if (!jumper) {
        if (isTop || !target) {
          window.scrollTo({ top: 0 });
        } else {
          target.scrollIntoView({ behavior: 'auto', block: 'start' });
          triggerAnchorJumpHighlight(hash);
        }
        return;
      }

      const jumpPromise =
        isTop || !target
          ? jumper.jumpTo(0)
          : jumper.jumpToElement(target, { fallbackOffset: measureSiteCenterBox().top + 24 });

      void jumpPromise.then((completed) => {
        if (completed && !isTop) {
          triggerAnchorJumpHighlight(hash);
        }
      });
    };

    document.addEventListener('click', onClick, true);
    return () => {
      document.removeEventListener('click', onClick, true);
      jumper?.dispose();
      document.documentElement.removeAttribute('data-smooth-jump');
    };
  }, [enabled]);

  return null;
}
