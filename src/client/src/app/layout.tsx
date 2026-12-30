import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { headers } from 'next/headers';

import { PATHNAME_HEADER } from '@/lib/pathname-header';
import { GeistSans } from 'geist/font/sans';
import { GeistMono } from 'geist/font/mono';
import { isTelemetryEnabled, isTelemetryExtendedEnabled } from 'contracts';

import { getNavigationSlots, getSiteSettings } from '@/lib/api-client';
import { resolveMediaUrl } from '@/lib/media';
import { ThemeBootstrap } from '@/lib/theme-bootstrap';
import { PaletteOverride } from '@/lib/palette-override';
import { AnalyticsScripts } from '@/lib/analytics';
import { resolveActiveCounters, shouldShowCookieBanner } from '@/lib/cookie-consent';
import { CookieConsentBanner } from '@/blocks/layout/CookieConsentBanner';
import { PreviewLinkGuard } from '@/blocks/primitives/PreviewLinkGuard';
import { PreviewScrollFollower } from '@/blocks/primitives/PreviewScrollFollower';
import { SiteLayout } from '@/layouts/site-layout';
import { WhgBackdropOverlay } from '@/blocks/domain/whg/WhgBackdropOverlay';
import { FALLBACK_SITE_SETTINGS } from '@/layouts/presets/fallback-site-settings';
import { TelemetryAgent } from '@/lib/observability/TelemetryAgent';
import { resolveRequestId, ssrLogger } from '@/lib/observability/server-logger';
import { resolveRuntimeSiteUrl } from '@/lib/seo';
import '@/styles/globals.css';

const LEGACY_YM_ENV_KEY = 'NEXT_PUBLIC_YM_ID';

export async function generateMetadata(): Promise<Metadata> {
  const settings = (await getSiteSettings().catch(() => null)) ?? FALLBACK_SITE_SETTINGS;
  const siteUrl = resolveRuntimeSiteUrl('');
  // Логотип — контент: его загружают в настройках сайта, а не кладут файлом в
  // сборку. Пока его нет, иконкой служит нейтральная марка из `public`, а
  // og:image не заполняется вовсе: ссылка на несуществующий файл даёт битую
  // картинку в мессенджере, что хуже, чем превью без картинки.
  const logo = resolveMediaUrl(settings.logo);
  const icon = logo ?? '/favicon.svg';

  return {
    // Без базы относительные пути в og:image уезжают в ссылку как есть, а
    // мессенджеры и соцсети требуют абсолютный адрес — картинка не покажется.
    ...(siteUrl ? { metadataBase: new URL(siteUrl) } : {}),
    title: { default: settings.siteName, template: `%s — ${settings.siteName}` },
    icons: { icon, shortcut: icon, apple: icon },
    openGraph: {
      type: 'website',
      siteName: settings.siteName,
      locale: 'ru_RU',
      title: settings.siteName,
      ...(logo ? { images: [{ url: logo, alt: settings.siteName }] } : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title: settings.siteName,
      ...(logo ? { images: [logo] } : {}),
    },
  };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Адрес кладёт middleware: серверной раскладке его больше взять негде,
  // а панели вроде плейлиста и переопределения меню нужны не на каждой странице.
  const reqHeaders = await headers();
  const pathname = reqHeaders.get(PATHNAME_HEADER);
  const correlationId = resolveRequestId(reqHeaders);
  const renderStart = Date.now();
  const [rawSettings, navigation] = await Promise.all([
    getSiteSettings().catch(() => null),
    getNavigationSlots(pathname).catch(() => null),
  ]);
  if (!rawSettings) {
    ssrLogger
      .child({ module: 'layout', component: 'RootLayout' })
      .warn('fallback_site_settings', 'CMS unavailable: falling back to FALLBACK_SITE_SETTINGS', {
        correlation_id: correlationId,
        route: pathname ?? '/',
      });
  }
  const layoutDuration = Date.now() - renderStart;
  if (layoutDuration > 800) {
    ssrLogger
      .child({ module: 'layout', component: 'RootLayout' })
      .warn('ssr_slow_render', `RootLayout settings+navigation took ${layoutDuration}ms`, {
        correlation_id: correlationId,
        route: pathname ?? '/',
        durationMs: layoutDuration,
      });
  }
  const baseSettings = rawSettings ?? FALLBACK_SITE_SETTINGS;
  const settings = navigation ? { ...baseSettings, navigation } : baseSettings;
  const layoutConfig = settings.layout ?? FALLBACK_SITE_SETTINGS.layout!;
  const themeConfig = settings.theme ?? FALLBACK_SITE_SETTINGS.theme!;
  const legacyYmId = process.env[LEGACY_YM_ENV_KEY];
  const activeCounters = resolveActiveCounters(settings.analytics?.counters, legacyYmId);
  const showCookieBanner = shouldShowCookieBanner(settings, legacyYmId);
  const telemetryEnabled = isTelemetryEnabled(settings.toggles);
  const telemetryExtended = isTelemetryExtendedEnabled(settings.toggles);

  return (
    <html
      lang="ru"
      suppressHydrationWarning
      className={`${GeistSans.variable} ${GeistMono.variable}`}
    >
      <head>
        <ThemeBootstrap config={themeConfig} />
        <PaletteOverride config={themeConfig} />
      </head>
      <body
        suppressHydrationWarning
        data-request-id={correlationId}
        className="min-h-screen font-sans"
      >
        <SiteLayout
          config={layoutConfig}
          settings={settings}
          pathname={pathname}
          backdropOverlay={<WhgBackdropOverlay background={settings.pageBackground} />}
        >
          {children}
        </SiteLayout>
        <CookieConsentBanner enabled={showCookieBanner} counters={activeCounters} />
        <PreviewScrollFollower />
        <PreviewLinkGuard />
        <TelemetryAgent enabled={telemetryEnabled} extended={telemetryExtended} />
        <AnalyticsScripts counters={activeCounters} />
      </body>
    </html>
  );
}
