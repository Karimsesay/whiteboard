import artistHalfHumanUrl from '../assets/images/artist_half_human_1797897672320.jpg';
import handBrushUrl from '../assets/images/hand_brush_cutout.png';
import handMarkerUrl from '../assets/images/hand_marker_cutout.png';
import handPenUrl from '../assets/images/hand_pen_cutout.png';
import handPencilUrl from '../assets/images/hand_pencil_cutout.png';
import { HandRenderOptions, HandStyle, TipCursor } from '../types/studio';

type PhotoHandKey = 'marker' | 'pen' | 'brush' | 'pencil';

interface HandSpriteMeta {
  url: string;
  /** Normalized (0..1) coordinates of the exact drawing nib/point inside the sprite */
  tipX: number;
  tipY: number;
  /** Base square draw size (in canvas units at scale 1) */
  baseDrawSize: number;
  /** Tight normalized bounds of non-transparent hand pixels (0..1) */
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

const HAND_SPRITES: Record<PhotoHandKey, HandSpriteMeta> = {
  marker: {
    url: handMarkerUrl,
    tipX: 155 / 720,
    tipY: 201 / 720,
    baseDrawSize: 470,
    bounds: { minX: 0.19, minY: 0.19, maxX: 0.99, maxY: 0.99 },
  },
  pen: {
    url: handPenUrl,
    tipX: 169 / 720,
    tipY: 227 / 720,
    baseDrawSize: 470,
    bounds: { minX: 0.21, minY: 0.2, maxX: 0.99, maxY: 0.99 },
  },
  brush: {
    url: handBrushUrl,
    tipX: 191 / 720,
    tipY: 162 / 720,
    baseDrawSize: 485,
    bounds: { minX: 0.24, minY: 0.2, maxX: 0.98, maxY: 0.99 },
  },
  pencil: {
    url: handPencilUrl,
    tipX: 146 / 720,
    tipY: 209 / 720,
    baseDrawSize: 470,
    bounds: { minX: 0.18, minY: 0.22, maxX: 0.99, maxY: 0.99 },
  },
};

const loadedImages: Partial<Record<PhotoHandKey, HTMLImageElement>> = {};
let loadedArtistImage: HTMLImageElement | null = null;
let artistSilhouetteCache = new Map<string, HTMLCanvasElement>();
const MAX_ARTIST_CACHE = 24;
let preloadPromise: Promise<void> | null = null;
const readyListeners = new Set<() => void>();

function notifyHandAssetsReady() {
  readyListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // Ignore listener errors
    }
  });
}

function loadArtistSilhouetteImage(): Promise<void> {
  if (typeof Image === 'undefined') return Promise.resolve();
  if (loadedArtistImage && loadedArtistImage.complete && loadedArtistImage.naturalWidth > 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      loadedArtistImage = img;
      notifyHandAssetsReady();
      resolve();
    };
    img.onerror = () => resolve();
    img.src = artistHalfHumanUrl;
    loadedArtistImage = img;
  });
}

function loadSingleHandImage(key: PhotoHandKey): Promise<void> {
  if (typeof Image === 'undefined') return Promise.resolve();
  const existing = loadedImages[key];
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      loadedImages[key] = img;
      // Measure tight visible pixel bounds once decoded so edge-framing never clips the hand
      if (typeof document !== 'undefined' && img.naturalWidth > 0 && img.naturalHeight > 0) {
        try {
          const probe = document.createElement('canvas');
          const pw = Math.min(180, img.naturalWidth);
          const ph = Math.min(180, img.naturalHeight);
          probe.width = pw;
          probe.height = ph;
          const pctx = probe.getContext('2d');
          if (pctx) {
            pctx.drawImage(img, 0, 0, pw, ph);
            const px = pctx.getImageData(0, 0, pw, ph).data;
            let minX = pw;
            let minY = ph;
            let maxX = 0;
            let maxY = 0;
            for (let y = 0; y < ph; y++) {
              for (let x = 0; x < pw; x++) {
                if (px[(y * pw + x) * 4 + 3] > 28) {
                  if (x < minX) minX = x;
                  if (x > maxX) maxX = x;
                  if (y < minY) minY = y;
                  if (y > maxY) maxY = y;
                }
              }
            }
            if (maxX > minX && maxY > minY) {
              HAND_SPRITES[key].bounds = {
                minX: Math.max(0, minX / pw),
                minY: Math.max(0, minY / ph),
                maxX: Math.min(1, (maxX + 1) / pw),
                maxY: Math.min(1, (maxY + 1) / ph),
              };
            }
          }
        } catch {
          // Keep default bounds on probe error
        }
      }
      notifyHandAssetsReady();
      resolve();
    };
    img.onerror = () => resolve();
    img.src = HAND_SPRITES[key].url;
    loadedImages[key] = img;
  });
}

/**
 * Ensures all photographic human hand sprites and the artist silhouette photo are loaded and decoded before
 * rendering frames or exporting video.
 */
export function preloadHandAssets(): Promise<void> {
  if (!preloadPromise) {
    preloadPromise = Promise.all([
      ...(Object.keys(HAND_SPRITES) as PhotoHandKey[]).map((k) => loadSingleHandImage(k)),
      loadArtistSilhouetteImage(),
    ]).then(() => undefined);
  }
  return preloadPromise;
}

/**
 * Subscribes to be notified once human hand assets finish decoding.
 */
export function onHandAssetsReady(listener: () => void): () => void {
  readyListeners.add(listener);
  // Start loading immediately if not already started
  void preloadHandAssets();
  return () => {
    readyListeners.delete(listener);
  };
}

// Kick off preloading immediately in browser environments
if (typeof window !== 'undefined') {
  void preloadHandAssets();
}

function resolveSpriteKey(handStyle: HandStyle): PhotoHandKey | null {
  switch (handStyle) {
    case 'marker':
    case 'left-marker':
    case 'half-human':
      return 'marker';
    case 'pen':
      return 'pen';
    case 'brush':
      return 'brush';
    case 'pencil':
      return 'pencil';
    default:
      return null;
  }
}

const tintedHandCache = new Map<string, HTMLCanvasElement>();
const MAX_TINTED_CACHE = 128;
const shadowedHandCache = new Map<string, { canvas: HTMLCanvasElement; pad: number }>();
const MAX_SHADOWED_CACHE = 160;

function parseHexRgb(hex?: string): [number, number, number] | null {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return null;
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

function quantizeHexForCache(hex?: string): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return 'orig';
  const q = (v: number) => Math.min(255, Math.round(v / 12) * 12).toString(16).padStart(2, '0');
  return `#${q(rgb[0])}${q(rgb[1])}${q(rgb[2])}`;
}

interface ToolCorridorSpec {
  tipX: number;
  tipY: number;
  tailX: number;
  tailY: number;
}

const TOOL_CORRIDORS: Record<PhotoHandKey, ToolCorridorSpec> = {
  marker: { tipX: 155, tipY: 201, tailX: 515, tailY: 382 },
  pen: { tipX: 169, tipY: 227, tailX: 580, tailY: 398 },
  brush: { tipX: 191, tipY: 162, tailX: 615, tailY: 515 },
  pencil: { tipX: 146, tipY: 209, tailX: 640, tailY: 455 },
};

interface SpriteBakeData {
  w: number;
  h: number;
  basePixels: Uint8ClampedArray;
  skinWeight: Float32Array;
  skinShaded: Float32Array;
  skinLift: Float32Array;
  toolWeight: Float32Array;
  toolShade: Float32Array;
  toolGloss: Float32Array;
  activeIndices: Int32Array;
}

const spriteBakeCache = new Map<PhotoHandKey, SpriteBakeData>();
const shadowMaskCache = new Map<string, { canvas: HTMLCanvasElement; w: number; h: number; pad: number }>();

