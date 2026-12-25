import { computeCoverRect, createSeededRng } from './backdrop-noise';

export const NOISE_W = 160;
export const NOISE_H = 90;

const MAX_CANVAS_W = 1440;
const PRELOAD_TIMEOUT_MS = 4000;
const MAX_PARTICLES = 460;
/** Затемняющая вуаль для стилей без собственной тёмной пары (`tiltshift` в тёмной теме). */
const DARK_FALLBACK_VEIL = 'rgba(10, 10, 10, 0.70)';

interface DustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  age: number;
  life: number;
  rot: number;
  vrot: number;
  swirlPhase: number;
  r: number;
  g: number;
  b: number;
}

export interface BurnRunner {
  readonly preSample: (imgs: readonly HTMLImageElement[]) => void;
  readonly drawStill: (img: HTMLImageElement, dimForDark?: boolean) => void;
  readonly renderTransition: (
    from: HTMLImageElement,
    to: HTMLImageElement,
    noise: Float32Array,
    progress: number,
    fromDark: boolean,
    emberDark: boolean,
    dtMs: number,
    fromDimForDark?: boolean,
    toDimForDark?: boolean,
  ) => void;
  readonly renderTail: (img: HTMLImageElement, dtMs: number, dimForDark?: boolean) => number;
  readonly destroy: () => void;
}

export function nextEntropySeed(): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0]!;
  }
  return Math.floor(Math.random() * 0xffffffff) >>> 0;
}

const decodedImageCache = new Map<string, HTMLImageElement>();

/** Загружает и декодирует картинку с повторным использованием из кэша. */
export function loadCachedImage(url: string): Promise<HTMLImageElement | null> {
  const cached = decodedImageCache.get(url);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return Promise.resolve(cached);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    let settled = false;
    const done = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      if (result) decodedImageCache.set(url, result);
      resolve(result);
    };
    const timer = window.setTimeout(() => done(null), PRELOAD_TIMEOUT_MS);
    img.onload = () => {
      const finish = () => {
        window.clearTimeout(timer);
        done(img.naturalWidth > 0 ? img : null);
      };
      if (typeof img.decode === 'function') {
        img.decode().then(finish, finish);
      } else {
        finish();
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      done(null);
    };
    img.src = url;
  });
}

export function warmImageUrls(urls: readonly string[]): void {
  for (const url of urls) {
    if (!decodedImageCache.has(url)) void loadCachedImage(url);
  }
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  canvasW: number,
  canvasH: number,
  dimForDark = false,
) {
  const crop = computeCoverRect(img.naturalWidth, img.naturalHeight, canvasW, canvasH);
  ctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, canvasW, canvasH);
  if (dimForDark) {
    ctx.fillStyle = DARK_FALLBACK_VEIL;
    ctx.fillRect(0, 0, canvasW, canvasH);
  }
}

/** Пропускает чистый фон (`#fafafa` / `#0a0a0a`), чтобы в пыль распадались дома, буквы и схемы. */
function isContentPixel(r: number, g: number, b: number, fromDark: boolean): boolean {
  if (fromDark) return r > 28 || g > 28 || b > 28;
  return r < 236 || g < 236 || b < 236;
}

/**
 * 2D Canvas-движок сгорания через 3-октавный шум и цветных частиц пыли (без зависимостей от React).
 */
