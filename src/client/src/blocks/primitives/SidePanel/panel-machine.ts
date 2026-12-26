import { choosePanelLayout, type LayoutMode, type PanelSide } from './panel-layout';

/**
 * Чистый конечный автомат двустороннего дока боковых панелей (`left` / `right`).
 *
 * @remarks
 * Не зависит от DOM и React (R11): получает текущее состояние, событие и геометрию окна,
 * возвращает новое состояние и список декларативных эффектов.
 *
 * Две независимые оси:
 * - геометрия (`squeeze` vs `overlay`) определяет, живут ли обе стороны рядом и
 *   закрывается ли панель кликом мимо / переходом по ссылке;
 * - способ ввода (сенсорный свайп, мышь, клавиатура) порождает те же события `OPEN`/`CLOSE`.
 *
 * Коды сценариев и инвариантов (сквозная трассировка: Автомат -> TS/CSS -> тесты):
 * - `DOCK-S1`: режим `squeeze` (ПК >= 1024px и центр >= 640px, центр сжимается рядом).
 * - `DOCK-S2`: режим `overlay` (< 1024px или центру < 640px, страница уезжает целиком, 1 панель).
 * - `DOCK-T1`: `OPEN` — открытие панели, публикация на `body`, 1-слотный `history-push` для `user`.
 * - `DOCK-T2`: `SWAP` — подмена панели на той же стороне (`supersededId` + `swapFromWidth`).
 * - `DOCK-T3`: `YIELD` — уступка более ранней стороны, когда обе не помещаются с центром 640px.
 * - `DOCK-T4`: `CLOSE` — закрытие с гейтами (`modalOpen`, `squeeze + keepOpenOnDesktop`, `squeeze + link`).
 * - `DOCK-T5`: `VIEWPORT_SETTLED` — пересчёт режима после ресайза (`settling` или атомарный `reflowNow`).
 * - `DOCK-T6`: `POPSTATE` / `ROUTE_CHANGE` — «Назад» закрывает док; смена маршрута держит `S1` и закрывает `S2`.
 * - `DOCK-I1`: монолит без щелей (`0px` gap между панелью и центром на каждом кадре).
 * - `DOCK-I2`: 100% непрозрачная видимая часть, физическая обрезка под центром (`z-13`/`z-15`/`z-18`).
 * - `DOCK-I3`: единственный источник правды — `panel-dock.ts` синхронно проецирует состояние в `body`.
 */

export const DOCK_CODES = {
  SQUEEZE: 'DOCK-S1',
  OVERLAY: 'DOCK-S2',
  OPEN: 'DOCK-T1',
  SWAP: 'DOCK-T2',
  YIELD: 'DOCK-T3',
  CLOSE: 'DOCK-T4',
  VIEWPORT_SETTLED: 'DOCK-T5',
  HISTORY_ROUTE: 'DOCK-T6',
  MONOLITH: 'DOCK-I1',
  OPAQUE_CLIP: 'DOCK-I2',
  SINGLE_SOURCE: 'DOCK-I3',
} as const;

export type SideDockStatus = 'closed' | 'open';
export type PanelOpenOrigin = 'user' | 'initial' | 'hash';
export type CloseReason = 'button' | 'escape' | 'outside' | 'swipe' | 'link' | 'unmount';

export interface SideDockState {
  readonly status: SideDockStatus;
  readonly activeId: string | null;
  readonly activeWidth: string | null;
  /** Предыдущая ширина при подмене панели на той же стороне (`swap`). */
  readonly swapFromWidth: string | null;
  /** Идентификатор вытесненной панели на той же стороне (уходит мгновенно без наложения). */
  readonly supersededId: string | null;
  /** Последняя открывавшаяся панель на этой стороне. */
  readonly lastActiveId: string | null;
  readonly origin: PanelOpenOrigin | null;
  /** Активный shareable hash этой стороны (например `#d=dog:mars`), если есть. */
  readonly hash: string | null;
  /** Участвует ли открытая панель в `window.history` (false -> `popstate` её не закрывает). */
  readonly manageHistory?: boolean | undefined;
}

export interface DockMachineState {
  readonly left: SideDockState;
  readonly right: SideDockState;
  readonly layout: LayoutMode;
  readonly lastSide: PanelSide | null;
  readonly historyDepth: 0 | 1;
  readonly historyOwned: boolean;
  readonly activeHash: string | null;
}

