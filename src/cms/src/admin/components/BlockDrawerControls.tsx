'use client';

import { useEffect, type ReactNode } from 'react';

import {
  BLOCK_DRAWER_VIEW_KEY,
  BLOCK_USAGE_KEY,
  computeBlockOrders,
  parseBlockDrawerView,
  parseBlockUsage,
  recordBlockUsage,
  type BlockDrawerView,
  type BlockUsageMap,
} from './block-drawer-mode';

function readView(): BlockDrawerView {
  try {
    return parseBlockDrawerView(window.localStorage.getItem(BLOCK_DRAWER_VIEW_KEY));
  } catch {
    return 'list';
  }
}

function writeView(view: BlockDrawerView): void {
  try {
    window.localStorage.setItem(BLOCK_DRAWER_VIEW_KEY, view);
  } catch {
    // Приватный режим браузера не должен ломать окно добавления блока.
  }
}

function readUsage(): BlockUsageMap {
  try {
    return parseBlockUsage(window.localStorage.getItem(BLOCK_USAGE_KEY));
  } catch {
    return {};
  }
}

function writeUsage(next: BlockUsageMap): void {
  try {
    window.localStorage.setItem(BLOCK_USAGE_KEY, JSON.stringify(next));
  } catch {
    // Игнорируем переполнение localStorage.
  }
}

function applyUsageOrder(wrapper: HTMLElement, usage: BlockUsageMap): void {
  const lists = wrapper.querySelectorAll<HTMLUListElement>('.blocks-drawer__blocks');
  for (const list of lists) {
    const items = Array.from(
      list.querySelectorAll<HTMLLIElement>(':scope > .blocks-drawer__block'),
    );
    if (items.length <= 1) continue;
    const labels = items.map(
      (li) => li.querySelector('.thumbnail-card__label')?.textContent?.trim() ?? '',
    );
    const orders = computeBlockOrders(labels, usage);
    items.forEach((li, idx) => {
      const target = String(orders[idx] ?? idx);
      if (li.style.order !== target) li.style.order = target;
    });
  }
}

/**
 * Провайдер улучшений окна «Добавить блок» (`.blocks-drawer`):
 * - компактный список по умолчанию + переключатель «Список / Плитка» рядом с поиском;
 * - поднятие часто выбираемых блоков вверх внутри каждой категории через CSS `order`.
 *
 * @remarks
 * Возвращает строго `{children}` без лишних React-узлов (чтобы не сдвигать `useId()`).
 */
export function BlockDrawerControls({ children }: { readonly children?: ReactNode }) {
  useEffect(() => {
    let raf = 0;

    const enhance = () => {
      raf = 0;
      const wrappers = document.querySelectorAll<HTMLElement>('.blocks-drawer__blocks-wrapper');
      if (wrappers.length === 0) return;

      const view = readView();
      const usage = readUsage();

      for (const wrapper of wrappers) {
        const drawerRoot = wrapper.parentElement;
        if (!drawerRoot) continue;
        if (drawerRoot.dataset['whgDrawerView'] !== view) {
          drawerRoot.dataset['whgDrawerView'] = view;
        }

        applyUsageOrder(wrapper, usage);

        const searchBar = drawerRoot.querySelector<HTMLElement>('.block-search');
        if (searchBar && !drawerRoot.querySelector('.whg-drawer-view-bar')) {
          const bar = document.createElement('div');
          bar.className = 'whg-drawer-view-bar';

          const label = document.createElement('span');
          label.className = 'whg-drawer-view-bar__label';
          label.textContent = 'Вид списка:';

          const toggle = document.createElement('div');
          toggle.className = 'whg-drawer-view-toggle';
          toggle.setAttribute('role', 'group');
          toggle.setAttribute('aria-label', 'Вид списка блоков');

          const makeBtn = (mode: BlockDrawerView, text: string) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'whg-drawer-view-toggle__btn';
            btn.dataset['mode'] = mode;
            btn.textContent = text;
            btn.setAttribute('aria-pressed', String(view === mode));
            btn.addEventListener('click', () => {
              writeView(mode);
              drawerRoot.dataset['whgDrawerView'] = mode;
              toggle.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
                b.setAttribute('aria-pressed', String(b.dataset['mode'] === mode));
              });
            });
            return btn;
          };

          toggle.appendChild(makeBtn('list', 'Список'));
          toggle.appendChild(makeBtn('grid', 'Плитка'));
          bar.appendChild(label);
          bar.appendChild(toggle);
          searchBar.insertAdjacentElement('afterend', bar);
        }
      }
    };

    const schedule = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(enhance);
    };

    const onClickCapture = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const card = target?.closest<HTMLElement>('.blocks-drawer__block .thumbnail-card');
      if (!card) return;
      const label = card.querySelector('.thumbnail-card__label')?.textContent?.trim();
      if (!label) return;
      writeUsage(recordBlockUsage(readUsage(), label));
    };

    const observer = new MutationObserver((records) => {
      const relevant = records.some((r) => {
        if (
          r.target instanceof Element &&
          (r.target.closest('.blocks-drawer, .payload__modal-container') !== null ||
            r.target.classList.contains('payload__modal-container'))
        ) {
          return true;
        }
        for (const node of r.addedNodes) {
          if (
            node instanceof Element &&
            (node.classList.contains('blocks-drawer') ||
              node.classList.contains('payload__modal-container') ||
              node.querySelector('.blocks-drawer__blocks-wrapper') !== null)
          ) {
            return true;
          }
        }
        return false;
      });
      if (relevant) schedule();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener('click', onClickCapture, true);
    enhance();

    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      observer.disconnect();
      document.removeEventListener('click', onClickCapture, true);
    };
  }, []);

  return <>{children}</>;
}
