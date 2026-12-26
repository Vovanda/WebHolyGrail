'use client';

import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';

import {
  getBrowserHistoryController,
  isOwnedPanelHistoryState,
  readDetailHash,
} from './panel-history';
import {
  choosePanelLayout,
  DESKTOP_MIN_PX,
  shouldSnapSettle,
  type LayoutMode,
  type PanelSide,
} from './panel-layout';
import {
  createInitialDockState,
  transitionDock,
  type CloseReason,
  type DockEffect,
  type DockEnv,
  type DockEvent,
  type DockMachineState,
  type PanelOpenOrigin,
} from './panel-machine';
import { MODAL_OVERLAY_SELECTOR } from './useEscapeClose';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/**
 * Запись панели в реестре стороны (`left` или `right`).
 *
 * @remarks
 * Повторяет модель AVOX поверх конечного автомата `panel-machine.ts`:
 * на каждой стороне может жить сколько угодно панелей (фильтры, навигация,
 * плейлисты, карточка сущности), но одновременно открыта строго одна.
 * Когда на стороне зарегистрировано `>= 2` панелей, в шапке открытой
 * панели появляются иконки-табы для переключения между ними.
 */
export interface DockPanelEntry {
  readonly id: string;
  readonly side: PanelSide;
  readonly title: string;
  readonly width: string;
  readonly icon?: ReactNode | undefined;
  readonly open: boolean;
  /** Показывать ли панель табом в закрытом виде (true для панелей со своей кнопкой-триггером). */
  readonly pinTab: boolean;
  readonly activate: () => void;
  /** Закрытие по действию пользователя (таб/крестик/Esc/свайп). */
  readonly deactivate: () => void;
  /** Тихое закрытие от автомата дока (swap/yield/popstate/route) без повторного `history.back()`. */
  readonly deactivateFromDock?: (() => void) | undefined;
  /** Пометка вытесненной панели для мгновенного скрытия без наложения. */
  readonly onSuperseded?: (() => void) | undefined;
}

/** Ширина уже открытой панели на стороне (кроме `excludeId`), чтобы при смене таба плавно перетечь из неё. */
export function activeDockPanelWidth(
  entries: Iterable<DockPanelEntry>,
  side: PanelSide,
  excludeId?: string,
): string | null {
  for (const entry of entries) {
    if (entry.side === side && entry.open && entry.id !== excludeId) {
      return entry.width;
    }
  }
  return null;
}

export function getActiveDockWidth(side: PanelSide, excludeId?: string): string | null {
  return activeDockPanelWidth(registry.values(), side, excludeId);
}

/** Чистый отбор видимых табов для стороны: закреплённые (со своим триггером) или открытая сейчас. */
export function visibleDockTabs(
  entries: Iterable<DockPanelEntry>,
  side: PanelSide,
): readonly DockPanelEntry[] {
  const out: DockPanelEntry[] = [];
  for (const entry of entries) {
    if (entry.side !== side) continue;
    if (entry.pinTab || entry.open) out.push(entry);
  }
  return out;
}

const registry = new Map<string, DockPanelEntry>();
const listeners = new Set<() => void>();
const EMPTY: readonly DockPanelEntry[] = [];
let snapshots: Record<PanelSide, readonly DockPanelEntry[]> = { left: EMPTY, right: EMPTY };
let machineState: DockMachineState = createInitialDockState();
let popstateHandler: (() => void) | null = null;
const pendingUnmountRaf: Record<PanelSide, number> = { left: 0, right: 0 };

function cancelPendingUnmount(side: PanelSide): void {
  if (pendingUnmountRaf[side] && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(pendingUnmountRaf[side]);
  }
  pendingUnmountRaf[side] = 0;
}

function clearBodySide(side: PanelSide): void {
  if (typeof document === 'undefined' || !document.body) return;
  const dataKey = side === 'left' ? 'sidePanelLeft' : 'sidePanelRight';
  const cssKey = side === 'left' ? '--side-panel-left' : '--side-panel-right';
  delete document.body.dataset[dataKey];
  document.body.style.removeProperty(cssKey);
}

/**
 * [DOCK-I3] Единственная точка проекции состояния автомата `panel-machine` в `document.body`.
 * Синхронно держит `data-panel-layout`, `data-panel-last`, `data-side-panel-*` и `--side-panel-*`.
 */
