import { expect, test } from '@playwright/test';

/**
 * Сквозной смок QA-стенда (`seed:qa`, без MinIO).
 *
 * Проверяет, что все ключевые страницы, маршруты модулей, изоляция черновиков,
 * покомпонентный /api/health и защита ключа закрытого видео работают на живом
 * стенде без ошибок консоли, гидратации и 5xx.
 */
const PUBLISHED_ROUTES = [
  '/',
  '/roadmap',
  '/docs',
  '/docs/getting-started',
  '/docs/architecture',
  '/blog',
  '/blog/qa-long-guide',
  '/shop',
  '/cart',
  '/faq',
  '/privacy',
  '/qa-media',
  '/qa-forms',
  '/qa-specialists',
] as const;

const CMS_URL = process.env['SMOKE_CMS_URL'] ?? process.env['CMS_URL'] ?? 'http://localhost:3001';

/**
 * WebKit при быстром `page.goto(nextRoute)` в цикле обрывает фоновые `<Link>` RSC-префетчи
 * предыдущей страницы с `Failed to fetch RSC payload ... Load failed` / `?_rsc=... access control checks`.
 * Это не ошибка приложения — реальные 4xx/5xx, гидратацию и JS-ошибки не скрываем.
 */
function isWebkitRscPrefetchAbort(text: string): boolean {
  return (
    (text.includes('Failed to fetch RSC payload') && text.includes('TypeError: Load failed')) ||
    (/\?_rsc=/.test(text) && text.includes('due to access control checks'))
  );
}

