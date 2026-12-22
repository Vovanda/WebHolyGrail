/**
 * Объявления для скриптов шаблона на чистом JS: тесты импортируют их прямо из
 * `scripts/lib/`, а `contracts` собирается без `allowJs`.
 *
 * @remarks
 * Здесь только то, что тесты реально зовут. Дописывается по мере надобности.
 */
declare module '*/scripts/lib/zones.mjs' {
  export function classify(rel: string): string;
  export function markedSkip(full: string): boolean;
}
