import type React from 'react';

/**
 * Цветной фоновый засвет щели на уровне `z-14` (строго между листом панели
 * `z-13` и её контентом `z-15`, и строго ниже стенок страницы `z-20`).
 *
 * Живёт внутри самой полосы (`Header`, `center`, `Footer`), поэтому скроллится
 * 1:1 вместе с ней без JS.
 */
export function RowSlitGlow({
  outerColor,
  innerColor,
  bottomColor,
}: {
  readonly outerColor: string;
  readonly innerColor: string;
  readonly bottomColor?: string;
}) {
  const vars = {
    '--row-glow-outer': outerColor,
    '--row-glow-inner': innerColor,
    ...(bottomColor ? { '--row-glow-bottom': bottomColor } : {}),
  } as React.CSSProperties;

  return (
    <>
      <span
        aria-hidden="true"
        data-part="row-slit-glow"
        data-side="left"
        data-edge="outer"
        className="row-slit-glow"
        style={vars}
      />
      <span
        aria-hidden="true"
        data-part="row-slit-glow"
        data-side="left"
        data-edge="inner"
        className="row-slit-glow"
        style={vars}
      />
      <span
        aria-hidden="true"
        data-part="row-slit-glow"
        data-side="right"
        data-edge="outer"
        className="row-slit-glow"
        style={vars}
      />
      <span
        aria-hidden="true"
        data-part="row-slit-glow"
        data-side="right"
        data-edge="inner"
        className="row-slit-glow"
        style={vars}
      />
      {bottomColor && (
        <span
          aria-hidden="true"
          data-part="row-slit-glow"
          data-edge="bottom"
          className="row-slit-glow"
          style={vars}
        />
      )}
    </>
  );
}
