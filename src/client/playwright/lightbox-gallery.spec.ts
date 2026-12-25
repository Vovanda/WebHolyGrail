import { expect, test, type Page } from '@playwright/test';

const GALLERY_PATH = process.env.SMOKE_GALLERY_PATH ?? '/test-do-not-use-gallery';

async function measurePlayer(page: Page) {
  return page.evaluate(() => {
    const box = (el: Element | null) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        left: Math.round(r.left),
        top: Math.round(r.top),
        right: Math.round(r.right),
        bottom: Math.round(r.bottom),
        width: Math.round(r.width),
        height: Math.round(r.height),
      };
    };
    const portal = box(document.querySelector('.yarl__portal'));
    const prev = box(document.querySelector('.yarl__navigation_prev'));
    const next = box(document.querySelector('.yarl__navigation_next'));
    const frame = box(document.querySelector('.yarl__slide_current .lane-embed-frame'));
    const caption = box(document.querySelector('[data-part="lane-caption"]'));
    const hasZoomIn = Boolean(document.querySelector('button[aria-label="Приблизить"]'));
    const hasZoomOut = Boolean(document.querySelector('button[aria-label="Отдалить"]'));
    const hasFileBtn = Boolean(document.querySelector('a[aria-label^="Открыть файл"]'));
    const hitBR =
      frame && frame.width > 40 && frame.height > 40
        ? (document.elementFromPoint(frame.right - 20, frame.bottom - 20)?.tagName ?? null)
        : null;
    const hitBL =
      frame && frame.width > 40 && frame.height > 40
        ? (document.elementFromPoint(frame.left + 20, frame.bottom - 20)?.tagName ?? null)
        : null;
    return {
      innerWidth: window.innerWidth,
      portal,
      prev,
      next,
      frame,
      caption,
      hasZoomIn,
      hasZoomOut,
      hasFileBtn,
      hitBR,
      hitBL,
    };
  });
}

async function closeLightbox(page: Page) {
  await page.keyboard.press('Escape');
  await expect(page.locator('.yarl__root')).toBeHidden({ timeout: 5_000 });
}

