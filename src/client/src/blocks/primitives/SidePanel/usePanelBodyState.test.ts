import { describe, expect, it, vi } from 'vitest';

import { attachPanelBodyState, type PanelBodyTarget } from './usePanelBodyState';

function makeBody() {
  const dataset: Record<string, string | undefined> = {};
  const css = new Map<string, string>();
  const body: PanelBodyTarget = {
    dataset,
    style: {
      setProperty: (k, v) => {
        css.set(k, v);
      },
      removeProperty: (k) => {
        css.delete(k);
      },
    },
  };
  return { body, dataset, css };
}

describe('attachPanelBodyState', () => {
  it.each([
    ['left', 'sidePanelLeft', '--side-panel-left'],
    ['right', 'sidePanelRight', '--side-panel-right'],
  ] as const)(
    'открытие (%s) ставит dataset, CSS-переменную, panelLast и вызывает syncLayout 1 раз',
    (side, dataKey, cssKey) => {
      const { body, dataset, css } = makeBody();
      const syncLayout = vi.fn();

      attachPanelBodyState({
        body,
        side,
        width: '352px',
        isStillOpen: () => true,
        hasOpenPanel: () => true,
        syncLayout,
        scheduleFrame: () => {},
      });

      expect(dataset[dataKey]).toBe('open');
      expect(dataset['panelLast']).toBe(side);
      expect(css.get(cssKey)).toBe('352px');
      expect(syncLayout).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    ['left', 'sidePanelLeft', '--side-panel-left'],
    ['right', 'sidePanelRight', '--side-panel-right'],
  ] as const)(
    'закрытие (%s): сразу снимает состояние и пересчитывает раскладку на следующем кадре',
    (side, dataKey, cssKey) => {
      const { body, dataset, css } = makeBody();
      const syncLayout = vi.fn();
      const frames: Array<() => void> = [];
      let stillOpen = true;

      const cleanup = attachPanelBodyState({
        body,
        side,
        width: '352px',
        isStillOpen: () => stillOpen,
        hasOpenPanel: () => false,
        syncLayout,
        scheduleFrame: (cb) => frames.push(cb),
      });

      stillOpen = false;
      cleanup();

      expect(dataKey in dataset).toBe(false);
      expect(css.has(cssKey)).toBe(false);
      expect(syncLayout).toHaveBeenCalledTimes(1);
      expect(frames).toHaveLength(1);

      frames[0]!();
      expect(syncLayout).toHaveBeenCalledTimes(2);
    },
  );

  it.each([
    ['новая страница держит панель открытой - состояние сохраняется', true, true, 1],
    ['на новой странице панели нет - состояние снимается и вызывается syncLayout', false, false, 2],
  ] as const)(
    'размонтирование при isStillOpen=true: %s',
    (_name, hasPanel, shouldKeep, expectedSyncCalls) => {
      const { body, dataset, css } = makeBody();
      const frames: Array<() => void> = [];
      const syncLayout = vi.fn();

      const cleanup = attachPanelBodyState({
        body,
        side: 'right',
        width: '352px',
        isStillOpen: () => true,
        hasOpenPanel: () => hasPanel,
        syncLayout,
        scheduleFrame: (cb) => frames.push(cb),
      });

      cleanup();
      // Синхронно на кадре перехода состояние ещё не сносится.
      expect(dataset['sidePanelRight']).toBe('open');
      expect(css.get('--side-panel-right')).toBe('352px');

      frames[0]!();
      expect(dataset['sidePanelRight'] === 'open').toBe(shouldKeep);
      expect(css.has('--side-panel-right')).toBe(shouldKeep);
      expect(syncLayout).toHaveBeenCalledTimes(expectedSyncCalls);
    },
  );

  it('быстрое повторное открытие до кадра очистки не затирается старым кадром размонтирования', () => {
    const { body, dataset, css } = makeBody();
    const frames: Array<() => void> = [];
    const syncLayout = vi.fn();

    const cleanup1 = attachPanelBodyState({
      body,
      side: 'left',
      width: '320px',
      isStillOpen: () => true,
      hasOpenPanel: () => true,
      syncLayout,
      scheduleFrame: (cb) => frames.push(cb),
    });

    cleanup1();
    attachPanelBodyState({
      body,
      side: 'left',
      width: '360px',
      isStillOpen: () => true,
      hasOpenPanel: () => true,
      syncLayout,
      scheduleFrame: (cb) => frames.push(cb),
    });

    // Выполняется отложенный кадр первого размонтирования.
    frames[0]!();
    expect(dataset['sidePanelLeft']).toBe('open');
    expect(css.get('--side-panel-left')).toBe('360px');
    expect(syncLayout).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['left', 'sidePanelLeft', 'sidePanelLeftOwner', '--side-panel-left'],
    ['right', 'sidePanelRight', 'sidePanelRightOwner', '--side-panel-right'],
  ] as const)(
    'смена панели на той же стороне (%s): закрытие прежней не сносит состояние и ширину новой',
    (side, dataKey, ownerKey, cssKey) => {
      const { body, dataset, css } = makeBody();
      const syncLayout = vi.fn();
      const frames: Array<() => void> = [];
      let openA = true;

      const cleanupA = attachPanelBodyState({
        body,
        side,
        width: '320px',
        ownerId: 'panel-a',
        isStillOpen: () => openA,
        hasOpenPanel: () => true,
        syncLayout,
        scheduleFrame: (cb) => frames.push(cb),
      });

      // Новая панель B забирает ту же сторону с новой шириной.
      attachPanelBodyState({
        body,
        side,
        width: '400px',
        ownerId: 'panel-b',
        isStillOpen: () => true,
        hasOpenPanel: () => true,
        syncLayout,
        scheduleFrame: (cb) => frames.push(cb),
      });

      // Прежняя панель A закрывается по side-panel:claim.
      openA = false;
      cleanupA();

      expect(dataset[dataKey]).toBe('open');
      expect(dataset[ownerKey]).toBe('panel-b');
      expect(css.get(cssKey)).toBe('400px');
      expect(frames).toHaveLength(0);
    },
  );
});
