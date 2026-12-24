import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  CENTER_MIN_PX,
  choosePanelLayout,
  syncPanelLayout,
  YIELD_EVENT,
  type PanelLayoutInput,
} from './panel-layout';

const W = 352;

function input(over: Partial<PanelLayoutInput>): PanelLayoutInput {
  return { desktop: true, viewport: 1600, left: 0, right: 0, last: undefined, ...over };
}

describe('choosePanelLayout', () => {
  it('без открытых панелей решения нет: режим на body не трогается', () => {
    expect(choosePanelLayout(input({}))).toBeNull();
  });

  it.each([
    // [название, вход, режим]
    ['одна панель на 1600 - рядом', { left: W }, 'squeeze'],
    ['одна правая на 1600 - рядом', { right: W }, 'squeeze'],
    ['ровно минимальный центр - ещё рядом', { viewport: W + CENTER_MIN_PX, left: W }, 'squeeze'],
    [
      'на 1px уже минимального центра - поверх',
      { viewport: W + CENTER_MIN_PX - 1, left: W },
      'overlay',
    ],
    [
      'не ПК (медиазапрос не прошёл) - поверх при любой ширине',
      { desktop: false, viewport: 5000, left: W },
      'overlay',
    ],
    [
      'обе панели влезают - рядом без уступки',
      { viewport: 1400, left: W, right: W, last: 'right' },
      'squeeze',
    ],
  ] as const)('%s', (_name, over, mode) => {
    expect(choosePanelLayout(input(over))).toEqual({ mode, yielding: null });
  });

  it.each([
    ['последней открыта правая - уступает левая', 'right', 'left'],
    ['последней открыта левая - уступает правая', 'left', 'right'],
    ['последняя неизвестна - уступает левая', undefined, 'left'],
  ] as const)('обе не влезают: %s', (_name, last, yielding) => {
    expect(choosePanelLayout(input({ viewport: 1250, left: W, right: W, last }))).toEqual({
      mode: 'squeeze',
      yielding,
    });
  });

  it('обе не влезают и оставшейся тоже мало: уступка и сразу режим телефона, без промежуточного squeeze', () => {
    expect(
      choosePanelLayout(input({ viewport: 900, desktop: false, left: W, right: W, last: 'left' })),
    ).toEqual({ mode: 'overlay', yielding: 'right' });
  });

  it('режим считается по остающейся панели: уступка не даёт кадр overlay', () => {
    // 1100 - 352 = 748 >= 640: оставшаяся влезает, хотя пара (1100 - 704 = 396) - нет.
    expect(choosePanelLayout(input({ viewport: 1100, left: W, right: W, last: 'right' }))).toEqual({
      mode: 'squeeze',
      yielding: 'left',
    });
  });
});

describe('syncPanelLayout', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ['right', 'left', 'sidePanelLeft', '--side-panel-left'],
    ['left', 'right', 'sidePanelRight', '--side-panel-right'],
  ] as const)(
    'при уступке (last=%s) синхронно снимает %s до отправки side-panel:yield',
    (last, yielding, yieldDataKey, yieldCssKey) => {
      const dataset: Record<string, string> = {
        panelLast: last,
        sidePanelLeft: 'open',
        sidePanelRight: 'open',
      };
      const props = new Map<string, string>([
        ['--side-panel-left', '352px'],
        ['--side-panel-right', '352px'],
      ]);
      const dispatched: Array<{ side: string; stillSet: boolean; cssStillSet: boolean }> = [];

      vi.stubGlobal('document', {
        body: {
          dataset,
          style: {
            removeProperty: (k: string) => {
              props.delete(k);
            },
          },
        },
        documentElement: { clientWidth: 1250 },
        querySelector: () => ({ getBoundingClientRect: () => ({ width: 352 }) }),
      });
      vi.stubGlobal('window', {
        matchMedia: () => ({ matches: true }),
        dispatchEvent: (event: CustomEvent<string>) => {
          if (event.type === YIELD_EVENT) {
            dispatched.push({
              side: event.detail,
              stillSet: yieldDataKey in dataset,
              cssStillSet: props.has(yieldCssKey),
            });
          }
          return true;
        },
      });
      vi.stubGlobal(
        'CustomEvent',
        class {
          constructor(
            public readonly type: string,
            init?: { detail?: unknown },
          ) {
            this.detail = init?.detail;
          }
          readonly detail: unknown;
        },
      );

      syncPanelLayout();

      expect(dataset['panelLayout']).toBe('squeeze');
      expect(dispatched).toEqual([{ side: yielding, stillSet: false, cssStillSet: false }]);
      const keptDataKey = yielding === 'left' ? 'sidePanelRight' : 'sidePanelLeft';
      const keptCssKey = yielding === 'left' ? '--side-panel-right' : '--side-panel-left';
      expect(dataset[keptDataKey]).toBe('open');
      expect(props.get(keptCssKey)).toBe('352px');
    },
  );
});
