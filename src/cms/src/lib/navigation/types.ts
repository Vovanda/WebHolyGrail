import type { Payload } from 'payload';

import type { MenuItemDoc, ModuleKey, NavNode } from 'contracts';

/** Контекст вычисления навигационного источника. */
export interface NavigationContext {
  readonly payload: Payload;
  readonly toggles: Readonly<Record<string, boolean>>;
  readonly pathname?: string | null | undefined;
  readonly item?: MenuItemDoc | undefined;
  readonly limit?: number | undefined;
}

/** Провайдер пунктов меню и канонических URL для `sitemap.xml` (R11). */
export interface SiteNavigationProvider {
  readonly key: string;
  readonly scope: 'site' | 'context';
  /** Ключ модуля, без которого провайдер не отдаёт пункты. */
  readonly module?: ModuleKey | undefined;
  readonly resolve: (ctx: NavigationContext) => Promise<NavNode[]>;
}
