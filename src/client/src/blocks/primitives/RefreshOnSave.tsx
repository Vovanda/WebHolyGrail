'use client';

import { RefreshRouteOnSave } from '@payloadcms/live-preview-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { CMS_URL } from '@/lib/cms-url';

/**
 * Обновление страницы в панели предпросмотра.
 *
 * @remarks
 * Панель рядом с формой держит эту же страницу в рамке и присылает ей весть
 * о каждом сохранении - в том числе о самосохранении черновика. Получив весть,
 * страница перезапрашивается на сервере и показывает свежую правку.
 *
 * Подключается только внутри iframe предпросмотра (`window.self !== window.top`):
 * на публичном сайте слушатель не нужен, а без проверки `RefreshRouteOnSave`
 * слал `postMessage` на fallback-origin (`http://localhost:3001`) с ошибкой в консоли.
 */
export function RefreshOnSave() {
  const router = useRouter();
  const [inIframe, setInIframe] = useState(false);

  useEffect(() => {
    try {
      setInIframe(window.self !== window.top);
    } catch {
      // Cross-origin parent iframe (например, админка на поддомене) — мы точно в iframe.
      setInIframe(true);
    }
  }, []);

  if (!inIframe) return null;
  return <RefreshRouteOnSave refresh={() => router.refresh()} serverURL={CMS_URL} />;
}
