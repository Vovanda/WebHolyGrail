import { describe, expect, it, vi } from 'vitest';

import {
  createPanelHistoryController,
  isOwnedPanelHistoryState,
  type WindowHistoryEnv,
} from './panel-history';

function createFakeEnv(
  initial: {
    pathname?: string;
    search?: string;
    hash?: string;
    state?: unknown;
    scrollX?: number;
    scrollY?: number;
  } = {},
) {
  const stack: Array<{ state: unknown; url: string }> = [
    {
      state: initial.state ?? { __NA: true, tree: ['root'] },
      url: `${initial.pathname ?? '/shop'}${initial.search ?? ''}${initial.hash ?? ''}`,
    },
  ];
  let idx = 0;
  const listeners = new Map<string, Set<{ fn: EventListener; once: boolean }>>();
  const scrollTo = vi.fn();

  const parseUrl = (url: string) => {
    if (url.startsWith('#')) {
      const cur = stack[idx]!.url.split('#')[0] ?? '/shop';
      return `${cur}${url}`;
    }
    return url;
  };

  const currentParts = () => {
    const raw = stack[idx]!.url;
    const hashIdx = raw.indexOf('#');
    const withoutHash = hashIdx >= 0 ? raw.slice(0, hashIdx) : raw;
    const hash = hashIdx >= 0 ? raw.slice(hashIdx) : '';
    const qIdx = withoutHash.indexOf('?');
    return {
      pathname: qIdx >= 0 ? withoutHash.slice(0, qIdx) : withoutHash,
      search: qIdx >= 0 ? withoutHash.slice(qIdx) : '',
      hash,
    };
  };

  const dispatch = (type: string) => {
    const set = listeners.get(type);
    if (!set) return;
    for (const item of Array.from(set)) {
      if (item.once) set.delete(item);
      item.fn(new Event(type));
    }
  };

  const env: WindowHistoryEnv = {
    history: {
      get state() {
        return stack[idx]!.state;
      },
      get length() {
        return stack.length;
      },
      scrollRestoration: 'auto',
      pushState(data, _unused, url) {
        stack.splice(idx + 1);
        stack.push({ state: data, url: parseUrl(String(url ?? stack[idx]!.url)) });
        idx = stack.length - 1;
      },
      replaceState(data, _unused, url) {
        stack[idx] = { state: data, url: parseUrl(String(url ?? stack[idx]!.url)) };
      },
      back() {
        if (idx > 0) {
          idx -= 1;
          dispatch('popstate');
        }
      },
    },
    get location() {
      return currentParts();
    },
    scrollX: initial.scrollX ?? 0,
    scrollY: initial.scrollY ?? 420,
    scrollTo,
    addEventListener(type, fn, opts) {
      const set = listeners.get(type) ?? new Set();
      set.add({ fn, once: Boolean(opts?.once) });
      listeners.set(type, set);
    },
    removeEventListener(type, fn) {
      const set = listeners.get(type);
      if (!set) return;
      for (const item of set) {
        if (item.fn === fn) set.delete(item);
      }
    },
    requestAnimationFrame(cb) {
      cb();
      return 1;
    },
  };

  return { env, stack, getIndex: () => idx, scrollTo };
}

describe('panel-history', () => {
  it('push сохраняет поля Next.js в history.state, replace обновляет без роста стека, back возвращает и восстанавливает scroll', () => {
    const fake = createFakeEnv({ pathname: '/shop', scrollY: 650 });
    const ctrl = createPanelHistoryController(fake.env);

    ctrl.push(null);
    expect(fake.stack).toHaveLength(2);
    expect(isOwnedPanelHistoryState(fake.env.history.state)).toBe(true);
    expect((fake.env.history.state as Record<string, unknown>)['__NA']).toBe(true);
    expect(fake.env.location.pathname).toBe('/shop');

    ctrl.replace('#d=dog:mars');
    expect(fake.stack).toHaveLength(2);
    expect(fake.env.location.hash).toBe('#d=dog:mars');
    expect((fake.env.history.state as Record<string, unknown>)['d']).toBe('dog:mars');

    ctrl.back();
    expect(fake.getIndex()).toBe(0);
    expect(fake.scrollTo).toHaveBeenCalledWith({ left: 0, top: 650, behavior: 'instant' });
    expect(fake.env.history.scrollRestoration).toBe('auto');
    expect(ctrl.consumePendingSelfBack()).toBe(true);
    expect(ctrl.consumePendingSelfBack()).toBe(false);
  });

  it('back не уводит со страницы, если текущая запись не принадлежит доку (например после перехода по <Link>)', () => {
    const fake = createFakeEnv({ pathname: '/blog/post', state: { __NA: true } });
    const ctrl = createPanelHistoryController(fake.env);
    // Стек длины 2, но текущая запись - чужая (Next.js навигация).
    fake.env.history.pushState({ __NA: true, route: '/blog/post-2' }, '', '/blog/post-2');
    expect(fake.getIndex()).toBe(1);

    ctrl.back();
    expect(fake.getIndex()).toBe(1);
    expect(fake.env.location.pathname).toBe('/blog/post-2');
  });

  it('back на прямой ссылке #d=dog:mars без владения историей просто снимает hash через replaceState', () => {
    const fake = createFakeEnv({
      pathname: '/catalog',
      hash: '#d=dog:mars',
      state: { __NA: true },
    });
    const ctrl = createPanelHistoryController(fake.env);

    ctrl.back();
    expect(fake.getIndex()).toBe(0);
    expect(fake.env.location.hash).toBe('');
    expect(fake.env.location.pathname).toBe('/catalog');
  });

  it('back при history.length <= 1 (дубликат вкладки с owned state) делает replaceState без зависшего pendingSelfBacks', () => {
    const fake = createFakeEnv({
      pathname: '/catalog',
      hash: '#d=dog:mars',
      state: { __NA: true, d: 'dog:mars' },
    });
    const ctrl = createPanelHistoryController(fake.env);

    ctrl.back();
    expect(fake.getIndex()).toBe(0);
    expect(fake.env.location.hash).toBe('');
    expect(isOwnedPanelHistoryState(fake.env.history.state)).toBe(false);
    expect(ctrl.consumePendingSelfBack()).toBe(false);
    expect(fake.env.history.scrollRestoration).toBe('auto');
  });
});
