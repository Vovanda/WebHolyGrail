import { cn } from '@/lib/utils';
import type { MediaRef } from 'contracts';
import { MediaImage } from '@/blocks/primitives/Media';

/**
 * BrandMark — квадратный логотип сайта.
 *
 * Источник:
 *  1. `logo` (SiteSettings.logo) задан → рендер `<img>` (Payload Media,
 *     URL через resolveMediaUrl)
 *  2. Иначе → generic acronym-fallback из `siteName` («Web Holy Grail» → «WHG»,
 *     «Кафе Зерно» → «КЗ»). Квадратный chip с акцент-фоном.
 *
 * R5 чистая функция. R0 контент в БД — логотип/имя из SiteSettings.
 */
export function BrandMark({
  logo,
  siteName,
  size = 36,
  className,
}: {
  readonly logo?: MediaRef | null | undefined;
  readonly siteName: string;
  readonly size?: number;
  readonly className?: string;
}) {
  if (logo) {
    /*
      Размер держит обёртка, а не сам кадр: кубик своего стиля в разметке
      не принимает - он перебил бы вид, заданный блоку.

      Знак ведёт на главную, поэтому открытие крупно ему не нужно. Ступени
      же нужны: владелец заливает логотип как есть, и в значок тридцати точек
      уезжал бы файл на весь экран.

      Логотип вписывается целиком: он бывает любой формы, а обрезанный знак
      хуже маленького. Заливка рамки снята - у логотипа прозрачный фон, и
      тон рамки просвечивал бы квадратом поверх шапки.
    */
    return (
      <span className={cn('block', className)} style={{ width: size, height: size }}>
        <MediaImage
          media={logo}
          place={`${size}px`}
          alt={siteName}
          fit="contain"
          loading="eager"
          fetchPriority="high"
          className="block h-full w-full bg-transparent object-contain"
          zoom={false}
        />
      </span>
    );
  }

  const acronym = makeAcronym(siteName);
  const fontSize = Math.round(size * (acronym.length >= 3 ? 0.4 : 0.5));

  return (
    <span
      role="img"
      aria-label={siteName}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-md',
        'bg-accent text-accent-fg font-display font-bold tracking-tight',
        className,
      )}
      style={{ width: size, height: size, fontSize, lineHeight: 1 }}
    >
      {acronym}
    </span>
  );
}

/** «Web Holy Grail» → «WHG», «Кафе Зерно» → «КЗ», «sawking-tech» → «ST». */
function makeAcronym(siteName: string): string {
  const words = siteName
    .split(/[\s\-_·/]+/u)
    .filter((w) => w.length > 0)
    .slice(0, 3);
  if (words.length === 0) return '?';
  return words.map((w) => w[0]!.toLocaleUpperCase()).join('');
}