function getOrBakeSpriteData(key: PhotoHandKey, img: HTMLImageElement): SpriteBakeData | null {
  const existing = spriteBakeCache.get(key);
  if (existing) return existing;

  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  if (!natW || !natH || typeof document === 'undefined') return null;

  // Bake at max 480px so tinting runs >2.25x faster with crisp rendering quality
  const maxDim = 480;
  const scale = Math.min(1, maxDim / Math.max(natW, natH));
  const w = Math.max(1, Math.round(natW * scale));
  const h = Math.max(1, Math.round(natH * scale));

  const offscreen = document.createElement('canvas');
  offscreen.width = w;
  offscreen.height = h;
  const octx = offscreen.getContext('2d');
  if (!octx) return null;

  octx.drawImage(img, 0, 0, w, h);
  const imgData = octx.getImageData(0, 0, w, h);
  const basePixels = new Uint8ClampedArray(imgData.data);

  const total = w * h;
  const skinWeight = new Float32Array(total);
  const skinShaded = new Float32Array(total);
  const skinLift = new Float32Array(total);
  const toolWeight = new Float32Array(total);
  const toolShade = new Float32Array(total);
  const toolGloss = new Float32Array(total);
  const activeList: number[] = [];

  const spec = TOOL_CORRIDORS[key];
  const dx = spec.tailX - spec.tipX;
  const dy = spec.tailY - spec.tipY;
  const axisLen = Math.max(1, Math.hypot(dx, dy));
  const ux = dx / axisLen;
  const uy = dy / axisLen;
  const sx = w / 720;
  const sy = h / 720;

  for (let py = 0; py < h; py++) {
    const ny = py / sy;
    const relY = ny - spec.tipY;
    for (let px = 0; px < w; px++) {
      const idx = py * w + px;
      const i = idx * 4;
      const a = basePixels[i + 3];
      if (a <= 4) continue;

      const r = basePixels[i];
      const g = basePixels[i + 1];
      const b = basePixels[i + 2];
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const satDelta = maxC - minC;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;

      // 1. Pre-bake warm skin mask & lighting curve
      let sw = 0;
      const chroma = r - b;
      if (r > g && g >= b && chroma > 8) {
        const warmRatio = (g - b) / chroma;
        const chromaStrength = Math.min(1, (chroma - 8) / 16);
        const upperCutoff =
          warmRatio <= 0.56 ? 1 : Math.max(0, Math.min(1, (0.67 - warmRatio) / 0.11));
        const lowerCutoff =
          warmRatio >= 0.05 ? 1 : Math.max(0, Math.min(1, (warmRatio + 0.04) / 0.09));
        sw = chromaStrength * upperCutoff * lowerCutoff;
      }
      if (sw > 0.01) {
        const lumNorm = lum / 255;
        const rel = Math.max(0.08, lumNorm / 0.63);
        skinWeight[idx] = sw;
        skinShaded[idx] = Math.pow(rel, 0.92);
        skinLift[idx] = lumNorm > 0.78 ? (lumNorm - 0.78) * 110 : 0;
      }

      // 2. Pre-bake tool corridor mask (nib, bristles, barrel)
      const nx = px / sx;
      if (sw < 0.35) {
        const relX = nx - spec.tipX;
        const proj = relX * ux + relY * uy;
        const perp = Math.abs(relX * -uy + relY * ux);
        let tw = 0;
        let shade = 1;
        let gloss = 0;

        if (key === 'marker') {
          if (proj >= -6 && proj <= 415 && perp <= 38 && satDelta < 40 && lum < 155) {
            tw = proj < 55 ? 0.96 : 0.92;
            shade = Math.max(0.24, Math.min(1.22, (lum + 14) / 72));
            gloss = lum > 82 ? (lum - 82) * 1.15 : 0;
          }
        } else if (key === 'pen') {
          if (proj >= -6 && proj <= 435 && perp <= 26 && satDelta < 38 && lum < 140) {
            tw = proj < 60 ? 0.96 : 0.9;
            shade = Math.max(0.26, Math.min(1.2, (lum + 16) / 74));
            gloss = lum > 78 ? (lum - 78) * 1.1 : 0;
          }
        } else if (key === 'brush') {
          if (proj >= -6 && proj <= 82 && perp <= 24 && satDelta < 44 && lum < 175) {
            tw = proj < 44 ? 0.97 : 0.88;
            shade = Math.max(0.32, Math.min(1.22, (lum + 18) / 70));
            gloss = lum > 95 ? (lum - 95) * 0.85 : 0;
          }
        } else if (key === 'pencil') {
          if (proj >= -6 && proj <= 35 && perp <= 15 && satDelta < 42 && lum < 150) {
            tw = 0.96;
            shade = Math.max(0.3, Math.min(1.18, (lum + 20) / 74));
          } else if (
            ((proj >= 72 && proj <= 122) || (proj >= 325 && proj <= 448)) &&
            perp <= 17 &&
            r - b > 45 &&
            b < 95
          ) {
            tw = 0.9;
            shade = Math.max(0.45, Math.min(1.2, lum / 155));
            gloss = lum > 175 ? (lum - 175) * 0.7 : 0;
          }
        }

        if (tw > 0) {
          toolWeight[idx] = tw;
          toolShade[idx] = shade;
          toolGloss[idx] = gloss;
        }
      }

      if (skinWeight[idx] > 0.01 || toolWeight[idx] > 0) {
        activeList.push(idx);
      }

      // 3. Softly feather the bottom-right forearm end & strip white border fringe once
      const diag = nx + ny;
      let fadeFactor = 1;
      if (diag > 1245) {
        const t = Math.max(0, Math.min(1, (diag - 1245) / 150));
        fadeFactor = Math.min(fadeFactor, 1 - t * t * (3 - 2 * t));
      }
      if (nx > 684) {
        const t = Math.max(0, Math.min(1, (nx - 684) / 36));
        fadeFactor = Math.min(fadeFactor, 1 - t * t * (3 - 2 * t));
      }
      if (ny > 684) {
        const t = Math.max(0, Math.min(1, (ny - 684) / 36));
        fadeFactor = Math.min(fadeFactor, 1 - t * t * (3 - 2 * t));
      }
      if (nx > 540 && ny > 690 && satDelta < 24 && lum > 170) {
        basePixels[i + 3] = 0;
      } else if (fadeFactor < 1) {
        basePixels[i + 3] = Math.round(basePixels[i + 3] * fadeFactor);
      }
    }
  }

  const baked: SpriteBakeData = {
    w,
    h,
    basePixels,
    skinWeight,
    skinShaded,
    skinLift,
    toolWeight,
    toolShade,
    toolGloss,
    activeIndices: Int32Array.from(activeList),
  };
  spriteBakeCache.set(key, baked);
  return baked;
}

function getTintedHandSprite(
  key: PhotoHandKey,
  img: HTMLImageElement,
  handColor?: string,
  toolColor?: string
): HTMLImageElement | HTMLCanvasElement {
  const skinRgb =
    handColor && handColor !== 'original' ? parseHexRgb(handColor) : null;
  const toolRgb = parseHexRgb(toolColor);

  const cacheKey = `${key}|${handColor && handColor !== 'original' ? handColor.toLowerCase() : 'orig'}|${quantizeHexForCache(toolColor)}`;
  const cached = tintedHandCache.get(cacheKey);
  if (cached) {
    tintedHandCache.delete(cacheKey);
    tintedHandCache.set(cacheKey, cached);
    return cached;
  }

  const baked = getOrBakeSpriteData(key, img);
  if (!baked || typeof document === 'undefined') return img;

  const { w, h, basePixels, skinWeight, skinShaded, skinLift, toolWeight, toolShade, toolGloss, activeIndices } = baked;
  const out = new Uint8ClampedArray(basePixels);

  if (skinRgb || toolRgb) {
    const [sr, sg, sb] = skinRgb || [0, 0, 0];
    const [tr, tg, tb] = toolRgb || [0, 0, 0];
    for (let k = 0; k < activeIndices.length; k++) {
      const idx = activeIndices[k];
      const i = idx * 4;
      let r = out[i];
      let g = out[i + 1];
      let b = out[i + 2];

      if (skinRgb) {
        const sw = skinWeight[idx];
        if (sw > 0.01) {
          const shaded = skinShaded[idx];
          const lift = skinLift[idx];
          const newR = Math.max(0, Math.min(255, sr * shaded + lift));
          const newG = Math.max(0, Math.min(255, sg * shaded + lift));
          const newB = Math.max(0, Math.min(255, sb * shaded + lift));
          r = Math.round(r + (newR - r) * sw);
          g = Math.round(g + (newG - g) * sw);
          b = Math.round(b + (newB - b) * sw);
          out[i] = r;
          out[i + 1] = g;
          out[i + 2] = b;
        }
      }

      if (toolRgb) {
        const tw = toolWeight[idx];
        if (tw > 0) {
          const shade = toolShade[idx];
          const gloss = toolGloss[idx];
          const nr = Math.max(0, Math.min(255, tr * shade + gloss));
          const ng = Math.max(0, Math.min(255, tg * shade + gloss));
          const nb = Math.max(0, Math.min(255, tb * shade + gloss));
          out[i] = Math.round(r + (nr - r) * tw);
          out[i + 1] = Math.round(g + (ng - g) * tw);
          out[i + 2] = Math.round(b + (nb - b) * tw);
        }
      }
    }
  }

  const offscreen = document.createElement('canvas');
  offscreen.width = w;
  offscreen.height = h;
  const octx = offscreen.getContext('2d');
  if (!octx) return img;
  octx.putImageData(new ImageData(out, w, h), 0, 0);

  if (tintedHandCache.size >= MAX_TINTED_CACHE) {
    const oldest = tintedHandCache.keys().next().value;
    if (oldest) tintedHandCache.delete(oldest);
  }
  tintedHandCache.set(cacheKey, offscreen);
  return offscreen;
}