function syncBodyFromDockState(
  state: DockMachineState,
  options?: { readonly deferUnmountSide?: PanelSide | null },
): void {
  if (typeof document === 'undefined' || !document.body) return;
  const body = document.body;
  body.dataset['panelLayout'] = state.layout;
  if (state.lastSide) {
    body.dataset['panelLast'] = state.lastSide;
  } else {
    delete body.dataset['panelLast'];
  }

  for (const side of ['left', 'right'] as const) {
    const sideState = state[side];
    const dataKey = side === 'left' ? 'sidePanelLeft' : 'sidePanelRight';
    const cssKey = side === 'left' ? '--side-panel-left' : '--side-panel-right';

    if (sideState.status === 'open') {
      cancelPendingUnmount(side);
      body.dataset[dataKey] = 'open';
      if (sideState.activeWidth) {
        body.style.setProperty(cssKey, sideState.activeWidth);
      }
      continue;
    }

    if (options?.deferUnmountSide === side && typeof requestAnimationFrame === 'function') {
      cancelPendingUnmount(side);
      pendingUnmountRaf[side] = requestAnimationFrame(() => {
        pendingUnmountRaf[side] = 0;
        if (machineState[side].status !== 'open') {
          clearBodySide(side);
        }
      });
    } else {
      cancelPendingUnmount(side);
      clearBodySide(side);
    }
  }
}

/** [DOCK-I3] Инициализирует `body[data-panel-layout]` до первого кадра, если панели ещё не открыты. */
export function syncInitialDockLayout(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !document.body) return;
  if (machineState.left.status === 'open' || machineState.right.status === 'open') return;
  if (
    document.body.dataset['sidePanelLeft'] === 'prepaint' ||
    document.body.dataset['sidePanelRight'] === 'prepaint'
  ) {
    return;
  }
  const desktop =
    typeof window.matchMedia === 'function'
      ? window.matchMedia(`(min-width: ${DESKTOP_MIN_PX}px)`).matches
      : window.innerWidth >= DESKTOP_MIN_PX;
  const layout: LayoutMode = desktop ? 'squeeze' : 'overlay';
  machineState = { ...machineState, layout };
  document.body.dataset['panelLayout'] = layout;
}

/** [DOCK-T2] Временная ширина стороны на кадр 0 подмены панели (`swapInWidth`), синхронная с центром. */
export function setBodySwapWidth(side: PanelSide, width: string): void {
  if (typeof document === 'undefined' || !document.body) return;
  if (machineState[side].status !== 'open') return;
  const cssKey = side === 'left' ? '--side-panel-left' : '--side-panel-right';
  document.body.style.setProperty(cssKey, width);
}

function rebuildSnapshots(): void {
  snapshots = {
    left: visibleDockTabs(registry.values(), 'left'),
    right: visibleDockTabs(registry.values(), 'right'),
  };
}

function emit(): void {
  rebuildSnapshots();
  for (const listener of listeners) listener();
}

function measureSidePx(side: PanelSide): number {
  if (typeof document === 'undefined') return 352;
  const el =
    document.querySelector(`aside[data-side="${side}"][data-open="true"]`) ??
    document.querySelector(`aside[data-side="${side}"]`);
  const rectW = el ? el.getBoundingClientRect().width : 0;
  return rectW > 0 ? rectW : 352;
}

function readBrowserEnv(overrideSide?: {
  readonly side: PanelSide;
  readonly px?: number;
}): DockEnv {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { desktop: true, viewport: 1440, widths: { left: 352, right: 352 }, modalOpen: false };
  }
  const desktop =
    typeof window.matchMedia === 'function'
      ? window.matchMedia(`(min-width: ${DESKTOP_MIN_PX}px)`).matches
      : window.innerWidth >= DESKTOP_MIN_PX;
  const viewport = document.documentElement.clientWidth || window.innerWidth || 1440;
  const leftW =
    overrideSide?.side === 'left' && overrideSide.px ? overrideSide.px : measureSidePx('left');
  const rightW =
    overrideSide?.side === 'right' && overrideSide.px ? overrideSide.px : measureSidePx('right');
  const modalOpen = Boolean(document.querySelector(MODAL_OVERLAY_SELECTOR));
  return {
    desktop,
    viewport,
    widths: { left: leftW, right: rightW },
    modalOpen,
  };
}

