import { describe, expect, it } from 'vitest';

import {
  createInitialDockState,
  transitionDock,
  type DockEnv,
  type DockMachineState,
} from './panel-machine';

const WIDE: DockEnv = {
  desktop: true,
  viewport: 1440,
  widths: { left: 352, right: 352 },
  modalOpen: false,
};

const TABLET_SQUEEZE_ONE: DockEnv = {
  desktop: true,
  viewport: 1200,
  widths: { left: 352, right: 352 },
  modalOpen: false,
};

const NARROW: DockEnv = {
  desktop: false,
  viewport: 390,
  widths: { left: 340, right: 340 },
  modalOpen: false,
};

function run(
  initial: DockMachineState,
  steps: ReadonlyArray<{
    readonly event: Parameters<typeof transitionDock>[1];
    readonly env?: DockEnv;
  }>,
  defaultEnv: DockEnv = WIDE,
) {
  let state = initial;
  const allEffects: Array<ReturnType<typeof transitionDock>['effects']> = [];
  for (const step of steps) {
    const res = transitionDock(state, step.event, step.env ?? defaultEnv);
    state = res.state;
    allEffects.push(res.effects);
  }
  return { state, allEffects };
}

describe('panel-machine (конечный автомат дока)', () => {
  it('1) 0 -> 1 панель (user): кладёт ровно 1 слот истории; закрытие возвращает назад', () => {
    const openRes = transitionDock(
      createInitialDockState(),
      { type: 'OPEN', id: 'filters', side: 'left', width: '22rem', origin: 'user' },
      WIDE,
    );
    expect(openRes.state.left.status).toBe('open');
    expect(openRes.state.left.activeId).toBe('filters');
    expect(openRes.state.historyDepth).toBe(1);
    expect(openRes.state.historyOwned).toBe(true);
    expect(openRes.effects).toEqual([{ type: 'history-push', hash: null }]);

    const closeRes = transitionDock(
      openRes.state,
      { type: 'CLOSE', side: 'left', reason: 'button' },
      WIDE,
    );
    expect(closeRes.state.left.status).toBe('closed');
    expect(closeRes.state.left.lastActiveId).toBe('filters');
    expect(closeRes.state.historyDepth).toBe(0);
    expect(closeRes.state.historyOwned).toBe(false);
    expect(closeRes.effects).toEqual([
      { type: 'notify-close', ids: ['filters'] },
      { type: 'history-back' },
    ]);
  });

  it('2) смена 3 панелей на одной стороне (swap): перетекание ширины + replaceState, а 1 шаг Назад закрывает док', () => {
    const { state, allEffects } = run(createInitialDockState(), [
      { event: { type: 'OPEN', id: 'nav', side: 'left', width: '20rem', origin: 'user' } },
      { event: { type: 'OPEN', id: 'filters', side: 'left', width: '24rem', origin: 'user' } },
      {
        event: {
          type: 'OPEN',
          id: 'card',
          side: 'left',
          width: '27.5rem',
          origin: 'user',
          hash: '#d=dog:mars',
        },
      },
    ]);

    expect(state.left.activeId).toBe('card');
    expect(state.left.swapFromWidth).toBe('24rem');
    expect(state.left.supersededId).toBe('filters');
    expect(state.historyDepth).toBe(1);
    expect(state.activeHash).toBe('#d=dog:mars');

    expect(allEffects[0]).toEqual([{ type: 'history-push', hash: null }]);
    expect(allEffects[1]).toEqual([
      { type: 'notify-close', ids: ['nav'] },
      { type: 'history-replace', hash: null },
    ]);
    expect(allEffects[2]).toEqual([
      { type: 'notify-close', ids: ['filters'] },
      { type: 'history-replace', hash: '#d=dog:mars' },
    ]);

    // 1 нажатие Назад закрывает док полностью и не листает filters/nav.
    const back = transitionDock(state, { type: 'POPSTATE', hash: null }, WIDE);
    expect(back.state.left.status).toBe('closed');
    expect(back.state.historyDepth).toBe(0);
    expect(back.state.activeHash).toBeNull();
    expect(back.effects).toEqual([{ type: 'notify-close', ids: ['card'] }]);
  });

  it('3) открыта карточка #d=dog:mars -> открыли обычную панель на той же стороне: снимает hash через replaceState без history.back()', () => {
    const { state, allEffects } = run(createInitialDockState(), [
      {
        event: {
          type: 'OPEN',
          id: 'dog',
          side: 'left',
          width: '27.5rem',
          origin: 'user',
          hash: '#d=dog:mars',
        },
      },
      { event: { type: 'OPEN', id: 'filters', side: 'left', width: '22rem', origin: 'user' } },
    ]);

    expect(state.left.activeId).toBe('filters');
    expect(state.activeHash).toBeNull();
    expect(state.historyDepth).toBe(1);
    expect(allEffects[1]).toEqual([
      { type: 'notify-close', ids: ['dog'] },
      { type: 'history-replace', hash: null },
    ]);
  });

  it('4) прямой вход по #d=dog:mars (origin: initial): смена собаки делает replaceState, закрытие убирает hash без history.back()', () => {
    const { state, allEffects } = run(createInitialDockState(), [
      {
        event: {
          type: 'OPEN',
          id: 'dog',
          side: 'left',
          width: '27.5rem',
          origin: 'initial',
          hash: '#d=dog:mars',
        },
      },
      {
        event: {
          type: 'OPEN',
          id: 'dog',
          side: 'left',
          width: '27.5rem',
          origin: 'user',
          hash: '#d=dog:ares',
        },
      },
      { event: { type: 'CLOSE', side: 'left', reason: 'button' } },
    ]);

    expect(allEffects[0]).toEqual([]);
    expect(allEffects[1]).toEqual([{ type: 'history-replace', hash: '#d=dog:ares' }]);
    expect(allEffects[2]).toEqual([
      { type: 'notify-close', ids: ['dog'] },
      { type: 'history-replace', hash: null, clearOwner: true },
    ]);
    expect(state.left.status).toBe('closed');
    expect(state.activeHash).toBeNull();
  });

  it('5) широкий экран (squeeze): обе стороны открыты рядом, закрытие первой не вызывает history.back(), второй - вызывает', () => {
    const { state: both } = run(createInitialDockState(), [
      { event: { type: 'OPEN', id: 'filters', side: 'left', width: '22rem', origin: 'user' } },
      { event: { type: 'OPEN', id: 'catalog', side: 'right', width: '22rem', origin: 'user' } },
    ]);
    expect(both.left.status).toBe('open');
    expect(both.right.status).toBe('open');
    expect(both.layout).toBe('squeeze');
    expect(both.historyDepth).toBe(1);

    const closeRight = transitionDock(
      both,
      { type: 'CLOSE', side: 'right', reason: 'button' },
      WIDE,
    );
    expect(closeRight.state.left.status).toBe('open');
    expect(closeRight.state.right.status).toBe('closed');
    expect(closeRight.state.historyDepth).toBe(1);
    expect(closeRight.effects).toEqual([{ type: 'notify-close', ids: ['catalog'] }]);

    const closeLeft = transitionDock(
      closeRight.state,
      { type: 'CLOSE', side: 'left', reason: 'button' },
      WIDE,
    );
    expect(closeLeft.state.left.status).toBe('closed');
    expect(closeLeft.state.historyDepth).toBe(0);
    expect(closeLeft.effects).toEqual([
      { type: 'notify-close', ids: ['filters'] },
      { type: 'history-back' },
    ]);
  });

  it.each([
    {
      name: 'планшет 1200px (центр < 640px при двух панелях)',
      env: TABLET_SQUEEZE_ONE,
      expectedLayout: 'squeeze' as const,
    },
    { name: 'узкий экран 390px (overlay)', env: NARROW, expectedLayout: 'overlay' as const },
  ])(
    '6) $name: открытие второй стороны вытесняет первую (yield) без history.back()',
    ({ env, expectedLayout }) => {
      const { state, allEffects } = run(
        createInitialDockState(expectedLayout),
        [
          { event: { type: 'OPEN', id: 'filters', side: 'left', width: '22rem', origin: 'user' } },
          { event: { type: 'OPEN', id: 'catalog', side: 'right', width: '22rem', origin: 'user' } },
        ],
        env,
      );
      expect(state.left.status).toBe('closed');
      expect(state.right.status).toBe('open');
      expect(state.layout).toBe(expectedLayout);
      expect(state.historyDepth).toBe(1);
      expect(allEffects[1]).toEqual([{ type: 'notify-close', ids: ['filters'] }]);
    },
  );

  it('7) сужение окна при двух открытых панелях (VIEWPORT_SETTLED): уступает открытая раньше', () => {
    const { state: both } = run(createInitialDockState(), [
      { event: { type: 'OPEN', id: 'filters', side: 'left', width: '22rem', origin: 'user' } },
      { event: { type: 'OPEN', id: 'catalog', side: 'right', width: '22rem', origin: 'user' } },
    ]);
    const shrunk = transitionDock(both, { type: 'VIEWPORT_SETTLED' }, TABLET_SQUEEZE_ONE);
    expect(shrunk.state.left.status).toBe('closed');
    expect(shrunk.state.right.status).toBe('open');
    expect(shrunk.state.layout).toBe('squeeze');
    expect(shrunk.effects).toEqual([{ type: 'notify-close', ids: ['filters'] }]);
  });

  it.each([
    {
      name: 'в squeeze клик мимо (keepOpenOnDesktop=true) игнорируется',
      env: WIDE,
      reason: 'outside' as const,
      keepOpenOnDesktop: true,
      shouldClose: false,
    },
    {
      name: 'в squeeze клик мимо (keepOpenOnDesktop=false) закрывает',
      env: WIDE,
      reason: 'outside' as const,
      keepOpenOnDesktop: false,
      shouldClose: true,
    },
    {
      name: 'в overlay клик мимо закрывает даже при keepOpenOnDesktop=true',
      env: NARROW,
      reason: 'outside' as const,
      keepOpenOnDesktop: true,
      shouldClose: true,
    },
    {
      name: 'в squeeze клик по ссылке в дереве держит панель открытой',
      env: WIDE,
      reason: 'link' as const,
      keepOpenOnDesktop: true,
      shouldClose: false,
    },
    {
      name: 'в overlay клик по ссылке в дереве закрывает панель',
      env: NARROW,
      reason: 'link' as const,
      keepOpenOnDesktop: true,
      shouldClose: true,
    },
    {
      name: 'свайп закрывает в squeeze (широкий сенсорный экран)',
      env: WIDE,
      reason: 'swipe' as const,
      keepOpenOnDesktop: true,
      shouldClose: true,
    },
    {
      name: 'свайп закрывает в overlay (узкий сенсорный экран)',
      env: NARROW,
      reason: 'swipe' as const,
      keepOpenOnDesktop: true,
      shouldClose: true,
    },
    {
      name: 'Escape при открытом модале (лайтбокс) игнорируется',
      env: { ...WIDE, modalOpen: true },
      reason: 'escape' as const,
      keepOpenOnDesktop: true,
      shouldClose: false,
    },
    {
      name: 'Escape без модала закрывает панель',
      env: WIDE,
      reason: 'escape' as const,
      keepOpenOnDesktop: true,
      shouldClose: true,
    },
  ])('8) матрица закрытия: $name', ({ env, reason, keepOpenOnDesktop, shouldClose }) => {
    const opened = transitionDock(
      createInitialDockState(env.desktop ? 'squeeze' : 'overlay'),
      { type: 'OPEN', id: 'nav', side: 'left', width: '22rem', origin: 'user' },
      env,
    );
    const res = transitionDock(
      opened.state,
      { type: 'CLOSE', side: 'left', reason, keepOpenOnDesktop },
      env,
    );
    expect(res.state.left.status).toBe(shouldClose ? 'closed' : 'open');
  });

  it('9) переход по <Link> (ROUTE_CHANGE): в squeeze остаётся открытой и сбрасывает historyOwned (чтобы крестик не откинул на прошлую страницу)', () => {
    const opened = transitionDock(
      createInitialDockState(),
      { type: 'OPEN', id: 'nav', side: 'left', width: '22rem', origin: 'user' },
      WIDE,
    );
    const routed = transitionDock(
      opened.state,
      { type: 'ROUTE_CHANGE', pathname: '/blog/video-block' },
      WIDE,
    );
    expect(routed.state.left.status).toBe('open');
    expect(routed.state.historyOwned).toBe(false);
    expect(routed.state.historyDepth).toBe(0);

    // Последующий крестик на новой странице закрывает панель БЕЗ history.back().
    const closed = transitionDock(
      routed.state,
      { type: 'CLOSE', side: 'left', reason: 'button' },
      WIDE,
    );
    expect(closed.state.left.status).toBe('closed');
    expect(closed.effects).toEqual([{ type: 'notify-close', ids: ['nav'] }]);
  });

  it('10) переход по <Link> (ROUTE_CHANGE) в overlay закрывает перекрывающую панель', () => {
    const opened = transitionDock(
      createInitialDockState('overlay'),
      { type: 'OPEN', id: 'nav', side: 'left', width: '22rem', origin: 'user' },
      NARROW,
    );
    const routed = transitionDock(
      opened.state,
      { type: 'ROUTE_CHANGE', pathname: '/blog/video-block' },
      NARROW,
    );
    expect(routed.state.left.status).toBe('closed');
    expect(routed.effects).toEqual([{ type: 'notify-close', ids: ['nav'] }]);
  });

  it('11) закрытие вытесненной панели (устаревший id) не трогает нового владельца стороны', () => {
    const { state } = run(createInitialDockState(), [
      { event: { type: 'OPEN', id: 'nav', side: 'left', width: '20rem', origin: 'user' } },
      { event: { type: 'OPEN', id: 'filters', side: 'left', width: '24rem', origin: 'user' } },
    ]);
    const staleClose = transitionDock(
      state,
      { type: 'CLOSE', side: 'left', id: 'nav', reason: 'unmount' },
      WIDE,
    );
    expect(staleClose.state.left.activeId).toBe('filters');
    expect(staleClose.state.left.status).toBe('open');
    expect(staleClose.effects).toEqual([]);
  });

  it('12) DetailDrawer открытый через openDetail (origin: hash, externalHistoryOwned: true) перенимает владение без второго push и чисто свапается на обычную панель', () => {
    const { state, allEffects } = run(createInitialDockState(), [
      {
        event: {
          type: 'OPEN',
          id: 'dog',
          side: 'left',
          width: '27.5rem',
          origin: 'hash',
          hash: '#d=dog:mars',
          externalHistoryOwned: true,
        },
      },
      { event: { type: 'OPEN', id: 'filters', side: 'left', width: '22rem', origin: 'user' } },
      { event: { type: 'CLOSE', side: 'left', reason: 'button' } },
    ]);

    expect(allEffects[0]).toEqual([]);
    expect(allEffects[1]).toEqual([
      { type: 'notify-close', ids: ['dog'] },
      { type: 'history-replace', hash: null },
    ]);
    expect(allEffects[2]).toEqual([
      { type: 'notify-close', ids: ['filters'] },
      { type: 'history-back' },
    ]);
    expect(state.left.status).toBe('closed');
    expect(state.historyDepth).toBe(0);
  });

  it('13) переход по ссылке внутри панели в overlay (reason: link) закрывает панель БЕЗ history.back(), чтобы не отменять навигацию', () => {
    const opened = transitionDock(
      createInitialDockState('overlay'),
      { type: 'OPEN', id: 'nav', side: 'left', width: '22rem', origin: 'user' },
      NARROW,
    );
    expect(opened.state.historyOwned).toBe(true);

    const closed = transitionDock(
      opened.state,
      { type: 'CLOSE', side: 'left', reason: 'link' },
      NARROW,
    );
    expect(closed.state.left.status).toBe('closed');
    expect(closed.state.historyOwned).toBe(false);
    expect(closed.state.historyDepth).toBe(0);
    expect(closed.effects).toEqual([{ type: 'notify-close', ids: ['nav'] }]);
  });

  it('14) POPSTATE(hash: null) от клика по #anchor НЕ закрывает пристыкованную панель с manageHistory: false', () => {
    const opened = transitionDock(
      createInitialDockState(),
      {
        type: 'OPEN',
        id: 'context-nav',
        side: 'left',
        width: '16rem',
        origin: 'initial',
        manageHistory: false,
      },
      WIDE,
    );
    expect(opened.state.left.status).toBe('open');

    const afterAnchorPop = transitionDock(opened.state, { type: 'POPSTATE', hash: null }, WIDE);
    expect(afterAnchorPop.state.left.status).toBe('open');
    expect(afterAnchorPop.state.left.activeId).toBe('context-nav');
    expect(afterAnchorPop.effects).toEqual([]);
  });

  it('15) [DOCK-T4] закрытие панели с manageHistory=true при открытой соседней с manageHistory=false сразу освобождает историю (соседняя не дёргает back)', () => {
    const step1 = transitionDock(
      createInitialDockState(),
      { type: 'OPEN', id: 'filters', side: 'left', width: '22rem', origin: 'user' },
      WIDE,
    );
    expect(step1.state.historyOwned).toBe(true);
    expect(step1.state.historyDepth).toBe(1);

    const step2 = transitionDock(
      step1.state,
      {
        type: 'OPEN',
        id: 'context-nav',
        side: 'right',
        width: '22rem',
        origin: 'user',
        manageHistory: false,
      },
      WIDE,
    );
    expect(step2.state.historyOwned).toBe(true);

    // Закрываем левую (manageHistory: true): правая не владеет историей -> history-back сразу здесь.
    const step3 = transitionDock(
      step2.state,
      { type: 'CLOSE', side: 'left', reason: 'button' },
      WIDE,
    );
    expect(step3.state.left.status).toBe('closed');
    expect(step3.state.right.status).toBe('open');
    expect(step3.state.historyOwned).toBe(false);
    expect(step3.state.historyDepth).toBe(0);
    expect(step3.effects).toContainEqual({ type: 'history-back' });

    // Закрываем оставшуюся правую (manageHistory: false): history-back НЕ вызывается.
    const step4 = transitionDock(
      step3.state,
      { type: 'CLOSE', side: 'right', reason: 'button' },
      WIDE,
    );
    expect(step4.state.right.status).toBe('closed');
    expect(step4.effects).not.toContainEqual({ type: 'history-back' });
  });
});