const SPRITE_SHADOW_PAD = 30;

function getOrBakeShadowMask(
  key: PhotoHandKey,
  source: HTMLImageElement | HTMLCanvasElement,
  w: number,
  h: number,
  isSwapping: boolean
): { canvas: HTMLCanvasElement; w: number; h: number; pad: number } | null {
  const maskKey = `${key}|${isSwapping ? 'lift' : 'rest'}`;
  const cached = shadowMaskCache.get(maskKey);
  if (cached && cached.w === w && cached.h === h) return cached;

  if (typeof document === 'undefined') return null;
  const pad = SPRITE_SHADOW_PAD;
  const canvas = document.createElement('canvas');
  canvas.width = w + pad * 2;
  canvas.height = h + pad * 2;
  const octx = canvas.getContext('2d');
  if (!octx) return null;

  // Render Gaussian drop shadow once per (handStyle, isSwapping) and strip RGB foreground
  const liftMul = isSwapping ? 1.55 : 1;
  octx.save();
  octx.shadowColor = isSwapping ? 'rgba(18, 16, 13, 0.18)' : 'rgba(18, 16, 13, 0.24)';
  octx.shadowBlur = 12 * liftMul;
  octx.shadowOffsetX = 4 * liftMul;
  octx.shadowOffsetY = 8 * liftMul;
  octx.drawImage(source, pad, pad, w, h);
  octx.restore();

  // Remove the drawn silhouette itself so only the pure shadow remains for instant reuse
  octx.globalCompositeOperation = 'destination-out';
  octx.drawImage(source, pad, pad, w, h);
  octx.globalCompositeOperation = 'source-over';

  const entry = { canvas, w, h, pad };
  shadowMaskCache.set(maskKey, entry);
  return entry;
}

function getShadowedHandSprite(
  key: PhotoHandKey,
  source: HTMLImageElement | HTMLCanvasElement,
  handColor: string | undefined,
  toolColor: string | undefined,
  isSwapping: boolean
): { canvas: HTMLCanvasElement; pad: number } | null {
  const skinKey = handColor && handColor !== 'original' ? handColor.toLowerCase() : 'orig';
  const toolKey = quantizeHexForCache(toolColor);
  const cacheKey = `${key}|${skinKey}|${toolKey}|${isSwapping ? 'lift' : 'rest'}`;
  const cached = shadowedHandCache.get(cacheKey);
  if (cached) {
    shadowedHandCache.delete(cacheKey);
    shadowedHandCache.set(cacheKey, cached);
    return cached;
  }

  if (typeof document === 'undefined') return null;
  const w = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const h = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
  if (!w || !h) return null;

  const mask = getOrBakeShadowMask(key, source, w, h, isSwapping);
  if (!mask) return null;

  const pad = mask.pad;
  const canvas = document.createElement('canvas');
  canvas.width = w + pad * 2;
  canvas.height = h + pad * 2;
  const octx = canvas.getContext('2d');
  if (!octx) return null;

  // Instant 2-blit composite with zero Gaussian shadowBlur cost on color changes
  octx.drawImage(mask.canvas, 0, 0);
  octx.drawImage(source, pad, pad, w, h);

  if (shadowedHandCache.size >= MAX_SHADOWED_CACHE) {
    const oldest = shadowedHandCache.keys().next().value;
    if (oldest) shadowedHandCache.delete(oldest);
  }
  const entry = { canvas, pad };
  shadowedHandCache.set(cacheKey, entry);
  return entry;
}

function drawFloatingPenOnly(
  ctx: CanvasRenderingContext2D,
  cursor: TipCursor,
  baseScale: number,
  activeToolColor: string,
  handColor?: string
) {
  ctx.save();
  ctx.scale(baseScale, baseScale);
  ctx.rotate(0.55);
  ctx.shadowColor = 'rgba(0,0,0,0.22)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetX = 4;
  ctx.shadowOffsetY = 8;

  // Nib cone with active color tip
  ctx.fillStyle = '#E2E8F0';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(9, -24);
  ctx.lineTo(-4, -22);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = activeToolColor;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(4.2, -10.5);
  ctx.lineTo(-1.8, -9.8);
  ctx.closePath();
  ctx.fill();

  const customBarrel =
    handColor && handColor !== 'original' && /^#[0-9a-fA-F]{6}$/.test(handColor)
      ? handColor
      : null;
  ctx.fillStyle = customBarrel || activeToolColor;
  ctx.beginPath();
  ctx.roundRect(-6, -135, 16, 114, 4);
  ctx.fill();

  // Crisp grip band matching active color
  ctx.fillStyle = activeToolColor;
  ctx.fillRect(-6, -34, 16, 8);
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fillRect(-3, -128, 3, 92);

  if (cursor.phase === 'color') {
    ctx.beginPath();
    ctx.arc(1, -2, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = activeToolColor;
    ctx.fill();
  }
  ctx.restore();
}

interface HandBoxCorners {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function measureRotatedHandOverflow(
  cursorX: number,
  cursorY: number,
  box: HandBoxCorners,
  angle: number,
  scale: number,
  canvasWidth: number,
  canvasHeight: number,
  margin: number
): number {
  const cos = Math.cos(angle) * scale;
  const sin = Math.sin(angle) * scale;
  const xs = [box.left, box.right];
  const ys = [box.top, box.bottom];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 2; j++) {
      const rx = cursorX + xs[i] * cos - ys[j] * sin;
      const ry = cursorY + xs[i] * sin + ys[j] * cos;
      if (rx < minX) minX = rx;
      if (rx > maxX) maxX = rx;
      if (ry < minY) minY = ry;
      if (ry > maxY) maxY = ry;
    }
  }
  const overLeft = Math.max(0, margin - minX);
  const overRight = Math.max(0, maxX - (canvasWidth - margin));
  const overTop = Math.max(0, margin - minY);
  const overBottom = Math.max(0, maxY - (canvasHeight - margin));
  return overLeft + overRight + overTop + overBottom;
}