export interface DockEnv {
  /** Окно проходит медиазапрос ПК `(min-width: 1024px)`. */
  readonly desktop: boolean;
  /** Ширина листа в пикселях. */
  readonly viewport: number;
  /** Фактические (или ожидаемые) ширины панелей по сторонам в px (0 - закрыта). */
  readonly widths: { readonly left: number; readonly right: number };
  /** Открыт ли поверх модальный слой (лайтбокс / `[role="dialog"][aria-modal="true"]`). */
  readonly modalOpen: boolean;
}

export type DockEvent =
  | {
      readonly type: 'OPEN';
      readonly id: string;
      readonly side: PanelSide;
      readonly width: string;
      readonly origin: PanelOpenOrigin;
      readonly hash?: string | null | undefined;
      readonly manageHistory?: boolean | undefined;
      /** Внешний хелпер (например `openDetail`) уже положил запись в `window.history` - автомат перенимает владение без второго `push`. */
      readonly externalHistoryOwned?: boolean | undefined;
    }
  | {
      readonly type: 'CLOSE';
      readonly side: PanelSide;
      readonly id?: string | undefined;
      readonly reason: CloseReason;
      readonly keepOpenOnDesktop?: boolean | undefined;
    }
  | {
      readonly type: 'POPSTATE';
      readonly hash: string | null;
    }
  | {
      readonly type: 'VIEWPORT_SETTLED';
    }
  | {
      readonly type: 'ROUTE_CHANGE';
      readonly pathname: string;
    };

export type DockEffect =
  | { readonly type: 'notify-close'; readonly ids: readonly string[] }
  | { readonly type: 'history-push'; readonly hash: string | null }
  | {
      readonly type: 'history-replace';
      readonly hash: string | null;
      readonly clearOwner?: boolean;
    }
  | { readonly type: 'history-back' };

export interface DockTransitionResult {
  readonly state: DockMachineState;
  readonly effects: readonly DockEffect[];
}

export function createClosedSideState(lastActiveId: string | null = null): SideDockState {
  return {
    status: 'closed',
    activeId: null,
    activeWidth: null,
    swapFromWidth: null,
    supersededId: null,
    lastActiveId,
    origin: null,
    hash: null,
  };
}

export function createInitialDockState(layout: LayoutMode = 'squeeze'): DockMachineState {
  return {
    left: createClosedSideState(),
    right: createClosedSideState(),
    layout,
    lastSide: null,
    historyDepth: 0,
    historyOwned: false,
    activeHash: null,
  };
}

function opposite(side: PanelSide): PanelSide {
  return side === 'left' ? 'right' : 'left';
}

function computeActiveHash(
  left: SideDockState,
  right: SideDockState,
  lastSide: PanelSide | null,
): string | null {
  if (lastSide === 'left') return left.hash ?? right.hash ?? null;
  if (lastSide === 'right') return right.hash ?? left.hash ?? null;
  return left.hash ?? right.hash ?? null;
}

function computeLayoutAndYield(
  left: SideDockState,
  right: SideDockState,
  lastSide: PanelSide | null,
  env: DockEnv,
): { readonly layout: LayoutMode; readonly yielding: PanelSide | null } {
  const leftPx = left.status === 'open' ? Math.max(1, env.widths.left) : 0;
  const rightPx = right.status === 'open' ? Math.max(1, env.widths.right) : 0;
  const decision = choosePanelLayout({
    desktop: env.desktop,
    viewport: env.viewport,
    left: leftPx,
    right: rightPx,
    last: lastSide ?? undefined,
  });
  if (!decision) {
    return { layout: env.desktop ? 'squeeze' : 'overlay', yielding: null };
  }
  return { layout: decision.mode, yielding: decision.yielding };
}

/**
 * Выполняет один детерминированный переход конечного автомата дока.
 */
export function transitionDock(
  state: DockMachineState,
  event: DockEvent,
  env: DockEnv,
): DockTransitionResult {
  switch (event.type) {
    case 'OPEN':
      return handleOpen(state, event, env);
    case 'CLOSE':
      return handleClose(state, event, env);
    case 'POPSTATE':
      return handlePopstate(state, event, env);
    case 'VIEWPORT_SETTLED':
      return handleViewportSettled(state, env);
    case 'ROUTE_CHANGE':
      return handleRouteChange(state, env);
  }
}

