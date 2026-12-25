export interface CoverCropRect {
  readonly sx: number;
  readonly sy: number;
  readonly sw: number;
  readonly sh: number;
}

/** Детерминированный PRNG (Mulberry32). */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

/**
 * Строит 3-октавное поле органического 2D-шума сгорания `[0..1]` с вертикальной волной.
 *
 * @remarks
 * Волна симметрична по горизонтали, поэтому на широких экранах оба видимых
 * боковых крыла сгорают синхронно (без рассинхрона «слева ночь, справа день»),
 * а активная кромка с частицами пыли видна одновременно с обеих сторон контента.
 */
export function buildBurnNoiseField(
  width: number,
  height: number,
  seed: number,
  direction: 'up' | 'down' = 'up',
): Float32Array {
  const w = Math.max(2, Math.floor(width));
  const h = Math.max(2, Math.floor(height));
  const rng = createSeededRng(seed);

  const makeGrid = (gx: number, gy: number) => {
    const g = new Float32Array((gx + 1) * (gy + 1));
    for (let i = 0; i < g.length; i++) g[i] = rng();
    return { g, gx, gy };
  };

  const sample = (grid: { g: Float32Array; gx: number; gy: number }, u: number, v: number) => {
    const x = u * grid.gx;
    const y = v * grid.gy;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = Math.min(grid.gx, x0 + 1);
    const y1 = Math.min(grid.gy, y0 + 1);
    const fx = smoothstep(x - x0);
    const fy = smoothstep(y - y0);
    const stride = grid.gx + 1;
    const n00 = grid.g[y0 * stride + x0]!;
    const n10 = grid.g[y0 * stride + x1]!;
    const n01 = grid.g[y1 * stride + x0]!;
    const n11 = grid.g[y1 * stride + x1]!;
    const nx0 = n00 + (n10 - n00) * fx;
    const nx1 = n01 + (n11 - n01) * fx;
    return nx0 + (nx1 - nx0) * fy;
  };

  // Три октавы: крупная форма огня, средние языки и мелкая зернистость края.
  const oct1 = makeGrid(7, 4);
  const oct2 = makeGrid(15, 9);
  const oct3 = makeGrid(31, 18);

  const field = new Float32Array(w * h);
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;

  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const fbm = sample(oct1, u, v) * 0.54 + sample(oct2, u, v) * 0.31 + sample(oct3, u, v) * 0.15;
      // Волна сгорания симметрична по бокам: снизу вверх ('up') или сверху вниз ('down').
      const vertical = direction === 'down' ? v : 1 - v;
      const val = vertical * 0.36 + fbm * 0.64;
      field[y * w + x] = val;
      if (val < min) min = val;
      if (val > max) max = val;
    }
  }

  const span = max - min;
  if (span > 0) {
    for (let i = 0; i < field.length; i++) {
      field[i] = (field[i]! - min) / span;
    }
  }
  return field;
}

/** Прямоугольник обрезки, эквивалентный CSS `object-fit: cover; object-position: center`. */
export function computeCoverRect(
  imgW: number,
  imgH: number,
  canvasW: number,
  canvasH: number,
): CoverCropRect {
  if (imgW <= 0 || imgH <= 0 || canvasW <= 0 || canvasH <= 0) {
    return { sx: 0, sy: 0, sw: Math.max(0, imgW), sh: Math.max(0, imgH) };
  }
  const imgRatio = imgW / imgH;
  const canvasRatio = canvasW / canvasH;
  if (imgRatio > canvasRatio) {
    const sw = imgH * canvasRatio;
    return { sx: (imgW - sw) / 2, sy: 0, sw, sh: imgH };
  }
  const sh = imgW / canvasRatio;
  return { sx: 0, sy: (imgH - sh) / 2, sw: imgW, sh };
}
