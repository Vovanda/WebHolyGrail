import type { MediaDoc, PageBackgroundSettings } from 'contracts';

import { CMS_URL } from '@/lib/cms-url';

import { BackdropRealityJump } from './BackdropRealityJump';
import {
  groupBackdropMedia,
  parseBackdropFilename,
  serializeBackdropPair,
  type BackdropMediaDoc,
} from './backdrop-jump';

function resolveStyleKey(ref: PageBackgroundSettings['image'] | undefined): string | null {
  if (!ref || typeof ref !== 'object') return null;
  const doc = ref as BackdropMediaDoc;
  const name = doc.filename ?? doc.url?.split('?')[0]?.split('/').pop() ?? null;
  return parseBackdropFilename(name)?.styleKey ?? null;
}

async function fetchWhgBackgroundDocs(): Promise<MediaDoc[]> {
  try {
    const res = await fetch(
      `${CMS_URL}/api/media?where[prefix][in]=backgrounds,media/backgrounds&limit=30&depth=0`,
      { cache: 'no-store' },
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { readonly docs?: readonly MediaDoc[] };
    return [...(data.docs ?? [])];
  } catch {
    return [];
  }
}

/**
 * Серверный слой прыжка реальностей витрины WHG.
 *
 * @remarks
 * Живёт строго в `blocks/domain/whg/` (не едет синком в дочерние сайты) и не
 * требует изменений в `SiteSettings` или БД: читает опубликованные пары фонов
 * из папки `media/backgrounds` медиатеки (R0). Если фонов меньше двух,
 * возвращает `null` и не грузит клиентский скрипт (R7).
 */
export async function WhgBackdropOverlay({
  background,
}: {
  readonly background?: PageBackgroundSettings | undefined;
}) {
  const light = background?.image ?? null;
  const dark = background?.imageDark ?? null;
  if (!light && !dark) return null;

  const docs = await fetchWhgBackgroundDocs();
  const frames = groupBackdropMedia(docs, background);
  if (frames.length === 0) return null;

  const finalStyleKey = resolveStyleKey(light) ?? resolveStyleKey(dark) ?? 'glass';
  const finalFrame = serializeBackdropPair(finalStyleKey, light, dark);
  // Фичефлаг смены фона при скролле (управляется через Infisical / env без деплоя).
  const enableScrollJump = process.env['WHG_BACKDROP_SCROLL_JUMP'] === 'true';

  return (
    <BackdropRealityJump
      frames={frames}
      finalFrame={finalFrame}
      stepMs={680}
      scope="home"
      darkFlashCount={2}
      enableScrollJump={enableScrollJump}
    />
  );
}
