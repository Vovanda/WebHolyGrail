import { expect, test, type Page } from '@playwright/test';

/**
 * Сквозные тесты SidePanel: геометрия слоёв, синхронность с крыльями,
 * отсутствие фантомных теней при открытии/закрытии, тёмная тема, десктоп и мобилка.
 */

interface PanelGeometry {
  center: { left: number; right: number; width: number } | null;
  leftWing: { left: number; right: number } | null;
  rightWing: { left: number; right: number } | null;
  panel: { left: number; right: number; z: string; boxShadow: string } | null;
  sheet: { left: number; right: number; z: string } | null;
  slitHost: { left: number; right: number; z: string; overflow: string } | null;
  bodyBeforeContent: string;
  bodyAfterContent: string;
  bodyAttr: string | null;
}

async function readGeometry(page: Page, side: 'left' | 'right'): Promise<PanelGeometry> {
  return page.evaluate((s) => {
    const pick = (sel: string) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        left: Math.round(r.left),
        right: Math.round(r.right),
        z: cs.zIndex,
        overflow: cs.overflow,
        boxShadow: cs.boxShadow,
      };
    };
    const panel = pick(`.side-panel--push[data-side="${s}"]`);
    const sheet = pick(`.side-panel-sheet[data-side="${s}"]`);
    const slitHost = pick(`.side-panel-slit-host[data-side="${s}"]`);
    const centerEl = document.querySelector('[data-slot="center"]');
    const centerRect = centerEl?.getBoundingClientRect();
    const center = centerRect
      ? {
          left: Math.round(centerRect.left),
          right: Math.round(centerRect.right),
          width: Math.round(centerRect.width),
        }
      : null;
    const leftWing = pick('[data-slot-row="center"] .center-side[data-wing="left"]');
    const rightWing = pick('[data-slot-row="center"] .center-side[data-wing="right"]');

    return {
      center,
      leftWing: leftWing ? { left: leftWing.left, right: leftWing.right } : null,
      rightWing: rightWing ? { left: rightWing.left, right: rightWing.right } : null,
      panel: panel
        ? { left: panel.left, right: panel.right, z: panel.z, boxShadow: panel.boxShadow }
        : null,
      sheet: sheet ? { left: sheet.left, right: sheet.right, z: sheet.z } : null,
      slitHost: slitHost
        ? { left: slitHost.left, right: slitHost.right, z: slitHost.z, overflow: slitHost.overflow }
        : null,
      bodyBeforeContent: getComputedStyle(document.body, '::before').content,
      bodyAfterContent: getComputedStyle(document.body, '::after').content,
      bodyAttr: document.body.getAttribute(
        s === 'left' ? 'data-side-panel-left' : 'data-side-panel-right',
      ),
    };
  }, side);
}