/** [DOCK-T1 / DOCK-T2 / DOCK-T3] Открытие, подмена на стороне или уступка противоположной стороны. */
function handleOpen(
  state: DockMachineState,
  event: Extract<DockEvent, { type: 'OPEN' }>,
  env: DockEnv,
): DockTransitionResult {
  const { id, side, width, origin } = event;
  const nextHash = event.hash ?? null;
  const manageHistory = event.manageHistory !== false;
  const currentSide = state[side];
  const otherSideName = opposite(side);
  let otherSide = state[otherSideName];
  const effects: DockEffect[] = [];

  // Та же панель уже открыта на этой стороне: обновляем ширину/hash без закрытия и без роста истории.
  if (currentSide.status === 'open' && currentSide.activeId === id) {
    const widthChanged = currentSide.activeWidth !== width;
    const hashChanged = currentSide.hash !== nextHash;
    if (!widthChanged && !hashChanged) return { state, effects };

    const updatedSide: SideDockState = {
      ...currentSide,
      activeWidth: width,
      hash: nextHash,
    };
    const nextLeft = side === 'left' ? updatedSide : otherSide;
    const nextRight = side === 'right' ? updatedSide : otherSide;
    const activeHash = computeActiveHash(nextLeft, nextRight, side);
    if (hashChanged && manageHistory && origin === 'user') {
      effects.push({ type: 'history-replace', hash: activeHash });
    }
    return {
      state: {
        ...state,
        left: nextLeft,
        right: nextRight,
        lastSide: side,
        activeHash,
      },
      effects,
    };
  }

  const notifyClose: string[] = [];
  const isSwap = currentSide.status === 'open' && currentSide.activeId !== null;
  if (isSwap && currentSide.activeId) {
    notifyClose.push(currentSide.activeId);
  }

  const openedSide: SideDockState = {
    status: 'open',
    activeId: id,
    activeWidth: width,
    swapFromWidth: isSwap ? currentSide.activeWidth : null,
    supersededId: isSwap ? currentSide.activeId : null,
    lastActiveId: id,
    origin,
    hash: nextHash,
    manageHistory,
  };

  let nextLeft = side === 'left' ? openedSide : otherSide;
  let nextRight = side === 'right' ? openedSide : otherSide;

  const { layout, yielding } = computeLayoutAndYield(nextLeft, nextRight, side, env);
  if (yielding && yielding === otherSideName && otherSide.status === 'open') {
    if (otherSide.activeId) notifyClose.push(otherSide.activeId);
    otherSide = createClosedSideState(otherSide.lastActiveId);
    nextLeft = side === 'left' ? openedSide : otherSide;
    nextRight = side === 'right' ? openedSide : otherSide;
  }

  if (notifyClose.length > 0) {
    effects.push({ type: 'notify-close', ids: notifyClose });
  }

  const activeHash = computeActiveHash(nextLeft, nextRight, side);
  let historyDepth = state.historyDepth;
  let historyOwned = state.historyOwned;

  if (manageHistory) {
    if (origin === 'user') {
      if (historyDepth === 0) {
        historyDepth = 1;
        historyOwned = true;
        effects.push({ type: 'history-push', hash: activeHash });
      } else if (activeHash !== state.activeHash || isSwap) {
        effects.push({ type: 'history-replace', hash: activeHash });
      }
    } else if (origin === 'hash') {
      if (historyDepth === 0 && event.externalHistoryOwned) {
        historyDepth = 1;
        historyOwned = true;
      } else if (historyDepth === 1 && activeHash !== state.activeHash) {
        effects.push({ type: 'history-replace', hash: activeHash });
      }
    }
  }

  return {
    state: {
      left: nextLeft,
      right: nextRight,
      layout,
      lastSide: side,
      historyDepth,
      historyOwned,
      activeHash,
    },
    effects,
  };
}