test.describe('QA stand smoke (seed:qa without MinIO)', () => {
  // Защита от случайного запуска в общем `pnpm smoke` против обычных сайтов и prod.
  test.skip(
    !process.env['QA_STAND'],
    'QA-смок запускается только против qa.db стенда с QA_STAND=1',
  );

  test('все опубликованные маршруты открываются с 200 и 0 ошибок консоли/runtime', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const errors: string[] = [];
    let currentRoute = '';
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !isWebkitRscPrefetchAbort(msg.text())) {
        errors.push(`[${currentRoute}] console.error: ${msg.text()}`);
      }
    });
    page.on('pageerror', (err) => {
      if (!isWebkitRscPrefetchAbort(err.message)) {
        errors.push(`[${currentRoute}] pageerror: ${err.message}`);
      }
    });

    for (const route of PUBLISHED_ROUTES) {
      currentRoute = route;
      const response = await page.goto(route, { waitUntil: 'networkidle' });
      expect(response?.status(), `HTTP status for ${route}`).toBe(200);
      const bodyText = await page.locator('body').innerText();
      expect(bodyText.trim().length, `non-empty body for ${route}`).toBeGreaterThan(20);
    }

    expect(errors, `runtime/console errors:\n${errors.join('\n')}`).toEqual([]);
  });

  test('/qa-draft и черновик статьи скрыты от гостя (404)', async ({ request }) => {
    const draftPage = await request.get('/qa-draft');
    expect(draftPage.status()).toBe(404);

    const draftArticle = await request.get('/blog/qa-draft-post');
    expect(draftArticle.status()).toBe(404);
  });

  test('/privacy подставил реквизиты оператора из SiteSettings без сырых {{...}} и баннера черновика', async ({
    page,
  }) => {
    await page.goto('/privacy', { waitUntil: 'networkidle' });
    const text = await page.locator('body').innerText();
    expect(text).toContain('QA Тестовый Оператор');
    expect(text).not.toContain('{{operatorName}}');
    expect(text).not.toContain('Черновик.');
  });

  test('/api/health возвращает ok и CMS сообщает s3: disabled без MinIO', async ({ request }) => {
    const clientHealth = await request.get('/api/health');
    expect(clientHealth.status()).toBe(200);
    const clientJson = (await clientHealth.json()) as {
      ok: boolean;
      components: { cms: { status: string } };
    };
    expect(clientJson.ok).toBe(true);
    expect(clientJson.components.cms.status).toBe('ok');

    const cmsHealth = await request.get(`${CMS_URL}/api/health`);
    expect(cmsHealth.status()).toBe(200);
    const cmsJson = (await cmsHealth.json()) as {
      ok: boolean;
      components: { sqlite: { status: string }; s3: { status: string } };
    };
    expect(cmsJson.ok).toBe(true);
    expect(cmsJson.components.sqlite.status).toBe('ok');
    expect(cmsJson.components.s3.status).toBe('disabled');
  });

  test('ключ закрытого видео защищён (403 без кода), после redeem QA2027 отдаёт 16 байт (200)', async ({
    request,
  }) => {
    // Находим ID закрытого видео через каталог медиа по caption.
    const listRes = await request.get(
      `${CMS_URL}/api/media?where[caption][equals]=${encodeURIComponent('QA Закрытый видеоурок')}&limit=1`,
    );
    expect(listRes.status()).toBe(200);
    const listJson = (await listRes.json()) as { docs: Array<{ id: number | string }> };
    expect(listJson.docs.length).toBe(1);
    const videoId = listJson.docs[0]!.id;

    // Ходим через same-origin /internal/video/* (R15): без куки доступа -> 403 (и не foreign-origin).
    const denied = await request.get(`/internal/video/key/${videoId}`);
    expect(denied.status()).toBe(403);
    const deniedJson = (await denied.json()) as { error?: string };
    expect(deniedJson.error).not.toBe('foreign-origin');

    // Гасим код QA2027 -> получаем куку доступа в том же контексте request.
    const redeem = await request.post('/internal/video/redeem', {
      data: { code: 'QA2027' },
    });
    expect(redeem.status()).toBe(200);

    // Теперь ключ отдаётся (16 байт AES-128).
    const granted = await request.get(`/internal/video/key/${videoId}`);
    expect(granted.status()).toBe(200);
    const keyBytes = await granted.body();
    expect(keyBytes.length).toBe(16);
  });

  // Матрица ADR-008: 3 ширины (390/820/1440) × 2 темы (light/dark) без горизонтального скролла и ошибок.
  const MATRIX_WIDTHS = [390, 820, 1440] as const;
  const MATRIX_THEMES = ['light', 'dark'] as const;
  const MATRIX_ROUTES = ['/', '/docs', '/blog/qa-long-guide', '/shop', '/qa-media'] as const;

  for (const width of MATRIX_WIDTHS) {
    for (const theme of MATRIX_THEMES) {
      test(`матрица ${width}px × ${theme}: 0 ошибок консоли/runtime и без горизонтального скролла`, async ({
        page,
      }) => {
        test.setTimeout(90_000);
        const errors: string[] = [];
        let currentRoute = '';
        page.on('console', (msg) => {
          if (msg.type() === 'error' && !isWebkitRscPrefetchAbort(msg.text())) {
            errors.push(`[${currentRoute}] console.error: ${msg.text()}`);
          }
        });
        page.on('pageerror', (err) => {
          if (!isWebkitRscPrefetchAbort(err.message)) {
            errors.push(`[${currentRoute}] pageerror: ${err.message}`);
          }
        });

        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript((chosenTheme) => {
          window.localStorage.setItem('hg-theme', chosenTheme);
        }, theme);

        for (const route of MATRIX_ROUTES) {
          currentRoute = route;
          const response = await page.goto(route, { waitUntil: 'networkidle' });
          expect(response?.status(), `HTTP status for ${route} (${width}/${theme})`).toBe(200);

          const metrics = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
            dataTheme: document.documentElement.getAttribute('data-theme'),
          }));

          expect(
            metrics.scrollWidth,
            `horizontal overflow on ${route} at ${width}px (${theme})`,
          ).toBeLessThanOrEqual(metrics.innerWidth + 1);
          expect(metrics.dataTheme, `active theme on ${route}`).toBe(
            theme === 'dark' ? 'dark' : null,
          );
        }

        expect(errors, `runtime/console errors (${width}/${theme}):\n${errors.join('\n')}`).toEqual(
          [],
        );
      });
    }
  }
});