function solveFullHandFraming(params: {
  cursorX: number;
  cursorY: number;
  box: HandBoxCorners;
  baseAngle: number;
  canvasWidth: number;
  canvasHeight: number;
}): { angle: number; fitScale: number } {
  const { cursorX, cursorY, box, baseAngle, canvasWidth, canvasHeight } = params;
  const margin = Math.max(6, Math.round(canvasWidth * 0.008));

  const baseOver = measureRotatedHandOverflow(
    cursorX,
    cursorY,
    box,
    baseAngle,
    1,
    canvasWidth,
    canvasHeight,
    margin
  );
  if (baseOver <= 0.5) {
    return { angle: baseAngle, fitScale: 1 };
  }

  // Smoothly pivot the wrist inward so the entire hand remains inside the frame near edges
  let bestAngle = baseAngle;
  let bestOver = baseOver;
  const maxSwing = 2.05;
  const step = 0.05;

  // Prefer clockwise pivot near right edge and counterclockwise near bottom edge
  const preferClockwise = cursorX / Math.max(1, canvasWidth) >= cursorY / Math.max(1, canvasHeight);
  const signs = preferClockwise ? [1, -1] : [-1, 1];

  let foundZero = false;
  for (let d = step; d <= maxSwing + 0.001; d += step) {
    for (const sgn of signs) {
      const cand = baseAngle + sgn * d;
      const over = measureRotatedHandOverflow(
        cursorX,
        cursorY,
        box,
        cand,
        1,
        canvasWidth,
        canvasHeight,
        margin
      );
      if (over <= 0.5) {
        // Refine transition boundary by binary search for silky smooth motion
        let lo = baseAngle + sgn * Math.max(0, d - step);
        let hi = cand;
        for (let iter = 0; iter < 5; iter++) {
          const mid = (lo + hi) * 0.5;
          const mOver = measureRotatedHandOverflow(
            cursorX,
            cursorY,
            box,
            mid,
            1,
            canvasWidth,
            canvasHeight,
            margin
          );
          if (mOver <= 0.5) {
            hi = mid;
          } else {
            lo = mid;
          }
        }
        bestAngle = hi;
        bestOver = 0;
        foundZero = true;
        break;
      }
      if (over < bestOver) {
        bestOver = over;
        bestAngle = cand;
      }
    }
    if (foundZero) break;
  }

  if (bestOver <= 0.5) {
    return { angle: bestAngle, fitScale: 1 };
  }

  // In tight corners where rotation alone still touches an edge, scale smoothly to keep 100% of the hand visible
  let fitScale = 1;
  let loS = 0.56;
  let hiS = 1.0;
  for (let iter = 0; iter < 6; iter++) {
    const midS = (loS + hiS) * 0.5;
    const overS = measureRotatedHandOverflow(
      cursorX,
      cursorY,
      box,
      bestAngle,
      midS,
      canvasWidth,
      canvasHeight,
      margin
    );
    if (overS <= 0.5) {
      loS = midS;
    } else {
      hiS = midS;
    }
  }
  fitScale = Math.max(0.56, Math.min(1, loS));

  return { angle: bestAngle, fitScale };
}

function shadeRgbTuple(rgb: [number, number, number], factor: number): string {
  const r = Math.max(0, Math.min(255, Math.round(rgb[0] * factor)));
  const g = Math.max(0, Math.min(255, Math.round(rgb[1] * factor)));
  const b = Math.max(0, Math.min(255, Math.round(rgb[2] * factor)));
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Processes the studio artist photograph into a crisp, background-removed cutout
 * (head, hair bun, neck, slate apron, dark charcoal knit sweater torso & shoulder)
 * with the photo's original left arm softly removed so there are never double hands.
 */
function getArtistSilhouetteCutout(
  img: HTMLImageElement,
  handColor?: string
): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || !img.complete || img.naturalWidth <= 0) {
    return null;
  }

  const skinKey = handColor && handColor !== 'original' ? handColor.toLowerCase() : 'orig';
  const cached = artistSilhouetteCache.get(skinKey);
  if (cached) {
    artistSilhouetteCache.delete(skinKey);
    artistSilhouetteCache.set(skinKey, cached);
    return cached;
  }

  const srcW = img.naturalWidth;
  const srcH = img.naturalHeight;
  // Crop strictly around the artist's head, torso, apron, and shoulder (removing empty left/top margin & photo arm)
  const cropX = Math.floor(srcW * 0.36);
  const cropY = Math.floor(srcH * 0.13);
  const cropW = Math.max(1, Math.floor(srcW * 0.56));
  const cropH = Math.max(1, Math.floor(srcH * 0.87));

  const targetW = 420;
  const targetH = Math.max(1, Math.round((cropH / cropW) * targetW));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const octx = canvas.getContext('2d');
  if (!octx) return null;

  octx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, targetW, targetH);
  const imgData = octx.getImageData(0, 0, targetW, targetH);
  const data = imgData.data;

  // 1. Border flood-fill mask for clean white studio background removal (protects interior apron/skin highlights)
  const total = targetW * targetH;
  const isBg = new Uint8Array(total);
  const queue = new Int32Array(total);
  let qHead = 0;
  let qTail = 0;

  const isNearWhite = (idx4: number) => {
    const r = data[idx4];
    const g = data[idx4 + 1];
    const b = data[idx4 + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    return lum > 224 && maxC - minC < 26;
  };

  const enqueueIfBg = (x: number, y: number) => {
    const pos = y * targetW + x;
    if (isBg[pos]) return;
    if (isNearWhite(pos * 4)) {
      isBg[pos] = 1;
      queue[qTail++] = pos;
    }
  };

  for (let x = 0; x < targetW; x++) {
    enqueueIfBg(x, 0);
    enqueueIfBg(x, targetH - 1);
  }
  for (let y = 0; y < targetH; y++) {
    enqueueIfBg(0, y);
    enqueueIfBg(targetW - 1, y);
  }

  while (qHead < qTail) {
    const pos = queue[qHead++];
    const x = pos % targetW;
    const y = (pos - x) / targetW;
    if (x > 0) enqueueIfBg(x - 1, y);
    if (x < targetW - 1) enqueueIfBg(x + 1, y);
    if (y > 0) enqueueIfBg(x, y - 1);
    if (y < targetH - 1) enqueueIfBg(x, y + 1);
  }

  const skinRgb =
    handColor && handColor !== 'original' ? parseHexRgb(handColor) : null;

  // 2. Apply background alpha knock-out, 1px-2px anti-alias feathering, left-arm trim, and optional skin tint
  for (let y = 0; y < targetH; y++) {
    const origNy = (cropY + (y / targetH) * cropH) / srcH;
    for (let x = 0; x < targetW; x++) {
      const origNx = (cropX + (x / targetW) * cropW) / srcW;
      const pos = y * targetW + x;
      const i = pos * 4;

      if (isBg[pos]) {
        data[i + 3] = 0;
        continue;
      }

      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const satDelta = maxC - minC;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;

      // Soften bright fringe adjacent to background pixels (hair wisps & sweater edge)
      let bgNeighbors = 0;
      if (x > 0 && isBg[pos - 1]) bgNeighbors++;
      if (x < targetW - 1 && isBg[pos + 1]) bgNeighbors++;
      if (y > 0 && isBg[pos - targetW]) bgNeighbors++;
      if (y < targetH - 1 && isBg[pos + targetW]) bgNeighbors++;

      let alpha = 255;
      if (bgNeighbors > 0 && lum > 175 && satDelta < 28) {
        const t = Math.max(0, Math.min(1, (240 - lum) / 65));
        alpha = Math.round(alpha * t);
      }

      // Trim the outstretched left background arm below shoulder level (keeps face/chin above y=0.43 & torso apron right of x=0.398)
      if (origNy > 0.43 && origNy < 0.74) {
        const armCutX = origNy < 0.57 ? 0.435 : 0.402;
        if (origNx < armCutX) {
          const dist = armCutX - origNx;
          const fade = Math.max(0, Math.min(1, 1 - dist / 0.022));
          alpha = Math.round(alpha * fade);
        }
      }

      // Gently remove dark background shadow pixels along extreme left edge above waist
      if (origNx < 0.39 && origNy < 0.85) {
        alpha = 0;
      }

      // Slight bottom fade isn't needed since bottom sits off canvas bottom edge
      data[i + 3] = alpha;
      if (alpha === 0) continue;

      // Optional skin-tone tint on warm skin pixels (neck, ear, cheek profile)
      if (skinRgb) {
        const chroma = r - b;
        if (r > g && g >= b && chroma > 8) {
          const warmRatio = (g - b) / chroma;
          const chromaStrength = Math.min(1, (chroma - 8) / 16);
          const upperCutoff =
            warmRatio <= 0.56 ? 1 : Math.max(0, Math.min(1, (0.67 - warmRatio) / 0.11));
          const lowerCutoff =
            warmRatio >= 0.05 ? 1 : Math.max(0, Math.min(1, (warmRatio + 0.04) / 0.09));
          const skinWeight = chromaStrength * upperCutoff * lowerCutoff;
          if (skinWeight > 0.02) {
            const lumNorm = lum / 255;
            const rel = Math.max(0.08, lumNorm / 0.66);
            const shaded = Math.pow(rel, 0.92);
            const highlightLift = lumNorm > 0.78 ? (lumNorm - 0.78) * 95 : 0;
            const nr = Math.max(0, Math.min(255, skinRgb[0] * shaded + highlightLift));
            const ng = Math.max(0, Math.min(255, skinRgb[1] * shaded + highlightLift));
            const nb = Math.max(0, Math.min(255, skinRgb[2] * shaded + highlightLift));
            data[i] = Math.round(r + (nr - r) * skinWeight);
            data[i + 1] = Math.round(g + (ng - g) * skinWeight);
            data[i + 2] = Math.round(b + (nb - b) * skinWeight);
          }
        }
      }
    }
  }

  octx.putImageData(imgData, 0, 0);

  if (artistSilhouetteCache.size >= MAX_ARTIST_CACHE) {
    const oldest = artistSilhouetteCache.keys().next().value;
    if (oldest) artistSilhouetteCache.delete(oldest);
  }
  artistSilhouetteCache.set(skinKey, canvas);
  return canvas;
}