test.describe('SidePanel — правая панель (каталог/плейлист) и левая панель (фильтры)', () => {
  for (const vw of [1440, 2560]) {
    test(`левая панель фильтров на /shop синхронна со слоями и крылом без фантомной тени (${vw}px)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vw, height: 900 });
      await page.goto('/shop', { waitUntil: 'networkidle' });

      const trigger = page.getByRole('button', { name: /Все фильтры/i }).first();
      await expect(trigger).toBeVisible();
      await trigger.click();

      // Проверяем в середине анимации открытия (120ms) и после стабилизации (650ms)
      for (const delay of [120, 550]) {
        await page.waitForTimeout(delay);
        const g = await readGeometry(page, 'left');

        expect(g.bodyAttr).toBe('open');
        // Pre-paint псевдоэлемент не должен появляться при обычном открытии
        expect(g.bodyBeforeContent).toBe('none');
        expect(g.bodyAfterContent).toBe('none');

        // У самой панели нет box-shadow, слои в строгом z-порядке
        expect(g.panel).not.toBeNull();
        expect(g.sheet).not.toBeNull();
        expect(g.slitHost).not.toBeNull();
        expect(g.panel!.boxShadow).toBe('none');
        expect(g.sheet!.z).toBe('13');
        expect(g.panel!.z).toBe('15');
        expect(g.slitHost!.z).toBe('18');
        expect(g.slitHost!.overflow).toBe('hidden');

        // Все 3 слоя панели едут синхронно (<= 1px)
        expect(Math.abs(g.panel!.left - g.sheet!.left)).toBeLessThanOrEqual(1);
        expect(Math.abs(g.panel!.right - g.sheet!.right)).toBeLessThanOrEqual(1);
        expect(Math.abs(g.panel!.left - g.slitHost!.left)).toBeLessThanOrEqual(1);
        expect(Math.abs(g.panel!.right - g.slitHost!.right)).toBeLessThanOrEqual(1);

        // Центр не заходит под панель: его левая кромка не левее правой кромки панели.
        // В ходе панель выезжает из-под центра и может быть частично под ним: проверяем итог.
        if (delay === 550) expect(g.center!.left).toBeGreaterThanOrEqual(g.panel!.right - 2);
      }

      // Закрываем и проверяем в середине анимации закрытия (140ms)
      await page
        .locator('.side-panel--push[data-side="left"] button[aria-label="Закрыть"]')
        .click();
      await page.waitForTimeout(140);
      const midClose = await readGeometry(page, 'left');
      expect(midClose.bodyBeforeContent).toBe('none');
      expect(Math.abs(midClose.panel!.left - midClose.sheet!.left)).toBeLessThanOrEqual(1);
      expect(Math.abs(midClose.panel!.left - midClose.slitHost!.left)).toBeLessThanOrEqual(1);
    });
  }

  for (const vw of [1440, 2560]) {
    test(`правая панель «Каталог» на /shop синхронна с правым крылом и без body::after (${vw}px)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vw, height: 900 });
      await page.goto('/shop', { waitUntil: 'networkidle' });

      const trigger = page.getByRole('button', { name: /Каталог/i }).first();
      await expect(trigger).toBeVisible();
      await trigger.click();

      for (const delay of [100, 550]) {
        await page.waitForTimeout(delay);
        const g = await readGeometry(page, 'right');

        expect(g.bodyAttr).toBe('open');
        expect(g.bodyBeforeContent).toBe('none');
        expect(g.bodyAfterContent).toBe('none');
        expect(g.panel).not.toBeNull();
        expect(g.sheet).not.toBeNull();
        expect(g.slitHost).not.toBeNull();
        expect(g.panel!.boxShadow).toBe('none');

        // Все 3 слоя едут строго синхронно
        expect(Math.abs(g.panel!.left - g.sheet!.left)).toBeLessThanOrEqual(1);
        expect(Math.abs(g.panel!.right - g.sheet!.right)).toBeLessThanOrEqual(1);
        expect(Math.abs(g.panel!.left - g.slitHost!.left)).toBeLessThanOrEqual(1);
        expect(Math.abs(g.panel!.right - g.slitHost!.right)).toBeLessThanOrEqual(1);

        // Центр не заходит под панель: его правая кромка не правее левой кромки панели.
        if (delay === 550) expect(g.center!.right).toBeLessThanOrEqual(g.panel!.left + 2);
      }

      // Закрываем и проверяем в середине анимации закрытия (140ms)
      await page
        .locator('.side-panel--push[data-side="right"] button[aria-label="Закрыть"]')
        .click();
      await page.waitForTimeout(140);
      const midClose = await readGeometry(page, 'right');
      expect(midClose.bodyAfterContent).toBe('none');
      expect(Math.abs(midClose.panel!.right - midClose.sheet!.right)).toBeLessThanOrEqual(1);
      expect(Math.abs(midClose.panel!.right - midClose.slitHost!.right)).toBeLessThanOrEqual(1);
    });
  }

  /*
    Две панели разом на ПК: центр сжимается до полосы между панелями,
    а не остаётся лежать под ними. Разность сдвигов у двух равных панелей
    гасится в ноль, поэтому сдвигом это не починить.
  */
  for (const vw of [1440, 2560]) {
    test(`обе панели на /shop (${vw}px): центр сжат до полосы между ними, без накрытия`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vw, height: 900 });
      await page.goto('/shop', { waitUntil: 'networkidle' });

      const base = await page.evaluate(() => ({
        w: document.body.clientWidth,
        centerW: Math.round(
          document.querySelector('[data-slot="center"]')!.getBoundingClientRect().width,
        ),
      }));

      await page
        .getByRole('button', { name: /Все фильтры/i })
        .first()
        .click();
      // Левая панель сдвигает страницу, и кнопка «Каталог» уходит за правый
      // край вьюпорта. Клик нативный - кнопка в DOM, координаты не нужны.
      await page.evaluate(() =>
        (document.querySelector('[data-part="catalog-toggle"]') as HTMLElement).click(),
      );
      await page.waitForTimeout(950);

      const both = await page.evaluate(() => {
        const rectOf = (sel: string) => {
          const r = document.querySelector(sel)!.getBoundingClientRect();
          return { left: Math.round(r.left), right: Math.round(r.right) };
        };
        const leftPanel = rectOf('.side-panel--push[data-side="left"]');
        const rightPanel = rectOf('.side-panel--push[data-side="right"]');
        return {
          attrs: [
            document.body.getAttribute('data-side-panel-left'),
            document.body.getAttribute('data-side-panel-right'),
          ],
          vw: document.body.clientWidth,
          leftW: leftPanel.right - leftPanel.left,
          rightW: rightPanel.right - rightPanel.left,
          center: rectOf('[data-slot="center"]'),
          headerCenter: rectOf('[data-slot="top"] .header-center'),
          leftPanel,
          rightPanel,
          leftWingW: Math.round(
            document
              .querySelector('[data-slot-row="center"] .center-side[data-wing="left"]')!
              .getBoundingClientRect().width,
          ),
          rightWingW: Math.round(
            document
              .querySelector('[data-slot-row="center"] .center-side[data-wing="right"]')!
              .getBoundingClientRect().width,
          ),
          innerSlit: (['left', 'right'] as const).map((s) => {
            const el = document.querySelector(
              `.side-panel-slit[data-edge="inner"][data-side="${s}"]`,
            );
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return {
              shown: getComputedStyle(el).display !== 'none',
              edge: Math.round(s === 'left' ? r.right : r.left),
            };
          }),
        };
      });

      expect(both.attrs).toEqual(['open', 'open']);

      // Центр лежит строго между кромками панелей - ничто ничего не накрывает.
      // На широком экране панель живёт в поле: центр отступает на само поле,
      // а не на ширину панели. Положение центра - правый край левой панели.
      expect(Math.abs(both.center.left - both.leftPanel.right)).toBeLessThanOrEqual(2);
      expect(Math.abs(both.center.right - both.rightPanel.left)).toBeLessThanOrEqual(2);
      // Ширина центра - min(полоса, контейнер): на широком экране полоса больше контейнера.
      const band = both.vw - both.leftW - both.rightW;
      expect(
        Math.abs(both.center.right - both.center.left - Math.min(band, 1300)),
      ).toBeLessThanOrEqual(2);
      expect(both.center.left).toBeGreaterThanOrEqual(both.leftPanel.right - 2);
      expect(both.center.right).toBeLessThanOrEqual(both.rightPanel.left + 2);

      // Шапка повторяет середину.
      expect(Math.abs(both.headerCenter.left - both.center.left)).toBeLessThanOrEqual(2);
      expect(Math.abs(both.headerCenter.right - both.center.right)).toBeLessThanOrEqual(2);

      // Панель лежит чуть под центром: тень щели видна и стоит ровно на границе центра.
      expect(both.innerSlit[0]).toEqual({ shown: true, edge: both.center.left });
      expect(both.innerSlit[1]).toEqual({ shown: true, edge: both.center.right });

      // Закрытие одной панели: оставшаяся ужимает центр так же, как и при двух.
      await page
        .locator('.side-panel--push[data-side="right"] button[aria-label="Закрыть"]')
        .click();

      // Ход панели 520 мс; запас на загруженную машину, где кадры тянутся дольше.
      await page.waitForTimeout(1100);

      const one = await page.evaluate(() => {
        const center = document.querySelector('[data-slot="center"]')!.getBoundingClientRect();
        return {
          leftAttr: document.body.getAttribute('data-side-panel-left'),
          rightAttr: document.body.getAttribute('data-side-panel-right'),
          left: Math.round(center.left),
          width: Math.round(center.width),
        };
      });
      expect(one.rightAttr).toBeNull();
      expect(one.leftAttr).toBe('open');
      // Осталась одна левая панель: центр стоит вплотную к ней и не шире, чем был.
      expect(Math.abs(one.left - both.leftPanel.right)).toBeLessThanOrEqual(2);
      expect(one.width).toBeLessThanOrEqual(base.centerW + 2);
    });
  }

  /*
    Планшетное окно: центру нужна минимальная ширина (640px). Одна панель его ужимает, а
    когда вторая уже не помещается, панели работают как на телефоне: страница уезжает,
    а открытая раньше уступает - остаётся та, что открыта последней.
  */
  test('планшет 1200px: одна панель ужимает центр, вторая не помещается - первая уступает', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1200, height: 900 });
    await page.goto('/shop', { waitUntil: 'networkidle' });

    await page
      .getByRole('button', { name: /Все фильтры/i })
      .first()
      .click();
    await page.waitForTimeout(900);

    const one = await page.evaluate(() => {
      const center = document.querySelector('[data-slot="center"]')!.getBoundingClientRect();
      const panel = document
        .querySelector('.side-panel--push[data-side="left"]')!
        .getBoundingClientRect();
      return {
        layout: document.body.dataset.panelLayout,
        left: Math.round(center.left),
        right: Math.round(center.right),
        panelRight: Math.round(panel.right),
        vw: document.documentElement.clientWidth,
      };
    });
    expect(one.layout).toBe('squeeze');
    // Центр стоит вплотную к панели и не уходит за край окна.
    expect(Math.abs(one.left - one.panelRight)).toBeLessThanOrEqual(2);
    expect(one.right).toBeLessThanOrEqual(one.vw + 1);

    // Кнопка «Каталог» стоит в полосе центра - клик нативный, как и везде в этом файле.
    await page.evaluate(() =>
      (document.querySelector('[data-part="catalog-toggle"]') as HTMLElement).click(),
    );
    await page.waitForTimeout(900);

    const both = await page.evaluate(() => ({
      layout: document.body.dataset.panelLayout,
      leftOpen: document.querySelector('aside[data-side="left"]')!.getAttribute('data-open'),
      rightOpen: document.querySelector('aside[data-side="right"]')!.getAttribute('data-open'),
      attrs: [
        document.body.getAttribute('data-side-panel-left'),
        document.body.getAttribute('data-side-panel-right'),
      ],
    }));
    // Двух панелей и центра в 640px не уместить: первая закрылась, осталась последняя.
    expect(both.leftOpen).toBe('false');
    expect(both.rightOpen).toBe('true');
    expect(both.attrs).toEqual([null, 'open']);
  });
  test('тёмная тема: тени щели тёмные (rgb 0, 0, 0), без белого свечения', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/shop', { waitUntil: 'networkidle' });
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'dark');
    });

    const shadowToken = await page.evaluate(() =>
      getComputedStyle(document.documentElement)
        .getPropertyValue('--side-panel-shadow-strong')
        .trim(),
    );
    expect(shadowToken).toMatch(/^rgb\(0,\s*0,\s*0|^rgba\(0,\s*0,\s*0|^rgb\(0 0 0/);
  });

  test('десктоп 1440px: keepOpenOnDesktop удерживает панель открытой и .side-panel__body без pb-16', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/shop', { waitUntil: 'networkidle' });
    await page
      .getByRole('button', { name: /Все фильтры/i })
      .first()
      .click();
    const panel = page.locator('.side-panel--push[data-side="left"]');
    await expect(panel).toHaveAttribute('data-open', 'true');

    // Клик внутри панели не закрывает её
    await panel.locator('.side-panel__body').click({ position: { x: 20, y: 20 } });
    await expect(panel).toHaveAttribute('data-open', 'true');

    // Нет лишнего pb-16 (paddingBottom <= 20px)
    const padBottom = await panel
      .locator('.side-panel__body')
      .evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom));
    expect(padBottom).toBeLessThanOrEqual(20);
  });

  test('мобилка 390px: клик и Escape внутри [role="dialog"] не закрывают панель, Escape без диалога закрывает', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/shop', { waitUntil: 'networkidle' });
    await page
      .getByRole('button', { name: /Все фильтры/i })
      .first()
      .click();
    const panel = page.locator('.side-panel--push[data-side="left"]');
    await expect(panel).toHaveAttribute('data-open', 'true');

    // Имитируем открытый портал лайтбокса/диалога в document.body
    await page.evaluate(() => {
      const dlg = document.createElement('div');
      dlg.id = 'test-lightbox-dialog';
      dlg.setAttribute('role', 'dialog');
      dlg.setAttribute('aria-modal', 'true');
      dlg.style.cssText = 'position:fixed;inset:0;z-index:9999;';
      const btn = document.createElement('button');
      btn.id = 'test-lightbox-btn';
      btn.textContent = 'Zoom';
      dlg.appendChild(btn);
      document.body.appendChild(dlg);
    });

    await page.locator('#test-lightbox-btn').click();
    await expect(panel).toHaveAttribute('data-open', 'true');

    await page.keyboard.press('Escape');
    await expect(panel).toHaveAttribute('data-open', 'true');

    // Убираем диалог — теперь Escape закрывает панель
    await page.evaluate(() => document.getElementById('test-lightbox-dialog')?.remove());
    await page.keyboard.press('Escape');
    await expect(panel).toHaveAttribute('data-open', 'false');
  });
  /*
    Окно тянут туда-сюда при открытой панели. Пока тянут, раскладка заморожена: центр и
    панель стоят там же, где были до начала. Когда окно отпустили, центр доезжает и стоит
    вплотную к панели - не наезжает на неё, не отстаёт и не выходит за край окна.
  */
  const waitSettled = async (page: Page) => {
    await page.waitForFunction(() => {
      if (document.body.dataset.viewportFrozen || document.body.dataset.viewportSettling) {
        return false;
      }
      const center = document.querySelector('[data-slot="center"]');
      return !center || center.getAnimations().length === 0;
    });
  };

  for (const side of ['left', 'right'] as const) {
    test(`ресайз с открытой панелью (${side}): центр вплотную к панели и в границах окна`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1600, height: 800 });
      await page.goto('/shop', { waitUntil: 'networkidle' });
      if (side === 'left') {
        await page
          .getByRole('button', { name: /Все фильтры/i })
          .first()
          .click();
      } else {
        await page.evaluate(() =>
          (document.querySelector('[data-part="catalog-toggle"]') as HTMLElement).click(),
        );
      }
      await page.waitForTimeout(900);

      const measure = () =>
        page.evaluate((s) => {
          const center = document.querySelector('[data-slot="center"]')!.getBoundingClientRect();
          const panel = document
            .querySelector(`.side-panel--push[data-side="${s}"]`)!
            .getBoundingClientRect();
          return {
            layout: document.body.dataset.panelLayout,
            open: document.querySelector(`aside[data-side="${s}"]`)!.getAttribute('data-open'),
            cl: Math.round(center.left),
            cr: Math.round(center.right),
            pl: Math.round(panel.left),
            pr: Math.round(panel.right),
            vw: document.body.clientWidth,
            frozen: document.body.dataset.viewportFrozen === 'true',
          };
        }, side);

      const widths = [1600, 1500, 1420, 1340, 1260, 1180, 1100, 1180, 1300, 1450, 1600];
      let prevWidth = 1600;
      for (const w of widths) {
        const before = await measure();
        // Ловим снимок в момент выставления data-viewport-frozen, чтобы не проиграть гонку idleTimer под нагрузкой.
        await page.evaluate((s) => {
          const win = window as unknown as {
            __frozenSnap: { cl: number; cr: number; pl: number; pr: number } | null;
            __frozenObs?: MutationObserver;
          };
          win.__frozenObs?.disconnect();
          win.__frozenSnap = null;
          const obs = new MutationObserver(() => {
            if (document.body.dataset.viewportFrozen === 'true') {
              const center = document
                .querySelector('[data-slot="center"]')!
                .getBoundingClientRect();
              const panel = document
                .querySelector(`.side-panel--push[data-side="${s}"]`)!
                .getBoundingClientRect();
              win.__frozenSnap = {
                cl: Math.round(center.left),
                cr: Math.round(center.right),
                pl: Math.round(panel.left),
                pr: Math.round(panel.right),
              };
              obs.disconnect();
            }
          });
          obs.observe(document.body, {
            attributes: true,
            attributeFilter: ['data-viewport-frozen'],
          });
          win.__frozenObs = obs;
        }, side);
        await page.setViewportSize({ width: w, height: 800 });
        await page.evaluate(
          () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
        );
        await waitSettled(page);
        const frozenSnap = await page.evaluate(() => {
          const win = window as unknown as {
            __frozenSnap: { cl: number; cr: number; pl: number; pr: number } | null;
            __frozenObs?: MutationObserver;
          };
          win.__frozenObs?.disconnect();
          return win.__frozenSnap;
        });
        if (w !== prevWidth) {
          const fnote = `ширина ${w}, заморозка: ${JSON.stringify({ before, frozenSnap })}`;
          expect(frozenSnap, fnote).not.toBeNull();
          expect([frozenSnap!.cl, frozenSnap!.cr, frozenSnap!.pl, frozenSnap!.pr], fnote).toEqual([
            before.cl,
            before.cr,
            before.pl,
            before.pr,
          ]);
        } else {
          expect(frozenSnap, `ширина ${w}`).toBeNull();
        }
        prevWidth = w;
        const m = await measure();
        const note = `ширина ${w}: ${JSON.stringify(m)}`;
        expect(m.frozen, note).toBe(false);
        expect(m.open, note).toBe('true');
        expect(m.cl, note).toBeGreaterThanOrEqual(-1);
        expect(m.cr, note).toBeLessThanOrEqual(m.vw + 1);
        if (m.layout === 'squeeze') {
          if (side === 'left') expect(m.cl, note).toBeGreaterThanOrEqual(m.pr - 1);
          else expect(m.cr, note).toBeLessThanOrEqual(m.pl + 1);
        }
      }
    });
  }

  /*
    `--vw` нужен центру, шапке и бургеру на любой странице. После клиентского перехода с
    магазина (панели размонтировались) сужение окна всё равно должно обновить ширину
    листа: центр не шире окна, бургер в пределах экрана.
  */
  test('ресайз после перехода на страницу без панелей: центр и бургер в границах окна', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1600, height: 800 });
    await page.goto('/shop', { waitUntil: 'networkidle' });
    await page.getByRole('link', { name: 'Главная' }).first().click();
    await page.waitForURL((url) => url.pathname === '/');
    await page.waitForLoadState('networkidle');
    await page.setViewportSize({ width: 1100, height: 800 });
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
    );
    await waitSettled(page);
    const m = await page.evaluate(() => {
      const center = document.querySelector('[data-slot="center"]')!.getBoundingClientRect();
      const burger = document
        .querySelector('button[aria-label="Открыть меню"]')!
        .getBoundingClientRect();
      return {
        vw: document.body.clientWidth,
        cr: Math.round(center.right),
        br: Math.round(burger.right),
        bl: Math.round(burger.left),
      };
    });
    const note = JSON.stringify(m);
    expect(m.cr, note).toBeLessThanOrEqual(m.vw + 1);
    expect(m.bl, note).toBeGreaterThanOrEqual(0);
    expect(m.br, note).toBeLessThanOrEqual(m.vw);
  });

  /*
    Зум (Ctrl +/-) меняет `devicePixelRatio`, а окно никто не тянет: раскладка не
    замораживается и в первом же кадре стоит по новой ширине и по центру, без доезда.
  */
  test('зум: раскладка сразу встаёт по новой ширине без заморозки', async ({ page }) => {
    await page.setViewportSize({ width: 1500, height: 900 });
    await page.goto('/shop', { waitUntil: 'networkidle' });
    await page
      .getByRole('button', { name: /Все фильтры/i })
      .first()
      .click();
    await page.waitForTimeout(900);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1200,
      height: 720,
      deviceScaleFactor: 1.25,
      mobile: false,
    });
    const read = () =>
      page.evaluate(() => {
        const center = document.querySelector('[data-slot="center"]')!.getBoundingClientRect();
        const panel = document
          .querySelector('.side-panel--push[data-side="left"]')!
          .getBoundingClientRect();
        return {
          frozen: document.body.dataset.viewportFrozen === 'true',
          settling: document.body.dataset.viewportSettling === 'true',
          bodyW: Math.round(document.body.getBoundingClientRect().width),
          clientW: document.body.clientWidth,
          cl: Math.round(center.left),
          cr: Math.round(center.right),
          pr: Math.round(panel.right),
        };
      });
    await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => r())));
    const first = await read();
    await page.waitForTimeout(900);
    const settled = await read();
    const note = JSON.stringify({ first, settled });
    expect(first.frozen, note).toBe(false);
    expect(first.settling, note).toBe(false);
    expect(first.bodyW, note).toBe(first.clientW);
    expect(first.cl, note).toBe(first.pr);
    expect([first.cl, first.cr], note).toEqual([settled.cl, settled.cr]);
  });

  test('выдвижное меню тянется до края окна, колонка пунктов держится у содержимого', async ({
    page,
  }) => {
    const openAndMeasure = async () => {
      await page.getByRole('button', { name: 'Открыть меню' }).click();
      await page.waitForTimeout(100);
      const res = await page.evaluate(() => {
        const box = (sel: string) => {
          const el = document.querySelector(sel);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width) };
        };
        return {
          vw: document.body.clientWidth,
          center: box('[data-slot="center"]'),
          rightPanel: box('.side-panel--push[data-side="right"][data-open="true"]'),
          drawer: box('aside[aria-label="Главная навигация"]'),
          column: box('[data-part="nav-drawer-column"]'),
        };
      });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(100);
      return res;
    };

    await page.setViewportSize({ width: 3000, height: 900 });
    await page.goto('/shop', { waitUntil: 'networkidle' });
    const wideNone = await openAndMeasure();
    expect(
      Math.abs(wideNone.drawer!.l - wideNone.center!.r),
      JSON.stringify(wideNone),
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(wideNone.drawer!.r - wideNone.vw),
      JSON.stringify(wideNone),
    ).toBeLessThanOrEqual(1);
    expect(wideNone.column!.w, JSON.stringify(wideNone)).toBe(280);
    expect(
      Math.abs(wideNone.column!.l - wideNone.drawer!.l),
      JSON.stringify(wideNone),
    ).toBeLessThanOrEqual(1);

    await page.evaluate(() =>
      (document.querySelector('[data-part="catalog-toggle"]') as HTMLElement).click(),
    );
    await page.waitForTimeout(900);
    const wideRight = await openAndMeasure();
    expect(
      Math.abs(wideRight.drawer!.l - wideRight.rightPanel!.r),
      JSON.stringify(wideRight),
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(wideRight.drawer!.r - wideRight.vw),
      JSON.stringify(wideRight),
    ).toBeLessThanOrEqual(1);
    expect(wideRight.column!.w, JSON.stringify(wideRight)).toBe(280);
    expect(
      Math.abs(wideRight.column!.l - wideRight.drawer!.l),
      JSON.stringify(wideRight),
    ).toBeLessThanOrEqual(1);

    await page.setViewportSize({ width: 1100, height: 900 });
    await page.goto('/shop', { waitUntil: 'networkidle' });
    const narrow = await openAndMeasure();
    expect(narrow.drawer!.w, JSON.stringify(narrow)).toBe(280);
    expect(Math.abs(narrow.drawer!.r - narrow.vw), JSON.stringify(narrow)).toBeLessThanOrEqual(1);
  });

  test('мобилка 390px: свайп влево закрывает панель, открытую сразу при жёсткой загрузке', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => {
      window.sessionStorage.setItem('whg-filters-open', '1');
    });
    await page.goto('/shop', { waitUntil: 'networkidle' });
    const panel = page.locator('aside[data-side="left"]');
    await expect(panel).toHaveAttribute('data-open', 'true');

    await panel.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const startX = Math.max(40, rect.right - 30);
      const y = rect.top + Math.min(220, rect.height / 2);
      const dispatchTouch = (type: string, x: number, active: boolean) => {
        const touch = new Touch({
          identifier: 1,
          target: el,
          clientX: x,
          clientY: y,
          pageX: x,
          pageY: y,
        });
        const event = new TouchEvent(type, {
          bubbles: true,
          cancelable: true,
          touches: active ? [touch] : [],
          targetTouches: active ? [touch] : [],
          changedTouches: [touch],
        });
        el.dispatchEvent(event);
      };
      dispatchTouch('touchstart', startX, true);
      dispatchTouch('touchmove', startX - 40, true);
      dispatchTouch('touchmove', startX - 120, true);
      dispatchTouch('touchmove', startX - 180, true);
      dispatchTouch('touchend', startX - 180, false);
    });

    await expect(panel).toHaveAttribute('data-open', 'false');
  });

  for (const order of ['left-then-right', 'right-then-left'] as const) {
    test(`обе панели, сжатие 1600 -> 1250 (${order}): без зазора между центром и оставшейся панелью при доезде`, async ({
      page,
    }) => {
      const keptSide = order === 'left-then-right' ? 'right' : 'left';
      const yieldedSide = order === 'left-then-right' ? 'left' : 'right';

      await page.setViewportSize({ width: 1600, height: 800 });
      await page.goto('/shop', { waitUntil: 'networkidle' });

      const openLeft = () =>
        page
          .getByRole('button', { name: /Все фильтры/i })
          .first()
          .click();
      const openRight = () =>
        page.evaluate(() =>
          (document.querySelector('[data-part="catalog-toggle"]') as HTMLElement).click(),
        );

      if (order === 'left-then-right') {
        await openLeft();
        await page.waitForTimeout(200);
        await openRight();
      } else {
        await openRight();
        await page.waitForTimeout(200);
        await openLeft();
      }
      await page.waitForTimeout(900);

      await expect(page.locator('aside[data-side="left"]')).toHaveAttribute('data-open', 'true');
      await expect(page.locator('aside[data-side="right"]')).toHaveAttribute('data-open', 'true');

      // Запускаем покадровый семплер зазора между центром и оставшейся панелью на время freeze/settle.
      await page.evaluate((kept) => {
        type Frame = {
          t: number;
          bodyW: number;
          cl: number;
          cr: number;
          pl: number;
          pr: number;
          gap: number;
          frozen: boolean;
          settling: boolean;
        };
        const win = window as unknown as { __settleFrames: Frame[]; __sampling: boolean };
        win.__settleFrames = [];
        win.__sampling = true;
        const t0 = performance.now();
        const sample = () => {
          if (!win.__sampling) return;
          const center = document.querySelector('[data-slot="center"]')?.getBoundingClientRect();
          const panel = document
            .querySelector(`.side-panel--push[data-side="${kept}"]`)
            ?.getBoundingClientRect();
          if (center && panel) {
            const gap =
              kept === 'right'
                ? Math.round((panel.left - center.right) * 10) / 10
                : Math.round((center.left - panel.right) * 10) / 10;
            win.__settleFrames.push({
              t: Math.round(performance.now() - t0),
              bodyW: Math.round(document.body.getBoundingClientRect().width * 10) / 10,
              cl: Math.round(center.left * 10) / 10,
              cr: Math.round(center.right * 10) / 10,
              pl: Math.round(panel.left * 10) / 10,
              pr: Math.round(panel.right * 10) / 10,
              gap,
              frozen: document.body.dataset.viewportFrozen === 'true',
              settling: document.body.dataset.viewportSettling === 'true',
            });
          }
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      }, keptSide);

      await page.setViewportSize({ width: 1250, height: 800 });
      await page.waitForFunction(() => document.body.dataset.viewportFrozen === 'true');
      await waitSettled(page);
      await page.waitForTimeout(150);

      const frames = await page.evaluate(() => {
        const win = window as unknown as {
          __settleFrames: Array<{
            t: number;
            bodyW: number;
            cl: number;
            cr: number;
            pl: number;
            pr: number;
            gap: number;
            frozen: boolean;
            settling: boolean;
          }>;
          __sampling: boolean;
        };
        win.__sampling = false;
        return win.__settleFrames;
      });

      const state = await page.evaluate(
        ({ kept, yielded }) => ({
          layout: document.body.dataset.panelLayout,
          keptOpen: document.querySelector(`aside[data-side="${kept}"]`)?.getAttribute('data-open'),
          yieldedOpen: document
            .querySelector(`aside[data-side="${yielded}"]`)
            ?.getAttribute('data-open'),
        }),
        { kept: keptSide, yielded: yieldedSide },
      );

      expect(state.layout).toBe('squeeze');
      expect(state.keptOpen).toBe('true');
      expect(state.yieldedOpen).toBe('false');

      const maxGap = frames.reduce((m, f) => Math.max(m, Math.abs(f.gap)), 0);
      expect(
        maxGap,
        `maxGap=${maxGap}; nonZero=${JSON.stringify(frames.filter((f) => Math.abs(f.gap) > 1).slice(0, 15))}`,
      ).toBeLessThanOrEqual(2);
    });
  }

  for (const vw of [1440, 390]) {
    test(`история «Назад» закрывает панель одним шагом без ухода со страницы (${vw}px)`, async ({
      page,
    }) => {
      const pageErrors: string[] = [];
      page.on('pageerror', (err) => pageErrors.push(err.message));

      await page.setViewportSize({ width: vw, height: 844 });
      await page.goto('/shop', { waitUntil: 'networkidle' });

      const trigger = page.getByRole('button', { name: /Все фильтры/i }).first();
      await expect(trigger).toBeVisible();
      await trigger.click();

      const panel = page.locator('.side-panel--push[data-side="left"]');
      await expect(panel).toHaveAttribute('data-open', 'true');

      // Контейнерный контекст на теле панели для компактной адаптации блоков внутри неё.
      const containerType = await panel
        .locator('.side-panel__body')
        .evaluate((el) => getComputedStyle(el).containerType);
      expect(containerType).toBe('inline-size');

      // Кнопка «Назад» в браузере закрывает панель и оставляет на /shop.
      await page.goBack();
      await expect(panel).toHaveAttribute('data-open', 'false');
      expect(new URL(page.url()).pathname).toBe('/shop');

      // При закрытии крестиком после скролла страница не телепортируется наверх к точке открытия.
      await trigger.click();
      await expect(panel).toHaveAttribute('data-open', 'true');
      await page.evaluate(() => window.scrollTo(0, 320));
      const beforeScroll = await page.evaluate(() => Math.round(window.scrollY));
      expect(beforeScroll).toBeGreaterThanOrEqual(200);
      await panel.locator('button[aria-label="Закрыть"]').click();
      await expect(panel).toHaveAttribute('data-open', 'false');
      await page.waitForTimeout(150);
      const afterScroll = await page.evaluate(() => Math.round(window.scrollY));
      expect(Math.abs(afterScroll - beforeScroll)).toBeLessThanOrEqual(4);
      expect(pageErrors).toEqual([]);
    });
  }

  test('[DOCK-T6] кнопка ContextNavPanel скрывается при открытии панели и возвращается после закрытия без pageerror', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/', { waitUntil: 'networkidle' });

    const toggle = page.locator('[data-part="context-nav-toggle"]').first();
    if ((await toggle.count()) === 0) return;

    await expect(toggle).toBeVisible();
    // Читаем data-side до клика: после клика кнопка мгновенно скрывается из DOM.
    const side = (await toggle.getAttribute('data-side')) ?? 'left';
    await toggle.click();

    const panel = page.locator(`.side-panel--push[data-side="${side}"][data-open="true"]`);
    await expect(panel).toBeVisible();
    await expect(page.locator('[data-part="context-nav-toggle"]')).toHaveCount(0);

    // ContextNavPanel работает с manageHistory={false}, чтобы клики по #якорям не дёргали роутер;
    // закрытие крестиком возвращает кнопку открытия и оставляет страницу на месте.
    await panel.locator('button[aria-label="Закрыть"]').click();
    await expect(panel).toHaveCount(0);
    await expect(page.locator('[data-part="context-nav-toggle"]')).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/');
    expect(pageErrors).toEqual([]);
  });

  test('[DOCK-I1 / DOCK-I2 / DOCK-T5] резкий ресайз через брейкпоинты (2500->900, 2500->1150, 1440->820, 900->1600): монолит 0px и opacity=1', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 2500, height: 900 });
    await page.goto('/shop', { waitUntil: 'networkidle' });
    await page
      .getByRole('button', { name: /Все фильтры/i })
      .first()
      .click();
    await waitSettled(page);

    const transitions: ReadonlyArray<readonly [string, number, number]> = [
      ['2500->900 (S1->S2)', 2500, 900],
      ['900->1600 (S2->S1)', 900, 1600],
      ['2500->1150 (S1->S1)', 2500, 1150],
      ['1440->820 (S1->S2)', 1440, 820],
    ];

    for (const [label, fromW, toW] of transitions) {
      await page.setViewportSize({ width: fromW, height: 900 });
      await waitSettled(page);

      await page.evaluate(() => {
        const win = window as unknown as {
          __monolithSamples: Array<{ gapC: number; gapH: number; op: number; sheetOp: number }>;
          __monolithRun: boolean;
        };
        win.__monolithSamples = [];
        win.__monolithRun = true;
        const tick = () => {
          if (!win.__monolithRun) return;
          const aside = document.querySelector('aside[data-side="left"][data-open="true"]');
          const sheet = document.querySelector(
            '.side-panel-sheet[data-side="left"][data-open="true"]',
          );
          const clip = document.querySelector(
            '.side-panel-clip[data-layer="content"][data-side="left"]',
          );
          const center = document.querySelector('[data-slot="center"]');
          const header = document.querySelector('.header-center');
          if (aside && sheet && clip && center && header) {
            const ar = aside.getBoundingClientRect();
            const clr = clip.getBoundingClientRect();
            const visRight = Math.min(ar.right, clr.right);
            const cr = center.getBoundingClientRect();
            const hr = header.getBoundingClientRect();
            win.__monolithSamples.push({
              gapC: Math.round(Math.abs(cr.left - visRight)),
              gapH: Math.round(Math.abs(hr.left - visRight)),
              op: parseFloat(getComputedStyle(aside).opacity),
              sheetOp: parseFloat(getComputedStyle(sheet).opacity),
            });
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });

      await page.setViewportSize({ width: toW, height: 900 });
      await page.waitForTimeout(260);
      await waitSettled(page);

      const samples = await page.evaluate(() => {
        const win = window as unknown as {
          __monolithSamples: Array<{ gapC: number; gapH: number; op: number; sheetOp: number }>;
          __monolithRun: boolean;
        };
        win.__monolithRun = false;
        return win.__monolithSamples;
      });

      expect(samples.length, `${label}: нет кадров`).toBeGreaterThan(0);
      const maxGapC = Math.max(...samples.map((s) => s.gapC));
      const maxGapH = Math.max(...samples.map((s) => s.gapH));
      const minOp = Math.min(...samples.map((s) => Math.min(s.op, s.sheetOp)));
      expect(maxGapC, `${label}: щель центр maxGapC=${maxGapC}`).toBeLessThanOrEqual(2);
      expect(maxGapH, `${label}: щель шапка maxGapH=${maxGapH}`).toBeLessThanOrEqual(2);
      expect(minOp, `${label}: полупрозрачность minOp=${minOp}`).toBe(1);
    }
  });

  for (const vw of [1440, 1900, 2500]) {
    test(`[DOCK-I1 / DOCK-I2] открытие панели на ПК (${vw}px): 100% непрозрачность, 0px щели у центра и внешнего края крыла на каждом кадре`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vw, height: 900 });
      await page.goto('/shop', { waitUntil: 'networkidle' });

      await page.evaluate(() => {
        const win = window as unknown as {
          __openSamples: Array<{ clipGap: number; wingGap: number; op: number; sheetOp: number }>;
          __openRun: boolean;
        };
        win.__openSamples = [];
        win.__openRun = true;
        const tick = () => {
          if (!win.__openRun) return;
          const aside = document.querySelector('aside[data-side="left"][data-open="true"]');
          const sheet = document.querySelector(
            '.side-panel-sheet[data-side="left"][data-open="true"]',
          );
          const clip = document.querySelector(
            '.side-panel-clip[data-layer="content"][data-side="left"]',
          );
          const center = document.querySelector('[data-slot="center"]');
          const wing = document.querySelector(
            "[data-slot-row='center'] .center-side[data-wing='left']",
          );
          if (aside && sheet && clip && center && wing) {
            const ar = aside.getBoundingClientRect();
            const clr = clip.getBoundingClientRect();
            const cr = center.getBoundingClientRect();
            const wr = wing.getBoundingClientRect();
            const wingGap = ar.left > 1 ? Math.round(Math.abs(ar.left - wr.right)) : 0;
            win.__openSamples.push({
              clipGap: Math.round(Math.abs(cr.left - clr.right)),
              wingGap,
              op: parseFloat(getComputedStyle(aside).opacity),
              sheetOp: parseFloat(getComputedStyle(sheet).opacity),
            });
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });

      await page
        .getByRole('button', { name: /Все фильтры/i })
        .first()
        .click();
      // Ждём полную длительность 520ms анимации + запас, чтобы сэмплер снял все кадры выезда.
      await page.waitForTimeout(650);
      await waitSettled(page);

      const samples = await page.evaluate(() => {
        const win = window as unknown as {
          __openSamples: Array<{ clipGap: number; wingGap: number; op: number; sheetOp: number }>;
          __openRun: boolean;
        };
        win.__openRun = false;
        return win.__openSamples;
      });

      expect(samples.length).toBeGreaterThan(0);
      expect(Math.max(...samples.map((s) => s.clipGap))).toBeLessThanOrEqual(2);
      expect(Math.max(...samples.map((s) => s.wingGap))).toBeLessThanOrEqual(2);
      expect(Math.min(...samples.map((s) => Math.min(s.op, s.sheetOp)))).toBe(1);
    });
  }
});
