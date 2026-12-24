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

        // Внешний край панели пристыкован к правому краю левого крыла (<= 2px)
        if (g.leftWing) {
          expect(Math.abs(g.panel!.left - g.leftWing.right)).toBeLessThanOrEqual(2);
        }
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
      if (midClose.leftWing) {
        expect(Math.abs(midClose.panel!.left - midClose.leftWing.right)).toBeLessThanOrEqual(2);
      }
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

        // Правый край панели строго совпадает с левым краем правого крыла
        if (g.rightWing) {
          expect(Math.abs(g.panel!.right - g.rightWing.left)).toBeLessThanOrEqual(2);
        }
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
      if (midClose.rightWing) {
        expect(Math.abs(midClose.panel!.right - midClose.rightWing.left)).toBeLessThanOrEqual(2);
      }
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
      await page.waitForTimeout(700);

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
          outerSlitShown: (() => {
            const el = document.querySelector('.side-panel-slit[data-edge="outer"]');
            return el ? getComputedStyle(el).display !== 'none' : false;
          })(),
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

      // Крылья сжаты в ноль, сдвиг центра выключен, внешняя тень скрыта.
      expect(both.leftWingW).toBeLessThanOrEqual(1);
      expect(both.rightWingW).toBeLessThanOrEqual(1);
      expect(both.outerSlitShown).toBe(false);

      // Закрытие одной панели возвращает старый режим: одна панель сдвигает,
      // центр держит ширину контейнера.
      await page
        .locator('.side-panel--push[data-side="right"] button[aria-label="Закрыть"]')
        .click();

      // Пока закрывающаяся панель уезжает, раскладка «две панели» держится:
      // центр не распрямляется рывком, и панель не оказывается поверх него.
      await page.waitForTimeout(150);
      const midClose = await page.evaluate(() => {
        const center = document.querySelector('[data-slot="center"]')!.getBoundingClientRect();
        return {
          rightAttr: document.body.getAttribute('data-side-panel-right'),
          left: Math.round(center.left),
          right: Math.round(center.right),
        };
      });
      expect(midClose.rightAttr).toBe('open');
      expect(Math.abs(midClose.left - both.center.left)).toBeLessThanOrEqual(2);
      expect(Math.abs(midClose.right - both.center.right)).toBeLessThanOrEqual(2);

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
      // Одна левая панель - старый push: центр сдвинут вправо на её ширину.
      expect(one.left).toBeGreaterThanOrEqual(300);
      expect(Math.abs(one.width - base.centerW)).toBeLessThanOrEqual(2);
    });
  }

  /*
    Планшетное окно (1024-1300): одна панель по-прежнему сдвигает страницу
    (закрыть её кликом мимо нельзя, поэтому выталкивание за край не страшно),
    а две панели зажимают центр между собой — лист не режется краем экрана.
  */
  test('планшет 1200px: две панели зажимают центр, одна — по-прежнему push', async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 900 });
    await page.goto('/shop', { waitUntil: 'networkidle' });

    await page
      .getByRole('button', { name: /Все фильтры/i })
      .first()
      .click();
    await page.waitForTimeout(700);

    const one = await page.evaluate(() => {
      const center = document.querySelector('[data-slot="center"]')!.getBoundingClientRect();
      return {
        leftAttr: document.body.getAttribute('data-side-panel-left'),
        rightAttr: document.body.getAttribute('data-side-panel-right'),
        left: center.left,
        width: center.width,
      };
    });
    expect(one.leftAttr).toBe('open');
    expect(one.rightAttr).toBeNull();
    // vw с учётом scrollbar: 1200 - 15 = 1185
    expect(Math.abs(one.width - 1185)).toBeLessThanOrEqual(1);
    expect(one.left).toBeGreaterThanOrEqual(300);

    // Кнопка «Каталог» уехала за край вместе со сдвинутой страницей - клик нативный.
    await page.evaluate(() =>
      (document.querySelector('[data-part="catalog-toggle"]') as HTMLElement).click(),
    );
    await page.waitForTimeout(700);

    const both = await page.evaluate(() => {
      const lp = document
        .querySelector('.side-panel--push[data-side="left"]')!
        .getBoundingClientRect();
      const rp = document
        .querySelector('.side-panel--push[data-side="right"]')!
        .getBoundingClientRect();
      const center = document.querySelector('[data-slot="center"]')!.getBoundingClientRect();
      return {
        attrs: [
          document.body.getAttribute('data-side-panel-left'),
          document.body.getAttribute('data-side-panel-right'),
        ],
        vw: document.body.clientWidth,
        leftW: Math.round(lp.right - lp.left),
        rightW: Math.round(rp.right - rp.left),
        left: Math.round(center.left),
        right: Math.round(center.right),
      };
    });
    expect(both.attrs).toEqual(['open', 'open']);
    expect(Math.abs(both.left - both.leftW)).toBeLessThanOrEqual(2);
    expect(Math.abs(both.right - (both.vw - both.rightW))).toBeLessThanOrEqual(2);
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
});
