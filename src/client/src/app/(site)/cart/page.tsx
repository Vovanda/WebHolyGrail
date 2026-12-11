import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { CATALOG_HREF, isModuleEnabled, shopSettings } from 'contracts';

import { Breadcrumbs } from '@/blocks/primitives/Breadcrumbs';
import { PreviewLiveData } from '@/blocks/primitives/PreviewLiveData';
import { PreviewScrollFollower } from '@/blocks/primitives/PreviewScrollFollower';
import { RefreshOnSave } from '@/blocks/primitives/RefreshOnSave';
import { Cart } from '@/blocks/primitives/Shop/Cart';
import { FALLBACK_SITE_SETTINGS } from '@/layouts/presets/fallback-site-settings';
import { renderBlockNode } from '@/layouts/site-layout';
import { getPageBySlug } from '@/lib/api-client';
import { getSiteSettings, getToggles } from '@/lib/api-client.engine';
import { editorPass } from '@/lib/editor';
import { withPreviewDraft } from '@/lib/preview-draft';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const page = await getPageBySlug('cart').catch(() => null);
  return {
    title: page?.seo?.title ?? page?.title ?? 'Корзина',
    ...(page?.seo?.description ? { description: page.seo.description } : {}),
    alternates: { canonical: page?.seo?.canonical ?? '/cart' },
    robots: { index: false, follow: false },
  };
}

/**
 * Страница корзины `/cart` — работает по умолчанию без ручного создания в CMS.
 *
 * @remarks
 * Если в админке заведена своя страница `slug = 'cart'`, показывается она
 * (с живым предпросмотром); иначе рендерится встроенный блок `Cart`.
 */
export default async function CartPage() {
  if (!isModuleEnabled(await getToggles(), 'shop')) notFound();

  const pass = await editorPass();
  const [saved, settings] = await Promise.all([
    getPageBySlug('cart', pass).catch(() => null),
    getSiteSettings().catch(() => null),
  ]);
  const page = withPreviewDraft(saved, pass, 'pages');
  const activeSettings = settings ?? FALLBACK_SITE_SETTINGS;
  const shop = shopSettings(activeSettings.shop);

  if (page) {
    return (
      <>
        <RefreshOnSave />
        <PreviewLiveData />
        <PreviewScrollFollower />
        <div className="mx-auto max-w-wide px-4 md:px-6">
          <Breadcrumbs
            items={[
              { label: 'Главная', href: '/' },
              { label: shop.menuTitle, href: CATALOG_HREF },
              { label: page.title },
            ]}
            currentPath="/cart"
          />
        </div>
        {page.blocks.map((block) => (
          <div key={block.id}>
            {renderBlockNode(
              {
                blockType: block.blockType,
                id: block.id,
                data: block as unknown as Record<string, unknown>,
              },
              activeSettings,
            )}
          </div>
        ))}
      </>
    );
  }

  return (
    <>
      <div className="mx-auto max-w-wide px-4 md:px-6">
        <Breadcrumbs
          items={[
            { label: 'Главная', href: '/' },
            { label: shop.menuTitle, href: CATALOG_HREF },
            { label: 'Корзина' },
          ]}
          currentPath="/cart"
        />
      </div>
      <Cart
        node={{ blockType: 'shop-cart', id: 'default-cart', data: {} }}
        checkout={shop.checkout}
      />
    </>
  );
}