/** [DOCK-T5] Проверяет, сменится ли режим `DOCK-S1 <-> DOCK-S2` при новой ширине вьюпорта на `settle()`. */
export function willDockLayoutChange(nextViewport: number): boolean {
  if (machineState.left.status !== 'open' && machineState.right.status !== 'open') {
    return false;
  }
  const env = readBrowserEnv();
  const nextDecision = choosePanelLayout({
    desktop: env.desktop,
    viewport: nextViewport,
    left: machineState.left.status === 'open' ? Math.max(1, env.widths.left) : 0,
    right: machineState.right.status === 'open' ? Math.max(1, env.widths.right) : 0,
    last: machineState.lastSide ?? undefined,
  });
  return shouldSnapSettle(machineState.layout, nextDecision);
}

function runEffects(effects: readonly DockEffect[], supersededId: string | null): void {
  const historyCtrl = getBrowserHistoryController();
  for (const effect of effects) {
    switch (effect.type) {
      case 'notify-close': {
        for (const id of effect.ids) {
          const entry = registry.get(id);
          if (!entry) continue;
          if (supersededId && id === supersededId) {
            entry.onSuperseded?.();
          }
          if (entry.deactivateFromDock) {
            entry.deactivateFromDock();
          } else {
            entry.deactivate();
          }
        }
        break;
      }
      case 'history-push': {
        historyCtrl?.push(effect.hash);
        break;
      }
      case 'history-replace': {
        historyCtrl?.replace(effect.hash, effect.clearOwner);
        break;
      }
      case 'history-back': {
        historyCtrl?.back();
        break;
      }
    }
  }
}

function dispatchDock(event: DockEvent, env?: DockEnv): DockMachineState {
  const prev = machineState;
  const res = transitionDock(prev, event, env ?? readBrowserEnv());
  machineState = res.state;
  const deferUnmountSide = event.type === 'CLOSE' && event.reason === 'unmount' ? event.side : null;
  syncBodyFromDockState(machineState, { deferUnmountSide });
  const supersededId =
    res.state.left.supersededId !== prev.left.supersededId
      ? res.state.left.supersededId
      : res.state.right.supersededId !== prev.right.supersededId
        ? res.state.right.supersededId
        : null;
  runEffects(res.effects, supersededId);
  return machineState;
}

function ensureGlobalListeners(): void {
  if (popstateHandler || typeof window === 'undefined') return;
  popstateHandler = () => {
    const historyCtrl = getBrowserHistoryController();
    if (historyCtrl?.consumePendingSelfBack()) return;
    const hash = readDetailHash(window.location.hash);
    dispatchDock({ type: 'POPSTATE', hash });
  };
  window.addEventListener('popstate', popstateHandler);
}

/**
 * Уведомляет конечный автомат об открытии панели.
 * Возвращает `swapFromWidth` (ширину вытесненной панели на той же стороне) для плавного перетекания.
 */
export function notifyPanelOpened({
  id,
  side,
  width,
  origin,
  hash = null,
  manageHistory = true,
}: {
  readonly id: string;
  readonly side: PanelSide;
  readonly width: string;
  readonly origin: PanelOpenOrigin;
  readonly hash?: string | null | undefined;
  readonly manageHistory?: boolean | undefined;
}): { readonly swapFromWidth: string | null } {
  ensureGlobalListeners();
  const externalHistoryOwned =
    origin === 'hash' &&
    typeof window !== 'undefined' &&
    isOwnedPanelHistoryState(window.history.state);
  const next = dispatchDock({
    type: 'OPEN',
    id,
    side,
    width,
    origin,
    hash,
    manageHistory,
    externalHistoryOwned,
  });
  return { swapFromWidth: next[side].swapFromWidth };
}

/**
 * Запрашивает закрытие панели через конечный автомат (учитывает гейты `squeeze`/`overlay` и верхний модал).
 * Возвращает `true`, если панель действительно закрылась.
 */
export function notifyPanelClosed({
  id,
  side,
  reason,
  keepOpenOnDesktop = true,
}: {
  readonly id: string;
  readonly side: PanelSide;
  readonly reason: CloseReason;
  readonly keepOpenOnDesktop?: boolean | undefined;
}): boolean {
  const prevStatus = machineState[side].status;
  const prevId = machineState[side].activeId;
  const next = dispatchDock({
    type: 'CLOSE',
    side,
    id,
    reason,
    keepOpenOnDesktop,
  });
  return prevStatus === 'open' && prevId === id && next[side].status === 'closed';
}

/**
 * Закрытие панели на стороне при переходе по ссылке внутри неё (`overlay`),
 * без вызова `window.history.back()`, чтобы не отменять навигацию `<Link>` / `#anchor`.
 */
