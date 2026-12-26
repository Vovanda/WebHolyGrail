'use client';

/**
 * Браузерный адаптер 1-слотной истории дока боковых панелей (`window.history`).
 *
 * @remarks
 * Повторяет поведение `DetailDrawer` из `veo55` для всех push-панелей:
 * - при открытии первой панели кладётся ровно одна запись (`pushState`);
 * - при смене таба или карточки на лету запись обновляется (`replaceState`), история не пухнет;
 * - при закрытии последней панели запись снимается через `history.back()` с сохранением
 *   `scrollX`/`scrollY`, если текущая запись принадлежит доку (иначе `back()` не вызывается);
 * - служебные поля `history.state` (Next.js App Router) сохраняются при мерже.
 */

const PANEL_STATE_KEY = '__whgPanel';

export interface HistoryLike {
  readonly state: unknown;
  readonly length?: number;
  scrollRestoration?: ScrollRestoration;
  pushState(data: unknown, unused: string, url?: string | URL | null): void;
  replaceState(data: unknown, unused: string, url?: string | URL | null): void;
  back(): void;
}

export interface WindowHistoryEnv {
  readonly history: HistoryLike;
  readonly location: {
    readonly pathname: string;
    readonly search: string;
    readonly hash: string;
  };
  readonly scrollX: number;
  readonly scrollY: number;
  scrollTo(options: { left: number; top: number; behavior: 'instant' }): void;
  addEventListener(type: string, listener: EventListener, options?: AddEventListenerOptions): void;
  removeEventListener(type: string, listener: EventListener): void;
  requestAnimationFrame(cb: () => void): number;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Принадлежит ли текущая запись `history.state` нашему доку панелей или `DetailDrawer`. */
export function isOwnedPanelHistoryState(state: unknown): boolean {
  if (!isPlainRecord(state)) return false;
  return typeof state[PANEL_STATE_KEY] === 'number' || typeof state['d'] === 'string';
}

/** Возвращает `#d=...`, если текущий hash принадлежит карточке `DetailDrawer`. */
export function readDetailHash(hash: string): string | null {
  return hash.startsWith('#d=') ? hash : null;
}

function buildUrl(location: WindowHistoryEnv['location'], hash: string | null): string {
  if (hash) return hash;
  const keepHash = location.hash && !location.hash.startsWith('#d=') ? location.hash : '';
  return `${location.pathname}${location.search}${keepHash}`;
}

function mergePanelState(
  current: unknown,
  token: number | null,
  hash: string | null,
): Record<string, unknown> {
  const base: Record<string, unknown> = isPlainRecord(current) ? { ...current } : {};
  if (token === null) {
    delete base[PANEL_STATE_KEY];
  } else {
    base[PANEL_STATE_KEY] = token;
  }
  if (hash && hash.startsWith('#d=')) {
    try {
      base['d'] = decodeURIComponent(hash.slice(3));
    } catch {
      base['d'] = hash.slice(3);
    }
  } else {
    delete base['d'];
  }
  return base;
}

export interface PanelHistoryController {
  push(hash: string | null): void;
  replace(hash: string | null, clearOwner?: boolean): void;
  back(): void;
  consumePendingSelfBack(): boolean;
}

/**
 * Создаёт контроллер истории для указанного окружения (по умолчанию `window`).
 */
export function createPanelHistoryController(env: WindowHistoryEnv): PanelHistoryController {
  let tokenCounter = 1;
  let pendingSelfBacks = 0;

  return {
    push(hash) {
      try {
        const token = ++tokenCounter;
        const nextState = mergePanelState(env.history.state, token, hash);
        env.history.pushState(nextState, '', buildUrl(env.location, hash));
      } catch {
        /* SSR / restricted history */
      }
    },

    replace(hash, clearOwner = false) {
      try {
        const current = env.history.state;
        const existingToken =
          isPlainRecord(current) && typeof current[PANEL_STATE_KEY] === 'number'
            ? (current[PANEL_STATE_KEY] as number)
            : null;
        const token = clearOwner ? null : existingToken;
        const nextState = mergePanelState(current, token, hash);
        env.history.replaceState(nextState, '', buildUrl(env.location, hash));
      } catch {
        /* SSR / restricted history */
      }
    },

    back() {
      try {
        if (
          !isOwnedPanelHistoryState(env.history.state) ||
          (typeof env.history.length === 'number' && env.history.length <= 1)
        ) {
          // Текущая запись уже не принадлежит доку или вкладка продублирована с length <= 1 -
          // безопасно очищаем state и `#d=` через replaceState без вызова back().
          const nextState = mergePanelState(env.history.state, null, null);
          const nextHash = readDetailHash(env.location.hash) ? null : env.location.hash || null;
          env.history.replaceState(nextState, '', buildUrl(env.location, nextHash));
          return;
        }
        const prevX = env.scrollX;
        const prevY = env.scrollY;
        const prevRestoration =
          'scrollRestoration' in env.history ? env.history.scrollRestoration : undefined;
        if (prevRestoration !== undefined) {
          env.history.scrollRestoration = 'manual';
        }
        const restore = () => {
          env.scrollTo({ left: prevX, top: prevY, behavior: 'instant' });
          env.requestAnimationFrame(() => {
            env.scrollTo({ left: prevX, top: prevY, behavior: 'instant' });
            if (prevRestoration !== undefined) {
              env.history.scrollRestoration = prevRestoration;
            }
          });
        };
        pendingSelfBacks += 1;
        env.addEventListener('popstate', restore, { once: true });
        env.history.back();
      } catch {
        /* SSR / restricted history */
      }
    },

    consumePendingSelfBack() {
      if (pendingSelfBacks <= 0) return false;
      pendingSelfBacks -= 1;
      return true;
    },
  };
}

let singleton: PanelHistoryController | null = null;

export function getBrowserHistoryController(): PanelHistoryController | null {
  if (typeof window === 'undefined') return null;
  if (!singleton) {
    singleton = createPanelHistoryController(window as unknown as WindowHistoryEnv);
  }
  return singleton;
}
