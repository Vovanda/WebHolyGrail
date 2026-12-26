import { describe, expect, it, vi } from 'vitest';

import {
  activeDockPanelWidth,
  getDockMachineState,
  getDockSnapshot,
  isSideDockOpen,
  notifyLinkNavigation,
  notifyPanelClosed,
  notifyPanelOpened,
  notifyRouteChanged,
  removeDockPanel,
  resetDockRegistryForTests,
  subscribeDock,
  upsertDockPanel,
  visibleDockTabs,
  type DockPanelEntry,
} from './panel-dock';

function makeEntry(
  overrides: Partial<DockPanelEntry> & Pick<DockPanelEntry, 'id' | 'side'>,
): DockPanelEntry {
  return {
    title: overrides.id,
    width: 'min(22rem, 88vw)',
    open: false,
    pinTab: true,
    activate: vi.fn(),
    deactivate: vi.fn(),
    ...overrides,
  };
}

describe('panel-dock registry', () => {
  it('отбирает только панели своей стороны: закреплённые и открытые без триггера', () => {
    const entries: DockPanelEntry[] = [
      makeEntry({ id: 'filters', side: 'left', title: 'Все фильтры', pinTab: true, open: true }),
      makeEntry({ id: 'nav', side: 'left', title: 'Навигация', pinTab: true, open: false }),
      makeEntry({ id: 'detail-closed', side: 'left', title: 'Детали', pinTab: false, open: false }),
      makeEntry({ id: 'detail-open', side: 'left', title: 'Карточка', pinTab: false, open: true }),
      makeEntry({ id: 'catalog', side: 'right', title: 'Каталог', pinTab: true, open: false }),
    ];

    expect(visibleDockTabs(entries, 'left').map((e) => e.id)).toEqual([
      'filters',
      'nav',
      'detail-open',
    ]);
    expect(visibleDockTabs(entries, 'right').map((e) => e.id)).toEqual(['catalog']);
  });

  it('обновляет снимки при регистрации, обновлении и удалении панелей', () => {
    resetDockRegistryForTests();

    upsertDockPanel(makeEntry({ id: 'p1', side: 'left', title: 'Первая', open: true }));
    expect(getDockSnapshot('left').map((e) => e.id)).toEqual(['p1']);

    upsertDockPanel(makeEntry({ id: 'p2', side: 'left', title: 'Вторая', open: false }));
    expect(getDockSnapshot('left').map((e) => e.id)).toEqual(['p1', 'p2']);

    removeDockPanel('p1');
    expect(getDockSnapshot('left').map((e) => e.id)).toEqual(['p2']);

    resetDockRegistryForTests();
  });

  it('возвращает ширину активной панели на той же стороне, исключая текущую', () => {
    const entries: DockPanelEntry[] = [
      makeEntry({ id: 'a', side: 'right', width: 'min(22rem, 88vw)', open: true }),
      makeEntry({ id: 'b', side: 'right', width: 'min(25rem, 88vw)', open: false }),
      makeEntry({ id: 'c', side: 'left', width: 'min(20rem, 88vw)', open: true }),
    ];

    expect(activeDockPanelWidth(entries, 'right', 'b')).toBe('min(22rem, 88vw)');
    expect(activeDockPanelWidth(entries, 'right', 'a')).toBeNull();
    expect(activeDockPanelWidth(entries, 'left', 'b')).toBe('min(20rem, 88vw)');
  });

  it('isSideDockOpen отражает наличие открытой панели на стороне', () => {
    resetDockRegistryForTests();
    expect(isSideDockOpen('left')).toBe(false);

    upsertDockPanel(makeEntry({ id: 'filters', side: 'left', open: true }));
    expect(isSideDockOpen('left')).toBe(true);
    expect(isSideDockOpen('right')).toBe(false);

    upsertDockPanel(makeEntry({ id: 'filters', side: 'left', open: false }));
    expect(isSideDockOpen('left')).toBe(false);

    resetDockRegistryForTests();
  });

  it('notifyPanelOpened свапает прежнюю панель на стороне с передачей swapFromWidth и onSuperseded', () => {
    resetDockRegistryForTests();
    const deactivateNav = vi.fn();
    const onSupersededNav = vi.fn();
    upsertDockPanel(
      makeEntry({
        id: 'nav',
        side: 'left',
        width: 'min(20rem, 86vw)',
        open: true,
        deactivateFromDock: deactivateNav,
        onSuperseded: onSupersededNav,
      }),
    );
    upsertDockPanel(
      makeEntry({
        id: 'filters',
        side: 'left',
        width: 'min(24rem, 88vw)',
        open: false,
      }),
    );

    const r1 = notifyPanelOpened({
      id: 'nav',
      side: 'left',
      width: 'min(20rem, 86vw)',
      origin: 'user',
    });
    expect(r1.swapFromWidth).toBeNull();

    const r2 = notifyPanelOpened({
      id: 'filters',
      side: 'left',
      width: 'min(24rem, 88vw)',
      origin: 'user',
    });
    expect(r2.swapFromWidth).toBe('min(20rem, 86vw)');
    expect(onSupersededNav).toHaveBeenCalledTimes(1);
    expect(deactivateNav).toHaveBeenCalledTimes(1);
    expect(getDockMachineState().left.activeId).toBe('filters');

    expect(notifyPanelClosed({ id: 'filters', side: 'left', reason: 'button' })).toBe(true);
    expect(getDockMachineState().left.status).toBe('closed');
    resetDockRegistryForTests();
  });

  it('notifyRouteChanged в squeeze сохраняет открытую панель и сбрасывает historyOwned', () => {
    resetDockRegistryForTests();
    upsertDockPanel(makeEntry({ id: 'nav', side: 'left', open: true }));
    notifyPanelOpened({ id: 'nav', side: 'left', width: '22rem', origin: 'user' });
    expect(getDockMachineState().historyOwned).toBe(true);

    notifyRouteChanged('/blog/video-block');
    expect(getDockMachineState().left.status).toBe('open');
    expect(getDockMachineState().historyOwned).toBe(false);
    resetDockRegistryForTests();
  });

  it('upsertDockPanel не вызывает лишний emit при смене только ссылок колбэков', () => {
    resetDockRegistryForTests();
    const listener = vi.fn();
    const unsub = subscribeDock(listener);
    upsertDockPanel(makeEntry({ id: 'nav', side: 'left', title: 'Блог', open: true }));
    expect(listener).toHaveBeenCalledTimes(1);

    upsertDockPanel(
      makeEntry({
        id: 'nav',
        side: 'left',
        title: 'Блог',
        open: true,
        activate: vi.fn(),
        deactivate: vi.fn(),
      }),
    );
    expect(listener).toHaveBeenCalledTimes(1);
    unsub();
    resetDockRegistryForTests();
  });

  it('notifyLinkNavigation не ломает squeeze на ПК', () => {
    resetDockRegistryForTests();
    const deactivateFromDock = vi.fn();
    upsertDockPanel(makeEntry({ id: 'nav', side: 'left', open: true, deactivateFromDock }));
    notifyPanelOpened({ id: 'nav', side: 'left', width: '22rem', origin: 'user' });
    expect(notifyLinkNavigation('left')).toBe(false);
    expect(getDockMachineState().left.status).toBe('open');
    resetDockRegistryForTests();
  });
});