export function notifyLinkNavigation(side: PanelSide): boolean {
  const prevStatus = machineState[side].status;
  const next = dispatchDock({
    type: 'CLOSE',
    side,
    reason: 'link',
  });
  return prevStatus === 'open' && next[side].status === 'closed';
}

/** Синхронизация автомата после завершения ресайза окна (`viewport:settled`). */
export function notifyViewportSettled(): void {
  dispatchDock({ type: 'VIEWPORT_SETTLED' });
}

/** Синхронизация автомата при клиентском переходе по маршруту (`usePathname`). */
export function notifyRouteChanged(pathname: string): void {
  dispatchDock({ type: 'ROUTE_CHANGE', pathname });
}

/** Текущее состояние автомата (для отладки и тестов). */
export function getDockMachineState(): DockMachineState {
  return machineState;
}

export function upsertDockPanel(entry: DockPanelEntry): void {
  ensureGlobalListeners();
  const prev = registry.get(entry.id);
  registry.set(entry.id, entry);
  const metaUnchanged =
    prev !== undefined &&
    prev.side === entry.side &&
    prev.title === entry.title &&
    prev.width === entry.width &&
    prev.open === entry.open &&
    prev.pinTab === entry.pinTab &&
    prev.icon === entry.icon;
  if (!metaUnchanged) {
    emit();
  }
}

export function removeDockPanel(id: string): void {
  const existing = registry.get(id);
  if (!existing) return;
  registry.delete(id);
  if (machineState[existing.side].activeId === id) {
    dispatchDock({ type: 'CLOSE', side: existing.side, id, reason: 'unmount' });
  }
  emit();
}

export function subscribeDock(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getDockSnapshot(side: PanelSide): readonly DockPanelEntry[] {
  return snapshots[side];
}

/** Открыта ли сейчас любая панель на указанной стороне (для скрытия плавающих триггеров стороны). */
export function isSideDockOpen(side: PanelSide): boolean {
  return snapshots[side].some((entry) => entry.open);
}

/** Реактивный признак: открыта ли любая панель в доке указанной стороны. */
export function useSideDockOpen(side: PanelSide): boolean {
  return useSyncExternalStore(
    subscribeDock,
    () => isSideDockOpen(side),
    () => false,
  );
}

/** Сброс реестра, слушателей и состояния автомата для изоляции unit-тестов. */
export function resetDockRegistryForTests(): void {
  cancelPendingUnmount('left');
  cancelPendingUnmount('right');
  if (popstateHandler && typeof window !== 'undefined') {
    window.removeEventListener('popstate', popstateHandler);
  }
  popstateHandler = null;
  registry.clear();
  snapshots = { left: EMPTY, right: EMPTY };
  machineState = createInitialDockState();
  if (typeof document !== 'undefined' && document.body) {
    clearBodySide('left');
    clearBodySide('right');
    delete document.body.dataset['panelLast'];
    delete document.body.dataset['panelLayout'];
  }
}

/**
 * Регистрирует текущую `SidePanel` в реестре стороны и возвращает список видимых табов
 * на этой стороне (`useLayoutEffect` — синхронно до `notifyPanelOpened`).
 */
export function usePanelDock(entry: DockPanelEntry): readonly DockPanelEntry[] {
  const { id, side, title, width, icon, open, pinTab } = entry;
  const callbacksRef = useRef({
    activate: entry.activate,
    deactivate: entry.deactivate,
    deactivateFromDock: entry.deactivateFromDock,
    onSuperseded: entry.onSuperseded,
    icon,
  });
  callbacksRef.current = {
    activate: entry.activate,
    deactivate: entry.deactivate,
    deactivateFromDock: entry.deactivateFromDock,
    onSuperseded: entry.onSuperseded,
    icon,
  };

  useIsomorphicLayoutEffect(() => {
    upsertDockPanel({
      id,
      side,
      title,
      width,
      icon: callbacksRef.current.icon,
      open,
      pinTab,
      activate: () => callbacksRef.current.activate(),
      deactivate: () => callbacksRef.current.deactivate(),
      deactivateFromDock: () =>
        (callbacksRef.current.deactivateFromDock ?? callbacksRef.current.deactivate)(),
      onSuperseded: () => callbacksRef.current.onSuperseded?.(),
    });
  }, [id, side, title, width, open, pinTab]);

  useEffect(() => {
    return () => {
      removeDockPanel(id);
    };
  }, [id]);

  return useSyncExternalStore(
    subscribeDock,
    () => getDockSnapshot(side),
    () => EMPTY,
  );
}
