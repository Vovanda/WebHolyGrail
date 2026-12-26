/**
 * Контраст по WCAG 2.1 — чтобы текст поверх цвета из админки оставался
 * читаемым (#64).
 *
 * @remarks
 * Палитру задаёт контент-менеджер, и «золотой» accent с белым текстом на
 * кнопке даёт ~1.7:1 — надпись пропадает. Цвет текста поэтому не зашит в
 * компонентах, а считается от фона.
 */

/** Текст поверх светлого фона. */
export const DARK_FG = '#0b1120';
/** Текст поверх тёмного фона. */
export const LIGHT_FG = '#f8fafc';

const HEX = /^#[0-9a-fA-F]{6}$/;

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Относительная яркость цвета `#rrggbb`. */
export function luminance(hex: string): number {
  const r = channel(parseInt(hex.slice(1, 3), 16));
  const g = channel(parseInt(hex.slice(3, 5), 16));
  const b = channel(parseInt(hex.slice(5, 7), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Отношение контраста двух цветов: от 1 (совпадают) до 21 (чёрный/белый). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Порог WCAG AA для обычного текста. */
const AA_NORMAL = 4.5;
const AA_TARGET = 4.6;

function parseHex(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

function toHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = parseHex(a);
  const [br, bg, bb] = parseHex(b);
  return toHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}

/**
 * Цвет текста поверх `background` — тот из мягких, который читается лучше.
 * Если и он не дотягивает до AA (у части акцентов запас меньше 4.5), берём
 * чистый чёрный или белый: разница на глаз почти незаметна, а порог проходит.
 *
 * Невалидный hex → светлый текст (как было до токена).
 */
export function readableTextOn(background: string): string {
  if (!HEX.test(background)) return LIGHT_FG;

  const preferDark = contrastRatio(background, DARK_FG) >= contrastRatio(background, LIGHT_FG);
  const soft = preferDark ? DARK_FG : LIGHT_FG;
  if (contrastRatio(background, soft) >= AA_NORMAL) return soft;

  return preferDark ? '#000000' : '#ffffff';
}

/**
 * Контрастный оттенок `accent` для текста и ссылок поверх `background` (WCAG AA >= 4.5).
 *
 * @remarks
 * Яркий жёлтый или золотой бренд отлично смотрится на тёмном фоне и на кнопках
 * с тёмным текстом, но на белом фоне даёт контраст ~1.6:1. Если исходный акцент
 * уже проходит AA, он возвращается без изменений; иначе плавно затемняется (на светлом)
 * или осветляется (на тёмном) с сохранением оттенка ровно до порога читаемости.
 */
export function readableAccentOn(accent: string, background: string): string {
  if (!HEX.test(accent)) return accent;
  const bg = HEX.test(background) ? background : '#ffffff';
  if (contrastRatio(accent, bg) >= AA_NORMAL) return accent;

  const target =
    contrastRatio(bg, '#000000') >= contrastRatio(bg, '#ffffff') ? '#000000' : '#ffffff';
  let lo = 0;
  let hi = 1;
  let best = target;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    const candidate = mixHex(accent, target, mid);
    if (contrastRatio(candidate, bg) >= AA_TARGET) {
      best = candidate;
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return best;
}

/**
 * Контрастный оттенок `accent` для текста поверх мягкой акцентной подложки
 * (`--color-accent-soft = color-mix(in srgb, accent <softMix>, background)`).
 *
 * @remarks
 * Подложка активного пункта меню ближе к `accent`, чем чистый фон страницы,
 * поэтому проверка контраста только против `background` проседает ниже 4.5:1
 * на подложке (например `#2563eb` на 22% синем даёт 3.78:1). Подбор против
 * вычисленной подложки гарантирует WCAG AA >= 4.5 и на подложке, и на чистом фоне.
 */
export function readableAccentOnSoft(accent: string, background: string, softMix = 0.22): string {
  if (!HEX.test(accent)) return accent;
  const bg = HEX.test(background) ? background : '#ffffff';
  const softBg = mixHex(bg, accent, softMix);
  return readableAccentOn(accent, softBg);
}