test.describe('Лайтбокс и галерея', () => {
  test('фото в лайтбоксе: портал на всю ширину, стрелки без сдвига, зум работает', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const response = await page.goto('/', { waitUntil: 'networkidle' });
    expect(response?.status()).toBe(200);

    let firstZoom = page.locator('[data-zoom]').first();
    if ((await firstZoom.count()) === 0) {
      const galleryResponse = await page.goto(GALLERY_PATH, { waitUntil: 'networkidle' });
      if (galleryResponse?.status() === 404) {
        test.skip(true, 'на главной и на странице галереи нет кадров [data-zoom]');
      }
      expect(galleryResponse?.status()).toBe(200);
      firstZoom = page.locator('[data-zoom]').first();
      if ((await firstZoom.count()) === 0) {
        test.skip(true, 'на странице галереи нет кадров [data-zoom]');
      }
    }

    await firstZoom.scrollIntoViewIfNeeded();
    await firstZoom.click();
    await expect(page.locator('.yarl__root')).toBeVisible({ timeout: 5_000 });
    await page.waitForTimeout(400);

    const before = await measurePlayer(page);
    expect(before.portal?.width, 'портал должен занимать всю ширину без полосы скроллбара').toBe(
      before.innerWidth,
    );
    expect(before.prev?.top, 'стрелка назад не должна сдвигаться вниз на 12px').toBe(0);
    expect(before.hasZoomIn, 'у фото должна быть кнопка приближения').toBe(true);
    expect(before.hasZoomOut, 'у фото должна быть кнопка отдаления').toBe(true);

    await page.getByRole('button', { name: 'Приблизить' }).click();
    await page.waitForTimeout(400);
    const frameWidth = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--lane-frame-width').trim(),
    );
    expect(frameWidth).toBe('1440px');

    await closeLightbox(page);
  });

  test('видео-слайд в карусели не схлопывается и не сплющивает play-иконку', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const response = await page.goto(GALLERY_PATH, { waitUntil: 'networkidle' });
    if (response?.status() === 404) test.skip(true, 'страницы галереи на этом сайте нет');
    expect(response?.status()).toBe(200);

    const carousel = page.locator('section[data-part="gallery"]').filter({ hasText: 'каруселью' });
    if ((await carousel.count()) === 0) test.skip(true, 'галереи каруселью на странице нет');
    await carousel.scrollIntoViewIfNeeded();

    const secondDot = carousel.getByRole('button', { name: 'Кадр 2' });
    if ((await secondDot.count()) > 0) {
      await secondDot.click();
    } else {
      await carousel.getByRole('button', { name: 'Вперёд' }).click();
    }
    await page.waitForTimeout(600);

    const metrics = await carousel.evaluate((el) => {
      const play = el.querySelector('[data-part="gallery-play"] > span')?.getBoundingClientRect();
      const posters = Array.from(
        el.querySelectorAll('img[data-zoom-hls], img[data-zoom-mime^="video/"]'),
      ).map((img) => {
        const r = img.getBoundingClientRect();
        return { w: Math.round(r.width), h: Math.round(r.height) };
      });
      return {
        play: play ? { w: Math.round(play.width), h: Math.round(play.height) } : null,
        posters,
      };
    });

    expect(metrics.play, 'на видео-слайде карусели должен быть play-кружок').not.toBeNull();
    expect(Math.abs((metrics.play?.w ?? 0) - (metrics.play?.h ?? 0))).toBeLessThanOrEqual(1);
    expect(metrics.play?.w ?? 0).toBeGreaterThanOrEqual(54);
    expect(metrics.posters.some((p) => p.w > 400 && p.h > 200)).toBe(true);
  });

  test('на десктопе стрелки и подпись не перекрывают видео и iframe', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const response = await page.goto(GALLERY_PATH, { waitUntil: 'networkidle' });
    if (response?.status() === 404) test.skip(true, 'страницы галереи на этом сайте нет');

    const idxs = await page.evaluate(() => {
      const nodes = Array.from(document.querySelectorAll('[data-zoom]'));
      return {
        mp4: nodes.findIndex(
          (n) =>
            !n.getAttribute('data-zoom-hls') && n.getAttribute('data-zoom-mime') === 'video/mp4',
        ),
        hls: nodes.findIndex((n) => Boolean(n.getAttribute('data-zoom-hls'))),
        iframe: nodes.findIndex((n) => Boolean(n.getAttribute('data-zoom-embed'))),
      };
    });
    if (idxs.mp4 < 0 && idxs.hls < 0 && idxs.iframe < 0) {
      test.skip(true, 'нет mp4, hls и iframe слайдов');
    }

    if (idxs.mp4 >= 0) {
      await page.locator('[data-zoom]').nth(idxs.mp4).scrollIntoViewIfNeeded();
      await page.locator('[data-zoom]').nth(idxs.mp4).click();
      await expect(page.locator('.yarl__slide_current video.lane-embed-media')).toBeVisible({
        timeout: 8_000,
      });
      await page.waitForTimeout(600);

      const mp4 = await measurePlayer(page);
      expect(mp4.portal?.width).toBe(1440);
      expect(mp4.hasZoomIn).toBe(false);
      expect(mp4.hasZoomOut).toBe(false);
      expect(mp4.prev!.right).toBeLessThanOrEqual(mp4.frame!.left);
      expect(mp4.next!.left).toBeGreaterThanOrEqual(mp4.frame!.right);
      if (mp4.caption) expect(mp4.caption.top).toBeGreaterThanOrEqual(mp4.frame!.bottom);
      expect(mp4.hitBR).toBe('VIDEO');
      await closeLightbox(page);
    }

    if (idxs.hls >= 0) {
      await page.locator('[data-zoom]').nth(idxs.hls).scrollIntoViewIfNeeded();
      await page.locator('[data-zoom]').nth(idxs.hls).click();
      await expect(page.locator('.yarl__slide_current video.lane-embed-media')).toBeVisible({
        timeout: 8_000,
      });
      await page.waitForTimeout(600);

      const hls = await measurePlayer(page);
      expect(hls.portal?.width).toBe(1440);
      expect(hls.hasZoomIn).toBe(false);
      expect(hls.hasZoomOut).toBe(false);
      expect(hls.hasFileBtn).toBe(false);
      expect(hls.prev!.right).toBeLessThanOrEqual(hls.frame!.left);
      expect(hls.next!.left).toBeGreaterThanOrEqual(hls.frame!.right);
      if (hls.caption) expect(hls.caption.top).toBeGreaterThanOrEqual(hls.frame!.bottom);
      await closeLightbox(page);
    }

    if (idxs.iframe >= 0) {
      await page.locator('[data-zoom]').nth(idxs.iframe).scrollIntoViewIfNeeded();
      await page.locator('[data-zoom]').nth(idxs.iframe).click();
      await expect(page.locator('.yarl__slide_current iframe.lane-embed-media')).toBeVisible({
        timeout: 8_000,
      });
      await page.waitForTimeout(600);

      const iframe = await measurePlayer(page);
      expect(iframe.portal?.width).toBe(1440);
      expect(iframe.hasZoomIn).toBe(false);
      expect(iframe.hasZoomOut).toBe(false);
      expect(iframe.hasFileBtn).toBe(false);
      expect(iframe.prev!.right).toBeLessThanOrEqual(iframe.frame!.left);
      expect(iframe.next!.left).toBeGreaterThanOrEqual(iframe.frame!.right);
      if (iframe.caption) expect(iframe.caption.top).toBeGreaterThanOrEqual(iframe.frame!.bottom);
      expect(iframe.hitBR).toBe('IFRAME');
      await closeLightbox(page);
    }
  });

  test('на мобильном 390x844 кнопки навигации на видео компактные, низ плеера кликабелен', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const response = await page.goto(GALLERY_PATH, { waitUntil: 'networkidle' });
    if (response?.status() === 404) test.skip(true, 'страницы галереи на этом сайте нет');

    const mp4Idx = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[data-zoom]')).findIndex(
        (n) => !n.getAttribute('data-zoom-hls') && n.getAttribute('data-zoom-mime') === 'video/mp4',
      ),
    );
    if (mp4Idx < 0) test.skip(true, 'нет mp4 слайда');

    await page.locator('[data-zoom]').nth(mp4Idx).scrollIntoViewIfNeeded();
    await page.locator('[data-zoom]').nth(mp4Idx).click();
    await expect(page.locator('.yarl__slide_current video.lane-embed-media')).toBeVisible({
      timeout: 8_000,
    });
    await page.waitForTimeout(600);

    const mobile = await measurePlayer(page);
    expect(mobile.prev!.height).toBeLessThanOrEqual(64);
    expect(mobile.next!.height).toBeLessThanOrEqual(64);
    expect(
      mobile.prev!.bottom,
      'компактная стрелка не должна налезать на нижнюю панель управления видео',
    ).toBeLessThanOrEqual(mobile.frame!.bottom - 52);
    expect(
      mobile.next!.bottom,
      'компактная стрелка не должна налезать на нижнюю панель управления видео',
    ).toBeLessThanOrEqual(mobile.frame!.bottom - 52);
    expect(mobile.hitBR).toBe('VIDEO');
    expect(mobile.hitBL).toBe('VIDEO');
    if (mobile.caption) expect(mobile.frame!.bottom).toBeLessThanOrEqual(mobile.caption.top);
  });
});
