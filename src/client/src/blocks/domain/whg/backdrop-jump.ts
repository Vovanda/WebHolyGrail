/**
 * Публичная точка входа чистых модулей прыжка реальностей витрины WHG (SRP / R11):
 * - `backdrop-noise.ts` — PRNG, 3-октавный 2D-шум и cover-кроп;
 * - `backdrop-media.ts` — парсинг имён медиатеки, группировка пар и выбор WebP-ступени;
 * - `backdrop-graph.ts` — граф близости, Синкхорн–Кнопп, маршруты и трёхактная кривая темпа.
 */
export * from './backdrop-noise';
export * from './backdrop-media';
export * from './backdrop-graph';