function drawHalfHumanArtistAndArm(params: {
  ctx: CanvasRenderingContext2D;
  cursor: TipCursor;
  wristX: number;
  wristY: number;
  wristAngle: number;
  effectiveScale: number;
  canvasWidth: number;
  canvasHeight: number;
  handColor?: string;
}) {
  const {
    ctx,
    cursor,
    wristX,
    wristY,
    wristAngle,
    effectiveScale,
    canvasWidth,
    canvasHeight,
    handColor,
  } = params;

  const skinRgb: [number, number, number] =
    (handColor && handColor !== 'original' ? parseHexRgb(handColor) : null) || [231, 180, 146];

  const unit = Math.max(0.55, Math.min(1.45, Math.min(canvasWidth, canvasHeight) / 1080));
  const figScale = unit * (0.88 + Math.min(0.32, effectiveScale * 0.22));

  // Position photographic artist in lower-right corner, leaning subtly toward active stroke & dodging when cursor draws near bottom-right
  const cursorNormX = cursor.x / Math.max(1, canvasWidth);
  const cursorNormY = cursor.y / Math.max(1, canvasHeight);
  const dodgeLeft =
    cursorNormX > 0.62 && cursorNormY > 0.6
      ? Math.min(canvasWidth * 0.2, (cursorNormX - 0.62) * canvasWidth * 0.5)
      : 0;

  const photoCutout = loadedArtistImage
    ? getArtistSilhouetteCutout(loadedArtistImage, handColor)
    : null;

  // Dimensions of photographic silhouette
  const figH = Math.min(canvasHeight * 0.54, 595 * figScale);
  const figW = photoCutout ? figH * (photoCutout.width / photoCutout.height) : 340 * figScale;

  // Subtle lean toward the cursor
  const leanX = Math.max(-24, Math.min(18, (cursorNormX - 0.52) * 34 * figScale));
  const leanRot = Math.max(-0.045, Math.min(0.035, (cursorNormX - 0.55) * 0.06));
  const drawX = Math.max(
    canvasWidth * 0.46,
    Math.min(canvasWidth - figW * 0.72, canvasWidth - figW * 0.88 - dodgeLeft + leanX)
  );
  const drawY = canvasHeight - figH + 20 * figScale;

  // Right shoulder anchor aligned with the dark knit sweater shoulder in artist_half_human photo
  // Inside our cropped cutout (cropX=0.36..0.92, cropY=0.13..1.00), foreground shoulder is around (0.43, 0.56)
  const rShoulderX = drawX + figW * (photoCutout ? 0.43 : 0.62);
  const rShoulderY = drawY + figH * (photoCutout ? 0.56 : 0.56);

  // 2-bone IK from foreground right shoulder to photographic marker hand's wrist
  const dxW = wristX - rShoulderX;
  const dyW = wristY - rShoulderY;
  const distW = Math.max(20, Math.hypot(dxW, dyW));
  const minBone = 155 * figScale;
  const L1 = Math.max(minBone, distW * 0.54);
  const L2 = Math.max(minBone * 0.94, distW * 0.54);
  const clampedD = Math.min(L1 + L2 - 4, distW);
  const cosAngle = Math.max(-1, Math.min(1, (L1 * L1 + clampedD * clampedD - L2 * L2) / (2 * L1 * clampedD)));
  const baseDir = Math.atan2(dyW, dxW);
  const elbowAngle = baseDir + Math.acos(cosAngle) * 0.86;
  const elbowX = rShoulderX + Math.cos(elbowAngle) * L1;
  const elbowY = rShoulderY + Math.sin(elbowAngle) * L1;

  ctx.save();

  // 1. Draw the clean photographic artist silhouette (with subtle studio shadow & slight lean)
  if (photoCutout) {
    ctx.save();
    const pivotX = drawX + figW * 0.52;
    const pivotY = canvasHeight;
    ctx.translate(pivotX, pivotY);
    ctx.rotate(leanRot);
    ctx.translate(-pivotX, -pivotY);
    ctx.shadowColor = 'rgba(15, 23, 42, 0.2)';
    ctx.shadowBlur = 24 * figScale;
    ctx.shadowOffsetX = -8 * figScale;
    ctx.shadowOffsetY = 6 * figScale;
    ctx.drawImage(photoCutout, drawX, drawY, figW, figH);
    ctx.restore();
  } else {
    // Brief ~10ms fallback while photograph finishes decoding
    const torsoTopX = drawX + figW * 0.5;
    const torsoTopY = canvasHeight - 155 * figScale;
    ctx.save();
    ctx.fillStyle = '#1E2126';
    ctx.beginPath();
    ctx.ellipse(torsoTopX, canvasHeight - 50 * figScale, 92 * figScale, 130 * figScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(torsoTopX - 8 * figScale, torsoTopY - 42 * figScale, 40 * figScale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 2. Seamless 2-bone IK right drawing arm (tapered skin-toned forearm + dark charcoal knit sleeve matched to sweater)
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.22)';
  ctx.shadowBlur = 16 * figScale;
  ctx.shadowOffsetX = 3 * figScale;
  ctx.shadowOffsetY = 9 * figScale;

  // Bare forearm (elbow -> wrist) matching active handColor
  const wristPerpX = -Math.sin(wristAngle);
  const wristPerpY = Math.cos(wristAngle);
  const armDir = Math.atan2(wristY - elbowY, wristX - elbowX);
  const armPerpX = -Math.sin(armDir);
  const armPerpY = Math.cos(armDir);
  const elbowHalfW = 24 * figScale;
  const wristHalfW = 19 * effectiveScale;

  const forearmGrad = ctx.createLinearGradient(
    elbowX - armPerpX * elbowHalfW,
    elbowY - armPerpY * elbowHalfW,
    elbowX + armPerpX * elbowHalfW,
    elbowY + armPerpY * elbowHalfW
  );
  forearmGrad.addColorStop(0, shadeRgbTuple(skinRgb, 1.04));
  forearmGrad.addColorStop(0.55, shadeRgbTuple(skinRgb, 0.94));
  forearmGrad.addColorStop(1, shadeRgbTuple(skinRgb, 0.76));

  ctx.fillStyle = forearmGrad;
  ctx.beginPath();
  ctx.moveTo(elbowX + armPerpX * elbowHalfW, elbowY + armPerpY * elbowHalfW);
  ctx.lineTo(wristX + wristPerpX * wristHalfW, wristY + wristPerpY * wristHalfW);
  ctx.lineTo(wristX - wristPerpX * wristHalfW, wristY - wristPerpY * wristHalfW);
  ctx.lineTo(elbowX - armPerpX * elbowHalfW, elbowY - armPerpY * elbowHalfW);
  ctx.closePath();
  ctx.fill();

  // Dark charcoal knit upper sleeve (shoulder -> elbow) matched to sweater fabric in artist photo
  const upperEndX = elbowX + (rShoulderX - elbowX) * 0.14;
  const upperEndY = elbowY + (rShoulderY - elbowY) * 0.14;
  const sleeveGrad = ctx.createLinearGradient(
    rShoulderX - 28 * figScale,
    rShoulderY - 22 * figScale,
    upperEndX + 26 * figScale,
    upperEndY + 22 * figScale
  );
  sleeveGrad.addColorStop(0, '#2B2F35');
  sleeveGrad.addColorStop(0.55, '#1D2025');
  sleeveGrad.addColorStop(1, '#14161A');

  ctx.strokeStyle = sleeveGrad;
  ctx.lineWidth = 56 * figScale;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(rShoulderX, rShoulderY);
  ctx.lineTo(upperEndX, upperEndY);
  ctx.stroke();

  // Subtle ribbed cuff band matching the knit sweater
  ctx.strokeStyle = '#2F343C';
  ctx.lineWidth = 58 * figScale;
  ctx.lineCap = 'butt';
  const cuffStartX = elbowX + (rShoulderX - elbowX) * 0.24;
  const cuffStartY = elbowY + (rShoulderY - elbowY) * 0.24;
  ctx.beginPath();
  ctx.moveTo(cuffStartX, cuffStartY);
  ctx.lineTo(upperEndX, upperEndY);
  ctx.stroke();

  // Fine knit seam highlight
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.lineWidth = 2 * figScale;
  ctx.beginPath();
  ctx.moveTo(cuffStartX - armPerpX * 12 * figScale, cuffStartY - armPerpY * 12 * figScale);
  ctx.lineTo(upperEndX - armPerpX * 12 * figScale, upperEndY - armPerpY * 12 * figScale);
  ctx.stroke();

  ctx.restore();
  ctx.restore();
}

function drawSprayMistConeOnCanvas(
  ctx: CanvasRenderingContext2D,
  nozzleX: number,
  nozzleY: number,
  effectiveScale: number,
  paintColor: string,
  sprayTimeSec: number,
  cursorSeed: number
) {
  const s = effectiveScale;
  const rgb = parseHexRgb(paintColor) || [37, 99, 235];
  const [cr, cg, cb] = rgb;
  const coneLen = Math.hypot(nozzleX, nozzleY);
  if (coneLen < 1) return;
  const coneAngle = Math.atan2(-nozzleY, -nozzleX);
  const pulse = 0.88 + 0.12 * Math.sin(sprayTimeSec * 22);

  // Soft wide aerosol spray plume from nozzle (nozzleX, nozzleY) to surface (0, 0)
  ctx.save();
  ctx.translate(nozzleX, nozzleY);
  ctx.rotate(coneAngle);

  const coneGrad = ctx.createLinearGradient(0, 0, coneLen * 1.14, 0);
  coneGrad.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, ${0.62 * pulse})`);
  coneGrad.addColorStop(0.45, `rgba(${cr}, ${cg}, ${cb}, ${0.26 * pulse})`);
  coneGrad.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, 0)`);

  ctx.fillStyle = coneGrad;
  ctx.beginPath();
  ctx.moveTo(0, -2.5 * s);
  ctx.lineTo(coneLen * 1.12, -26 * s);
  ctx.lineTo(coneLen * 1.12, 26 * s);
  ctx.lineTo(0, 2.5 * s);
  ctx.closePath();
  ctx.fill();

  // Animated micro aerosol droplets traveling from nozzle to surface
  const seed = sprayTimeSec * 14 + cursorSeed * 0.03;
  for (let i = 0; i < 18; i++) {
    const t = ((i * 0.173 + seed * 0.11) % 1 + 1) % 1;
    const spreadSeed = Math.sin(i * 19.7 + Math.floor(seed * 0.5) * 3.1);
    const dist = t * coneLen * 1.06;
    const lateral = spreadSeed * (2.2 + t * 21) * s;
    const r = (1.05 + t * 1.95) * s;
    const alpha = (1 - t * 0.72) * 0.74;
    ctx.fillStyle =
      i % 4 === 0
        ? `rgba(255, 255, 255, ${alpha * 0.65})`
        : `rgba(${cr}, ${cg}, ${cb}, ${alpha})`;
    ctx.beginPath();
    ctx.arc(dist, lateral, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Fresh wet-mist bloom halo directly at the painting target (0, 0)
  const bloomGrad = ctx.createRadialGradient(0, 0, 1, 0, 0, 26 * s);
  bloomGrad.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, ${0.4 * pulse})`);
  bloomGrad.addColorStop(0.55, `rgba(${cr}, ${cg}, ${cb}, ${0.15 * pulse})`);
  bloomGrad.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, 0)`);
  ctx.fillStyle = bloomGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 26 * s, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Draws the handless metallic Spray Paint Cup cylinder body hanging cleanly
 * beneath the grip of the photographic hand (drawn in local mirrored nozzle space).
 */
function drawSprayCupBodyOnly(
  ctx: CanvasRenderingContext2D,
  effectiveScale: number,
  paintColor: string,
  sprayTimeSec = 0,
  isSwapping = false
) {
  const s = effectiveScale;
  const rgb = parseHexRgb(paintColor) || [37, 99, 235];
  const [cr, cg, cb] = rgb;
  const darkPaint = `rgb(${Math.max(0, Math.round(cr * 0.62))}, ${Math.max(0, Math.round(cg * 0.62))}, ${Math.max(0, Math.round(cb * 0.62))})`;
  const lightPaint = `rgb(${Math.min(255, Math.round(cr + (255 - cr) * 0.42))}, ${Math.min(255, Math.round(cg + (255 - cg) * 0.42))}, ${Math.min(255, Math.round(cb + (255 - cb) * 0.42))})`;

  const tilt = 0.08 + (isSwapping ? -0.1 : Math.sin(sprayTimeSec * 8) * 0.012);
  const canW = 42 * s;
  const canH = 78 * s;
  const canX = -14 * s;
  const canY = 10 * s;

  // Grounded soft shadow beneath the cup
  ctx.save();
  ctx.translate(canX + canW * 0.55, canY + canH + 14 * s);
  const shGrad = ctx.createRadialGradient(0, 0, 4 * s, 0, 0, 36 * s);
  shGrad.addColorStop(0, 'rgba(15, 23, 42, 0.22)');
  shGrad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = shGrad;
  ctx.scale(1.25, 0.46);
  ctx.beginPath();
  ctx.arc(0, 0, 36 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.rotate(tilt);

  // Metallic neck collar linking actuator cap to dome
  ctx.fillStyle = '#CBD5E1';
  ctx.beginPath();
  ctx.roundRect(canX + canW * 0.34, canY - 8 * s, canW * 0.32, 16 * s, 2 * s);
  ctx.fill();

  // Dome shoulder (metallic top curve)
  const domeGrad = ctx.createLinearGradient(canX, canY, canX + canW, canY);
  domeGrad.addColorStop(0, '#94A3B8');
  domeGrad.addColorStop(0.28, '#F8FAFC');
  domeGrad.addColorStop(0.65, '#CBD5E1');
  domeGrad.addColorStop(1, '#475569');
  ctx.fillStyle = domeGrad;
  ctx.beginPath();
  ctx.moveTo(canX + 1.5 * s, canY + 17 * s);
  ctx.quadraticCurveTo(canX + canW * 0.5, canY - 7 * s, canX + canW - 1.5 * s, canY + 17 * s);
  ctx.closePath();
  ctx.fill();

  // Metallic cylinder base
  const bodyGrad = ctx.createLinearGradient(canX, 0, canX + canW, 0);
  bodyGrad.addColorStop(0, '#64748B');
  bodyGrad.addColorStop(0.22, '#F1F5F9');
  bodyGrad.addColorStop(0.55, '#CBD5E1');
  bodyGrad.addColorStop(1, '#334155');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.roundRect(canX, canY + 15 * s, canW, canH, 6 * s);
  ctx.fill();

  // Color-coded paint band around the spray cup
  const bandGrad = ctx.createLinearGradient(canX, 0, canX + canW, 0);
  bandGrad.addColorStop(0, darkPaint);
  bandGrad.addColorStop(0.28, lightPaint);
  bandGrad.addColorStop(0.68, paintColor);
  bandGrad.addColorStop(1, darkPaint);
  ctx.fillStyle = bandGrad;
  ctx.fillRect(canX, canY + 28 * s, canW, 46 * s);

  // Subtle white label stripe inside the color band
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.beginPath();
  ctx.roundRect(canX + 5.5 * s, canY + 38 * s, canW - 11 * s, 21 * s, 4 * s);
  ctx.fill();

  // Paint droplet badge on the label showing exact object color
  ctx.fillStyle = paintColor;
  ctx.beginPath();
  ctx.moveTo(canX + canW * 0.5, canY + 41.5 * s);
  ctx.bezierCurveTo(
    canX + canW * 0.5 + 7 * s,
    canY + 49.5 * s,
    canX + canW * 0.5 + 5 * s,
    canY + 55.5 * s,
    canX + canW * 0.5,
    canY + 55.5 * s
  );
  ctx.bezierCurveTo(
    canX + canW * 0.5 - 5 * s,
    canY + 55.5 * s,
    canX + canW * 0.5 - 7 * s,
    canY + 49.5 * s,
    canX + canW * 0.5,
    canY + 41.5 * s
  );
  ctx.closePath();
  ctx.fill();

  // Glossy rim collar rings
  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(canX - 0.8 * s, canY + 14 * s, canW + 1.6 * s, 3.6 * s);
  ctx.fillStyle = '#94A3B8';
  ctx.fillRect(canX - 0.8 * s, canY + 17.6 * s, canW + 1.6 * s, 2 * s);
  ctx.fillStyle = '#CBD5E1';
  ctx.fillRect(canX - 0.8 * s, canY + canH + 10.5 * s, canW + 1.6 * s, 3.8 * s);

  // Specular vertical shine along cylinder
  ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
  ctx.fillRect(canX + 7 * s, canY + 19 * s, 5 * s, canH - 8 * s);

  ctx.restore();
}

/**
 * Draws the compact color-coded spray actuator cap and white nozzle tip
 * directly over the hand's nib position (local 0, 0 in mirrored nozzle space).
 */
function drawSprayNozzleCapOnly(
  ctx: CanvasRenderingContext2D,
  effectiveScale: number,
  paintColor: string,
  isSwapping = false
) {
  const s = effectiveScale;
  const rgb = parseHexRgb(paintColor) || [37, 99, 235];
  const darkPaint = `rgb(${Math.max(0, Math.round(rgb[0] * 0.62))}, ${Math.max(0, Math.round(rgb[1] * 0.62))}, ${Math.max(0, Math.round(rgb[2] * 0.62))})`;
  const capPress = isSwapping ? 0 : 2.1 * s;
  const capW = 20 * s;
  const capH = 15 * s;
  const capX = -1 * s;
  const capY = -7.5 * s + capPress;

  ctx.save();
  // Short metallic collar underneath the cap button
  ctx.fillStyle = '#94A3B8';
  ctx.beginPath();
  ctx.roundRect(capX + 3 * s, capY + capH - 1 * s, capW - 6 * s, 6 * s, 2 * s);
  ctx.fill();

  // Color-coded actuator cap button
  ctx.fillStyle = paintColor;
  ctx.beginPath();
  ctx.roundRect(capX, capY, capW, capH, [4.5 * s, 4.5 * s, 2 * s, 2 * s]);
  ctx.fill();
  ctx.strokeStyle = darkPaint;
  ctx.lineWidth = Math.max(1, 1.3 * s);
  ctx.stroke();

  // Specular highlight across top edge of actuator cap
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.beginPath();
  ctx.roundRect(capX + 2.5 * s, capY + 2 * s, capW - 5 * s, 3.2 * s, 2 * s);
  ctx.fill();

  // White aerosol nozzle orifice tip facing left toward the artwork target
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(capX + 1.2 * s, capY + 5.6 * s, 3.6 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = paintColor;
  ctx.beginPath();
  ctx.arc(capX + 1.2 * s, capY + 5.6 * s, 1.6 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draws a lifelike human hand + drawing instrument (or Spray Paint Cup held by the exact same hand during color phase)
 * at the exact active stroke tip (cursor.x, cursor.y).
 * Supports steady wrist motion, full unclipped framing near all edges, left-handed grip,
 * floating nib-only mode, custom hand color, dynamic pen/brush color tinting, size, approach direction, tilt, and trace reticle.
 */
export function drawHandCursorOnCanvas(
  ctx: CanvasRenderingContext2D,
  cursor: TipCursor,
  handStyle: HandStyle,
  canvasWidth: number,
  options: HandRenderOptions = {}
) {
  if (!cursor.active) return;

  const {
    handSize = 1,
    handDirection = 'auto',
    handTilt = 0,
    trace = false,
    inkColor,
    handColor,
    paintTool = 'brush',
    sprayTimeSec = 0,
    canvasHeight = ctx.canvas.height > 0 ? ctx.canvas.height : Math.round((canvasWidth * 16) / 9),
  } = options;

  const activeSketchInk =
    inkColor && /^#[0-9a-fA-F]{6}$/.test(inkColor) ? inkColor : '#18181B';

  const cursorHex =
    cursor.inkColor && /^#[0-9a-fA-F]{6}$/.test(cursor.inkColor) ? cursor.inkColor : null;
  const activeToolColor =
    cursorHex || (cursor.phase === 'color' ? '#2563EB' : activeSketchInk);

  if (trace) {
    ctx.save();
    ctx.translate(cursor.x, cursor.y);
    ctx.strokeStyle = activeToolColor;
    ctx.fillStyle =
      cursor.phase === 'color'
        ? 'rgba(37, 99, 235, 0.14)'
        : 'rgba(26, 25, 22, 0.10)';
    ctx.lineWidth = Math.max(1.5, canvasWidth / 520);
    const r = Math.max(7, canvasWidth / 95);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, Math.max(2.2, r * 0.28), 0, Math.PI * 2);
    ctx.fillStyle = activeToolColor;
    ctx.fill();
    ctx.restore();
  }

  if (handStyle === 'none') return;

  const clampedSize = Math.max(0.5, Math.min(2.5, handSize));
  const baseScale = Math.max(0.58, Math.min(1.22, canvasWidth / 1020)) * clampedSize;
  const isLeftHanded = handStyle === 'left-marker';
  const dirSign = isLeftHanded ? -1 : 1;
  const isSprayMode = paintTool === 'spray-cup' && cursor.phase === 'color';

  // Pull the hand + nozzle slightly back from the target (0, 0) during spray painting
  // so the aerosol mist cone travels visibly onto the object surface.
  const baseNozzleX = isSprayMode ? dirSign * 52 * baseScale : 0;
  const baseNozzleY = isSprayMode ? -38 * baseScale : 0;

  let directionOffsetRad = 0;
  if (handDirection === 'bottom') {
    directionOffsetRad = -0.32;
  } else if (handDirection === 'right') {
    directionOffsetRad = 0.28;
  }

  const tiltRad = (Math.max(-15, Math.min(15, handTilt)) * Math.PI) / 180;
  // Calm, steady wrist micro-angle so the hand glides realistically without shaky wobble
  const swingRad =
    handDirection === 'auto'
      ? Math.max(-0.022, Math.min(0.022, Math.sin(cursor.angle) * 0.015))
      : Math.max(-0.012, Math.min(0.012, Math.sin(cursor.angle) * 0.008));

  const baseAngle = swingRad + directionOffsetRad + tiltRad;

  const spriteKey = resolveSpriteKey(handStyle);
  const img = spriteKey ? loadedImages[spriteKey] : undefined;
  const meta = spriteKey ? HAND_SPRITES[spriteKey] : undefined;
  const spriteReady = Boolean(spriteKey && meta && img && img.complete && img.naturalWidth > 0);

  let framingAngle = baseAngle;
  let framingScale = 1;

  if (handStyle === 'nib-only' || !spriteReady) {
    const toolBox: HandBoxCorners = isSprayMode
      ? {
          left: Math.min(-24 * baseScale, baseNozzleX - 34 * baseScale),
          right: Math.max(24 * baseScale, baseNozzleX + 42 * baseScale),
          top: Math.min(-24 * baseScale, baseNozzleY - 18 * baseScale),
          bottom: Math.max(24 * baseScale, baseNozzleY + 108 * baseScale),
        }
      : {
          left: -80 * baseScale,
          right: 60 * baseScale,
          top: -135 * baseScale,
          bottom: 20 * baseScale,
        };
    const solved = solveFullHandFraming({
      cursorX: cursor.x,
      cursorY: cursor.y,
      box: toolBox,
      baseAngle,
      canvasWidth,
      canvasHeight,
    });
    framingAngle = solved.angle;
    framingScale = solved.fitScale;
  } else if (meta) {
    const drawSize = meta.baseDrawSize * baseScale;
    const vb = meta.bounds;
    const rawBox: HandBoxCorners = isLeftHanded
      ? {
          left: baseNozzleX + (meta.tipX - vb.maxX) * drawSize,
          right: baseNozzleX + (meta.tipX - vb.minX) * drawSize,
          top: baseNozzleY + (vb.minY - meta.tipY) * drawSize,
          bottom: baseNozzleY + (vb.maxY - meta.tipY) * drawSize,
        }
      : {
          left: baseNozzleX + (vb.minX - meta.tipX) * drawSize,
          right: baseNozzleX + (vb.maxX - meta.tipX) * drawSize,
          top: baseNozzleY + (vb.minY - meta.tipY) * drawSize,
          bottom: baseNozzleY + (vb.maxY - meta.tipY) * drawSize,
        };
    const spriteBox: HandBoxCorners = isSprayMode
      ? {
          left: Math.min(rawBox.left, -22 * baseScale, baseNozzleX - 24 * baseScale),
          right: Math.max(rawBox.right, 22 * baseScale, baseNozzleX + 34 * baseScale),
          top: Math.min(rawBox.top, -22 * baseScale, baseNozzleY - 14 * baseScale),
          bottom: Math.max(rawBox.bottom, 22 * baseScale, baseNozzleY + 106 * baseScale),
        }
      : rawBox;
    const solved = solveFullHandFraming({
      cursorX: cursor.x,
      cursorY: cursor.y,
      box: spriteBox,
      baseAngle,
      canvasWidth,
      canvasHeight,
    });
    framingAngle = solved.angle;
    framingScale = solved.fitScale;
  }

  const effectiveScale = baseScale * framingScale;
  const nozzleX = isSprayMode ? dirSign * 52 * effectiveScale : 0;
  const nozzleY = isSprayMode ? -38 * effectiveScale : 0;

  // For 'half-human', draw articulated upper torso, artist head & 2-bone IK arm behind the photographic marker hand
  if (handStyle === 'half-human' && meta) {
    const drawSize = meta.baseDrawSize * effectiveScale;
    // Normalized wrist center inside hand_marker_cutout.png (~0.84, 0.84) relative to tip
    const relWristX = nozzleX + (0.83 - meta.tipX) * drawSize;
    const relWristY = nozzleY + (0.83 - meta.tipY) * drawSize;
    const cosF = Math.cos(framingAngle);
    const sinF = Math.sin(framingAngle);
    const wristX = cursor.x + relWristX * cosF - relWristY * sinF;
    const wristY = cursor.y + relWristX * sinF + relWristY * cosF;
    drawHalfHumanArtistAndArm({
      ctx,
      cursor,
      wristX,
      wristY,
      wristAngle: framingAngle + Math.PI * 0.25,
      effectiveScale,
      canvasWidth,
      canvasHeight,
      handColor,
    });
  }

  ctx.save();
  ctx.translate(cursor.x, cursor.y);
  ctx.rotate(framingAngle);

  // Active aerosol spray cone & wet-mist halo landing at (0, 0) during spray painting
  if (isSprayMode) {
    if (!cursor.brushSwapping) {
      drawSprayMistConeOnCanvas(
        ctx,
        nozzleX,
        nozzleY,
        effectiveScale,
        activeToolColor,
        sprayTimeSec,
        cursor.x + cursor.y
      );
    }
  } else {
    // Active ink/paint tip bead (subtle graphite point for pencil sketching; bold paint bead for brush/marker)
    ctx.save();
    if (handStyle === 'pencil' && cursor.phase !== 'color') {
      if (!cursor.brushSwapping) {
        const graphiteR = Math.max(1.3, 1.8 * effectiveScale);
        ctx.beginPath();
        ctx.arc(0, 0, graphiteR, 0, Math.PI * 2);
        ctx.fillStyle = activeToolColor;
        ctx.globalAlpha = 0.55;
        ctx.fill();
      }
    } else {
      const tipR =
        cursor.phase === 'color'
          ? Math.max(4.8, 6.5 * effectiveScale)
          : Math.max(2.8, 3.8 * effectiveScale);
      ctx.beginPath();
      ctx.arc(0, 0, tipR + 1.8, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, tipR, 0, Math.PI * 2);
      ctx.fillStyle = activeToolColor;
      ctx.fill();
    }
    ctx.restore();
  }

  if (handStyle === 'nib-only') {
    if (isSprayMode) {
      ctx.save();
      ctx.translate(nozzleX, nozzleY);
      if (isLeftHanded) {
        ctx.scale(-1, 1);
      }
      drawSprayCupBodyOnly(
        ctx,
        effectiveScale,
        activeToolColor,
        sprayTimeSec,
        Boolean(cursor.brushSwapping)
      );
      drawSprayNozzleCapOnly(
        ctx,
        effectiveScale,
        activeToolColor,
        Boolean(cursor.brushSwapping)
      );
      ctx.restore();
    } else {
      drawFloatingPenOnly(ctx, cursor, effectiveScale, activeToolColor, handColor);
    }
    ctx.restore();
    return;
  }

  if (!spriteKey || !meta) {
    ctx.restore();
    return;
  }

  // Trigger preload if not yet initiated
  void preloadHandAssets();

  if (img && img.complete && img.naturalWidth > 0) {
    const drawSize = meta.baseDrawSize * effectiveScale;
    const tipOffsetX = meta.tipX * drawSize;
    const tipOffsetY = meta.tipY * drawSize;
    const spriteToDraw = getTintedHandSprite(spriteKey, img, handColor, activeToolColor);
    const shadowed = getShadowedHandSprite(
      spriteKey,
      spriteToDraw,
      handColor,
      activeToolColor,
      Boolean(cursor.brushSwapping)
    );

    ctx.save();
    ctx.translate(nozzleX, nozzleY);
    if (isLeftHanded) {
      ctx.scale(-1, 1);
    }
    if (cursor.brushSwapping) {
      ctx.globalAlpha = 0.94;
    }

    // In spray mode, tuck the metallic spray paint cup behind the exact same photographic hand
    // so the real fingers appear to grip the cup naturally while the color band stays fully visible.
    if (isSprayMode) {
      drawSprayCupBodyOnly(
        ctx,
        effectiveScale,
        activeToolColor,
        sprayTimeSec,
        Boolean(cursor.brushSwapping)
      );
    }

    if (shadowed) {
      const spriteW = Math.max(1, shadowed.canvas.width - shadowed.pad * 2);
      const padDraw = (shadowed.pad / spriteW) * drawSize;
      ctx.drawImage(
        shadowed.canvas,
        -tipOffsetX - padDraw,
        -tipOffsetY - padDraw,
        drawSize + padDraw * 2,
        drawSize + padDraw * 2
      );
    } else {
      ctx.drawImage(spriteToDraw, -tipOffsetX, -tipOffsetY, drawSize, drawSize);
    }

    // Overlay the compact color-coded spray actuator cap directly over the hand's nib
    if (isSprayMode) {
      drawSprayNozzleCapOnly(
        ctx,
        effectiveScale,
        activeToolColor,
        Boolean(cursor.brushSwapping)
      );
    }
    ctx.restore();
  } else {
    // Brief initial-decode fallback before PNG sprite finishes decoding (~10ms)
    if (isSprayMode) {
      ctx.save();
      ctx.translate(nozzleX, nozzleY);
      if (isLeftHanded) {
        ctx.scale(-1, 1);
      }
      drawSprayCupBodyOnly(
        ctx,
        effectiveScale,
        activeToolColor,
        sprayTimeSec,
        Boolean(cursor.brushSwapping)
      );
      drawSprayNozzleCapOnly(
        ctx,
        effectiveScale,
        activeToolColor,
        Boolean(cursor.brushSwapping)
      );
      ctx.restore();
    } else {
      drawFloatingPenOnly(ctx, cursor, effectiveScale, activeToolColor, handColor);
    }
  }

  ctx.restore();
}