/** [DOCK-T4] Закрытие с гейтами модалов, `squeeze` и 1-слотной историей. */
function handleClose(
  state: DockMachineState,
  event: Extract<DockEvent, { type: 'CLOSE' }>,
  env: DockEnv,
): DockTransitionResult {
  const { side, id, reason, keepOpenOnDesktop = true } = event;
  const currentSide = state[side];
  if (currentSide.status !== 'open') return { state, effects: [] };
  if (id !== undefined && currentSide.activeId !== id) return { state, effects: [] };

  // Инвариантные гейты закрытия по геометрии и верхним модалам.
  if (reason === 'escape' && env.modalOpen) return { state, effects: [] };
  if (reason === 'outside' && state.layout === 'squeeze' && keepOpenOnDesktop) {
    return { state, effects: [] };
  }
  if (reason === 'link' && state.layout === 'squeeze') return { state, effects: [] };

  const closedId = currentSide.activeId;
  const closedSide = createClosedSideState(currentSide.lastActiveId);
  const otherSideName = opposite(side);
  const otherSide = state[otherSideName];
  const nextLeft = side === 'left' ? closedSide : otherSide;
  const nextRight = side === 'right' ? closedSide : otherSide;
  const otherStillOpen = otherSide.status === 'open';
  const nextLastSide: PanelSide | null = otherStillOpen ? otherSideName : null;

  const { layout } = computeLayoutAndYield(nextLeft, nextRight, nextLastSide, env);
  const activeHash = computeActiveHash(nextLeft, nextRight, nextLastSide);
  const effects: DockEffect[] = [];

  if (closedId && reason !== 'unmount') {
    effects.push({ type: 'notify-close', ids: [closedId] });
  }

  let historyDepth = state.historyDepth;
  let historyOwned = state.historyOwned;
  const closedManagesHistory = currentSide.manageHistory !== false;
  const remainingManagesHistory = otherStillOpen && otherSide.manageHistory !== false;

  if (!remainingManagesHistory) {
    if (reason === 'unmount' || reason === 'link') {
      // Переход по ссылке (<Link> / #anchor) или размонтирование при смене маршрута:
      // браузер/Next.js сам меняет историю на новый URL — back() отменил бы переход.
      historyDepth = 0;
      historyOwned = false;
    } else if (closedManagesHistory && historyOwned && historyDepth === 1) {
      historyDepth = 0;
      historyOwned = false;
      effects.push({ type: 'history-back' });
    } else if (state.activeHash !== activeHash) {
      effects.push({ type: 'history-replace', hash: activeHash, clearOwner: !otherStillOpen });
    }
  } else if (state.activeHash !== activeHash) {
    // Вторая сторона остаётся открытой и управляет историей, но закрылась hash-панель:
    // снимаем hash без history.back().
    effects.push({ type: 'history-replace', hash: activeHash });
  }

  return {
    state: {
      left: nextLeft,
      right: nextRight,
      layout,
      lastSide: nextLastSide,
      historyDepth,
      historyOwned,
      activeHash,
    },
    effects,
  };
}

/** [DOCK-T6] Закрытие дока по системной кнопке «Назад» / `popstate`. */
function handlePopstate(
  state: DockMachineState,
  event: Extract<DockEvent, { type: 'POPSTATE' }>,
  env: DockEnv,
): DockTransitionResult {
  const { hash } = event;
  const notifyClose: string[] = [];

  let nextLeft = state.left;
  let nextRight = state.right;

  if (hash === null) {
    if (state.left.status === 'open' && state.left.manageHistory !== false && state.left.activeId) {
      notifyClose.push(state.left.activeId);
      nextLeft = createClosedSideState(state.left.lastActiveId);
    }
    if (
      state.right.status === 'open' &&
      state.right.manageHistory !== false &&
      state.right.activeId
    ) {
      notifyClose.push(state.right.activeId);
      nextRight = createClosedSideState(state.right.lastActiveId);
    }
    const nextLastSide: PanelSide | null =
      nextLeft.status === 'open' && nextRight.status === 'open'
        ? state.lastSide
        : nextLeft.status === 'open'
          ? 'left'
          : nextRight.status === 'open'
            ? 'right'
            : null;
    const { layout } = computeLayoutAndYield(nextLeft, nextRight, nextLastSide, env);
    const effects: DockEffect[] =
      notifyClose.length > 0 ? [{ type: 'notify-close', ids: notifyClose }] : [];
    return {
      state: {
        left: nextLeft,
        right: nextRight,
        layout,
        lastSide: nextLastSide,
        historyDepth: 0,
        historyOwned: false,
        activeHash: null,
      },
      effects,
    };
  }

  // Вернулись на запись с конкретным hash: закрываем несовпадающие стороны (кроме независимых от истории).
  if (
    state.left.status === 'open' &&
    state.left.manageHistory !== false &&
    state.left.hash !== hash
  ) {
    if (state.left.activeId) notifyClose.push(state.left.activeId);
    nextLeft = createClosedSideState(state.left.lastActiveId);
  }
  if (
    state.right.status === 'open' &&
    state.right.manageHistory !== false &&
    state.right.hash !== hash
  ) {
    if (state.right.activeId) notifyClose.push(state.right.activeId);
    nextRight = createClosedSideState(state.right.lastActiveId);
  }
  const nextLastSide: PanelSide | null =
    nextLeft.status === 'open' ? 'left' : nextRight.status === 'open' ? 'right' : null;
  const { layout } = computeLayoutAndYield(nextLeft, nextRight, nextLastSide, env);
  const effects: DockEffect[] =
    notifyClose.length > 0 ? [{ type: 'notify-close', ids: notifyClose }] : [];

  return {
    state: {
      left: nextLeft,
      right: nextRight,
      layout,
      lastSide: nextLastSide,
      historyDepth: 0,
      historyOwned: false,
      activeHash: hash,
    },
    effects,
  };
}

