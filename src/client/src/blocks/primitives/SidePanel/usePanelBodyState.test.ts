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
    ['новая страница держит панель открытой - состояние сохраняется', true, true],
    ['на новой странице панели нет - состояние снимается', false, false],
  ] as const)('размонтирование при isStillOpen=true: %s', (_name, hasPanel, shouldKeep) => {
    const { body, dataset, css } = makeBody();
    const frames: Array<() => void> = [];

    const cleanup = attachPanelBodyState({
      body,
      side: 'right',
      width: '352px',
      isStillOpen: () => true,
      hasOpenPanel: () => hasPanel,
      syncLayout: vi.fn(),
      scheduleFrame: (cb) => frames.push(cb),
    });

    cleanup();
    // Синхронно на кадре перехода состояние ещё не сносится.
    expect(dataset['sidePanelRight']).toBe('open');
    expect(css.get('--side-panel-right')).toBe('352px');

    frames[0]!();
    expect(dataset['sidePanelRight'] === 'open').toBe(shouldKeep);
    expect(css.has('--side-panel-right')).toBe(shouldKeep);
  });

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
});
