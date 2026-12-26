'use client';

import { useEffect, useState } from 'react';
import Script from 'next/script';

import {
  COOKIE_CONSENT_EVENT,
  type CookieConsentState,
  hasConsentFor,
  isCookielessProvider,
  readCookieConsent,
  type ResolvedAnalyticsCounter,
} from '@/lib/cookie-consent';

/**
 * Yandex.Metrika tag. Оставлен для обратной совместимости с прямым вызовом.
 */
export function YandexMetrika({ id }: { readonly id: string }) {
  return (
    <Script id={`yandex-metrika-${id}`} strategy="afterInteractive">
      {`(function(m,e,t,r,i,k,a){m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};m[i].l=1*new Date();for(var j=0;j<document.scripts.length;j++){if(document.scripts[j].src===r){return;}}k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)})(window,document,"script","https://mc.yandex.ru/metrika/tag.js","ym");ym(${JSON.stringify(id)},"init",{clickmap:true,trackLinks:true,accurateTrackBounce:true,webvisor:true});`}
    </Script>
  );
}

function GoogleAnalytics({ id }: { readonly id: string }) {
  const safeId = JSON.stringify(id);
  return (
    <>
      <Script
        id={`ga4-src-${id}`}
        src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`}
        strategy="afterInteractive"
      />
      <Script id={`ga4-init-${id}`} strategy="afterInteractive">
        {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config',${safeId});`}
      </Script>
    </>
  );
}

function VkPixel({ id }: { readonly id: string }) {
  const safeId = JSON.stringify(id);
  return (
    <Script id={`vk-pixel-${id}`} strategy="afterInteractive">
      {`!function(){var t=document.createElement("script");t.type="text/javascript",t.async=!0,t.src="https://vk.com/js/api/openapi.js?169",t.onload=function(){VK.Retargeting.Init(${safeId}),VK.Retargeting.Hit()},document.head.appendChild(t)}();`}
    </Script>
  );
}

function UmamiScript({ id, scriptUrl }: { readonly id: string; readonly scriptUrl: string }) {
  return (
    <Script id={`umami-${id}`} src={scriptUrl} data-website-id={id} strategy="afterInteractive" />
  );
}

function RybbitScript({ id, scriptUrl }: { readonly id: string; readonly scriptUrl: string }) {
  return (
    <Script id={`rybbit-${id}`} src={scriptUrl} data-site-id={id} strategy="afterInteractive" />
  );
}

/**
 * Загружает подключённые счётчики: безкуковые (`umami`, `rybbit`) сразу,
 * остальные — только после явного согласия нужной категории.
 */
export function AnalyticsScripts({
  counters,
}: {
  readonly counters: readonly ResolvedAnalyticsCounter[];
}) {
  const [consent, setConsent] = useState<CookieConsentState | null>(null);

  useEffect(() => {
    setConsent(readCookieConsent());
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<CookieConsentState>).detail;
      setConsent(detail ?? readCookieConsent());
    };
    window.addEventListener(COOKIE_CONSENT_EVENT, onChange);
    return () => window.removeEventListener(COOKIE_CONSENT_EVENT, onChange);
  }, []);

  if (counters.length === 0) return null;

  return (
    <>
      {counters.map((counter) => {
        if (!isCookielessProvider(counter.provider) && !hasConsentFor(counter.category, consent)) {
          return null;
        }
        if (counter.provider === 'umami' && counter.scriptUrl) {
          return (
            <UmamiScript
              key={`${counter.provider}:${counter.counterId}`}
              id={counter.counterId}
              scriptUrl={counter.scriptUrl}
            />
          );
        }
        if (counter.provider === 'rybbit' && counter.scriptUrl) {
          return (
            <RybbitScript
              key={`${counter.provider}:${counter.counterId}`}
              id={counter.counterId}
              scriptUrl={counter.scriptUrl}
            />
          );
        }
        if (counter.provider === 'yandex_metrika') {
          return (
            <YandexMetrika
              key={`${counter.provider}:${counter.counterId}`}
              id={counter.counterId}
            />
          );
        }
        if (counter.provider === 'google_analytics') {
          return (
            <GoogleAnalytics
              key={`${counter.provider}:${counter.counterId}`}
              id={counter.counterId}
            />
          );
        }
        if (counter.provider === 'vk_pixel') {
          return (
            <VkPixel key={`${counter.provider}:${counter.counterId}`} id={counter.counterId} />
          );
        }
        return null;
      })}
    </>
  );
}