export function createBurnRunner(canvas: HTMLCanvasElement, seed: number): BurnRunner | null {
  const ctx = canvas.getContext('2d');
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = NOISE_W;
  maskCanvas.height = NOISE_H;
  const maskCtx = maskCanvas.getContext('2d');

  const fromSmallCanvas = document.createElement('canvas');
  fromSmallCanvas.width = NOISE_W;
  fromSmallCanvas.height = NOISE_H;
  const fromSmallCtx = fromSmallCanvas.getContext('2d', { willReadFrequently: true });

  const burnCanvas = document.createElement('canvas');
  const burnCtx = burnCanvas.getContext('2d');

  if (!ctx || !maskCtx || !fromSmallCtx || !burnCtx) return null;

  const syncSize = () => {
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(1, Math.round(rect.width || window.innerWidth));
    const cssH = Math.max(1, Math.round(rect.height || window.innerHeight));
    const scale = cssW > MAX_CANVAS_W ? MAX_CANVAS_W / cssW : 1;
    const w = Math.max(1, Math.round(cssW * scale));
    const h = Math.max(1, Math.round(cssH * scale));
    canvas.width = w;
    canvas.height = h;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    burnCanvas.width = w;
    burnCanvas.height = h;
    return { w, h };
  };

  let size = syncSize();
  const onResize = () => {
    size = syncSize();
  };
  window.addEventListener('resize', onResize, { passive: true });

  const maskImgData = maskCtx.createImageData(NOISE_W, NOISE_H);
  const rng = createSeededRng((seed ^ 0x9e3779b9) >>> 0);
  const particles: DustParticle[] = [];
  const sampledPixelsCache = new WeakMap<HTMLImageElement, Uint8ClampedArray | null>();
  let cachedFromPixels: Uint8ClampedArray | null = null;

  const preSample = (imgs: readonly HTMLImageElement[]) => {
    for (const img of imgs) {
      if (sampledPixelsCache.has(img)) continue;
      fromSmallCtx.clearRect(0, 0, NOISE_W, NOISE_H);
      drawCover(fromSmallCtx, img, NOISE_W, NOISE_H);
      try {
        sampledPixelsCache.set(img, fromSmallCtx.getImageData(0, 0, NOISE_W, NOISE_H).data);
      } catch {
        sampledPixelsCache.set(img, null);
      }
    }
  };

  const sampleFrom = (img: HTMLImageElement) => {
    if (!sampledPixelsCache.has(img)) preSample([img]);
    cachedFromPixels = sampledPixelsCache.get(img) ?? null;
  };

  const spawnDust = (noise: Float32Array, threshold: number, fromDark: boolean) => {
    const pixels = cachedFromPixels;
    const band = 0.048;
    let spawned = 0;

    for (let a = 0; a < 160 && spawned < 34 && particles.length < MAX_PARTICLES; a++) {
      const nx = Math.floor(rng() * NOISE_W);
      const ny = Math.floor(rng() * NOISE_H);
      const idx = ny * NOISE_W + nx;
      if (Math.abs(noise[idx]! - threshold) > band) continue;

      let r = fromDark ? 125 : 74;
      let g = fromDark ? 175 : 144;
      let b = fromDark ? 255 : 217;

      if (pixels) {
        const p = idx * 4;
        const pr = pixels[p]!;
        const pg = pixels[p + 1]!;
        const pb = pixels[p + 2]!;
        if (!isContentPixel(pr, pg, pb, fromDark)) continue;
        r = pr;
        g = pg;
        b = pb;
      }

      particles.push({
        x: (nx / NOISE_W) * size.w + (rng() - 0.5) * 6,
        y: (ny / NOISE_H) * size.h + (rng() - 0.5) * 6,
        vx: -28 + rng() * 92,
        vy: -75 - rng() * 95,
        size: 2.4 + rng() * 4.4,
        age: 0,
        life: 360 + rng() * 380,
        rot: rng() * Math.PI * 2,
        vrot: (rng() - 0.5) * 6,
        swirlPhase: rng() * Math.PI * 2,
        r,
        g,
        b,
      });
      spawned++;
    }
  };

  const stepParticles = (dtMs: number) => {
    const dt = Math.min(0.05, dtMs / 1000);
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i]!;
      pt.age += dtMs;
      if (pt.age >= pt.life) {
        particles.splice(i, 1);
        continue;
      }
      const t = pt.age / pt.life;
      pt.vx += 18 * dt;
      pt.vy -= 26 * dt;
      pt.x += (pt.vx + Math.sin(pt.swirlPhase + t * 8) * 26) * dt;
      pt.y += (pt.vy + Math.cos(pt.swirlPhase + t * 6) * 18) * dt;
      pt.rot += pt.vrot * dt;

      const alpha = (1 - t) * (1 - t) * 0.92;
      const sz = pt.size * (1 - t * 0.55);

      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.rot);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = `rgb(${pt.r} ${pt.g} ${pt.b})`;
      ctx.fillRect(-sz / 2, -sz / 2, sz, sz);
      ctx.restore();
    }
  };

  const renderTransition: BurnRunner['renderTransition'] = (
    from,
    to,
    noise,
    progress,
    fromDark,
    emberDark,
    dtMs,
    fromDimForDark = false,
    toDimForDark = false,
  ) => {
    sampleFrom(from);
    drawCover(ctx, to, size.w, size.h, toDimForDark);

    const edge = 0.085;
    const threshold = -edge + progress * (1 + edge * 2);
    const md = maskImgData.data;

    for (let i = 0; i < noise.length; i++) {
      const diff = noise[i]! - threshold;
      const p = i * 4;
      if (diff <= -edge) {
        md[p + 3] = 0;
      } else if (diff >= edge) {
        md[p] = 255;
        md[p + 1] = 255;
        md[p + 2] = 255;
        md[p + 3] = 255;
      } else {
        const norm = (diff + edge) / (edge * 2);
        const smooth = norm * norm * (3 - 2 * norm);
        md[p] = 255;
        md[p + 1] = 255;
        md[p + 2] = 255;
        md[p + 3] = Math.round(smooth * 255);
      }
    }
    maskCtx.putImageData(maskImgData, 0, 0);

    burnCtx.globalCompositeOperation = 'source-over';
    burnCtx.clearRect(0, 0, size.w, size.h);
    drawCover(burnCtx, from, size.w, size.h, fromDimForDark);
    burnCtx.globalCompositeOperation = 'destination-in';
    burnCtx.imageSmoothingEnabled = true;
    burnCtx.drawImage(maskCanvas, 0, 0, size.w, size.h);
    burnCtx.globalCompositeOperation = 'source-over';
    ctx.drawImage(burnCanvas, 0, 0, size.w, size.h);

    if (progress > 0.04 && progress < 0.96) {
      const edgeAlpha = emberDark ? 0.14 : 0.1;
      for (let i = 0; i < noise.length; i++) {
        const d = Math.abs(noise[i]! - threshold);
        const p = i * 4;
        if (d < 0.026) {
          const k = 1 - d / 0.026;
          md[p] = emberDark ? 120 : 74;
          md[p + 1] = emberDark ? 175 : 144;
          md[p + 2] = emberDark ? 255 : 217;
          md[p + 3] = Math.round(k * 255 * edgeAlpha);
        } else {
          md[p + 3] = 0;
        }
      }
      maskCtx.putImageData(maskImgData, 0, 0);
      ctx.drawImage(maskCanvas, 0, 0, size.w, size.h);
    }

    spawnDust(noise, threshold, fromDark);
    stepParticles(dtMs);
  };

  return {
    preSample,
    drawStill: (img, dimForDark = false) => drawCover(ctx, img, size.w, size.h, dimForDark),
    renderTransition,
    renderTail: (img, dtMs, dimForDark = false) => {
      drawCover(ctx, img, size.w, size.h, dimForDark);
      stepParticles(dtMs);
      return particles.length;
    },
    destroy: () => window.removeEventListener('resize', onResize),
  };
}
