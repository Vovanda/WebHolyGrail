import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  activeDockPanelWidth,
  getDockMachineState,
  getDockSnapshot,
  isSideDockOpen,
  notifyLinkNavigation,
  notifyPanelClosed,
  notifyPanelOpened,
  notifyRouteChanged,
  notifyViewportSettled,
  removeDockPanel,
  resetDockRegistryForTests,
  subscribeDock,
  syncInitialDockLayout,
  upsertDockPanel,
  visibleDockTabs,
  willDockLayoutChange,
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

  it('[DOCK-T4/S1] notifyLinkNavigation не ломает squeeze на ПК', () => {
    resetDockRegistryForTests();
    const deactivateFromDock = vi.fn();
    upsertDockPanel(makeEntry({ id: 'nav', side: 'left', open: true, deactivateFromDock }));
    notifyPanelOpened({ id: 'nav', side: 'left', width: '22rem', origin: 'user' });
    expect(notifyLinkNavigation('left')).toBe(false);
    expect(getDockMachineState().left.status).toBe('open');
    resetDockRegistryForTests();
  });
});

describe('[DOCK-I3 / DOCK-T3 / DOCK-T5] проекция FSM в document.body', () => {
  afterEach(() => {
    resetDockRegistryForTests();
    vi.unstubAllGlobals();
  });

  function stubDom(viewport: number, desktop: boolean) {
    const dataset: Record<string, string> = {};
    const props = new Map<string, string>();
    vi.stubGlobal('document', {
      body: {
        dataset,
        style: {
          setProperty: (k: string, v: string) => {
            props.set(k, v);
          },
          removeProperty: (k: string) => {
            props.delete(k);
          },
        },
      },
      documentElement: { clientWidth: viewport },
      querySelector: () => ({ getBoundingClientRect: () => ({ width: 352 }) }),
    });
    vi.stubGlobal('window', {
      innerWidth: viewport,
      matchMedia: () => ({ matches: desktop }),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      location: { pathname: '/', search: '', hash: '' },
      history: { state: null, pushState: vi.fn(), replaceState: vi.fn(), back: vi.fn() },
    });
    return { dataset, props };
  }

  it('[DOCK-I3] OPEN и CLOSE синхронно обновляют body.dataset и CSS-переменные', () => {
    const { dataset, props } = stubDom(1440, true);
    syncInitialDockLayout();
    expect(dataset['panelLayout']).toBe('squeeze');

    upsertDockPanel(makeEntry({ id: 'nav', side: 'left', width: '22rem', open: true }));
    notifyPanelOpened({ id: 'nav', side: 'left', width: '22rem', origin: 'user' });
    expect(dataset['sidePanelLeft']).toBe('open');
    expect(dataset['panelLast']).toBe('left');
    expect(props.get('--side-panel-left')).toBe('22rem');

    notifyPanelClosed({ id: 'nav', side: 'left', reason: 'button' });
    expect(dataset['sidePanelLeft']).toBeUndefined();
    expect(props.has('--side-panel-left')).toBe(false);
  });

  it('[DOCK-T3/I3] при уступке (1600 -> 1250 с двумя панелями) синхронно снимает уступившую сторону с body', () => {
    const { dataset, props } = stubDom(1600, true);
    const deactivateLeft = vi.fn();
    upsertDockPanel(
      makeEntry({
        id: 'l',
        side: 'left',
        width: '352px',
        open: true,
        deactivateFromDock: deactivateLeft,
      }),
    );
    upsertDockPanel(makeEntry({ id: 'r', side: 'right', width: '352px', open: true }));
    notifyPanelOpened({ id: 'l', side: 'left', width: '352px', origin: 'user' });
    notifyPanelOpened({ id: 'r', side: 'right', width: '352px', origin: 'user' });
    expect(dataset['sidePanelLeft']).toBe('open');
    expect(dataset['sidePanelRight']).toBe('open');

    // Сужаем до 1250px: две панели по 352 не влезают с 640px центра, левая уступает.
    (document.documentElement as unknown as { clientWidth: number }).clientWidth = 1250;
    notifyViewportSettled();

    expect(deactivateLeft).toHaveBeenCalledTimes(1);
    expect(dataset['panelLayout']).toBe('squeeze');
    expect(dataset['sidePanelLeft']).toBeUndefined();
    expect(props.has('--side-panel-left')).toBe(false);
    expect(dataset['sidePanelRight']).toBe('open');
    expect(props.get('--side-panel-right')).toBe('352px');
  });

  it('[DOCK-T5] willDockLayoutChange детектирует смену squeeze <-> overlay на settle()', () => {
    stubDom(1440, true);
    upsertDockPanel(makeEntry({ id: 'nav', side: 'left', width: '352px', open: true }));
    notifyPanelOpened({ id: 'nav', side: 'left', width: '352px', origin: 'user' });
    expect(willDockLayoutChange(1150)).toBe(false);

    vi.stubGlobal('window', {
      ...window,
      innerWidth: 900,
      matchMedia: () => ({ matches: false }),
    });
    expect(willDockLayoutChange(885)).toBe(true);
  });

  it('[DOCK-I3] syncInitialDockLayout не перезаписывает data-panel-layout во время prepaint', () => {
    const { dataset } = stubDom(1040, true);
    dataset['sidePanelRight'] = 'prepaint';
    dataset['panelLayout'] = 'overlay';

    syncInitialDockLayout();
    expect(dataset['panelLayout']).toBe('overlay');
  });
});
