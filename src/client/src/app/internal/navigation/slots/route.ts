import { NextResponse, type NextRequest } from 'next/server';

import { CMS_URL } from '@/lib/cms-url';
import { normalizeContextNavPath } from '@/lib/context-nav';
import { forwardedFor } from '@/lib/forwarded-for';

/**
 * Same-origin прокси слотов навигации: `/internal/navigation/slots?path=...` -> CMS (R15).
 *
 * @remarks
 * `RootLayout` в Next.js App Router не перерендеривается при клиентских переходах
 * по `<Link>`, поэтому `ContextNavPanel` обновляет боковую панель при смене маршрута
 * через этот узкий прокси на своём домене.
 */
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest): Promise<NextResponse> {
  const path = normalizeContextNavPath(request.nextUrl.searchParams.get('path'));
  const target = `${CMS_URL}/api/navigation/slots?path=${encodeURIComponent(path)}`;

  const upstream = await fetch(target, {
    method: 'GET',
    headers: {
      ...forwardedFor(request),
    },
    cache: 'no-store',
  }).catch(() => null);

  if (!upstream) {
    return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  }

  const data: unknown = await upstream.json().catch(() => ({}));
  return NextResponse.json(data, { status: upstream.status });
}
