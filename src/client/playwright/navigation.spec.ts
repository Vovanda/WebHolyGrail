import { expect, test } from '@playwright/test';

test.describe('Единая навигация и sitemap', () => {
  test('шапка на десктопе и боковое меню на мобильном работают без горизонтального скролла', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const response = await page.goto('/', { waitUntil: 'networkidle' });
    expect(response?.status()).toBe(200);

    const desktopLinks = page.locator('header nav a[href]');
    expect(await desktopLinks.count()).toBeGreaterThan(0);

    const overflowDesktop = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflowDesktop, 'на десктопе не должно быть горизонтального скролла').toBe(false);

    // Мобильный 390px: открываем боковое меню и проверяем, что пункты видны
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/', { waitUntil: 'networkidle' });
    const burger = page.getByRole('button', { name: 'Открыть меню' });
    await expect(burger).toBeVisible();
    await burger.click();
    const drawer = page.getByRole('complementary', { name: 'Главная навигация' });
    await expect(drawer).toBeVisible();
    expect(await drawer.locator('nav a[href]').count()).toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
  });

  test('sitemap.xml отвечает 200 и не содержит #-якорей', async ({ request }) => {
    const response = await request.get('/sitemap.xml');
    expect(response.status()).toBe(200);
    const xml = await response.text();
    expect(xml).toContain('<urlset');
    expect(xml).toContain('<loc>');
    expect(xml).not.toContain('#features');
    expect(xml).not.toContain('#growth');
    expect(xml).not.toContain('#stack');
  });

  test('CatalogTree поверх SideTreePanel открывается на /shop и раскрывает ветку', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const response = await page.goto('/shop', { waitUntil: 'networkidle' });
    if (response?.status() === 404) test.skip(true, 'магазин на этом сайте не включён');
    expect(response?.status()).toBe(200);

    const toggle = page.locator('[data-part="catalog-toggle"]');
    if ((await toggle.count()) === 0) test.skip(true, 'кнопка каталога отсутствует');
    await toggle.click();

    const tree = page.locator('[data-part="catalog-tree"]');
    await expect(tree).toBeVisible({ timeout: 5_000 });
    const firstNode = tree.locator('a[data-part="catalog-node"]').first();
    await expect(firstNode).toBeVisible();
    const href = await firstNode.getAttribute('href');
    expect(href).toMatch(/^\/shop\//);

    await firstNode.click();
    await page.waitForURL(`**${href}`, { timeout: 10_000 });
    await expect(page.locator(`[data-part="catalog-tree"] a[aria-current="page"]`)).toBeVisible({
      timeout: 5_000,
    });
  });
});