/** [DOCK-T5 / DOCK-T3] Пересчёт режима и возможная уступка после завершения ресайза. */
function handleViewportSettled(state: DockMachineState, env: DockEnv): DockTransitionResult {
  let nextLeft = state.left;
  let nextRight = state.right;
  const { layout, yielding } = computeLayoutAndYield(nextLeft, nextRight, state.lastSide, env);
  const effects: DockEffect[] = [];

  if (yielding === 'left' && nextLeft.status === 'open') {
    if (nextLeft.activeId) effects.push({ type: 'notify-close', ids: [nextLeft.activeId] });
    nextLeft = createClosedSideState(nextLeft.lastActiveId);
  } else if (yielding === 'right' && nextRight.status === 'open') {
    if (nextRight.activeId) effects.push({ type: 'notify-close', ids: [nextRight.activeId] });
    nextRight = createClosedSideState(nextRight.lastActiveId);
  }

  const nextLastSide: PanelSide | null =
    nextLeft.status === 'open' && nextRight.status === 'open'
      ? state.lastSide
      : nextLeft.status === 'open'
        ? 'left'
        : nextRight.status === 'open'
          ? 'right'
          : null;
  const activeHash = computeActiveHash(nextLeft, nextRight, nextLastSide);
  if (activeHash !== state.activeHash) {
    effects.push({ type: 'history-replace', hash: activeHash });
  }

  return {
    state: {
      ...state,
      left: nextLeft,
      right: nextRight,
      layout,
      lastSide: nextLastSide,
      activeHash,
    },
    effects,
  };
}

/** [DOCK-T6] Реакция дока на клиентский переход по маршруту: `S1` остаётся открыт, `S2` закрывается. */
function handleRouteChange(state: DockMachineState, env: DockEnv): DockTransitionResult {
  // Next.js положил новую запись истории для маршрута - старая запись дока больше не текущая.
  const baseState: DockMachineState = {
    ...state,
    historyDepth: 0,
    historyOwned: false,
    activeHash: null,
  };

  // В режиме `squeeze` (широкий экран, независимо от мыши/тача) панели остаются открытыми.
  if (state.layout === 'squeeze') {
    return { state: baseState, effects: [] };
  }

  // В режиме `overlay` (узкий экран) переход на новую страницу закрывает перекрывающую панель.
  const notifyClose: string[] = [];
  if (state.left.status === 'open' && state.left.activeId) notifyClose.push(state.left.activeId);
  if (state.right.status === 'open' && state.right.activeId) notifyClose.push(state.right.activeId);

  return {
    state: {
      ...baseState,
      left: createClosedSideState(state.left.lastActiveId),
      right: createClosedSideState(state.right.lastActiveId),
      layout: env.desktop ? 'squeeze' : 'overlay',
      lastSide: null,
    },
    effects: notifyClose.length > 0 ? [{ type: 'notify-close', ids: notifyClose }] : [],
  };
}
