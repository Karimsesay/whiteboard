import {
  CanvasAspectMode,
  ColorStroke,
  DrawingPattern,
  DrawingPlan,
  DrawingSettings,
  EngagementSettings,
  ImageComplexityMetrics,
  InkStroke,
  LayerVisibility,
  LedgerBookStyle,
  StrokePoint,
  SubjectGroup,
  SurfaceStyle,
  SurfaceTexture,
  TimelineClipSegment,
  TipCursor,
  VideoEffect,
  VideoTheme,
  ViewLayerMode,
} from '../types/studio';

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function buildCumLengths(points: StrokePoint[]): { cumLengths: number[]; totalLength: number } {
  const cumLengths: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i].x - points[i - 1].x;
    const dy = points[i].y - points[i - 1].y;
    total += Math.hypot(dx, dy);
    cumLengths.push(total);
  }
  return { cumLengths, totalLength: total };
}

function simplifyPolyline(points: StrokePoint[], epsilon: number): StrokePoint[] {
  if (points.length <= 2 || epsilon <= 0) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;

  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    if (end - start <= 1) continue;
    const ax = points[start].x;
    const ay = points[start].y;
    const bx = points[end].x;
    const by = points[end].y;
    const dx = bx - ax;
    const dy = by - ay;
    const segLen = Math.hypot(dx, dy);

    let maxDist = 0;
    let maxIdx = -1;
    for (let i = start + 1; i < end; i++) {
      const px = points[i].x;
      const py = points[i].y;
      const dist =
        segLen > 0.0001
          ? Math.abs(dy * px - dx * py + bx * ay - by * ax) / segLen
          : Math.hypot(px - ax, py - ay);
      if (dist > maxDist) {
        maxDist = dist;
        maxIdx = i;
      }
    }

    if (maxIdx !== -1 && maxDist > epsilon) {
      keep[maxIdx] = 1;
      stack.push([start, maxIdx], [maxIdx, end]);
    }
  }

  const out: StrokePoint[] = [];
  for (let i = 0; i < points.length; i++) {
    if (keep[i]) out.push(points[i]);
  }
  return out.length >= 2 ? out : [points[0], points[points.length - 1]];
}

export const FIXED_VIDEO_WIDTH = 1080;
export const FIXED_VIDEO_HEIGHT = 1920;
export const FIXED_VIDEO_ASPECT = '9:16' as const;
// 100% edge-to-edge full-width & full-height drawing paper matching the video canvas
export const TUTORIAL_PAPER_WIDTH = FIXED_VIDEO_WIDTH;
export const TUTORIAL_PAPER_HEIGHT = FIXED_VIDEO_HEIGHT;

function clampEvenDim(val: number, min: number, max: number): number {
  const clamped = Math.max(min, Math.min(max, Math.round(val)));
  return Math.max(min, clamped - (clamped % 2));
}

export function resolvePaperDimensions(settings?: Partial<DrawingSettings>): {
  width: number;
  height: number;
  aspect: CanvasAspectMode;
} {
  const aspect: CanvasAspectMode =
    settings?.canvasAspect === '16:9' ||
    settings?.canvasAspect === '1:1' ||
    settings?.canvasAspect === '4:5'
      ? settings.canvasAspect
      : '9:16';

  const base =
    aspect === '16:9'
      ? { w: 1920, h: 1080 }
      : aspect === '1:1'
      ? { w: 1080, h: 1080 }
      : aspect === '4:5'
      ? { w: 1080, h: 1350 }
      : { w: 1080, h: 1920 };

  if (typeof settings?.customPaperWidth === 'number' && settings.customPaperWidth >= 720) {
    const customW = clampEvenDim(settings.customPaperWidth, 720, 1920);
    const customH = clampEvenDim((customW * base.h) / base.w, 720, 2160);
    return { width: customW, height: customH, aspect };
  }

  return { width: base.w, height: base.h, aspect };
}

export interface ContainFitRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SourceCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/**
 * Detects uniform outer blank/transparent padding around an uploaded drawing
 * so excess paper borders don't shrink the artwork away from full width.
 * Never crops into actual artwork or full-bleed scenes.
 */
export function detectArtworkCropRect(img: HTMLImageElement): SourceCropRect {
  const natW = Math.max(1, img.naturalWidth || img.width || 1024);
  const natH = Math.max(1, img.naturalHeight || img.height || 576);
  const fallback: SourceCropRect = { sx: 0, sy: 0, sw: natW, sh: natH };

  if (typeof document === 'undefined' || natW < 24 || natH < 24) {
    return fallback;
  }

  const maxSample = 360;
  const scale = Math.min(1, maxSample / Math.max(natW, natH));
  const aw = Math.max(12, Math.round(natW * scale));
  const ah = Math.max(12, Math.round(natH * scale));

  const probeCanvas = document.createElement('canvas');
  probeCanvas.width = aw;
  probeCanvas.height = ah;
  const pCtx = probeCanvas.getContext('2d', { willReadFrequently: true });
  if (!pCtx) return fallback;

  pCtx.clearRect(0, 0, aw, ah);
  pCtx.drawImage(img, 0, 0, aw, ah);
  const px = pCtx.getImageData(0, 0, aw, ah).data;

  const corners = [
    0,
    (aw - 1) * 4,
    (ah - 1) * aw * 4,
    ((ah - 1) * aw + (aw - 1)) * 4,
  ];
  let transparentCorners = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  for (const idx of corners) {
    if (px[idx + 3] < 24) {
      transparentCorners++;
    } else {
      sumR += px[idx];
      sumG += px[idx + 1];
      sumB += px[idx + 2];
    }
  }

  const isTransparentBg = transparentCorners === 4;
  if (!isTransparentBg && transparentCorners > 0) {
    return fallback;
  }

  const bgR = sumR / 4;
  const bgG = sumG / 4;
  const bgB = sumB / 4;

  if (!isTransparentBg) {
    const bgLum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
    if (bgLum < 195) return fallback;
    for (const idx of corners) {
      const dist = Math.hypot(px[idx] - bgR, px[idx + 1] - bgG, px[idx + 2] - bgB);
      if (dist > 28) return fallback;
    }
  }

  const isBgPixel = (idx: number): boolean => {
    const a = px[idx + 3];
    if (a < 24) return true;
    if (isTransparentBg) return false;
    const dist = Math.hypot(px[idx] - bgR, px[idx + 1] - bgG, px[idx + 2] - bgB);
    return dist <= 22;
  };

  // Require at least 85% of outer perimeter pixels to match uniform blank margin
  let borderTotal = 0;
  let borderBg = 0;
  for (let x = 0; x < aw; x++) {
    borderTotal += 2;
    if (isBgPixel(x * 4)) borderBg++;
    if (isBgPixel(((ah - 1) * aw + x) * 4)) borderBg++;
  }
  for (let y = 1; y < ah - 1; y++) {
    borderTotal += 2;
    if (isBgPixel(y * aw * 4)) borderBg++;
    if (isBgPixel((y * aw + (aw - 1)) * 4)) borderBg++;
  }
  if (borderTotal === 0 || borderBg / borderTotal < 0.85) {
    return fallback;
  }

  let minX = aw;
  let maxX = -1;
  let minY = ah;
  let maxY = -1;
  for (let y = 0; y < ah; y++) {
    const rowOffset = y * aw;
    for (let x = 0; x < aw; x++) {
      if (!isBgPixel((rowOffset + x) * 4)) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) return fallback;
  const spanW = maxX - minX + 1;
  const spanH = maxY - minY + 1;
  if (spanW < aw * 0.12 || spanH < ah * 0.12) return fallback;

  // Only trim when meaningful blank margin (>= 6% on width or height) exists
  if (spanW >= aw * 0.94 && spanH >= ah * 0.94) return fallback;

  const padX = Math.max(2, Math.round(spanW * 0.015));
  const padY = Math.max(2, Math.round(spanH * 0.015));
  const cMinX = Math.max(0, minX - padX);
  const cMaxX = Math.min(aw - 1, maxX + padX);
  const cMinY = Math.max(0, minY - padY);
  const cMaxY = Math.min(ah - 1, maxY + padY);

  const sx = Math.max(0, Math.floor((cMinX / aw) * natW));
  const sy = Math.max(0, Math.floor((cMinY / ah) * natH));
  const ex = Math.min(natW, Math.ceil(((cMaxX + 1) / aw) * natW));
  const ey = Math.min(natH, Math.ceil(((cMaxY + 1) / ah) * natH));
  const sw = Math.max(16, ex - sx);
  const sh = Math.max(16, ey - sy);

  return { sx, sy, sw, sh };
}

/**
 * Computes a proportional "contain" rectangle filling the full-width 1080 × 1920
 * drawing paper without stretching, distorting, or squeezing the original artwork.
 */
export function computeReferenceContainRect(
  srcW: number,
  srcH: number,
  targetW: number,
  targetH: number,
  padRatio = 0.005
): ContainFitRect {
  const safeSrcW = Math.max(1, srcW);
  const safeSrcH = Math.max(1, srcH);
  const padX = Math.round(targetW * padRatio);
  const padY = Math.round(targetH * padRatio);
  const availW = Math.max(40, targetW - padX * 2);
  const availH = Math.max(40, targetH - padY * 2);
  const scale = Math.min(availW / safeSrcW, availH / safeSrcH);
  const drawW = Math.max(16, Math.round(safeSrcW * scale));
  const drawH = Math.max(16, Math.round(safeSrcH * scale));
  const x = Math.round((targetW - drawW) / 2);
  const y = Math.round((targetH - drawH) / 2);
  return { x, y, width: drawW, height: drawH };
}

function smoothPolylinePoints(points: StrokePoint[], passes = 1): StrokePoint[] {
  if (points.length <= 2 || passes <= 0) return points;
  let current = points;
  for (let pass = 0; pass < passes; pass++) {
    const next: StrokePoint[] = [current[0]];
    for (let i = 1; i < current.length - 1; i++) {
      next.push({
        x: current[i - 1].x * 0.25 + current[i].x * 0.5 + current[i + 1].x * 0.25,
        y: current[i - 1].y * 0.25 + current[i].y * 0.5 + current[i + 1].y * 0.25,
      });
    }
    next.push(current[current.length - 1]);
    current = next;
  }
  return current;
}

/**
 * Analyzes any uploaded or sample illustration and creates a multi-layer
 * stroke plan: fg-0.sketch, bg-0.sketch, fg-0.color, bg-0.color.
 * Always locks the drawing paper to full-width 1080 × 1920 dimensions so small or
 * mismatched images never shrink, crop, or stretch the tutorial video canvas.
 */
export function analyzeImageToPlan(
  img: HTMLImageElement,
  settings: DrawingSettings
): DrawingPlan {
  const natW = Math.max(1, img.naturalWidth || img.width || 1024);
  const natH = Math.max(1, img.naturalHeight || img.height || 576);
  const isLowResSource = Math.max(natW, natH) < 720;

  // Permanent 100% full-width & full-height high-resolution drawing paper matching selected format/width
  const { width, height } = resolvePaperDimensions(settings);

  // Intelligently trim any uniform blank margins so the drawing spans the full paper width
  const cropRect = detectArtworkCropRect(img);

  // High-resolution unpadded reference image canvas
  const refMaxSide = isLowResSource ? 1080 : 1440;
  const refScale = Math.min(refMaxSide / Math.max(cropRect.sw, cropRect.sh), 4.5);
  const refW = Math.max(64, Math.round(cropRect.sw * refScale));
  const refH = Math.max(64, Math.round(cropRect.sh * refScale));
  const referenceCanvas = document.createElement('canvas');
  referenceCanvas.width = refW;
  referenceCanvas.height = refH;
  const refCtx = referenceCanvas.getContext('2d')!;
  refCtx.fillStyle = '#FFFFFF';
  refCtx.fillRect(0, 0, refW, refH);
  refCtx.imageSmoothingEnabled = true;
  refCtx.imageSmoothingQuality = 'high';
  refCtx.drawImage(
    img,
    cropRect.sx,
    cropRect.sy,
    cropRect.sw,
    cropRect.sh,
    0,
    0,
    refW,
    refH
  );

  // Proportionally scale & center the drawing across the user-selected width ratio (default 100% full width)
  const artWidthRatio = Math.max(0.75, Math.min(1, settings.artworkWidthRatio ?? 1));
  const horizPadRatio = 0.004 + (1 - artWidthRatio) * 0.5;
  const sourceFitRect = computeReferenceContainRect(
    cropRect.sw,
    cropRect.sh,
    width,
    height,
    horizPadRatio
  );

  const sourceCanvas = document.createElement('canvas');
  sourceCanvas.width = width;
  sourceCanvas.height = height;
  const srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true })!;
  srcCtx.fillStyle = '#FFFFFF';
  srcCtx.fillRect(0, 0, width, height);
  srcCtx.imageSmoothingEnabled = true;
  srcCtx.imageSmoothingQuality = 'high';
  srcCtx.drawImage(
    img,
    cropRect.sx,
    cropRect.sy,
    cropRect.sw,
    cropRect.sh,
    sourceFitRect.x,
    sourceFitRect.y,
    sourceFitRect.width,
    sourceFitRect.height
  );

  const imgData = srcCtx.getImageData(0, 0, width, height);
  const data = imgData.data;
  const totalPixels = width * height;

  // 1. Compute luminance, RGB channel, and saturation maps
  const lum = new Float32Array(totalPixels);
  const sat = new Float32Array(totalPixels);
  const rChan = new Float32Array(totalPixels);
  const gChan = new Float32Array(totalPixels);
  const bChan = new Float32Array(totalPixels);
  for (let i = 0; i < totalPixels; i++) {
    const idx = i * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const a = data[idx + 3] / 255;
    const rr = r * a + 255 * (1 - a);
    const gg = g * a + 255 * (1 - a);
    const bb = b * a + 255 * (1 - a);
    rChan[i] = rr;
    gChan[i] = gg;
    bChan[i] = bb;
    lum[i] = 0.299 * rr + 0.587 * gg + 0.114 * bb;
    const maxC = Math.max(rr, gg, bb);
    const minC = Math.min(rr, gg, bb);
    sat[i] = maxC > 0 ? (maxC - minC) / maxC : 0;
  }

  // Gentle edge-preserving unsharp contrast boost on luminance when upscaling low-res inputs
  if (isLowResSource) {
    const rawLum = new Float32Array(lum);
    const minX = Math.max(1, sourceFitRect.x);
    const maxX = Math.min(width - 2, sourceFitRect.x + sourceFitRect.width);
    const minY = Math.max(1, sourceFitRect.y);
    const maxY = Math.min(height - 2, sourceFitRect.y + sourceFitRect.height);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const i = y * width + x;
        const avgNeighbor =
          (rawLum[i - 1] + rawLum[i + 1] + rawLum[i - width] + rawLum[i + width]) * 0.25;
        const sharpened = rawLum[i] + (rawLum[i] - avgNeighbor) * 0.55;
        lum[i] = Math.max(0, Math.min(255, sharpened));
      }
    }
  }

  // 2. Box-blur luminance for adaptive local contrast
  const localMean = new Float32Array(totalPixels);
  const radius = settings.hdMode ? 7 : 5;
  const temp = new Float32Array(totalPixels);
  for (let y = 0; y < height; y++) {
    let sum = 0;
    let count = 0;
    const row = y * width;
    for (let x = 0; x <= radius && x < width; x++) {
      sum += lum[row + x];
      count++;
    }
    for (let x = 0; x < width; x++) {
      temp[row + x] = sum / count;
      const right = x + radius + 1;
      const left = x - radius;
      if (right < width) {
        sum += lum[row + right];
        count++;
      }
      if (left >= 0) {
        sum -= lum[row + left];
        count--;
      }
    }
  }
  for (let x = 0; x < width; x++) {
    let sum = 0;
    let count = 0;
    for (let y = 0; y <= radius && y < height; y++) {
      sum += temp[y * width + x];
      count++;
    }
    for (let y = 0; y < height; y++) {
      localMean[y * width + x] = sum / count;
      const bottom = y + radius + 1;
      const top = y - radius;
      if (bottom < height) {
        sum += temp[bottom * width + x];
        count++;
      }
      if (top >= 0) {
        sum -= temp[top * width + x];
        count--;
      }
    }
  }

  // 3. Sobel luminance + chromatic RGB edge & stroke extraction preserving exact uploaded colors
  const inkBinary = new Uint8Array(totalPixels);
  const sketchMask = new Uint8Array(totalPixels);
  const lineCanvas = document.createElement('canvas');
  lineCanvas.width = width;
  lineCanvas.height = height;
  const lineCtx = lineCanvas.getContext('2d')!;
  const lineImg = lineCtx.createImageData(width, height);
  const linePixels = lineImg.data;

  const difficultyMode = settings.difficultyMode;
  const isPencilStyle = settings.style === 'pencil';
  const isSimpleLesson = isPencilStyle || difficultyMode === 'simple';
  const baseSensitivity = Math.max(0.1, Math.min(0.95, settings.inkThreshold));
  const sensitivity =
    difficultyMode === 'simple'
      ? Math.max(0.1, baseSensitivity - 0.08)
      : isPencilStyle
      ? Math.max(0.1, baseSensitivity - 0.04)
      : difficultyMode === 'detailed'
      ? Math.min(0.95, baseSensitivity + 0.14)
      : baseSensitivity;
  const darkDiffThresh = (isSimpleLesson ? 36 : 32) - sensitivity * 24;
  const edgeThresh = (isSimpleLesson ? 98 : 92) - sensitivity * 64;
  const absDarkThresh = (isSimpleLesson ? 70 : 78) + sensitivity * 54;

  let inkPixelCount = 0;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const gx =
        -lum[i - width - 1] +
        lum[i - width + 1] -
        2 * lum[i - 1] +
        2 * lum[i + 1] -
        lum[i + width - 1] +
        lum[i + width + 1];
      const gy =
        -lum[i - width - 1] -
        2 * lum[i - width] -
        lum[i - width + 1] +
        lum[i + width - 1] +
        2 * lum[i + width] +
        lum[i + width + 1];
      const grad = Math.hypot(gx, gy) * 0.25;

      // Chromatic RGB gradient catches edges between vivid colors of similar luminance
      const gxR =
        -rChan[i - width - 1] +
        rChan[i - width + 1] -
        2 * rChan[i - 1] +
        2 * rChan[i + 1] -
        rChan[i + width - 1] +
        rChan[i + width + 1];
      const gyR =
        -rChan[i - width - 1] -
        2 * rChan[i - width] -
        rChan[i - width + 1] +
        rChan[i + width - 1] +
        2 * rChan[i + width] +
        rChan[i + width + 1];
      const gxG =
        -gChan[i - width - 1] +
        gChan[i - width + 1] -
        2 * gChan[i - 1] +
        2 * gChan[i + 1] -
        gChan[i + width - 1] +
        gChan[i + width + 1];
      const gyG =
        -gChan[i - width - 1] -
        2 * gChan[i - width] -
        gChan[i - width + 1] +
        gChan[i + width - 1] +
        2 * gChan[i + width] +
        gChan[i + width + 1];
      const gxB =
        -bChan[i - width - 1] +
        bChan[i - width + 1] -
        2 * bChan[i - 1] +
        2 * bChan[i + 1] -
        bChan[i + width - 1] +
        bChan[i + width + 1];
      const gyB =
        -bChan[i - width - 1] -
        2 * bChan[i - width] -
        bChan[i - width + 1] +
        bChan[i + width - 1] +
        2 * bChan[i + width] +
        bChan[i + width + 1];
      const rgbGrad =
        Math.max(Math.hypot(gxR, gyR), Math.hypot(gxG, gyG), Math.hypot(gxB, gyB)) * 0.25;

      const localDiff = localMean[i] - lum[i];
      const isColorEdge = rgbGrad > edgeThresh * (isSimpleLesson ? 0.92 : 0.78);
      // Avoid picking up painterly shading gradients inside colored fills during simple/pencil lessons
      const isColorStroke =
        !isSimpleLesson && sat[i] > 0.16 && lum[i] < 245 && rgbGrad > 9;

      const isInk =
        (localDiff > darkDiffThresh && lum[i] < 216) ||
        (lum[i] < absDarkThresh && grad > (isSimpleLesson ? 14 : 8)) ||
        grad > edgeThresh ||
        isColorEdge ||
        isColorStroke;

      if (isInk) {
        inkBinary[i] = 1;
        inkPixelCount++;
      }
    }
  }

  // Prune isolated 1px speckles in simple/pencil mode so sketches look crisp and easy to follow
  if (isSimpleLesson) {
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = y * width + x;
        if (!inkBinary[i]) continue;
        const neighbors =
          inkBinary[i - 1] +
          inkBinary[i + 1] +
          inkBinary[i - width] +
          inkBinary[i + width] +
          inkBinary[i - width - 1] +
          inkBinary[i - width + 1] +
          inkBinary[i + width - 1] +
          inkBinary[i + width + 1];
        if (neighbors <= 1) {
          inkBinary[i] = 0;
          inkPixelCount = Math.max(0, inkPixelCount - 1);
        }
      }
    }
  }

  // Expand crisp 1px anti-aliased halo onto non-paper pixels so exact uploaded line weights & colors stay razor-sharp
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const pIdx = i * 4;
      if (data[pIdx + 3] <= 12) continue;

      const isCore = inkBinary[i] === 1;
      const nearCore =
        isCore ||
        inkBinary[i - 1] === 1 ||
        inkBinary[i + 1] === 1 ||
        inkBinary[i - width] === 1 ||
        inkBinary[i + width] === 1;

      if (!nearCore) continue;
      if (!isCore && lum[i] > 244 && sat[i] < 0.08) continue;

      sketchMask[i] = 1;
      linePixels[pIdx] = data[pIdx];
      linePixels[pIdx + 1] = data[pIdx + 1];
      linePixels[pIdx + 2] = data[pIdx + 2];
      linePixels[pIdx + 3] = data[pIdx + 3];
    }
  }
  lineCtx.putImageData(lineImg, 0, 0);

  // 4. Foreground vs Background Saliency Predicate anchored to the fitted artwork box
  const subjectCutoff = Math.max(0.15, Math.min(1.1, settings.subjectRadius ?? 0.52));
  const fitCenterX = sourceFitRect.x + sourceFitRect.width * 0.5;
  const fitCenterY = sourceFitRect.y + sourceFitRect.height * 0.5;
  const fitHalfW = Math.max(20, sourceFitRect.width * 0.5);
  const fitHalfH = Math.max(20, sourceFitRect.height * 0.5);
  const isForeground = (x: number, y: number): boolean => {
    const nx = (x - fitCenterX) / fitHalfW;
    const ny = (y - fitCenterY) / fitHalfH;
    const distSq = nx * nx * 0.85 + ny * ny * 1.15;
    const idx = y * width + x;
    const satBonus = sat[idx] * 0.28;
    return distSq - satBonus < subjectCutoff;
  };

  // 5. Trace connected contour polylines from inkBinary with original ink color sampling
  const visited = new Uint8Array(totalPixels);
  const rawStrokes: InkStroke[] = [];
  const dirs = [
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
    [0, -1],
    [1, -1],
  ];

  const baseArtScale = Math.max(0.95, Math.min(1.35, Math.max(sourceFitRect.width, sourceFitRect.height) / 880));
  const hdScale = settings.hdMode ? baseArtScale * 1.2 : baseArtScale;

  const sampleInkCoreRgb = (px: number, py: number): [number, number, number] => {
    const cx0 = Math.min(width - 1, Math.max(0, px));
    const cy0 = Math.min(height - 1, Math.max(0, py));
    const centerIdx = cy0 * width + cx0;
    const preferDark = lum[centerIdx] <= localMean[centerIdx] + 4;

    let bestIdx = centerIdx;
    let bestLum = lum[centerIdx];

    for (let dy = -1; dy <= 1; dy++) {
      const ny = cy0 + dy;
      if (ny < 0 || ny >= height) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const nx = cx0 + dx;
        if (nx < 0 || nx >= width) continue;
        const nIdx = ny * width + nx;
        const nLum = lum[nIdx];
        if (preferDark ? nLum < bestLum : nLum > bestLum) {
          bestLum = nLum;
          bestIdx = nIdx;
        }
      }
    }

    const pIdx = bestIdx * 4;
    const a = data[pIdx + 3] / 255;
    return [
      Math.round(data[pIdx] * a + 255 * (1 - a)),
      Math.round(data[pIdx + 1] * a + 255 * (1 - a)),
      Math.round(data[pIdx + 2] * a + 255 * (1 - a)),
    ];
  };

  const toHexByte = (v: number) => Math.min(255, Math.max(0, Math.round(v))).toString(16).padStart(2, '0');

  for (let y = 2; y < height - 2; y += 1) {
    for (let x = 2; x < width - 2; x += 1) {
      const startIdx = y * width + x;
      if (!inkBinary[startIdx] || visited[startIdx]) continue;

      const points: StrokePoint[] = [{ x, y }];
      visited[startIdx] = 1;

      const [r0, g0, b0] = sampleInkCoreRgb(x, y);
      let sumR = r0;
      let sumG = g0;
      let sumB = b0;
      let colorCount = 1;

      let cx = x;
      let cy = y;
      let lastDir = 0;
      let steps = 0;
      const maxSteps = settings.hdMode ? 420 : 260;

      while (steps < maxSteps) {
        let found = false;
        let bestX = cx;
        let bestY = cy;
        let bestDir = lastDir;
        let bestScore = -999;

        for (let r = 1; r <= 2; r++) {
          for (let d = 0; d < 8; d++) {
            const nx = cx + dirs[d][0] * r;
            const ny = cy + dirs[d][1] * r;
            if (nx < 1 || nx >= width - 1 || ny < 1 || ny >= height - 1) continue;
            const nIdx = ny * width + nx;
            if (inkBinary[nIdx] && !visited[nIdx]) {
              const dirDiff = Math.min(Math.abs(d - lastDir), 8 - Math.abs(d - lastDir));
              const score = (r === 1 ? 10 : 3) - dirDiff * 1.8;
              if (score > bestScore) {
                bestScore = score;
                bestX = nx;
                bestY = ny;
                bestDir = d;
                found = true;
              }
            }
          }
          if (found) break;
        }

        if (!found) break;

        const [nr, ng, nb] = sampleInkCoreRgb(bestX, bestY);
        if (points.length >= 4) {
          const avgR = sumR / colorCount;
          const avgG = sumG / colorCount;
          const avgB = sumB / colorCount;
          const colorDist = Math.abs(nr - avgR) + Math.abs(ng - avgG) + Math.abs(nb - avgB);
          if (colorDist > 52) {
            break;
          }
        }

        const bIdx = bestY * width + bestX;
        visited[bIdx] = 1;
        const markSimilarVisited = (nIdx: number) => {
          if (!inkBinary[nIdx] || visited[nIdx]) return;
          const d =
            Math.abs(rChan[nIdx] - nr) +
            Math.abs(gChan[nIdx] - ng) +
            Math.abs(bChan[nIdx] - nb);
          if (d < 48) {
            visited[nIdx] = 1;
          }
        };
        markSimilarVisited(bIdx + 1);
        markSimilarVisited(bIdx - 1);
        markSimilarVisited(bIdx + width);

        sumR += nr;
        sumG += ng;
        sumB += nb;
        colorCount++;

        const sampleStride = difficultyMode === 'simple' ? 2 : 1;
        if (steps % sampleStride === 0) {
          points.push({ x: bestX, y: bestY });
        }
        cx = bestX;
        cy = bestY;
        lastDir = bestDir;
        steps++;
      }

      if (points[points.length - 1].x !== cx || points[points.length - 1].y !== cy) {
        points.push({ x: cx, y: cy });
      }

      const minStrokeLen =
        (difficultyMode === 'simple'
          ? 11
          : isPencilStyle
          ? 7.5
          : difficultyMode === 'detailed'
          ? 1.5
          : 2.2) * hdScale;
      const strokeWidthFactor =
        difficultyMode === 'simple'
          ? isPencilStyle
            ? 1.08
            : 1.32
          : isPencilStyle
          ? 0.96
          : difficultyMode === 'detailed'
          ? 0.82
          : 1;
      const rdpEpsilon =
        difficultyMode === 'simple'
          ? 1.45 * hdScale
          : isPencilStyle
          ? 1.05 * hdScale
          : settings.hdMode
          ? 0.55 * hdScale
          : 0.72 * hdScale;

      if (points.length >= 2) {
        const smoothed = smoothPolylinePoints(points, isLowResSource ? 2 : 1);
        const finalPoints = rdpEpsilon > 0 ? simplifyPolyline(smoothed, rdpEpsilon) : smoothed;
        const { cumLengths, totalLength } = buildCumLengths(finalPoints);
        if (totalLength >= minStrokeLen) {
          const mid = finalPoints[Math.floor(finalPoints.length / 2)];
          const layerId = isForeground(Math.round(mid.x), Math.round(mid.y)) ? 'fg-0' : 'bg-0';
          const originalColor = `#${toHexByte(sumR / colorCount)}${toHexByte(sumG / colorCount)}${toHexByte(sumB / colorCount)}`;
          rawStrokes.push({
            points: finalPoints,
            cumLengths,
            totalLength,
            layerId,
            thickness: Math.max(1.3, 1.85 * settings.brush.size * hdScale * strokeWidthFactor),
            originalColor,
          });
        }
      }
    }
  }

  // In simple/pencil lesson mode, trim excess tiny shading/texture scribbles while preserving main outlines
  const simpleMaxStrokes = difficultyMode === 'simple' ? 140 : 210;
  if (isSimpleLesson && rawStrokes.length > simpleMaxStrokes) {
    const sortedByLen = [...rawStrokes].sort((a, b) => b.totalLength - a.totalLength);
    rawStrokes.length = 0;
    for (let i = 0; i < simpleMaxStrokes; i++) {
      rawStrokes.push(sortedByLen[i]);
    }
  }

  // 5b. Segment strokes into spatial subject clusters (connected + enclosed details)
  interface BBox {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  }

  interface TempCluster {
    id: number;
    strokeIndices: number[];
    bbox: BBox;
    totalLength: number;
    fgLength: number;
    cx: number;
    cy: number;
    layerId: 'fg-0' | 'bg-0';
  }

  const bboxArea = (b: BBox) => Math.max(1, (b.maxX - b.minX) * (b.maxY - b.minY));
  const bboxEdgeDist = (a: BBox, b: BBox): number => {
    const dx = Math.max(0, a.minX - b.maxX, b.minX - a.maxX);
    const dy = Math.max(0, a.minY - b.maxY, b.minY - a.maxY);
    return Math.hypot(dx, dy);
  };
  const pointToBBoxDist = (px: number, py: number, b: BBox): number => {
    const dx = Math.max(0, b.minX - px, px - b.maxX);
    const dy = Math.max(0, b.minY - py, py - b.maxY);
    return Math.hypot(dx, dy);
  };
  const mergeBBox = (a: BBox, b: BBox): BBox => ({
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
  });

  const cellPx = Math.max(
    isSimpleLesson ? 4 : 3,
    Math.round(Math.min(width, height) / (isSimpleLesson ? 105 : 145))
  );
  const gw = Math.max(1, Math.ceil(width / cellPx));
  const gh = Math.max(1, Math.ceil(height / cellPx));
  const dilatedGrid = new Uint8Array(gw * gh);

  for (let si = 0; si < rawStrokes.length; si++) {
    const pts = rawStrokes[si].points;
    for (let pi = 0; pi < pts.length; pi++) {
      const gx = Math.min(gw - 1, Math.max(0, Math.floor(pts[pi].x / cellPx)));
      const gy = Math.min(gh - 1, Math.max(0, Math.floor(pts[pi].y / cellPx)));
      for (let oy = -1; oy <= 1; oy++) {
        const ny = gy + oy;
        if (ny < 0 || ny >= gh) continue;
        for (let ox = -1; ox <= 1; ox++) {
          const nx = gx + ox;
          if (nx < 0 || nx >= gw) continue;
          dilatedGrid[ny * gw + nx] = 1;
        }
      }
    }
  }

  const compGrid = new Int32Array(gw * gh);
  let nextCompId = 1;
  const queue = new Int32Array(gw * gh);

  for (let i = 0; i < dilatedGrid.length; i++) {
    if (!dilatedGrid[i] || compGrid[i] !== 0) continue;
    const compId = nextCompId++;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    compGrid[i] = compId;

    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % gw;
      const cy = Math.floor(cur / gw);
      for (let oy = -1; oy <= 1; oy++) {
        const ny = cy + oy;
        if (ny < 0 || ny >= gh) continue;
        for (let ox = -1; ox <= 1; ox++) {
          if (ox === 0 && oy === 0) continue;
          const nx = cx + ox;
          if (nx < 0 || nx >= gw) continue;
          const nIdx = ny * gw + nx;
          if (dilatedGrid[nIdx] && compGrid[nIdx] === 0) {
            compGrid[nIdx] = compId;
            queue[tail++] = nIdx;
          }
        }
      }
    }
  }

  const clusterMap = new Map<number, TempCluster>();
  let totalAllLen = 0;

  for (let si = 0; si < rawStrokes.length; si++) {
    const s = rawStrokes[si];
    totalAllLen += s.totalLength;
    let compId = 0;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (let pi = 0; pi < s.points.length; pi++) {
      const pt = s.points[pi];
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
      if (compId === 0) {
        const gx = Math.min(gw - 1, Math.max(0, Math.floor(pt.x / cellPx)));
        const gy = Math.min(gh - 1, Math.max(0, Math.floor(pt.y / cellPx)));
        compId = compGrid[gy * gw + gx];
      }
    }

    if (compId === 0) compId = nextCompId++;
    const mid = s.points[Math.floor(s.points.length / 2)];
    const isFg = isForeground(Math.round(mid.x), Math.round(mid.y));

    let entry = clusterMap.get(compId);
    if (!entry) {
      entry = {
        id: compId,
        strokeIndices: [],
        bbox: { minX, minY, maxX, maxY },
        totalLength: 0,
        fgLength: 0,
        cx: 0,
        cy: 0,
        layerId: isFg ? 'fg-0' : 'bg-0',
      };
      clusterMap.set(compId, entry);
    }
    entry.strokeIndices.push(si);
    entry.bbox = mergeBBox(entry.bbox, { minX, minY, maxX, maxY });
    entry.totalLength += s.totalLength;
    if (isFg) entry.fgLength += s.totalLength;
    entry.cx += mid.x * s.totalLength;
    entry.cy += mid.y * s.totalLength;
  }

  let clusters = Array.from(clusterMap.values()).map((c) => ({
    ...c,
    cx: c.totalLength > 0 ? c.cx / c.totalLength : (c.bbox.minX + c.bbox.maxX) / 2,
    cy: c.totalLength > 0 ? c.cy / c.totalLength : (c.bbox.minY + c.bbox.maxY) / 2,
  }));

  const mergeClusters = (targetIdx: number, sourceIdx: number) => {
    const tgt = clusters[targetIdx];
    const src = clusters[sourceIdx];
    const combinedLen = tgt.totalLength + src.totalLength;
    tgt.cx = combinedLen > 0 ? (tgt.cx * tgt.totalLength + src.cx * src.totalLength) / combinedLen : tgt.cx;
    tgt.cy = combinedLen > 0 ? (tgt.cy * tgt.totalLength + src.cy * src.totalLength) / combinedLen : tgt.cy;
    tgt.totalLength = combinedLen;
    tgt.fgLength += src.fgLength;
    tgt.bbox = mergeBBox(tgt.bbox, src.bbox);
    for (let i = 0; i < src.strokeIndices.length; i++) {
      tgt.strokeIndices.push(src.strokeIndices[i]);
    }
    clusters.splice(sourceIdx, 1);
  };

  // Pass 1: Merge enclosed interior details (e.g. eyes inside head, windows inside house)
  const canvasArea = width * height;
  const pad = cellPx * 1.5;
  // Cap Pass 1-2 cluster count to keep analysis responsive on dense/noisy HD sketches
  if (clusters.length > 160) {
    clusters.sort((a, b) => b.totalLength - a.totalLength);
    while (clusters.length > 160) {
      const tiny = clusters[clusters.length - 1];
      let bestIdx = 0;
      let bestDist = Infinity;
      const limit = Math.min(clusters.length - 1, 60);
      for (let j = 0; j < limit; j++) {
        const d = bboxEdgeDist(tiny.bbox, clusters[j].bbox);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = j;
        }
      }
      mergeClusters(bestIdx, clusters.length - 1);
    }
  }
  let mergedAny = true;
  let pass1Iters = 0;
  const maxPass1Iters = Math.max(24, clusters.length * 2);
  while (mergedAny && clusters.length > 1 && pass1Iters++ < maxPass1Iters) {
    mergedAny = false;
    clusters.sort((a, b) => bboxArea(a.bbox) - bboxArea(b.bbox));
    for (let i = 0; i < clusters.length; i++) {
      const child = clusters[i];
      const childArea = bboxArea(child.bbox);
      let bestParent = -1;
      let bestParentArea = Infinity;

      for (let j = i + 1; j < clusters.length; j++) {
        const parent = clusters[j];
        const parentArea = bboxArea(parent.bbox);
        if (parentArea <= childArea * 1.15) continue;
        if (parentArea > canvasArea * 0.68) continue; // Don't absorb into full-canvas border

        const ixMin = Math.max(child.bbox.minX, parent.bbox.minX - pad);
        const iyMin = Math.max(child.bbox.minY, parent.bbox.minY - pad);
        const ixMax = Math.min(child.bbox.maxX, parent.bbox.maxX + pad);
        const iyMax = Math.min(child.bbox.maxY, parent.bbox.maxY + pad);
        if (ixMax <= ixMin || iyMax <= iyMin) continue;

        const interArea = (ixMax - ixMin) * (iyMax - iyMin);
        const centroidInside =
          child.cx >= parent.bbox.minX - pad &&
          child.cx <= parent.bbox.maxX + pad &&
          child.cy >= parent.bbox.minY - pad &&
          child.cy <= parent.bbox.maxY + pad;

        if ((interArea / childArea >= 0.78 || (centroidInside && interArea / childArea >= 0.55)) && parentArea < bestParentArea) {
          bestParent = j;
          bestParentArea = parentArea;
        }
      }

      if (bestParent !== -1) {
        mergeClusters(bestParent, i);
        mergedAny = true;
        break;
      }
    }
  }

  // Pass 2: Merge tiny fragments into nearest neighboring subject
  const maxSideLen = Math.max(width, height);
  const tinyLenScale = difficultyMode === 'simple' ? 1.85 : difficultyMode === 'detailed' ? 0.65 : 1;
  const tinyLenCutoff = Math.max(36 * hdScale * tinyLenScale, totalAllLen * 0.025 * tinyLenScale);
  const tinyRadius = Math.max(
    24 * hdScale * tinyLenScale,
    maxSideLen * (difficultyMode === 'simple' ? 0.16 : 0.11)
  );

  let mergedTiny = true;
  while (mergedTiny && clusters.length > 1) {
    mergedTiny = false;
    clusters.sort((a, b) => a.totalLength - b.totalLength);
    for (let i = 0; i < clusters.length; i++) {
      const c = clusters[i];
      const isTiny =
        c.totalLength < tinyLenCutoff ||
        (c.strokeIndices.length <= 2 && c.totalLength < totalAllLen * 0.045 * tinyLenScale);
      if (!isTiny) continue;

      let bestTarget = -1;
      let bestDist = tinyRadius;
      for (let j = 0; j < clusters.length; j++) {
        if (i === j) continue;
        if (clusters[j].totalLength < c.totalLength) continue;
        const d = bboxEdgeDist(c.bbox, clusters[j].bbox);
        if (d < bestDist) {
          bestDist = d;
          bestTarget = j;
        }
      }
      if (bestTarget !== -1) {
        mergeClusters(bestTarget, i);
        mergedTiny = true;
        break;
      }
    }
  }

  // Pass 3: Keep cohesive objects clearly grouped for object-by-object teaching
  const maxClusterCap =
    difficultyMode === 'simple'
      ? 6
      : isPencilStyle
      ? 7
      : difficultyMode === 'detailed'
      ? 14
      : 10;
  const maxMergeCapDist = maxSideLen * (difficultyMode === 'simple' ? 0.34 : 0.22);
  while (clusters.length > maxClusterCap) {
    clusters.sort((a, b) => a.totalLength - b.totalLength);
    let bestTarget = -1;
    let bestDist = maxMergeCapDist;
    for (let j = 1; j < clusters.length; j++) {
      const d = bboxEdgeDist(clusters[0].bbox, clusters[j].bbox);
      if (d < bestDist) {
        bestDist = d;
        bestTarget = j;
      }
    }
    if (bestTarget === -1) break;
    mergeClusters(bestTarget, 0);
  }

  // Assign unified layerId per subject cluster
  for (let i = 0; i < clusters.length; i++) {
    const c = clusters[i];
    const ratioFg = c.totalLength > 0 ? c.fgLength / c.totalLength : 0;
    const centerFg = isForeground(
      Math.min(width - 1, Math.max(0, Math.round(c.cx))),
      Math.min(height - 1, Math.max(0, Math.round(c.cy)))
    );
    c.layerId = ratioFg >= 0.42 || (centerFg && ratioFg >= 0.22) ? 'fg-0' : 'bg-0';
  }

  // Order object clusters cleanly: main focal object first, then nearest-next across canvas
  const orderClusterGroup = (group: TempCluster[]): TempCluster[] => {
    if (group.length <= 1) return group;
    const remaining = [...group];
    remaining.sort((a, b) => {
      const distA = Math.hypot((a.cx - width * 0.5) / width, (a.cy - height * 0.5) / height);
      const distB = Math.hypot((b.cx - width * 0.5) / width, (b.cy - height * 0.5) / height);
      const scoreA = a.totalLength / (1 + distA * 0.9);
      const scoreB = b.totalLength / (1 + distB * 0.9);
      return scoreB - scoreA;
    });
    const ordered: TempCluster[] = [remaining.shift()!];
    while (remaining.length > 0) {
      const prev = ordered[ordered.length - 1];
      let bestIdx = 0;
      let bestCost = Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const cand = remaining[i];
        const edgeD = bboxEdgeDist(prev.bbox, cand.bbox);
        const centerD = Math.hypot(cand.cx - prev.cx, cand.cy - prev.cy);
        const cost = edgeD + centerD * 0.25;
        if (cost < bestCost) {
          bestCost = cost;
          bestIdx = i;
        }
      }
      ordered.push(remaining.splice(bestIdx, 1)[0]);
    }
    return ordered;
  };

  const orderedClusters = [
    ...orderClusterGroup(clusters.filter((c) => c.layerId === 'fg-0')),
    ...orderClusterGroup(clusters.filter((c) => c.layerId === 'bg-0')),
  ];

  let fgNum = 0;
  let bgNum = 0;
  let objNum = 0;
  const fgClusterTotal = orderedClusters.filter((c) => c.layerId === 'fg-0').length;
  const bgClusterTotal = orderedClusters.filter((c) => c.layerId === 'bg-0').length;

  const subjectGroups: SubjectGroup[] = orderedClusters.map((c, idx) => {
    const label = isPencilStyle
      ? orderedClusters.length <= 1
        ? 'Object 1'
        : `Object ${++objNum}`
      : c.layerId === 'fg-0'
      ? fgClusterTotal <= 1
        ? 'Subject'
        : `Subject ${++fgNum}`
      : bgClusterTotal <= 1
      ? 'Scene'
      : `Scene ${++bgNum}`;

    for (let k = 0; k < c.strokeIndices.length; k++) {
      const stroke = rawStrokes[c.strokeIndices[k]];
      stroke.layerId = c.layerId;
      stroke.subjectId = idx;
    }

    return {
      id: idx,
      label,
      layerId: c.layerId,
      bbox: c.bbox,
      sketchTotalLen: c.totalLength,
      colorTotalLen: 0,
      strokeCount: c.strokeIndices.length,
    };
  });

  // 5c. Build fgColorCanvas, bgColorCanvas, fgSketchCanvas & bgSketchCanvas aligned with Subject layerIds
  const fgColorCanvas = document.createElement('canvas');
  fgColorCanvas.width = width;
  fgColorCanvas.height = height;
  const fgCtx = fgColorCanvas.getContext('2d')!;
  const fgImg = fgCtx.createImageData(width, height);

  const bgColorCanvas = document.createElement('canvas');
  bgColorCanvas.width = width;
  bgColorCanvas.height = height;
  const bgCtx = bgColorCanvas.getContext('2d')!;
  const bgImg = bgCtx.createImageData(width, height);

  const fgSketchCanvas = document.createElement('canvas');
  fgSketchCanvas.width = width;
  fgSketchCanvas.height = height;
  const fgSketchCtx = fgSketchCanvas.getContext('2d')!;
  const fgSketchImg = fgSketchCtx.createImageData(width, height);

  const bgSketchCanvas = document.createElement('canvas');
  bgSketchCanvas.width = width;
  bgSketchCanvas.height = height;
  const bgSketchCtx = bgSketchCanvas.getContext('2d')!;
  const bgSketchImg = bgSketchCtx.createImageData(width, height);

  const pixelPad = Math.max(12, Math.round(18 * settings.brush.size * hdScale));
  const classifyPixelSubject = (px: number, py: number): number => {
    let bestId = -1;
    let bestDist = pixelPad;
    for (let s = 0; s < subjectGroups.length; s++) {
      const d = pointToBBoxDist(px, py, subjectGroups[s].bbox);
      if (d < bestDist || (d === 0 && bestDist === 0 && subjectGroups[s].layerId === 'fg-0')) {
        bestDist = d;
        bestId = s;
      }
    }
    return bestId;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const pIdx = i * 4;
      let isFgPixel = false;
      if (subjectGroups.length > 0) {
        const subjIdx = classifyPixelSubject(x, y);
        if (subjIdx >= 0) {
          isFgPixel = subjectGroups[subjIdx].layerId === 'fg-0';
        } else {
          isFgPixel = isForeground(x, y);
        }
      } else {
        isFgPixel = isForeground(x, y);
      }
      const target = isFgPixel ? fgImg.data : bgImg.data;
      target[pIdx] = data[pIdx];
      target[pIdx + 1] = data[pIdx + 1];
      target[pIdx + 2] = data[pIdx + 2];
      target[pIdx + 3] = data[pIdx + 3];

      if (sketchMask[i]) {
        const sketchTarget = isFgPixel ? fgSketchImg.data : bgSketchImg.data;
        sketchTarget[pIdx] = linePixels[pIdx];
        sketchTarget[pIdx + 1] = linePixels[pIdx + 1];
        sketchTarget[pIdx + 2] = linePixels[pIdx + 2];
        sketchTarget[pIdx + 3] = linePixels[pIdx + 3];
      }
    }
  }
  fgCtx.putImageData(fgImg, 0, 0);
  bgCtx.putImageData(bgImg, 0, 0);
  fgSketchCtx.putImageData(fgSketchImg, 0, 0);
  bgSketchCtx.putImageData(bgSketchImg, 0, 0);

  // 5d. Order strokes strictly subject-by-subject (cohesion finishes every stroke of Subject k before jumping to Subject k+1)
  const sortWithinSubject = (subjStrokes: InkStroke[]): InkStroke[] => {
    if (subjStrokes.length <= 1) return subjStrokes;
    const remaining = [...subjStrokes];
    remaining.sort((a, b) => b.totalLength - a.totalLength);
    const ordered: InkStroke[] = [];

    const first = remaining.shift()!;
    // Orient primary contour top-left first
    const firstStart = first.points[0];
    const firstEnd = first.points[first.points.length - 1];
    if (firstEnd.y + firstEnd.x * 0.5 < firstStart.y + firstStart.x * 0.5) {
      const rev = [...first.points].reverse();
      const { cumLengths, totalLength } = buildCumLengths(rev);
      ordered.push({ ...first, points: rev, cumLengths, totalLength });
    } else {
      ordered.push(first);
    }
    let tip = ordered[0].points[ordered[0].points.length - 1];

    while (remaining.length > 0) {
      let bestIdx = 0;
      let bestDist = Infinity;
      let shouldReverse = false;

      // Full scan within subject (O(1) swap-remove avoids expensive array shifts)
      for (let i = 0; i < remaining.length; i++) {
        const cand = remaining[i];
        const pStart = cand.points[0];
        const pEnd = cand.points[cand.points.length - 1];
        const dStart = (pStart.x - tip.x) ** 2 + (pStart.y - tip.y) ** 2;
        if (dStart < bestDist) {
          bestDist = dStart;
          bestIdx = i;
          shouldReverse = false;
        }
        const dEnd = (pEnd.x - tip.x) ** 2 + (pEnd.y - tip.y) ** 2;
        if (dEnd < bestDist) {
          bestDist = dEnd;
          bestIdx = i;
          shouldReverse = true;
        }
      }

      const next = remaining[bestIdx];
      remaining[bestIdx] = remaining[remaining.length - 1];
      remaining.pop();
      if (shouldReverse) {
        const revPoints = [...next.points].reverse();
        const { cumLengths, totalLength } = buildCumLengths(revPoints);
        ordered.push({ ...next, points: revPoints, cumLengths, totalLength });
        tip = revPoints[revPoints.length - 1];
      } else {
        ordered.push(next);
        tip = next.points[next.points.length - 1];
      }
    }
    return ordered;
  };

  const chainNearestFromTip = (
    strokesToOrder: InkStroke[],
    initialTip?: StrokePoint
  ): { ordered: InkStroke[]; endTip?: StrokePoint } => {
    if (strokesToOrder.length === 0) return { ordered: [], endTip: initialTip };
    const remaining = [...strokesToOrder];
    const ordered: InkStroke[] = [];
    let tip = initialTip;

    if (!tip) {
      remaining.sort((a, b) => b.totalLength - a.totalLength);
      const first = remaining.shift()!;
      const firstStart = first.points[0];
      const firstEnd = first.points[first.points.length - 1];
      if (firstEnd.y + firstEnd.x * 0.5 < firstStart.y + firstStart.x * 0.5) {
        const rev = [...first.points].reverse();
        const { cumLengths, totalLength } = buildCumLengths(rev);
        ordered.push({ ...first, points: rev, cumLengths, totalLength });
      } else {
        ordered.push(first);
      }
      tip = ordered[0].points[ordered[0].points.length - 1];
    }

    while (remaining.length > 0) {
      let bestIdx = 0;
      let bestDist = Infinity;
      let shouldReverse = false;

      for (let i = 0; i < remaining.length; i++) {
        const cand = remaining[i];
        const pStart = cand.points[0];
        const pEnd = cand.points[cand.points.length - 1];
        const dStart = (pStart.x - tip.x) ** 2 + (pStart.y - tip.y) ** 2;
        if (dStart < bestDist) {
          bestDist = dStart;
          bestIdx = i;
          shouldReverse = false;
        }
        const dEnd = (pEnd.x - tip.x) ** 2 + (pEnd.y - tip.y) ** 2;
        if (dEnd < bestDist) {
          bestDist = dEnd;
          bestIdx = i;
          shouldReverse = true;
        }
      }

      const next = remaining[bestIdx];
      remaining[bestIdx] = remaining[remaining.length - 1];
      remaining.pop();
      if (shouldReverse) {
        const revPoints = [...next.points].reverse();
        const { cumLengths, totalLength } = buildCumLengths(revPoints);
        ordered.push({ ...next, points: revPoints, cumLengths, totalLength });
        tip = revPoints[revPoints.length - 1];
      } else {
        ordered.push(next);
        tip = next.points[next.points.length - 1];
      }
    }

    return { ordered, endTip: tip };
  };

  // Order strokes step by step within each subject:
  // Step 1: Primary structure & major outlines -> Step 2: Secondary contours -> Step 3: Fine details
  const sortStepByStepWithinSubject = (subjStrokes: InkStroke[]): InkStroke[] => {
    if (subjStrokes.length <= 2) {
      return chainNearestFromTip(subjStrokes).ordered.map((s) => ({
        ...s,
        stepStage: 1 as const,
      }));
    }

    const byLengthDesc = [...subjStrokes].sort((a, b) => b.totalLength - a.totalLength);
    if (difficultyMode === 'simple') {
      // Simple difficulty uses 2 broad, easy-to-follow tiers (big outline -> key features)
      const tier1End = Math.max(1, Math.ceil(byLengthDesc.length * 0.48));
      const step1 = byLengthDesc.slice(0, tier1End);
      const step2 = byLengthDesc.slice(tier1End);
      const res1 = chainNearestFromTip(step1);
      const res2 = chainNearestFromTip(step2, res1.endTip);
      return [
        ...res1.ordered.map((s) => ({ ...s, stepStage: 1 as const })),
        ...res2.ordered.map((s) => ({ ...s, stepStage: 2 as const })),
      ];
    }

    const tier1End = Math.max(1, Math.ceil(byLengthDesc.length * 0.28));
    const tier2End = Math.max(tier1End + 1, Math.ceil(byLengthDesc.length * 0.65));

    const step1 = byLengthDesc.slice(0, tier1End);
    const step2 = byLengthDesc.slice(tier1End, tier2End);
    const step3 = byLengthDesc.slice(tier2End);

    const res1 = chainNearestFromTip(step1);
    const res2 = chainNearestFromTip(step2, res1.endTip);
    const res3 = chainNearestFromTip(step3, res2.endTip);

    return [
      ...res1.ordered.map((s) => ({ ...s, stepStage: 1 as const })),
      ...res2.ordered.map((s) => ({ ...s, stepStage: 2 as const })),
      ...res3.ordered.map((s) => ({ ...s, stepStage: 3 as const })),
    ];
  };

  const orientStroke = (
    stroke: InkStroke,
    shouldReverse: boolean
  ): InkStroke => {
    if (!shouldReverse || stroke.points.length < 2) return stroke;
    const rev = [...stroke.points].reverse();
    const { cumLengths, totalLength } = buildCumLengths(rev);
    return { ...stroke, points: rev, cumLengths, totalLength };
  };

  const getStrokeMid = (s: InkStroke): { x: number; y: number } => {
    if (s.points.length === 0) return { x: 0, y: 0 };
    const p0 = s.points[0];
    const pm = s.points[Math.floor(s.points.length / 2)];
    const p1 = s.points[s.points.length - 1];
    return {
      x: (p0.x + pm.x + p1.x) / 3,
      y: (p0.y + pm.y + p1.y) / 3,
    };
  };

  const sortStrokes = (strokes: InkStroke[]): InkStroke[] => {
    if (strokes.length === 0) return strokes;
    const bandY = Math.max(12, Math.round(28 * hdScale));
    const bandX = Math.max(12, Math.round(32 * hdScale));
    const cx = width * 0.5;
    const cy = height * 0.5;

    if (settings.strategy === 'sweep') {
      return [...strokes]
        .sort((a, b) => {
          const ma = getStrokeMid(a);
          const mb = getStrokeMid(b);
          const rowA = Math.floor(ma.y / bandY);
          const rowB = Math.floor(mb.y / bandY);
          if (rowA !== rowB) return rowA - rowB;
          return ma.x - mb.x;
        })
        .map((s) => {
          const p0 = s.points[0];
          const p1 = s.points[s.points.length - 1];
          const rev =
            Math.abs(p1.y - p0.y) > 10 ? p1.y < p0.y : p1.x < p0.x;
          return orientStroke(s, rev);
        });
    }

    if (settings.strategy === 'bottom-up') {
      return [...strokes]
        .sort((a, b) => {
          const ma = getStrokeMid(a);
          const mb = getStrokeMid(b);
          const rowA = Math.floor(ma.y / bandY);
          const rowB = Math.floor(mb.y / bandY);
          if (rowA !== rowB) return rowB - rowA;
          return ma.x - mb.x;
        })
        .map((s) => {
          const p0 = s.points[0];
          const p1 = s.points[s.points.length - 1];
          const rev =
            Math.abs(p1.y - p0.y) > 10 ? p1.y > p0.y : p1.x < p0.x;
          return orientStroke(s, rev);
        });
    }

    if (settings.strategy === 'left-to-right') {
      return [...strokes]
        .sort((a, b) => {
          const ma = getStrokeMid(a);
          const mb = getStrokeMid(b);
          const colA = Math.floor(ma.x / bandX);
          const colB = Math.floor(mb.x / bandX);
          if (colA !== colB) return colA - colB;
          return ma.y - mb.y;
        })
        .map((s) => {
          const p0 = s.points[0];
          const p1 = s.points[s.points.length - 1];
          const rev =
            Math.abs(p1.x - p0.x) > 10 ? p1.x < p0.x : p1.y < p0.y;
          return orientStroke(s, rev);
        });
    }

    if (settings.strategy === 'right-to-left') {
      return [...strokes]
        .sort((a, b) => {
          const ma = getStrokeMid(a);
          const mb = getStrokeMid(b);
          const colA = Math.floor(ma.x / bandX);
          const colB = Math.floor(mb.x / bandX);
          if (colA !== colB) return colB - colA;
          return ma.y - mb.y;
        })
        .map((s) => {
          const p0 = s.points[0];
          const p1 = s.points[s.points.length - 1];
          const rev =
            Math.abs(p1.x - p0.x) > 10 ? p1.x > p0.x : p1.y < p0.y;
          return orientStroke(s, rev);
        });
    }

    if (settings.strategy === 'diagonal') {
      return [...strokes]
        .sort((a, b) => {
          const ma = getStrokeMid(a);
          const mb = getStrokeMid(b);
          const diagA = Math.floor(((ma.x / width + ma.y / height) * 18));
          const diagB = Math.floor(((mb.x / width + mb.y / height) * 18));
          if (diagA !== diagB) return diagA - diagB;
          return ma.x - ma.y - (mb.x - mb.y);
        })
        .map((s) => {
          const p0 = s.points[0];
          const p1 = s.points[s.points.length - 1];
          return orientStroke(s, p1.x + p1.y < p0.x + p0.y);
        });
    }

    if (settings.strategy === 'center-out') {
      return [...strokes].sort((a, b) => {
        const ma = getStrokeMid(a);
        const mb = getStrokeMid(b);
        const da = (ma.x - cx) ** 2 + (ma.y - cy) ** 2;
        const db = (mb.x - cx) ** 2 + (mb.y - cy) ** 2;
        return da - db;
      });
    }

    if (settings.strategy === 'outside-in') {
      return [...strokes].sort((a, b) => {
        const ma = getStrokeMid(a);
        const mb = getStrokeMid(b);
        const da = (ma.x - cx) ** 2 + (ma.y - cy) ** 2;
        const db = (mb.x - cx) ** 2 + (mb.y - cy) ** 2;
        return db - da;
      });
    }

    if (settings.strategy === 'spiral') {
      const ringSize = Math.max(24, Math.min(width, height) * 0.09);
      return [...strokes].sort((a, b) => {
        const ma = getStrokeMid(a);
        const mb = getStrokeMid(b);
        const da = Math.hypot(ma.x - cx, ma.y - cy);
        const db = Math.hypot(mb.x - cx, mb.y - cy);
        const ringA = Math.floor(da / ringSize);
        const ringB = Math.floor(db / ringSize);
        if (ringA !== ringB) return ringA - ringB;
        const angA = (Math.atan2(ma.y - cy, ma.x - cx) + Math.PI * 2.5) % (Math.PI * 2);
        const angB = (Math.atan2(mb.y - cy, mb.x - cx) + Math.PI * 2.5) % (Math.PI * 2);
        if (Math.abs(angA - angB) > 0.04) return angA - angB;
        return da - db;
      });
    }

    if (settings.strategy === 'nearest-path') {
      return chainNearestFromTip(strokes).ordered;
    }

    if (settings.strategy === 'detail') {
      return [...strokes].sort((a, b) => b.totalLength - a.totalLength);
    }

    if (settings.strategy === 'fine-to-bold') {
      return [...strokes].sort((a, b) => a.totalLength - b.totalLength);
    }

    if (settings.strategy === 'organic') {
      const shuffled = [...strokes];
      let seed = (Math.round(settings.brush.seed || 17) * 747796405 + 2891336453) >>> 0;
      const nextRand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(nextRand() * (i + 1));
        const tmp = shuffled[i];
        shuffled[i] = shuffled[j];
        shuffled[j] = tmp;
      }
      return shuffled;
    }

    // Subject-locked ordering (Step by Step builds structure -> shapes -> details per subject;
    // Cohesion finishes all strokes of Subject 0, then Subject 1, via nearest-neighbor)
    const bySubject = new Map<number, InkStroke[]>();
    for (let i = 0; i < strokes.length; i++) {
      const sid = strokes[i].subjectId ?? 0;
      const arr = bySubject.get(sid);
      if (arr) arr.push(strokes[i]);
      else bySubject.set(sid, [strokes[i]]);
    }

    const ordered: InkStroke[] = [];
    const sortedSubjectIds = Array.from(bySubject.keys()).sort((a, b) => a - b);
    const useStepByStep = settings.strategy === 'step-by-step';

    for (let i = 0; i < sortedSubjectIds.length; i++) {
      const group = bySubject.get(sortedSubjectIds[i])!;
      const sortedGroup = useStepByStep
        ? sortStepByStepWithinSubject(group)
        : sortWithinSubject(group);
      for (let j = 0; j < sortedGroup.length; j++) {
        ordered.push(sortedGroup[j]);
      }
    }
    return ordered;
  };

  const fgSketchStrokes = sortStrokes(rawStrokes.filter((s) => s.layerId === 'fg-0'));
  const bgSketchStrokes = sortStrokes(rawStrokes.filter((s) => s.layerId === 'bg-0'));

  // 6. Generate Color Sweep Brush Paths grouped by Subject and Paint Color
  const sampleFillColorRgb = (cx: number, cy: number): [number, number, number] => {
    const x0 = Math.min(width - 1, Math.max(0, Math.floor(cx)));
    const y0 = Math.min(height - 1, Math.max(0, Math.floor(cy)));
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let count = 0;
    let fallbackR = 250;
    let fallbackG = 248;
    let fallbackB = 243;
    let fallbackCount = 0;

    for (let dy = -2; dy <= 2; dy += 2) {
      const ny = Math.min(height - 1, Math.max(0, y0 + dy));
      for (let dx = -2; dx <= 2; dx += 2) {
        const nx = Math.min(width - 1, Math.max(0, x0 + dx));
        const idx = ny * width + nx;
        const pIdx = idx * 4;
        const a = data[pIdx + 3] / 255;
        if (a < 0.08) continue;
        const rr = data[pIdx] * a + 255 * (1 - a);
        const gg = data[pIdx + 1] * a + 255 * (1 - a);
        const bb = data[pIdx + 2] * a + 255 * (1 - a);
        fallbackR = fallbackCount === 0 ? rr : fallbackR + rr;
        fallbackG = fallbackCount === 0 ? gg : fallbackG + gg;
        fallbackB = fallbackCount === 0 ? bb : fallbackB + bb;
        fallbackCount++;
        if (!inkBinary[idx] && lum[idx] > 42) {
          sumR += rr;
          sumG += gg;
          sumB += bb;
          count++;
        }
      }
    }

    if (count > 0) {
      return [Math.round(sumR / count), Math.round(sumG / count), Math.round(sumB / count)];
    }
    if (fallbackCount > 0) {
      return [
        Math.round(fallbackR / fallbackCount),
        Math.round(fallbackG / fallbackCount),
        Math.round(fallbackB / fallbackCount),
      ];
    }
    return [245, 243, 238];
  };

  const describeRgbColor = (r: number, g: number, b: number): string => {
    const rf = r / 255;
    const gf = g / 255;
    const bf = b / 255;
    const maxC = Math.max(rf, gf, bf);
    const minC = Math.min(rf, gf, bf);
    const delta = maxC - minC;
    const lightness = (maxC + minC) / 2;
    const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));

    if (lightness > 0.91 && saturation < 0.16) return 'Paper White';
    if (lightness < 0.16) return 'Charcoal';
    if (saturation < 0.15) {
      return lightness > 0.62 ? 'Light Gray' : 'Slate';
    }

    let hue = 0;
    if (delta > 0) {
      if (maxC === rf) hue = ((gf - bf) / delta) % 6;
      else if (maxC === gf) hue = (bf - rf) / delta + 2;
      else hue = (rf - gf) / delta + 4;
      hue *= 60;
      if (hue < 0) hue += 360;
    }

    if (hue < 18 || hue >= 342) {
      return lightness > 0.65 ? 'Pink' : 'Red';
    }
    if (hue < 42) {
      return lightness < 0.42 ? 'Brown' : 'Orange';
    }
    if (hue < 66) {
      return lightness < 0.45 ? 'Gold' : 'Yellow';
    }
    if (hue < 105) return 'Lime';
    if (hue < 162) return 'Green';
    if (hue < 192) return 'Teal';
    if (hue < 245) return lightness > 0.62 ? 'Sky Blue' : 'Blue';
    if (hue < 292) return 'Purple';
    return 'Pink';
  };

  interface ColorCellSample {
    x: number;
    y: number;
    subjectId: number;
    r: number;
    g: number;
    b: number;
    isPaperWhite: boolean;
  }

  const rng = seededRandom(settings.brush.seed);
  const brushDifficultyScale =
    difficultyMode === 'simple' ? 1.48 : difficultyMode === 'detailed' ? 0.72 : 1;
  const cellSize = Math.max(
    10,
    Math.round(22 * settings.brush.size * brushDifficultyScale * hdScale)
  );
  const fgCells: ColorCellSample[] = [];
  const bgCells: ColorCellSample[] = [];

  const cellBleed = cellSize * 0.45;
  const fitMinX = Math.max(0, sourceFitRect.x - cellBleed);
  const fitMaxX = Math.min(width, sourceFitRect.x + sourceFitRect.width + cellBleed);
  const fitMinY = Math.max(0, sourceFitRect.y - cellBleed);
  const fitMaxY = Math.min(height, sourceFitRect.y + sourceFitRect.height + cellBleed);

  for (let cy = sourceFitRect.y + cellSize / 2; cy <= fitMaxY; cy += cellSize) {
    for (let cx = sourceFitRect.x + cellSize / 2; cx <= fitMaxX; cx += cellSize) {
      if (cx < fitMinX || cy < fitMinY) continue;
      const px = Math.min(width - 1, Math.floor(cx));
      const py = Math.min(height - 1, Math.floor(cy));
      const i = py * width + px;
      const pIdx = i * 4;
      if (data[pIdx + 3] < 20) continue;

      let assignedSubj = -1;
      let isFgCell = false;
      if (subjectGroups.length > 0) {
        let bestId = -1;
        let bestDist = cellSize * 2.5;
        for (let s = 0; s < subjectGroups.length; s++) {
          const d = pointToBBoxDist(px, py, subjectGroups[s].bbox);
          if (d < bestDist || (d === 0 && bestDist === 0 && subjectGroups[s].layerId === 'fg-0')) {
            bestDist = d;
            bestId = s;
          }
        }
        if (bestId >= 0) {
          assignedSubj = bestId;
          isFgCell = subjectGroups[bestId].layerId === 'fg-0';
        } else {
          isFgCell = isForeground(px, py);
          const fallbackGroup = subjectGroups.find(
            (g) => g.layerId === (isFgCell ? 'fg-0' : 'bg-0')
          );
          assignedSubj = fallbackGroup ? fallbackGroup.id : 0;
        }
      } else {
        isFgCell = isForeground(px, py);
        assignedSubj = 0;
      }

      const [r, g, b] = sampleFillColorRgb(cx, cy);
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const isPaperWhite = maxC > 240 && maxC - minC < 18;

      const cell: ColorCellSample = {
        x: cx + (rng() - 0.5) * 6 * settings.brush.swing * hdScale,
        y: cy + (rng() - 0.5) * 6 * settings.brush.swing * hdScale,
        subjectId: assignedSubj,
        r,
        g,
        b,
        isPaperWhite,
      };
      if (isFgCell) {
        fgCells.push(cell);
      } else {
        bgCells.push(cell);
      }
    }
  }

  interface ColorClusterBucket {
    rSum: number;
    gSum: number;
    bSum: number;
    rAvg: number;
    gAvg: number;
    bAvg: number;
    isPaperWhite: boolean;
    cells: ColorCellSample[];
  }

  const groupByBrushColor = (cells: ColorCellSample[]): Array<{
    brushGroupId: number;
    brushColor: string;
    brushName: string;
    isPaperWhite: boolean;
    cells: ColorCellSample[];
  }> => {
    if (cells.length === 0) return [];
    const clusters: ColorClusterBucket[] = [];
    const colorDistThresh =
      difficultyMode === 'simple' ? 88 : difficultyMode === 'detailed' ? 44 : 64;
    const maxColorClusters =
      difficultyMode === 'simple' ? 4 : difficultyMode === 'detailed' ? 9 : 7;

    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      let bestIdx = -1;
      let bestDist = colorDistThresh;

      for (let k = 0; k < clusters.length; k++) {
        const cl = clusters[k];
        if (cl.isPaperWhite !== c.isPaperWhite) continue;
        const d = Math.hypot(c.r - cl.rAvg, c.g - cl.gAvg, c.b - cl.bAvg);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = k;
        }
      }

      if (bestIdx === -1 && clusters.length < maxColorClusters) {
        clusters.push({
          rSum: c.r,
          gSum: c.g,
          bSum: c.b,
          rAvg: c.r,
          gAvg: c.g,
          bAvg: c.b,
          isPaperWhite: c.isPaperWhite,
          cells: [c],
        });
      } else {
        if (bestIdx === -1) {
          // Exceeded cluster cap: attach to nearest existing cluster
          let nearestIdx = 0;
          let nearestDist = Infinity;
          for (let k = 0; k < clusters.length; k++) {
            const cl = clusters[k];
            const d = Math.hypot(c.r - cl.rAvg, c.g - cl.gAvg, c.b - cl.bAvg);
            if (d < nearestDist) {
              nearestDist = d;
              nearestIdx = k;
            }
          }
          bestIdx = nearestIdx;
        }
        const target = clusters[bestIdx];
        target.cells.push(c);
        target.rSum += c.r;
        target.gSum += c.g;
        target.bSum += c.b;
        const len = target.cells.length;
        target.rAvg = target.rSum / len;
        target.gAvg = target.gSum / len;
        target.bAvg = target.bSum / len;
      }
    }

    // Merge tiny outlier clusters (< 4.5% of cells) into nearest bigger cluster
    const minClusterSize = Math.max(2, Math.floor(cells.length * 0.045));
    clusters.sort((a, b) => b.cells.length - a.cells.length);
    for (let i = clusters.length - 1; i > 0; i--) {
      if (clusters[i].cells.length >= minClusterSize) continue;
      const small = clusters[i];
      let nearestIdx = 0;
      let nearestDist = Infinity;
      for (let j = 0; j < i; j++) {
        const d = Math.hypot(
          small.rAvg - clusters[j].rAvg,
          small.gAvg - clusters[j].gAvg,
          small.bAvg - clusters[j].bAvg
        );
        if (d < nearestDist) {
          nearestDist = d;
          nearestIdx = j;
        }
      }
      clusters[nearestIdx].cells.push(...small.cells);
      clusters.splice(i, 1);
    }

    // Order largest pigmented brushes first, with light paper-white touches last
    clusters.sort((a, b) => {
      if (a.isPaperWhite !== b.isPaperWhite) return a.isPaperWhite ? 1 : -1;
      return b.cells.length - a.cells.length;
    });

    // Ensure unique readable labels if two shades share a base name
    const usedNames = new Map<string, number>();
    return clusters.map((cl, idx) => {
      const rr = Math.round(cl.rAvg);
      const gg = Math.round(cl.gAvg);
      const bb = Math.round(cl.bAvg);
      const baseName = describeRgbColor(rr, gg, bb);
      const seen = (usedNames.get(baseName) || 0) + 1;
      usedNames.set(baseName, seen);
      const brushName = seen > 1 ? `${baseName} ${seen}` : baseName;
      const brushColor = `#${toHexByte(rr)}${toHexByte(gg)}${toHexByte(bb)}`;
      return {
        brushGroupId: idx,
        brushColor,
        brushName,
        isPaperWhite: cl.isPaperWhite,
        cells: cl.cells,
      };
    });
  };

  const groupByBrush = (settings.colorBrushPause ?? 0) > 0.02;

  const buildColorSweeps = (
    cells: ColorCellSample[],
    layerId: 'fg-0' | 'bg-0'
  ): { strokes: ColorStroke[]; brushColors: Set<string> } => {
    if (cells.length === 0) return { strokes: [], brushColors: new Set() };
    const cellsBySubj = new Map<number, ColorCellSample[]>();
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const list = cellsBySubj.get(c.subjectId);
      if (list) list.push(c);
      else cellsBySubj.set(c.subjectId, [c]);
    }

    const strokes: ColorStroke[] = [];
    const brushColors = new Set<string>();
    const sortedSubjIds = Array.from(cellsBySubj.keys()).sort((a, b) => a - b);

    const pushSweepChunk = (
      chunkCells: ColorCellSample[],
      subjId: number,
      brushGroupId: number,
      brushColor: string,
      brushName: string
    ) => {
      if (chunkCells.length === 0) return;

      // Partition into connected spatial patches using an O(C) spatial hash grid
      const linkDist = cellSize * 2.15;
      const linkDistSq = linkDist * linkDist;
      const grid = new Map<string, number[]>();
      for (let i = 0; i < chunkCells.length; i++) {
        const gx = Math.floor(chunkCells[i].x / linkDist);
        const gy = Math.floor(chunkCells[i].y / linkDist);
        const gKey = `${gx},${gy}`;
        let bucket = grid.get(gKey);
        if (!bucket) {
          bucket = [];
          grid.set(gKey, bucket);
        }
        bucket.push(i);
      }

      const visitedCells = new Uint8Array(chunkCells.length);
      const patches: ColorCellSample[][] = [];
      for (let i = 0; i < chunkCells.length; i++) {
        if (visitedCells[i]) continue;
        visitedCells[i] = 1;
        const patch: ColorCellSample[] = [];
        const queue: number[] = [i];
        let qHead = 0;
        while (qHead < queue.length) {
          const curIdx = queue[qHead++];
          const curCell = chunkCells[curIdx];
          patch.push(curCell);
          const gx = Math.floor(curCell.x / linkDist);
          const gy = Math.floor(curCell.y / linkDist);
          for (let oy = -1; oy <= 1; oy++) {
            for (let ox = -1; ox <= 1; ox++) {
              const bucket = grid.get(`${gx + ox},${gy + oy}`);
              if (!bucket) continue;
              for (let bIdx = 0; bIdx < bucket.length; bIdx++) {
                const j = bucket[bIdx];
                if (visitedCells[j]) continue;
                const dx = chunkCells[j].x - curCell.x;
                const dy = chunkCells[j].y - curCell.y;
                if (dx * dx + dy * dy <= linkDistSq) {
                  visitedCells[j] = 1;
                  queue.push(j);
                }
              }
            }
          }
        }
        patches.push(patch);
      }

      // Order patches nearest-neighbor using precomputed centroids (O(P^2) instead of O(P * C))
      const patchMeta = patches.map((p) => {
        let sx = 0;
        let sy = 0;
        for (let k = 0; k < p.length; k++) {
          sx += p[k].x;
          sy += p[k].y;
        }
        return { cells: p, cx: sx / p.length, cy: sy / p.length };
      });
      patchMeta.sort((a, b) => (a.cells[0].y + a.cells[0].x * 0.5) - (b.cells[0].y + b.cells[0].x * 0.5));
      const orderedPatches: ColorCellSample[][] = [];
      if (patchMeta.length > 0) {
        const first = patchMeta.shift()!;
        orderedPatches.push(first.cells);
        let anchorX = first.cx;
        let anchorY = first.cy;
        while (patchMeta.length > 0) {
          let bestIdx = 0;
          let bestD = Infinity;
          for (let i = 0; i < patchMeta.length; i++) {
            const dx = patchMeta[i].cx - anchorX;
            const dy = patchMeta[i].cy - anchorY;
            const d = dx * dx + dy * dy;
            if (d < bestD) {
              bestD = d;
              bestIdx = i;
            }
          }
          const picked = patchMeta[bestIdx];
          patchMeta[bestIdx] = patchMeta[patchMeta.length - 1];
          patchMeta.pop();
          orderedPatches.push(picked.cells);
          anchorX = picked.cx;
          anchorY = picked.cy;
        }
      }

      const chunkSize = difficultyMode === 'simple' ? 11 : difficultyMode === 'detailed' ? 5 : 7;
      const radiusFactor =
        difficultyMode === 'simple' ? 1.32 : difficultyMode === 'detailed' ? 0.95 : 1.15;

      for (const patch of orderedPatches) {
        const sorted = [...patch].sort((a, b) => {
          const bandA = Math.floor((a.x * 0.55 + a.y * 0.85) / (cellSize * 2.2));
          const bandB = Math.floor((b.x * 0.55 + b.y * 0.85) / (cellSize * 2.2));
          if (bandA !== bandB) return bandA - bandB;
          return bandA % 2 === 0 ? a.x - b.x : b.x - a.x;
        });

        for (let i = 0; i < sorted.length; i += chunkSize) {
          const slice: StrokePoint[] = sorted.slice(i, i + chunkSize + 1).map((c) => ({ x: c.x, y: c.y }));
          if (slice.length < 2) {
            slice.push({
              x: slice[0].x + cellSize * 0.8,
              y: slice[0].y + cellSize * 0.4,
            });
          }
          const { cumLengths, totalLength } = buildCumLengths(slice);
          strokes.push({
            points: slice,
            cumLengths,
            totalLength,
            radius: cellSize * radiusFactor,
            layerId,
            subjectId: subjId,
            brushGroupId,
            brushColor,
            brushName,
          });
        }
      }
    };

    // Group paint sweeps strictly per part (subjectId) so each part finishes painting completely before the next part
    for (let si = 0; si < sortedSubjIds.length; si++) {
      const subjId = sortedSubjIds[si];
      const subjCells = cellsBySubj.get(subjId)!;
      const subjClusters = groupByBrushColor(subjCells);
      subjClusters.forEach((cl) => {
        if (!cl.isPaperWhite) brushColors.add(cl.brushName);
      });

      if (groupByBrush) {
        for (const cl of subjClusters) {
          pushSweepChunk(cl.cells, subjId, cl.brushGroupId, cl.brushColor, cl.brushName);
        }
      } else {
        for (const cl of subjClusters) {
          pushSweepChunk(cl.cells, subjId, cl.brushGroupId, cl.brushColor, cl.brushName);
        }
      }
    }
    return { strokes, brushColors };
  };

  const fgRes = buildColorSweeps(fgCells, 'fg-0');
  const bgRes = buildColorSweeps(bgCells, 'bg-0');
  const fgColorStrokes = fgRes.strokes;
  const bgColorStrokes = bgRes.strokes;
  const sumLen = (arr: { totalLength: number }[]) => arr.reduce((acc, s) => acc + s.totalLength, 0);

  for (let i = 0; i < subjectGroups.length; i++) {
    const sg = subjectGroups[i];
    const colorSource = sg.layerId === 'fg-0' ? fgColorStrokes : bgColorStrokes;
    sg.colorTotalLen = colorSource
      .filter((st) => st.subjectId === sg.id)
      .reduce((acc, st) => acc + st.totalLength, 0);
  }

  // 7. Compute Image Complexity & Contrast Metrics for Smart Suggest
  const lumHist = new Uint32Array(64);
  let activeLumCount = 0;
  let lumSum = 0;
  for (let i = 0; i < totalPixels; i++) {
    if (data[i * 4 + 3] < 20) continue;
    const lv = lum[i];
    lumSum += lv;
    activeLumCount++;
    const bin = Math.min(63, Math.max(0, Math.floor((lv / 255) * 63)));
    lumHist[bin]++;
  }

  const meanLum = activeLumCount > 0 ? lumSum / activeLumCount : 240;
  let varSum = 0;
  for (let i = 0; i < totalPixels; i++) {
    if (data[i * 4 + 3] < 20) continue;
    const d = lum[i] - meanLum;
    varSum += d * d;
  }
  const lumStdDev = activeLumCount > 0 ? Math.sqrt(varSum / activeLumCount) : 0;

  let p05Lum = 0;
  let p95Lum = 255;
  if (activeLumCount > 0) {
    const target05 = activeLumCount * 0.05;
    const target95 = activeLumCount * 0.95;
    let running = 0;
    let got05 = false;
    for (let b = 0; b < 64; b++) {
      running += lumHist[b];
      if (!got05 && running >= target05) {
        p05Lum = (b / 63) * 255;
        got05 = true;
      }
      if (running >= target95) {
        p95Lum = (b / 63) * 255;
        break;
      }
    }
  }

  const dynRangeNorm = Math.min(1, Math.max(0, (p95Lum - p05Lum) / 235));
  const stdNorm = Math.min(1, Math.max(0, lumStdDev / 76));
  const contrastScore = Math.min(1, Math.max(0, 0.65 * dynRangeNorm + 0.35 * stdNorm));
  const contrastLabel: ImageComplexityMetrics['contrastLabel'] =
    contrastScore < 0.38 ? 'Low' : contrastScore < 0.68 ? 'Medium' : 'High';

  const distinctNames = new Set<string>([...fgRes.brushColors, ...bgRes.brushColors]);
  const colorVarietyCount = Math.max(1, distinctNames.size);
  const fitMaxSide = Math.max(sourceFitRect.width, sourceFitRect.height);
  const fitPixels = Math.max(1, sourceFitRect.width * sourceFitRect.height);
  const inkDensity = inkPixelCount / fitPixels;
  const strokeCount = fgSketchStrokes.length + bgSketchStrokes.length;
  const strokeNorm = Math.min(1, strokeCount / 210);
  const lengthNorm = Math.min(1, totalAllLen / (fitMaxSide * 26));
  const densityNorm = Math.min(1, inkDensity / 0.13);
  const varietyNorm = Math.min(1, colorVarietyCount / 7);

  const complexityScore = Math.min(
    1,
    Math.max(0, 0.34 * strokeNorm + 0.3 * lengthNorm + 0.22 * densityNorm + 0.14 * varietyNorm)
  );
  const complexityLabel: ImageComplexityMetrics['complexityLabel'] =
    complexityScore < 0.32 ? 'Simple' : complexityScore < 0.64 ? 'Moderate' : 'Detailed';

  // Higher complexity = calmer, slower drawing pace so beginners can follow every stroke clearly
  const contrastBoost = 1 + (1 - contrastScore) * 0.28;
  const suggestedLineDuration = Math.max(
    12,
    Math.min(75, Math.round((11 + complexityScore * 34) * contrastBoost))
  );
  const colorCoverage = Math.min(1, (fgCells.length + bgCells.length) / Math.max(1, fitPixels / (cellSize * cellSize)));
  const colorContrastFactor = contrastLabel === 'High' ? 0.94 : contrastLabel === 'Medium' ? 1.04 : 1.18;
  const suggestedColorDuration = Math.max(
    8,
    Math.min(60, Math.round((8 + colorCoverage * 10 + varietyNorm * 12 + complexityScore * 8) * colorContrastFactor))
  );
  const suggestedBrushPause = colorVarietyCount <= 2 ? 0.45 : colorVarietyCount <= 5 ? 0.65 : 0.75;

  const metrics: ImageComplexityMetrics = {
    complexityScore: Number(complexityScore.toFixed(2)),
    complexityLabel,
    contrastScore: Number(contrastScore.toFixed(2)),
    contrastLabel,
    inkDensity: Number(inkDensity.toFixed(3)),
    colorVarietyCount,
    suggestedLineDuration,
    suggestedColorDuration,
    suggestedBrushPause,
    summary: `${complexityLabel} detail · ${contrastLabel} contrast · ${colorVarietyCount} brush ${
      colorVarietyCount === 1 ? 'colour' : 'colours'
    }`,
  };

  return {
    width,
    height,
    fgSketchStrokes,
    bgSketchStrokes,
    fgColorStrokes,
    bgColorStrokes,
    fgSketchTotalLen: sumLen(fgSketchStrokes),
    bgSketchTotalLen: sumLen(bgSketchStrokes),
    fgColorTotalLen: sumLen(fgColorStrokes),
    bgColorTotalLen: sumLen(bgColorStrokes),
    subjects: subjectGroups,
    metrics,
    sourceCanvas,
    referenceCanvas,
    sourceNaturalWidth: natW,
    sourceNaturalHeight: natH,
    sourceFitRect,
    isLowResSource,
    lineCanvas,
    fgSketchCanvas,
    bgSketchCanvas,
    fgColorCanvas,
    bgColorCanvas,
    totalStrokeCount: fgSketchStrokes.length + bgSketchStrokes.length,
    layerCount: fgSketchStrokes.length > 0 && bgSketchStrokes.length > 0 ? 2 : 1,
  };
}

/**
 * Builds proportional timeline clip segments up to 10+ minutes (600s per phase),
 * including optional Intro Question, step-by-step pauses, color brush pauses, and Outro CTA.
 */
export function buildTimelineSegments(
  plan: DrawingPlan,
  settings: DrawingSettings,
  engagement?: EngagementSettings
): {
  segments: TimelineClipSegment[];
  totalDuration: number;
} {
  const segments: TimelineClipSegment[] = [];
  let cursor = 0;

  const showResultFirst = engagement?.showResultFirst !== false;
  const resultDur = showResultFirst
    ? Math.max(1.0, Math.min(5.0, Number(engagement?.resultPreviewDurationSec) || 2.0))
    : 0;

  if (showResultFirst && resultDur > 0.1) {
    segments.push({
      id: 'intro.result',
      label: 'Final Result Preview',
      layerId: 'hold',
      phase: 'intro',
      startTime: cursor,
      endTime: cursor + resultDur,
      duration: resultDur,
    });
    cursor += resultDur;
  }

  const introEnabled = engagement ? Boolean(engagement.introEnabled) : true;
  const introDur = introEnabled
    ? Math.max(1.0, Math.min(6.0, Number(engagement?.introDurationSec) || 2.5))
    : 0;

  if (introEnabled && introDur > 0.1) {
    segments.push({
      id: 'intro.question',
      label: 'Intro Question',
      layerId: 'hold',
      phase: 'intro',
      startTime: cursor,
      endTime: cursor + introDur,
      duration: introDur,
    });
    cursor += introDur;
  }

  const appendOutroIfEnabled = () => {
    const outroEnabled = engagement ? Boolean(engagement.outroEnabled) : true;
    const outroDur = outroEnabled
      ? Math.max(1.5, Math.min(8.0, Number(engagement?.outroDurationSec) || 3.2))
      : 0;
    if (outroEnabled && outroDur > 0.1) {
      segments.push({
        id: 'outro.cta',
        label: 'Subscribe & Comment CTA',
        layerId: 'hold',
        phase: 'outro',
        startTime: cursor,
        endTime: cursor + outroDur,
        duration: outroDur,
      });
      cursor += outroDur;
    }
  };

  const hasColorPhase =
    settings.style !== 'pencil' &&
    settings.style !== 'line-art' &&
    settings.style !== 'blueprint' &&
    settings.style !== 'charcoal';

  const totalSketchLen = Math.max(1, plan.fgSketchTotalLen + plan.bgSketchTotalLen);
  const totalColorLen = Math.max(1, plan.fgColorTotalLen + plan.bgColorTotalLen);

  const defaultTeachPause = settings.style === 'pencil' ? 0.55 : 0;
  const stepPause =
    settings.strategy === 'step-by-step' || settings.strategy === 'cohesion'
      ? Math.max(0, Math.min(1.5, settings.stepPause ?? defaultTeachPause))
      : 0;
  const objectPause =
    stepPause > 0.02 ? Math.max(0.25, Math.min(1.3, Number((stepPause * 0.85).toFixed(2)))) : 0;
  const brushPause = Math.max(0, Math.min(2.5, settings.colorBrushPause ?? 0));

  const appendSketchSegments = (
    strokes: InkStroke[],
    baseId: string,
    legacyLabel: string,
    stagePrefix: string,
    layerId: 'fg-0' | 'bg-0',
    allocatedDur: number,
    subjectId?: number
  ) => {
    if (allocatedDur <= 0.03 || strokes.length === 0) return;

    if (stepPause <= 0.02 || settings.strategy !== 'step-by-step') {
      segments.push({
        id: `${baseId}.sketch`,
        label: legacyLabel,
        layerId,
        phase: 'sketch',
        startTime: cursor,
        endTime: cursor + allocatedDur,
        duration: allocatedDur,
        ...(subjectId !== undefined ? { subjectId } : {}),
      });
      cursor += allocatedDur;
      return;
    }

    const stageLabels: Record<1 | 2 | 3, string> = {
      1: `${stagePrefix} · Step 1 Outlines`,
      2: `${stagePrefix} · Step 2 Shapes`,
      3: `${stagePrefix} · Step 3 Details`,
    };
    const stageEntries = ([1, 2, 3] as const)
      .map((stage) => {
        const list = strokes.filter((s) => (s.stepStage ?? 1) === stage);
        const len = list.reduce((acc, s) => acc + s.totalLength, 0);
        return { stage, len };
      })
      .filter((entry) => entry.len > 0);

    if (stageEntries.length <= 1) {
      segments.push({
        id: `${baseId}.sketch`,
        label: stageEntries[0] ? stageLabels[stageEntries[0].stage] : legacyLabel,
        layerId,
        phase: 'sketch',
        startTime: cursor,
        endTime: cursor + allocatedDur,
        duration: allocatedDur,
        ...(subjectId !== undefined ? { subjectId } : {}),
        ...(stageEntries[0] ? { stepStage: stageEntries[0].stage } : {}),
      });
      cursor += allocatedDur;
      return;
    }

    const totalLen = Math.max(1, stageEntries.reduce((acc, e) => acc + e.len, 0));
    stageEntries.forEach((entry, idx) => {
      if (idx > 0) {
        segments.push({
          id: `${baseId}.step-pause-${entry.stage}`,
          label: 'Step Pause',
          layerId: 'hold',
          phase: 'hold',
          startTime: cursor,
          endTime: cursor + stepPause,
          duration: stepPause,
          ...(subjectId !== undefined ? { subjectId } : {}),
          stepStage: entry.stage,
        });
        cursor += stepPause;
      }

      const stageDur = Math.max(0.15, Number(((allocatedDur * entry.len) / totalLen).toFixed(3)));
      segments.push({
        id: `${baseId}.sketch.step-${entry.stage}`,
        label: stageLabels[entry.stage],
        layerId,
        phase: 'sketch',
        startTime: cursor,
        endTime: cursor + stageDur,
        duration: stageDur,
        ...(subjectId !== undefined ? { subjectId } : {}),
        stepStage: entry.stage,
      });
      cursor += stageDur;
    });
  };

  let emittedAnyBrushSegment = false;

  const appendColorSegments = (
    colorStrokes: ColorStroke[],
    baseId: string,
    legacyLabel: string,
    layerPrefix: string,
    layerId: 'fg-0' | 'bg-0',
    allocatedDur: number,
    subjectId?: number
  ) => {
    if (allocatedDur <= 0.03 || colorStrokes.length === 0) return;

    if (brushPause <= 0.02) {
      segments.push({
        id: `${baseId}.color`,
        label: legacyLabel,
        layerId,
        phase: 'color',
        startTime: cursor,
        endTime: cursor + allocatedDur,
        duration: allocatedDur,
        ...(subjectId !== undefined ? { subjectId } : {}),
      });
      cursor += allocatedDur;
      return;
    }

    const byBrush = new Map<
      number,
      { brushGroupId: number; brushColor: string; brushName: string; len: number }
    >();
    for (const s of colorStrokes) {
      const gid = s.brushGroupId ?? 0;
      const existing = byBrush.get(gid);
      if (existing) {
        existing.len += s.totalLength;
      } else {
        byBrush.set(gid, {
          brushGroupId: gid,
          brushColor: s.brushColor || '#2563EB',
          brushName: s.brushName || `Brush ${gid + 1}`,
          len: s.totalLength,
        });
      }
    }

    const groups = Array.from(byBrush.values()).sort((a, b) => a.brushGroupId - b.brushGroupId);
    if (groups.length === 0) return;

    const groupLenSum = Math.max(1, groups.reduce((acc, g) => acc + g.len, 0));
    groups.forEach((g) => {
      if (emittedAnyBrushSegment) {
        segments.push({
          id: `${baseId}.brush-pause-${g.brushGroupId}`,
          label: `Switch to ${g.brushName} Brush`,
          layerId: 'hold',
          phase: 'hold',
          startTime: cursor,
          endTime: cursor + brushPause,
          duration: brushPause,
          ...(subjectId !== undefined ? { subjectId } : {}),
          brushGroupId: g.brushGroupId,
          brushColor: g.brushColor,
          brushName: g.brushName,
        });
        cursor += brushPause;
      }

      const brushDur = Math.max(0.18, Number(((allocatedDur * g.len) / groupLenSum).toFixed(3)));
      segments.push({
        id: `${baseId}.brush-${g.brushGroupId}`,
        label: `${layerPrefix} · ${g.brushName}`,
        layerId,
        phase: 'color',
        startTime: cursor,
        endTime: cursor + brushDur,
        duration: brushDur,
        ...(subjectId !== undefined ? { subjectId } : {}),
        brushGroupId: g.brushGroupId,
        brushColor: g.brushColor,
        brushName: g.brushName,
      });
      cursor += brushDur;
      emittedAnyBrushSegment = true;
    });
  };

  if (settings.colorOrder === 'per-subject' && plan.subjects.length > 0) {
    const activeSubjects = plan.subjects.filter((s) => s.sketchTotalLen > 0 || s.colorTotalLen > 0);
    const holdEach =
      hasColorPhase && settings.hold > 0.02 && activeSubjects.length > 0
        ? Number((settings.hold / activeSubjects.length).toFixed(3))
        : 0;

    for (let sIdx = 0; sIdx < activeSubjects.length; sIdx++) {
      const subj = activeSubjects[sIdx];
      if (!hasColorPhase && sIdx > 0 && objectPause > 0.02) {
        segments.push({
          id: `obj-pause-${subj.id}`,
          label: `Next: ${subj.label}`,
          layerId: 'hold',
          phase: 'hold',
          startTime: cursor,
          endTime: cursor + objectPause,
          duration: objectPause,
          subjectId: subj.id,
        });
        cursor += objectPause;
      }

      const subjSketchStrokes = (
        subj.layerId === 'fg-0' ? plan.fgSketchStrokes : plan.bgSketchStrokes
      ).filter((st) => st.subjectId === subj.id);
      const sketchDur = Number(((settings.lineDuration * subj.sketchTotalLen) / totalSketchLen).toFixed(3));
      appendSketchSegments(
        subjSketchStrokes,
        `subj-${subj.id}`,
        `${subj.label} Sketch`,
        subj.label,
        subj.layerId,
        sketchDur,
        subj.id
      );

      if (hasColorPhase && subj.colorTotalLen > 0) {
        const subjColorStrokes = (
          subj.layerId === 'fg-0' ? plan.fgColorStrokes : plan.bgColorStrokes
        ).filter((st) => st.subjectId === subj.id);
        const firstSubjBrush = subjColorStrokes[0];

        if (holdEach > 0.01) {
          segments.push({
            id: `subj-${subj.id}.hold`,
            label:
              brushPause > 0.02 && firstSubjBrush?.brushName
                ? `Pick ${firstSubjBrush.brushName} Brush`
                : `${subj.label} Hold`,
            layerId: 'hold',
            phase: 'hold',
            startTime: cursor,
            endTime: cursor + holdEach,
            duration: holdEach,
            subjectId: subj.id,
            ...(brushPause > 0.02 && firstSubjBrush
              ? {
                  brushGroupId: firstSubjBrush.brushGroupId ?? 0,
                  brushColor: firstSubjBrush.brushColor,
                  brushName: firstSubjBrush.brushName,
                }
              : {}),
          });
          cursor += holdEach;
        }
        const colorDur = Number(((settings.colorDuration * subj.colorTotalLen) / totalColorLen).toFixed(3));
        appendColorSegments(
          subjColorStrokes,
          `subj-${subj.id}`,
          `${subj.label} Colour`,
          subj.label,
          subj.layerId,
          colorDur,
          subj.id
        );
      }
    }

    appendOutroIfEnabled();
    return {
      segments,
      totalDuration: Math.max(0.5, Number(cursor.toFixed(3))),
    };
  }

  let emittedAnySketchObject = false;

  const emitLayerSketchPartByPart = (layerId: 'fg-0' | 'bg-0', allocatedDur: number) => {
    if (allocatedDur <= 0.05) return;
    const layerLabel = layerId === 'fg-0' ? 'Subject' : 'Scene';
    const layerStrokes = layerId === 'fg-0' ? plan.fgSketchStrokes : plan.bgSketchStrokes;
    const layerSubjects = plan.subjects.filter(
      (s) => s.layerId === layerId && s.sketchTotalLen > 0
    );

    if (layerSubjects.length === 0) {
      if (layerStrokes.length > 0 && emittedAnySketchObject && objectPause > 0.02) {
        segments.push({
          id: `${layerId}-obj-pause`,
          label: `Next: ${layerLabel}`,
          layerId: 'hold',
          phase: 'hold',
          startTime: cursor,
          endTime: cursor + objectPause,
          duration: objectPause,
        });
        cursor += objectPause;
      }
      appendSketchSegments(
        layerStrokes,
        layerId,
        `${layerLabel} Sketch`,
        layerLabel,
        layerId,
        allocatedDur
      );
      if (layerStrokes.length > 0) emittedAnySketchObject = true;
      return;
    }

    const layerTotalLen = Math.max(
      1,
      layerSubjects.reduce((acc, s) => acc + s.sketchTotalLen, 0)
    );
    for (const subj of layerSubjects) {
      const subjStrokes = layerStrokes.filter((st) => st.subjectId === subj.id);
      if (subjStrokes.length === 0) continue;

      if (emittedAnySketchObject && objectPause > 0.02) {
        segments.push({
          id: `${layerId}-obj-pause-${subj.id}`,
          label: `Next: ${subj.label}`,
          layerId: 'hold',
          phase: 'hold',
          startTime: cursor,
          endTime: cursor + objectPause,
          duration: objectPause,
          subjectId: subj.id,
        });
        cursor += objectPause;
      }

      const subjDur = Math.max(
        0.12,
        Number(((allocatedDur * subj.sketchTotalLen) / layerTotalLen).toFixed(3))
      );
      appendSketchSegments(
        subjStrokes,
        `${layerId}-subj-${subj.id}`,
        `${subj.label} Sketch`,
        subj.label,
        layerId,
        subjDur,
        subj.id
      );
      emittedAnySketchObject = true;
    }
  };

  const emitLayerColorPartByPart = (layerId: 'fg-0' | 'bg-0', allocatedDur: number) => {
    if (allocatedDur <= 0.05) return;
    const layerLabel = layerId === 'fg-0' ? 'Subject' : 'Scene';
    const layerColorStrokes = layerId === 'fg-0' ? plan.fgColorStrokes : plan.bgColorStrokes;
    const layerSubjects = plan.subjects.filter(
      (s) => s.layerId === layerId && s.colorTotalLen > 0
    );

    if (layerSubjects.length === 0) {
      appendColorSegments(
        layerColorStrokes,
        layerId,
        `${layerLabel} Colour`,
        layerLabel,
        layerId,
        allocatedDur
      );
      return;
    }

    const layerTotalLen = Math.max(
      1,
      layerSubjects.reduce((acc, s) => acc + s.colorTotalLen, 0)
    );
    for (const subj of layerSubjects) {
      const subjColorStrokes = layerColorStrokes.filter((st) => st.subjectId === subj.id);
      const subjDur = Math.max(
        0.15,
        Number(((allocatedDur * subj.colorTotalLen) / layerTotalLen).toFixed(3))
      );
      appendColorSegments(
        subjColorStrokes,
        `${layerId}-subj-${subj.id}`,
        `${subj.label} Colour`,
        subj.label,
        layerId,
        subjDur,
        subj.id
      );
    }
  };

  const fgSketchRatio = plan.fgSketchTotalLen / totalSketchLen;
  const bgSketchRatio = plan.bgSketchTotalLen / totalSketchLen;

  const fgSketchDur = Number((settings.lineDuration * fgSketchRatio).toFixed(3));
  const bgSketchDur = Number((settings.lineDuration * bgSketchRatio).toFixed(3));

  emitLayerSketchPartByPart('fg-0', fgSketchDur);
  emitLayerSketchPartByPart('bg-0', bgSketchDur);

  if (hasColorPhase) {
    if (settings.hold > 0.02) {
      const firstBrush =
        settings.colorOrder === 'background'
          ? plan.bgColorStrokes[0] || plan.fgColorStrokes[0]
          : plan.fgColorStrokes[0] || plan.bgColorStrokes[0];
      segments.push({
        id: 'hold',
        label: brushPause > 0.02 && firstBrush?.brushName ? `Pick ${firstBrush.brushName} Brush` : 'Hold',
        layerId: 'hold',
        phase: 'hold',
        startTime: cursor,
        endTime: cursor + settings.hold,
        duration: settings.hold,
        ...(brushPause > 0.02 && firstBrush
          ? {
              brushGroupId: firstBrush.brushGroupId ?? 0,
              brushColor: firstBrush.brushColor,
              brushName: firstBrush.brushName,
              subjectId: firstBrush.subjectId,
            }
          : {}),
      });
      cursor += settings.hold;
    }

    const fgColorRatio = plan.fgColorTotalLen / totalColorLen;
    const bgColorRatio = plan.bgColorTotalLen / totalColorLen;

    if (settings.colorOrder === 'simultaneous') {
      segments.push({
        id: 'all.color',
        label: 'Colour Fill',
        layerId: 'fg-0',
        phase: 'color',
        startTime: cursor,
        endTime: cursor + settings.colorDuration,
        duration: settings.colorDuration,
      });
      cursor += settings.colorDuration;
    } else if (settings.colorOrder === 'background') {
      const bgDur = Number((settings.colorDuration * bgColorRatio).toFixed(3));
      const fgDur = Number((settings.colorDuration * fgColorRatio).toFixed(3));
      emitLayerColorPartByPart('bg-0', bgDur);
      emitLayerColorPartByPart('fg-0', fgDur);
    } else {
      const fgDur = Number((settings.colorDuration * fgColorRatio).toFixed(3));
      const bgDur = Number((settings.colorDuration * bgColorRatio).toFixed(3));
      emitLayerColorPartByPart('fg-0', fgDur);
      emitLayerColorPartByPart('bg-0', bgDur);
    }
  }

  appendOutroIfEnabled();
  return {
    segments,
    totalDuration: Math.max(0.5, Number(cursor.toFixed(3))),
  };
}

function samplePointAtDist(
  points: StrokePoint[],
  cumLengths: number[],
  targetDist: number
): { x: number; y: number; segIdx: number } {
  const n = points.length;
  if (n === 0) return { x: 0, y: 0, segIdx: 0 };
  if (n === 1 || targetDist <= 0) {
    return { x: points[0].x, y: points[0].y, segIdx: 0 };
  }
  const total = cumLengths[cumLengths.length - 1];
  if (targetDist >= total) {
    return { x: points[n - 1].x, y: points[n - 1].y, segIdx: n - 1 };
  }
  for (let i = 1; i < cumLengths.length; i++) {
    if (cumLengths[i] >= targetDist) {
      const prevLen = cumLengths[i - 1];
      const segLen = Math.max(0.0001, cumLengths[i] - prevLen);
      const t = (targetDist - prevLen) / segLen;
      return {
        x: points[i - 1].x + (points[i].x - points[i - 1].x) * t,
        y: points[i - 1].y + (points[i].y - points[i - 1].y) * t,
        segIdx: i,
      };
    }
  }
  return { x: points[n - 1].x, y: points[n - 1].y, segIdx: n - 1 };
}

function interpolatePointOnStroke(
  points: StrokePoint[],
  cumLengths: number[],
  targetDist: number
): { x: number; y: number; angle: number } {
  if (points.length === 0) return { x: 0, y: 0, angle: 0 };
  const total = cumLengths[cumLengths.length - 1] ?? 0;
  const clampedDist = Math.max(0, Math.min(total, targetDist));
  const pt = samplePointAtDist(points, cumLengths, clampedDist);

  // Smooth lookaround tangent (~24px arc window) so short polygon vertices never jerk the drawing hand
  const windowHalf = Math.min(14, Math.max(3, total * 0.25));
  const backPt = samplePointAtDist(points, cumLengths, Math.max(0, clampedDist - windowHalf));
  const fwdPt = samplePointAtDist(points, cumLengths, Math.min(total, clampedDist + windowHalf));
  const dx = fwdPt.x - backPt.x;
  const dy = fwdPt.y - backPt.y;
  const angle = Math.hypot(dx, dy) > 0.05 ? Math.atan2(dy, dx) : 0;

  return { x: pt.x, y: pt.y, angle };
}

function drawInkStrokesUpTo(
  ctx: CanvasRenderingContext2D,
  strokes: InkStroke[],
  progressLen: number,
  strokeColor: string,
  charcoalMode: boolean,
  useOriginalInk = false,
  pencilMode = false
): { x: number; y: number; angle: number; inkColor?: string } | null {
  if (progressLen <= 0 || strokes.length === 0) return null;

  let remaining = progressLen;
  let lastTip: { x: number; y: number; angle: number; inkColor?: string } | null = null;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = strokeColor;
  if (pencilMode) {
    ctx.globalAlpha *= 0.86;
  } else if (charcoalMode && !useOriginalInk) {
    ctx.shadowColor = strokeColor;
    ctx.shadowBlur = 1.8;
  }

  for (let i = 0; i < strokes.length; i++) {
    const s = strokes[i];
    if (remaining <= 0) break;

    const activeStrokeColor =
      !pencilMode && useOriginalInk && s.originalColor ? s.originalColor : strokeColor;
    if (!pencilMode && useOriginalInk) {
      ctx.strokeStyle = activeStrokeColor;
      if (charcoalMode) {
        ctx.shadowColor = activeStrokeColor;
        ctx.shadowBlur = 1.8;
      }
    }

    const strokeW = pencilMode
      ? Math.max(1.3, Math.min(3.0, s.thickness * 0.9))
      : charcoalMode
      ? s.thickness * 1.25
      : s.thickness;
    ctx.lineWidth = strokeW;
    ctx.beginPath();
    ctx.moveTo(s.points[0].x, s.points[0].y);

    if (remaining >= s.totalLength) {
      for (let j = 1; j < s.points.length; j++) {
        ctx.lineTo(s.points[j].x, s.points[j].y);
      }
      ctx.stroke();
      if (pencilMode) {
        ctx.save();
        ctx.globalAlpha *= 0.24;
        ctx.lineWidth = Math.max(0.8, strokeW * 0.75);
        ctx.translate(0.45, 0.35);
        ctx.stroke();
        ctx.restore();
      }
      remaining -= s.totalLength;
      const n = s.points.length;
      lastTip = {
        x: s.points[n - 1].x,
        y: s.points[n - 1].y,
        angle: Math.atan2(s.points[n - 1].y - s.points[n - 2].y, s.points[n - 1].x - s.points[n - 2].x),
        inkColor: activeStrokeColor,
      };
    } else {
      for (let j = 1; j < s.points.length; j++) {
        if (s.cumLengths[j] <= remaining) {
          ctx.lineTo(s.points[j].x, s.points[j].y);
        } else {
          const tip = interpolatePointOnStroke(s.points, s.cumLengths, remaining);
          ctx.lineTo(tip.x, tip.y);
          lastTip = { ...tip, inkColor: activeStrokeColor };
          break;
        }
      }
      ctx.stroke();
      if (pencilMode) {
        ctx.save();
        ctx.globalAlpha *= 0.24;
        ctx.lineWidth = Math.max(0.8, strokeW * 0.75);
        ctx.translate(0.45, 0.35);
        ctx.stroke();
        ctx.restore();
      }
      remaining = 0;
      break;
    }
  }

  ctx.restore();
  return lastTip;
}

function drawExactInkMaskUpTo(
  maskCtx: CanvasRenderingContext2D,
  strokes: InkStroke[],
  progressLen: number
): { x: number; y: number; angle: number; inkColor?: string } | null {
  if (progressLen <= 0 || strokes.length === 0) return null;

  let remaining = progressLen;
  let lastTip: { x: number; y: number; angle: number; inkColor?: string } | null = null;

  maskCtx.save();
  maskCtx.lineCap = 'round';
  maskCtx.lineJoin = 'round';
  maskCtx.strokeStyle = '#000000';
  maskCtx.shadowColor = '#000000';
  maskCtx.shadowBlur = 1.4;

  for (let i = 0; i < strokes.length; i++) {
    const s = strokes[i];
    if (remaining <= 0) break;

    maskCtx.lineWidth = Math.max(s.thickness * 2.8, 6);
    maskCtx.beginPath();
    maskCtx.moveTo(s.points[0].x, s.points[0].y);

    if (remaining >= s.totalLength) {
      for (let j = 1; j < s.points.length; j++) {
        maskCtx.lineTo(s.points[j].x, s.points[j].y);
      }
      maskCtx.stroke();
      remaining -= s.totalLength;
      const n = s.points.length;
      lastTip = {
        x: s.points[n - 1].x,
        y: s.points[n - 1].y,
        angle: Math.atan2(s.points[n - 1].y - s.points[n - 2].y, s.points[n - 1].x - s.points[n - 2].x),
        inkColor: s.originalColor,
      };
    } else {
      for (let j = 1; j < s.points.length; j++) {
        if (s.cumLengths[j] <= remaining) {
          maskCtx.lineTo(s.points[j].x, s.points[j].y);
        } else {
          const tip = interpolatePointOnStroke(s.points, s.cumLengths, remaining);
          maskCtx.lineTo(tip.x, tip.y);
          lastTip = { ...tip, inkColor: s.originalColor };
          break;
        }
      }
      maskCtx.stroke();
      remaining = 0;
      break;
    }
  }

  maskCtx.restore();
  return lastTip;
}

function drawColorMaskUpTo(
  maskCtx: CanvasRenderingContext2D,
  strokes: ColorStroke[],
  progressLen: number
): { x: number; y: number; angle: number; inkColor?: string } | null {
  if (progressLen <= 0 || strokes.length === 0) return null;

  let remaining = progressLen;
  let lastTip: { x: number; y: number; angle: number; inkColor?: string } | null = null;

  maskCtx.save();
  maskCtx.lineCap = 'round';
  maskCtx.lineJoin = 'round';
  maskCtx.strokeStyle = '#000000';
  maskCtx.shadowColor = '#000000';
  maskCtx.shadowBlur = 10;

  for (let i = 0; i < strokes.length; i++) {
    const s = strokes[i];
    if (remaining <= 0) break;

    maskCtx.lineWidth = s.radius * 2;
    maskCtx.beginPath();
    maskCtx.moveTo(s.points[0].x, s.points[0].y);

    if (remaining >= s.totalLength) {
      for (let j = 1; j < s.points.length; j++) {
        maskCtx.lineTo(s.points[j].x, s.points[j].y);
      }
      maskCtx.stroke();
      remaining -= s.totalLength;
      const n = s.points.length;
      lastTip = {
        x: s.points[n - 1].x,
        y: s.points[n - 1].y,
        angle: Math.atan2(s.points[n - 1].y - s.points[n - 2].y, s.points[n - 1].x - s.points[n - 2].x),
        inkColor: s.brushColor,
      };
    } else {
      for (let j = 1; j < s.points.length; j++) {
        if (s.cumLengths[j] <= remaining) {
          maskCtx.lineTo(s.points[j].x, s.points[j].y);
        } else {
          const tip = interpolatePointOnStroke(s.points, s.cumLengths, remaining);
          maskCtx.lineTo(tip.x, tip.y);
          lastTip = { ...tip, inkColor: s.brushColor };
          break;
        }
      }
      maskCtx.stroke();
      remaining = 0;
      break;
    }
  }

  maskCtx.restore();
  return lastTip;
}

export interface RenderTip {
  x: number;
  y: number;
  angle: number;
  inkColor?: string;
}

interface IncrementalStrokeSlot<T> {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  key: string;
  strokeCount: number;
  firstStroke: T | undefined;
  lastStroke: T | undefined;
  cachedCompleted: number;
  cumEnds: number[];
  tips: Array<RenderTip | null>;
}

interface RenderFrameCache {
  planRef: DrawingPlan | null;
  bgCanvas: HTMLCanvasElement | null;
  bgKey: string;
  inkSlots: Map<string, IncrementalStrokeSlot<InkStroke>>;
  colorSlots: Map<string, IncrementalStrokeSlot<ColorStroke>>;
  fgMaskedSig: string;
  fgMaskedTip: RenderTip | null;
  bgMaskedSig: string;
  bgMaskedTip: RenderTip | null;
  fgTintedCanvas: HTMLCanvasElement | null;
  fgTintedKey: string;
  bgTintedCanvas: HTMLCanvasElement | null;
  bgTintedKey: string;
}

export interface ScratchBuffers {
  fgMask: HTMLCanvasElement;
  bgMask: HTMLCanvasElement;
  fgMaskedColor: HTMLCanvasElement;
  bgMaskedColor: HTMLCanvasElement;
  inkBuffer: HTMLCanvasElement;
  _cache?: RenderFrameCache;
}

function getFrameCache(buffers: ScratchBuffers, plan: DrawingPlan): RenderFrameCache {
  let cache = buffers._cache;
  if (!cache) {
    cache = {
      planRef: plan,
      bgCanvas: null,
      bgKey: '',
      inkSlots: new Map(),
      colorSlots: new Map(),
      fgMaskedSig: '',
      fgMaskedTip: null,
      bgMaskedSig: '',
      bgMaskedTip: null,
      fgTintedCanvas: null,
      fgTintedKey: '',
      bgTintedCanvas: null,
      bgTintedKey: '',
    };
    buffers._cache = cache;
    return cache;
  }
  if (cache.planRef !== plan) {
    cache.planRef = plan;
    cache.inkSlots.clear();
    cache.colorSlots.clear();
    cache.fgMaskedSig = '';
    cache.fgMaskedTip = null;
    cache.bgMaskedSig = '';
    cache.bgMaskedTip = null;
    cache.fgTintedCanvas = null;
    cache.fgTintedKey = '';
    cache.bgTintedCanvas = null;
    cache.bgTintedKey = '';
  }
  return cache;
}

function buildObjectColorsSignature(
  layerId: 'fg-0' | 'bg-0',
  objectColors: Record<string, string> | undefined,
  subjects: SubjectGroup[]
): string {
  if (!objectColors) return '';
  const parts: string[] = [];
  for (const s of subjects) {
    if (s.layerId !== layerId) continue;
    const raw = objectColors[String(s.id)];
    if (raw && /^#[0-9a-fA-F]{6}$/.test(raw)) {
      parts.push(`${s.id}:${raw.toLowerCase()}`);
    }
  }
  return parts.join(',');
}

function getTintedLayerColorCanvas(params: {
  layerId: 'fg-0' | 'bg-0';
  sourceColorCanvas: HTMLCanvasElement;
  colorStrokes: ColorStroke[];
  subjects: SubjectGroup[];
  objectColors: Record<string, string> | undefined;
  width: number;
  height: number;
  cache: RenderFrameCache;
}): HTMLCanvasElement {
  const { layerId, sourceColorCanvas, colorStrokes, subjects, objectColors, width, height, cache } = params;
  const sig = buildObjectColorsSignature(layerId, objectColors, subjects);
  if (!sig) return sourceColorCanvas;

  const isBg = layerId === 'bg-0';
  if (isBg && cache.bgTintedCanvas && cache.bgTintedKey === sig) return cache.bgTintedCanvas;
  if (!isBg && cache.fgTintedCanvas && cache.fgTintedKey === sig) return cache.fgTintedCanvas;

  const outCanvas =
    (isBg ? cache.bgTintedCanvas : cache.fgTintedCanvas) ?? document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const octx = outCanvas.getContext('2d')!;
  octx.clearRect(0, 0, width, height);
  octx.globalCompositeOperation = 'source-over';
  octx.drawImage(sourceColorCanvas, 0, 0);

  const subjMask = document.createElement('canvas');
  subjMask.width = width;
  subjMask.height = height;
  const mctx = subjMask.getContext('2d')!;

  const subjTint = document.createElement('canvas');
  subjTint.width = width;
  subjTint.height = height;
  const tctx = subjTint.getContext('2d')!;

  for (const subj of subjects) {
    if (subj.layerId !== layerId) continue;
    const rawHex = objectColors?.[String(subj.id)];
    if (!rawHex || !/^#[0-9a-fA-F]{6}$/.test(rawHex)) continue;
    const subjStrokes = colorStrokes.filter((st) => st.subjectId === subj.id);

    // 1. Build solid paint mask covering this object's color strokes (or bbox fallback)
    mctx.globalCompositeOperation = 'source-over';
    mctx.clearRect(0, 0, width, height);
    if (subjStrokes.length > 0) {
      mctx.lineCap = 'round';
      mctx.lineJoin = 'round';
      mctx.strokeStyle = '#FFFFFF';
      for (const st of subjStrokes) {
        if (st.points.length === 0) continue;
        mctx.lineWidth = Math.max(8, (st.radius || 14) * 2.25);
        mctx.beginPath();
        mctx.moveTo(st.points[0].x, st.points[0].y);
        if (st.points.length === 1) {
          mctx.lineTo(st.points[0].x + 0.1, st.points[0].y);
        } else {
          for (let i = 1; i < st.points.length; i++) {
            mctx.lineTo(st.points[i].x, st.points[i].y);
          }
        }
        mctx.stroke();
      }
    } else {
      const pad = 6;
      const bx = Math.max(0, subj.bbox.minX - pad);
      const by = Math.max(0, subj.bbox.minY - pad);
      const bw = Math.min(width - bx, Math.max(8, subj.bbox.maxX - subj.bbox.minX + pad * 2));
      const bh = Math.min(height - by, Math.max(8, subj.bbox.maxY - subj.bbox.minY + pad * 2));
      mctx.fillStyle = '#FFFFFF';
      mctx.beginPath();
      mctx.roundRect(bx, by, bw, bh, 8);
      mctx.fill();
    }

    // 2. Tint the object while preserving original shading, highlights & contours
    tctx.globalCompositeOperation = 'source-over';
    tctx.globalAlpha = 1;
    tctx.clearRect(0, 0, width, height);
    tctx.drawImage(subjMask, 0, 0);
    tctx.globalCompositeOperation = 'source-in';
    tctx.drawImage(sourceColorCanvas, 0, 0);

    // Lift original hue softly so vivid spray colors (e.g. yellow over blue) read cleanly
    tctx.globalCompositeOperation = 'source-atop';
    tctx.globalAlpha = 0.42;
    tctx.fillStyle = '#FFFFFF';
    tctx.fillRect(0, 0, width, height);

    // Apply full luminance-preserving hue shift
    tctx.globalCompositeOperation = 'color';
    tctx.globalAlpha = 1;
    tctx.fillStyle = rawHex;
    tctx.fillRect(0, 0, width, height);

    // Deepen spray-paint vibrancy on lighter areas while keeping shading readable
    tctx.globalCompositeOperation = 'multiply';
    tctx.globalAlpha = 0.58;
    tctx.fillStyle = rawHex;
    tctx.fillRect(0, 0, width, height);

    tctx.globalAlpha = 1;
    tctx.globalCompositeOperation = 'source-over';

    octx.drawImage(subjTint, 0, 0);
  }

  if (isBg) {
    cache.bgTintedCanvas = outCanvas;
    cache.bgTintedKey = sig;
  } else {
    cache.fgTintedCanvas = outCanvas;
    cache.fgTintedKey = sig;
  }
  return outCanvas;
}

function countCompletedFromCumEnds(cumEnds: number[], progressLen: number): number {
  let lo = 0;
  let hi = cumEnds.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (cumEnds[mid] <= progressLen + 1e-6) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

function drawInkStrokesCached(
  ctx: CanvasRenderingContext2D,
  slotId: string,
  width: number,
  height: number,
  strokes: InkStroke[],
  progressLen: number,
  strokeColor: string,
  charcoalMode: boolean,
  useOriginalInk: boolean,
  pencilMode: boolean,
  cache: RenderFrameCache
): RenderTip | null {
  if (progressLen <= 0 || strokes.length === 0) return null;

  const key = `${strokeColor}|${charcoalMode ? 1 : 0}|${useOriginalInk ? 1 : 0}|${pencilMode ? 1 : 0}`;
  let slot = cache.inkSlots.get(slotId);
  const firstS = strokes[0];
  const lastS = strokes[strokes.length - 1];

  if (
    !slot ||
    slot.key !== key ||
    slot.strokeCount !== strokes.length ||
    slot.firstStroke !== firstS ||
    slot.lastStroke !== lastS ||
    slot.canvas.width !== width ||
    slot.canvas.height !== height
  ) {
    const canvas = slot?.canvas ?? document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const sctx = canvas.getContext('2d')!;
    sctx.clearRect(0, 0, width, height);

    const cumEnds = new Array<number>(strokes.length);
    const tips = new Array<RenderTip | null>(strokes.length);
    let acc = 0;
    for (let i = 0; i < strokes.length; i++) {
      const st = strokes[i];
      acc += st.totalLength;
      cumEnds[i] = acc;
      const n = st.points.length;
      tips[i] =
        n >= 2
          ? {
              x: st.points[n - 1].x,
              y: st.points[n - 1].y,
              angle: Math.atan2(
                st.points[n - 1].y - st.points[n - 2].y,
                st.points[n - 1].x - st.points[n - 2].x
              ),
              inkColor: !pencilMode && useOriginalInk && st.originalColor ? st.originalColor : strokeColor,
            }
          : null;
    }

    slot = {
      canvas,
      ctx: sctx,
      key,
      strokeCount: strokes.length,
      firstStroke: firstS,
      lastStroke: lastS,
      cachedCompleted: 0,
      cumEnds,
      tips,
    };
    cache.inkSlots.set(slotId, slot);
  }

  const completeCount = countCompletedFromCumEnds(slot.cumEnds, progressLen);
  if (completeCount < slot.cachedCompleted) {
    slot.ctx.clearRect(0, 0, width, height);
    slot.cachedCompleted = 0;
  }

  if (completeCount > slot.cachedCompleted) {
    const sctx = slot.ctx;
    sctx.save();
    sctx.lineCap = 'round';
    sctx.lineJoin = 'round';
    sctx.strokeStyle = strokeColor;
    if (pencilMode) {
      sctx.globalAlpha = 0.86;
    } else if (charcoalMode && !useOriginalInk) {
      sctx.shadowColor = strokeColor;
      sctx.shadowBlur = 1.8;
    }

    for (let i = slot.cachedCompleted; i < completeCount; i++) {
      const s = strokes[i];
      const activeColor =
        !pencilMode && useOriginalInk && s.originalColor ? s.originalColor : strokeColor;
      if (!pencilMode && useOriginalInk) {
        sctx.strokeStyle = activeColor;
        if (charcoalMode) {
          sctx.shadowColor = activeColor;
          sctx.shadowBlur = 1.8;
        }
      }
      const strokeW = pencilMode
        ? Math.max(1.3, Math.min(3.0, s.thickness * 0.9))
        : charcoalMode
        ? s.thickness * 1.25
        : s.thickness;
      sctx.lineWidth = strokeW;
      sctx.beginPath();
      sctx.moveTo(s.points[0].x, s.points[0].y);
      for (let j = 1; j < s.points.length; j++) {
        sctx.lineTo(s.points[j].x, s.points[j].y);
      }
      sctx.stroke();
      if (pencilMode) {
        sctx.save();
        sctx.globalAlpha *= 0.24;
        sctx.lineWidth = Math.max(0.9, strokeW * 0.75);
        sctx.translate(0.45, 0.35);
        sctx.stroke();
        sctx.restore();
      }
    }
    sctx.restore();
    slot.cachedCompleted = completeCount;
  }

  if (slot.cachedCompleted > 0) {
    ctx.drawImage(slot.canvas, 0, 0);
  }

  const prevLen = completeCount > 0 ? slot.cumEnds[completeCount - 1] : 0;
  const rem = progressLen - prevLen;
  if (completeCount < strokes.length && rem > 0.0001) {
    const s = strokes[completeCount];
    const activeColor =
      !pencilMode && useOriginalInk && s.originalColor ? s.originalColor : strokeColor;
    const strokeW = pencilMode
      ? Math.max(1.3, Math.min(3.0, s.thickness * 0.9))
      : charcoalMode
      ? s.thickness * 1.25
      : s.thickness;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = activeColor;
    if (pencilMode) {
      ctx.globalAlpha *= 0.86;
    } else if (charcoalMode) {
      ctx.shadowColor = activeColor;
      ctx.shadowBlur = 1.8;
    }
    ctx.lineWidth = strokeW;
    ctx.beginPath();
    ctx.moveTo(s.points[0].x, s.points[0].y);

    let tip: RenderTip | null = null;
    for (let j = 1; j < s.points.length; j++) {
      if (s.cumLengths[j] <= rem) {
        ctx.lineTo(s.points[j].x, s.points[j].y);
      } else {
        const interp = interpolatePointOnStroke(s.points, s.cumLengths, rem);
        ctx.lineTo(interp.x, interp.y);
        tip = { ...interp, inkColor: activeColor };
        break;
      }
    }
    ctx.stroke();
    if (pencilMode) {
      ctx.save();
      ctx.globalAlpha *= 0.24;
      ctx.lineWidth = Math.max(0.8, strokeW * 0.75);
      ctx.translate(0.45, 0.35);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
    return tip ?? (completeCount > 0 ? slot.tips[completeCount - 1] : null);
  }

  return completeCount > 0 ? slot.tips[completeCount - 1] : null;
}

function drawExactInkMaskCached(
  maskCtx: CanvasRenderingContext2D,
  slotId: string,
  width: number,
  height: number,
  strokes: InkStroke[],
  progressLen: number,
  cache: RenderFrameCache
): RenderTip | null {
  if (progressLen <= 0 || strokes.length === 0) return null;

  let slot = cache.inkSlots.get(slotId);
  const firstS = strokes[0];
  const lastS = strokes[strokes.length - 1];

  if (
    !slot ||
    slot.key !== 'exact-mask' ||
    slot.strokeCount !== strokes.length ||
    slot.firstStroke !== firstS ||
    slot.lastStroke !== lastS ||
    slot.canvas.width !== width ||
    slot.canvas.height !== height
  ) {
    const canvas = slot?.canvas ?? document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const sctx = canvas.getContext('2d')!;
    sctx.clearRect(0, 0, width, height);

    const cumEnds = new Array<number>(strokes.length);
    const tips = new Array<RenderTip | null>(strokes.length);
    let acc = 0;
    for (let i = 0; i < strokes.length; i++) {
      const st = strokes[i];
      acc += st.totalLength;
      cumEnds[i] = acc;
      const n = st.points.length;
      tips[i] =
        n >= 2
          ? {
              x: st.points[n - 1].x,
              y: st.points[n - 1].y,
              angle: Math.atan2(
                st.points[n - 1].y - st.points[n - 2].y,
                st.points[n - 1].x - st.points[n - 2].x
              ),
              inkColor: st.originalColor,
            }
          : null;
    }

    slot = {
      canvas,
      ctx: sctx,
      key: 'exact-mask',
      strokeCount: strokes.length,
      firstStroke: firstS,
      lastStroke: lastS,
      cachedCompleted: 0,
      cumEnds,
      tips,
    };
    cache.inkSlots.set(slotId, slot);
  }

  const completeCount = countCompletedFromCumEnds(slot.cumEnds, progressLen);
  if (completeCount < slot.cachedCompleted) {
    slot.ctx.clearRect(0, 0, width, height);
    slot.cachedCompleted = 0;
  }

  if (completeCount > slot.cachedCompleted) {
    const sctx = slot.ctx;
    sctx.save();
    sctx.lineCap = 'round';
    sctx.lineJoin = 'round';
    sctx.strokeStyle = '#000000';
    sctx.shadowColor = '#000000';
    sctx.shadowBlur = 1.4;
    for (let i = slot.cachedCompleted; i < completeCount; i++) {
      const s = strokes[i];
      sctx.lineWidth = Math.max(s.thickness * 2.8, 6);
      sctx.beginPath();
      sctx.moveTo(s.points[0].x, s.points[0].y);
      for (let j = 1; j < s.points.length; j++) {
        sctx.lineTo(s.points[j].x, s.points[j].y);
      }
      sctx.stroke();
    }
    sctx.restore();
    slot.cachedCompleted = completeCount;
  }

  if (slot.cachedCompleted > 0) {
    maskCtx.drawImage(slot.canvas, 0, 0);
  }

  const prevLen = completeCount > 0 ? slot.cumEnds[completeCount - 1] : 0;
  const rem = progressLen - prevLen;
  if (completeCount < strokes.length && rem > 0.0001) {
    const s = strokes[completeCount];
    maskCtx.save();
    maskCtx.lineCap = 'round';
    maskCtx.lineJoin = 'round';
    maskCtx.strokeStyle = '#000000';
    maskCtx.shadowColor = '#000000';
    maskCtx.shadowBlur = 1.4;
    maskCtx.lineWidth = Math.max(s.thickness * 2.8, 6);
    maskCtx.beginPath();
    maskCtx.moveTo(s.points[0].x, s.points[0].y);
    let tip: RenderTip | null = null;
    for (let j = 1; j < s.points.length; j++) {
      if (s.cumLengths[j] <= rem) {
        maskCtx.lineTo(s.points[j].x, s.points[j].y);
      } else {
        const interp = interpolatePointOnStroke(s.points, s.cumLengths, rem);
        maskCtx.lineTo(interp.x, interp.y);
        tip = { ...interp, inkColor: s.originalColor };
        break;
      }
    }
    maskCtx.stroke();
    maskCtx.restore();
    return tip ?? (completeCount > 0 ? slot.tips[completeCount - 1] : null);
  }

  return completeCount > 0 ? slot.tips[completeCount - 1] : null;
}

function drawColorMaskCached(
  maskCtx: CanvasRenderingContext2D,
  slotId: string,
  width: number,
  height: number,
  strokes: ColorStroke[],
  progressLen: number,
  cache: RenderFrameCache
): RenderTip | null {
  if (progressLen <= 0 || strokes.length === 0) return null;

  let slot = cache.colorSlots.get(slotId);
  const firstS = strokes[0];
  const lastS = strokes[strokes.length - 1];

  if (
    !slot ||
    slot.strokeCount !== strokes.length ||
    slot.firstStroke !== firstS ||
    slot.lastStroke !== lastS ||
    slot.canvas.width !== width ||
    slot.canvas.height !== height
  ) {
    const canvas = slot?.canvas ?? document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const sctx = canvas.getContext('2d')!;
    sctx.clearRect(0, 0, width, height);

    const cumEnds = new Array<number>(strokes.length);
    const tips = new Array<RenderTip | null>(strokes.length);
    let acc = 0;
    for (let i = 0; i < strokes.length; i++) {
      const st = strokes[i];
      acc += st.totalLength;
      cumEnds[i] = acc;
      const n = st.points.length;
      tips[i] =
        n >= 2
          ? {
              x: st.points[n - 1].x,
              y: st.points[n - 1].y,
              angle: Math.atan2(
                st.points[n - 1].y - st.points[n - 2].y,
                st.points[n - 1].x - st.points[n - 2].x
              ),
              inkColor: st.brushColor,
            }
          : null;
    }

    slot = {
      canvas,
      ctx: sctx,
      key: 'color-mask',
      strokeCount: strokes.length,
      firstStroke: firstS,
      lastStroke: lastS,
      cachedCompleted: 0,
      cumEnds,
      tips,
    };
    cache.colorSlots.set(slotId, slot);
  }

  const completeCount = countCompletedFromCumEnds(slot.cumEnds, progressLen);
  if (completeCount < slot.cachedCompleted) {
    slot.ctx.clearRect(0, 0, width, height);
    slot.cachedCompleted = 0;
  }

  if (completeCount > slot.cachedCompleted) {
    const sctx = slot.ctx;
    sctx.save();
    sctx.lineCap = 'round';
    sctx.lineJoin = 'round';
    sctx.strokeStyle = '#000000';
    sctx.shadowColor = '#000000';
    sctx.shadowBlur = 10;
    for (let i = slot.cachedCompleted; i < completeCount; i++) {
      const s = strokes[i];
      sctx.lineWidth = s.radius * 2;
      sctx.beginPath();
      sctx.moveTo(s.points[0].x, s.points[0].y);
      for (let j = 1; j < s.points.length; j++) {
        sctx.lineTo(s.points[j].x, s.points[j].y);
      }
      sctx.stroke();
    }
    sctx.restore();
    slot.cachedCompleted = completeCount;
  }

  if (slot.cachedCompleted > 0) {
    maskCtx.drawImage(slot.canvas, 0, 0);
  }

  const prevLen = completeCount > 0 ? slot.cumEnds[completeCount - 1] : 0;
  const rem = progressLen - prevLen;
  if (completeCount < strokes.length && rem > 0.0001) {
    const s = strokes[completeCount];
    maskCtx.save();
    maskCtx.lineCap = 'round';
    maskCtx.lineJoin = 'round';
    maskCtx.strokeStyle = '#000000';
    maskCtx.shadowColor = '#000000';
    maskCtx.shadowBlur = 10;
    maskCtx.lineWidth = s.radius * 2;
    maskCtx.beginPath();
    maskCtx.moveTo(s.points[0].x, s.points[0].y);
    let tip: RenderTip | null = null;
    for (let j = 1; j < s.points.length; j++) {
      if (s.cumLengths[j] <= rem) {
        maskCtx.lineTo(s.points[j].x, s.points[j].y);
      } else {
        const interp = interpolatePointOnStroke(s.points, s.cumLengths, rem);
        maskCtx.lineTo(interp.x, interp.y);
        tip = { ...interp, inkColor: s.brushColor };
        break;
      }
    }
    maskCtx.stroke();
    maskCtx.restore();
    return tip ?? (completeCount > 0 ? slot.tips[completeCount - 1] : null);
  }

  return completeCount > 0 ? slot.tips[completeCount - 1] : null;
}

export function createScratchBuffers(width: number, height: number): ScratchBuffers {
  const make = () => {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    return c;
  };
  return {
    fgMask: make(),
    bgMask: make(),
    fgMaskedColor: make(),
    bgMaskedColor: make(),
    inkBuffer: make(),
  };
}

export interface SurfaceAppearanceOptions {
  surfaceTexture?: SurfaceTexture;
  surfaceTextureIntensity?: number;
  templateLineColor?: string;
  templateLineOpacity?: number;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `rgba(59, 130, 246, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
  }
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

function resolveTemplateInk(
  defaultRgba: string,
  appearance?: SurfaceAppearanceOptions,
  baseAlpha = 0.34
): string {
  const opacityScale =
    typeof appearance?.templateLineOpacity === 'number'
      ? Math.max(0.15, Math.min(1.35, appearance.templateLineOpacity))
      : 0.75;
  const customHex = appearance?.templateLineColor;
  if (customHex && /^#[0-9a-fA-F]{6}$/.test(customHex)) {
    return hexToRgba(customHex, baseAlpha * (opacityScale / 0.75));
  }
  const match = /rgba\(([^)]+),\s*([0-9.]+)\s*\)$/.exec(defaultRgba);
  if (match) {
    const a = Math.max(0.03, Math.min(0.92, parseFloat(match[2]) * (opacityScale / 0.75)));
    return `rgba(${match[1]}, ${a.toFixed(3)})`;
  }
  return defaultRgba;
}

function paintLedgerBookOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  surface: SurfaceStyle,
  ledgerStyle: LedgerBookStyle,
  appearance?: SurfaceAppearanceOptions
) {
  if (!ledgerStyle || ledgerStyle === 'plain' || surface === 'transparent') return;

  const isDark = surface === 'chalkboard';
  const rowStep = Math.max(28, Math.round(height / 42));
  const ink = (fallback: string, alpha = 0.34) =>
    resolveTemplateInk(fallback, appearance, alpha);

  ctx.save();

  if (ledgerStyle === 'accounting') {
    if (!isDark && surface !== 'wood' && surface !== 'colour') {
      ctx.fillStyle = '#EDF3E4';
      ctx.fillRect(0, 0, width, height);
    }

    const headerY = Math.round(height * 0.055);
    const marginX = Math.round(width * 0.11);
    const col3X = Math.round(width * 0.87);
    const col2X = Math.round(width * 0.74);
    const col1X = Math.round(width * 0.61);

    ctx.strokeStyle = ink(isDark ? 'rgba(167, 243, 208, 0.14)' : 'rgba(63, 118, 72, 0.2)', 0.22);
    ctx.lineWidth = 1;
    for (let y = headerY + rowStep; y < height - 18; y += rowStep) {
      ctx.beginPath();
      ctx.moveTo(14, y + 0.5);
      ctx.lineTo(width - 14, y + 0.5);
      ctx.stroke();
    }

    ctx.strokeStyle = ink(isDark ? 'rgba(110, 231, 183, 0.36)' : 'rgba(34, 94, 52, 0.45)', 0.44);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(14, headerY);
    ctx.lineTo(width - 14, headerY);
    ctx.moveTo(14, headerY + 5);
    ctx.lineTo(width - 14, headerY + 5);
    ctx.stroke();

    ctx.strokeStyle = ink(isDark ? 'rgba(110, 231, 183, 0.25)' : 'rgba(42, 108, 62, 0.34)', 0.34);
    ctx.lineWidth = 1.2;
    for (const x of [col1X, col2X, col3X]) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 16);
      ctx.lineTo(x + 0.5, height - 16);
      ctx.stroke();
    }

    ctx.strokeStyle = ink(isDark ? 'rgba(252, 165, 165, 0.36)' : 'rgba(185, 56, 56, 0.42)', 0.42);
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(marginX, 16);
    ctx.lineTo(marginX, height - 16);
    ctx.moveTo(marginX + 4, 16);
    ctx.lineTo(marginX + 4, height - 16);
    ctx.stroke();
  } else if (ledgerStyle === 'columnar') {
    if (!isDark && surface !== 'wood' && surface !== 'colour') {
      ctx.fillStyle = '#FCF7EA';
      ctx.fillRect(0, 0, width, height);
    }

    const headerY = Math.round(height * 0.052);
    const leftMargin = Math.round(width * 0.095);
    const colXs = [0.56, 0.67, 0.78, 0.89].map((r) => Math.round(width * r));

    ctx.strokeStyle = ink(isDark ? 'rgba(191, 219, 254, 0.14)' : 'rgba(59, 130, 176, 0.2)', 0.2);
    ctx.lineWidth = 1;
    for (let y = headerY + rowStep; y < height - 18; y += rowStep) {
      ctx.beginPath();
      ctx.moveTo(16, y + 0.5);
      ctx.lineTo(width - 16, y + 0.5);
      ctx.stroke();
    }

    ctx.strokeStyle = ink(isDark ? 'rgba(94, 234, 212, 0.32)' : 'rgba(15, 118, 110, 0.42)', 0.42);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(16, headerY);
    ctx.lineTo(width - 16, headerY);
    ctx.moveTo(16, headerY + 5);
    ctx.lineTo(width - 16, headerY + 5);
    ctx.stroke();

    colXs.forEach((x, idx) => {
      ctx.strokeStyle = ink(
        idx % 2 === 0
          ? isDark
            ? 'rgba(94, 234, 212, 0.28)'
            : 'rgba(15, 118, 110, 0.36)'
          : isDark
          ? 'rgba(252, 165, 165, 0.28)'
          : 'rgba(185, 56, 56, 0.36)',
        0.34
      );
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 16);
      ctx.lineTo(x + 0.5, height - 16);
      ctx.stroke();
    });

    ctx.strokeStyle = ink(isDark ? 'rgba(252, 165, 165, 0.36)' : 'rgba(185, 56, 56, 0.48)', 0.46);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(leftMargin, 16);
    ctx.lineTo(leftMargin, height - 16);
    ctx.moveTo(leftMargin + 4, 16);
    ctx.lineTo(leftMargin + 4, height - 16);
    ctx.stroke();
  } else if (ledgerStyle === 'dot-grid') {
    const spacing = Math.max(22, Math.round(width / 24));
    ctx.fillStyle = ink(isDark ? 'rgba(226, 232, 240, 0.25)' : 'rgba(100, 116, 139, 0.36)', 0.36);
    for (let y = spacing; y < height - 12; y += spacing) {
      for (let x = spacing; x < width - 12; x += spacing) {
        ctx.beginPath();
        ctx.arc(x, y, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (ledgerStyle === 'square-grid') {
    const minor = Math.max(20, Math.round(width / 26));
    const major = minor * 4;
    ctx.strokeStyle = ink(isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(56, 148, 196, 0.18)', 0.18);
    ctx.lineWidth = 1;
    for (let x = minor; x < width; x += minor) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, height);
      ctx.stroke();
    }
    for (let y = minor; y < height; y += minor) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(width, y + 0.5);
      ctx.stroke();
    }
    ctx.strokeStyle = ink(isDark ? 'rgba(148, 163, 184, 0.28)' : 'rgba(37, 118, 168, 0.3)', 0.32);
    ctx.lineWidth = 1.3;
    for (let x = major; x < width; x += major) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, height);
      ctx.stroke();
    }
    for (let y = major; y < height; y += major) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(width, y + 0.5);
      ctx.stroke();
    }
  } else if (ledgerStyle === 'lined-margin') {
    const topMargin = Math.round(height * 0.058);
    const marginX = Math.round(width * 0.115);

    ctx.strokeStyle = ink(isDark ? 'rgba(147, 197, 253, 0.18)' : 'rgba(59, 130, 246, 0.24)', 0.24);
    ctx.lineWidth = 1.1;
    for (let y = topMargin; y < height - 18; y += rowStep) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(width, y + 0.5);
      ctx.stroke();
    }

    ctx.strokeStyle = ink(isDark ? 'rgba(252, 165, 165, 0.36)' : 'rgba(220, 38, 38, 0.42)', 0.42);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(marginX, 0);
    ctx.lineTo(marginX, height);
    ctx.moveTo(marginX + 4, 0);
    ctx.lineTo(marginX + 4, height);
    ctx.stroke();
  } else if (ledgerStyle === 'spiral-journal') {
    if (!isDark && surface !== 'wood' && surface !== 'colour') {
      ctx.fillStyle = '#FAF5E8';
      ctx.fillRect(0, 0, width, height);
    }

    const spineW = Math.round(width * 0.068);
    const spineGrad = ctx.createLinearGradient(0, 0, spineW, 0);
    spineGrad.addColorStop(0, isDark ? 'rgba(0,0,0,0.34)' : 'rgba(120, 92, 56, 0.15)');
    spineGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = spineGrad;
    ctx.fillRect(0, 0, spineW, height);

    ctx.strokeStyle = ink(isDark ? 'rgba(226, 232, 240, 0.2)' : 'rgba(140, 118, 86, 0.3)', 0.3);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(spineW + 8, 22, width - spineW - 26, height - 44, 6);
    ctx.stroke();

    ctx.strokeStyle = ink(isDark ? 'rgba(226, 232, 240, 0.09)' : 'rgba(140, 118, 86, 0.13)', 0.14);
    ctx.lineWidth = 1;
    for (let y = 76; y < height - 38; y += rowStep) {
      ctx.beginPath();
      ctx.moveTo(spineW + 18, y + 0.5);
      ctx.lineTo(width - 28, y + 0.5);
      ctx.stroke();
    }

    const ringStep = Math.max(48, Math.round(height / 32));
    for (let y = 44; y < height - 30; y += ringStep) {
      ctx.fillStyle = isDark ? '#0B0E0D' : '#64594B';
      ctx.beginPath();
      ctx.arc(spineW * 0.68, y, 5.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isDark ? '#CBD5E1' : '#94A3B8';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(4, y - 2.5);
      ctx.quadraticCurveTo(spineW * 0.36, y - 6.5, spineW * 0.68, y - 1);
      ctx.stroke();

      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(5, y - 3.2);
      ctx.quadraticCurveTo(spineW * 0.36, y - 7.2, spineW * 0.65, y - 2);
      ctx.stroke();
    }
  } else if (ledgerStyle === 'lesson-board') {
    // Clean classroom dry-erase whiteboard frame with metallic bezel & header rail
    const inset = Math.round(width * 0.022);
    const headerH = Math.round(height * 0.068);
    ctx.strokeStyle = ink(isDark ? 'rgba(148, 163, 184, 0.34)' : 'rgba(71, 85, 105, 0.32)', 0.34);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(inset, inset, width - inset * 2, height - inset * 2, 16);
    ctx.stroke();

    // Inner dry-erase header rule
    ctx.strokeStyle = ink(isDark ? 'rgba(96, 165, 250, 0.32)' : 'rgba(37, 99, 235, 0.28)', 0.28);
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(inset + 14, inset + headerH);
    ctx.lineTo(width - inset - 14, inset + headerH);
    ctx.stroke();

    // Faint vertical dot alignment guide on left side for steps
    const railX = Math.round(width * 0.09);
    ctx.strokeStyle = ink(isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(148, 163, 184, 0.24)', 0.22);
    ctx.setLineDash([6, 8]);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(railX, inset + headerH + 14);
    ctx.lineTo(railX, height - inset - 28);
    ctx.stroke();
    ctx.setLineDash([]);

    // Bottom dry-erase tray accent bar
    const trayW = Math.round(width * 0.28);
    ctx.fillStyle = ink(isDark ? 'rgba(148, 163, 184, 0.26)' : 'rgba(100, 116, 139, 0.22)', 0.24);
    ctx.beginPath();
    ctx.roundRect((width - trayW) / 2, height - inset - 7, trayW, 5, 3);
    ctx.fill();
  } else if (ledgerStyle === 'storyboard-split') {
    // Multi-panel vertical tutorial storyboard zones
    const padX = Math.round(width * 0.045);
    const padY = Math.round(height * 0.045);
    const gapY = Math.round(height * 0.022);
    const panelW = width - padX * 2;
    const panelH = Math.round((height - padY * 2 - gapY * 2) / 3);

    ctx.strokeStyle = ink(isDark ? 'rgba(148, 163, 184, 0.26)' : 'rgba(71, 85, 105, 0.24)', 0.26);
    ctx.fillStyle = ink(isDark ? 'rgba(148, 163, 184, 0.35)' : 'rgba(71, 85, 105, 0.32)', 0.32);
    ctx.lineWidth = 1.6;
    ctx.font = `700 ${Math.max(12, Math.round(width * 0.015))}px ui-monospace, monospace`;

    for (let i = 0; i < 3; i++) {
      const py = padY + i * (panelH + gapY);
      ctx.beginPath();
      ctx.roundRect(padX, py, panelW, panelH, 12);
      ctx.stroke();
      ctx.fillText(`0${i + 1}`, padX + 14, py + 24);
    }
  } else if (ledgerStyle === 'cornell-notes') {
    const headerY = Math.round(height * 0.085);
    const cueX = Math.round(width * 0.24);
    const summaryY = Math.round(height * 0.87);

    // Light note horizontal lines inside right note zone
    ctx.strokeStyle = ink(isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(100, 116, 139, 0.16)', 0.16);
    ctx.lineWidth = 1;
    for (let y = headerY + rowStep; y < summaryY - 12; y += rowStep) {
      ctx.beginPath();
      ctx.moveTo(cueX + 10, y + 0.5);
      ctx.lineTo(width - 24, y + 0.5);
      ctx.stroke();
    }

    // Header, cue column, and summary structural lines
    ctx.strokeStyle = ink(isDark ? 'rgba(96, 165, 250, 0.36)' : 'rgba(37, 99, 235, 0.34)', 0.34);
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(22, headerY);
    ctx.lineTo(width - 22, headerY);
    ctx.moveTo(22, summaryY);
    ctx.lineTo(width - 22, summaryY);
    ctx.moveTo(cueX, headerY);
    ctx.lineTo(cueX, summaryY);
    ctx.stroke();
  } else if (ledgerStyle === 'isometric-grid') {
    const step = Math.max(36, Math.round(width / 16));
    const dy = step * Math.tan(Math.PI / 6); // 30 deg isometric slope
    ctx.strokeStyle = ink(isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(56, 132, 184, 0.17)', 0.17);
    ctx.lineWidth = 1;

    // Vertical isometric axes
    for (let x = step; x < width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, height);
      ctx.stroke();
    }

    // +30 deg & -30 deg diagonals
    const diagSpan = Math.ceil(height / dy) + 6;
    for (let row = -diagSpan; row <= diagSpan * 2; row++) {
      const yStart = row * dy;
      ctx.beginPath();
      ctx.moveTo(0, yStart);
      ctx.lineTo(width, yStart + width * Math.tan(Math.PI / 6));
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, yStart);
      ctx.lineTo(width, yStart - width * Math.tan(Math.PI / 6));
      ctx.stroke();
    }
  } else if (ledgerStyle === 'portrait-frame') {
    const outerPadX = Math.round(width * 0.048);
    const outerPadY = Math.round(height * 0.042);
    const innerPadX = outerPadX + Math.round(width * 0.018);
    const innerPadY = outerPadY + Math.round(height * 0.014);

    ctx.strokeStyle = ink(isDark ? 'rgba(226, 232, 240, 0.34)' : 'rgba(100, 92, 78, 0.34)', 0.34);
    ctx.lineWidth = 2;
    ctx.strokeRect(outerPadX, outerPadY, width - outerPadX * 2, height - outerPadY * 2);

    ctx.strokeStyle = ink(isDark ? 'rgba(226, 232, 240, 0.20)' : 'rgba(100, 92, 78, 0.22)', 0.22);
    ctx.lineWidth = 1.1;
    ctx.strokeRect(innerPadX, innerPadY, width - innerPadX * 2, height - innerPadY * 2);

    // Center symmetry hairline ticks for character/portrait balancing
    const tick = 16;
    ctx.strokeStyle = ink(isDark ? 'rgba(96, 165, 250, 0.42)' : 'rgba(37, 99, 235, 0.32)', 0.32);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(width / 2, outerPadY - tick * 0.5);
    ctx.lineTo(width / 2, innerPadY + tick * 0.5);
    ctx.moveTo(width / 2, height - innerPadY - tick * 0.5);
    ctx.lineTo(width / 2, height - outerPadY + tick * 0.5);
    ctx.moveTo(outerPadX - tick * 0.5, height / 2);
    ctx.lineTo(innerPadX + tick * 0.5, height / 2);
    ctx.moveTo(width - innerPadX - tick * 0.5, height / 2);
    ctx.lineTo(width - outerPadX + tick * 0.5, height / 2);
    ctx.stroke();
  } else if (ledgerStyle === 'drafting-titleblock') {
    const pad = Math.round(width * 0.032);
    const blockW = Math.round(width * 0.44);
    const blockH = Math.round(height * 0.068);
    const bx = width - pad - blockW;
    const by = height - pad - blockH;

    ctx.strokeStyle = ink(isDark ? 'rgba(147, 197, 253, 0.38)' : 'rgba(30, 64, 175, 0.36)', 0.36);
    ctx.lineWidth = 2;
    ctx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);

    // Inner fine crop border
    ctx.lineWidth = 1;
    ctx.strokeRect(pad + 6, pad + 6, width - (pad + 6) * 2, height - (pad + 6) * 2);

    // Titleblock cells at bottom-right
    ctx.lineWidth = 1.4;
    ctx.strokeRect(bx, by, blockW, blockH);
    ctx.beginPath();
    ctx.moveTo(bx, by + blockH * 0.48);
    ctx.lineTo(bx + blockW, by + blockH * 0.48);
    ctx.moveTo(bx + blockW * 0.58, by + blockH * 0.48);
    ctx.lineTo(bx + blockW * 0.58, by + blockH);
    ctx.stroke();

    ctx.fillStyle = ink(isDark ? 'rgba(147, 197, 253, 0.44)' : 'rgba(30, 64, 175, 0.42)', 0.42);
    ctx.font = `700 ${Math.max(10, Math.round(width * 0.012))}px ui-monospace, monospace`;
    ctx.fillText('DRAWING SHEET · 9:16', bx + 12, by + blockH * 0.31);
    ctx.fillText('SCALE 1:1', bx + 12, by + blockH * 0.8);
    ctx.fillText('REV A', bx + blockW * 0.63, by + blockH * 0.8);
  }

  ctx.restore();
}

function paintSurfaceTextureOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  surface: SurfaceStyle,
  appearance?: SurfaceAppearanceOptions
) {
  const texture = appearance?.surfaceTexture || 'smooth';
  if (texture === 'smooth' || surface === 'transparent') return;

  const intensity =
    typeof appearance?.surfaceTextureIntensity === 'number'
      ? Math.max(0.1, Math.min(1, appearance.surfaceTextureIntensity))
      : 0.55;
  const isDark = surface === 'chalkboard';
  const rand = seededRandom(Math.round(width * 13 + height * 7));

  ctx.save();

  if (texture === 'linen-weave') {
    const step = Math.max(8, Math.round(width / 110));
    const darkAlpha = (isDark ? 0.08 : 0.045) * intensity;
    const lightAlpha = (isDark ? 0.045 : 0.06) * intensity;

    ctx.lineWidth = 1;
    for (let x = 0; x < width; x += step) {
      ctx.strokeStyle = x % (step * 2) === 0 ? `rgba(255,255,255,${lightAlpha})` : `rgba(15,23,42,${darkAlpha})`;
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, height);
      ctx.stroke();
    }
    for (let y = 0; y < height; y += step) {
      ctx.strokeStyle = y % (step * 2) === 0 ? `rgba(255,255,255,${lightAlpha})` : `rgba(15,23,42,${darkAlpha})`;
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(width, y + 0.5);
      ctx.stroke();
    }
  } else if (texture === 'cold-press') {
    // Watercolor cold-press tooth stipple across cached surface
    const count = Math.round(1400 * intensity + 400);
    for (let i = 0; i < count; i++) {
      const x = rand() * width;
      const y = rand() * height;
      const r = 0.7 + rand() * 2.1;
      const bright = rand() > 0.45;
      ctx.fillStyle = bright
        ? `rgba(255, 255, 255, ${(isDark ? 0.04 : 0.09) * intensity})`
        : `rgba(80, 68, 52, ${(isDark ? 0.07 : 0.045) * intensity})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (texture === 'recycled-speckle') {
    const fleckCount = Math.round(620 * intensity + 220);
    for (let i = 0; i < fleckCount; i++) {
      const x = rand() * width;
      const y = rand() * height;
      const len = 1.5 + rand() * 5.2;
      const angle = rand() * Math.PI;
      ctx.strokeStyle =
        rand() > 0.35
          ? `rgba(110, 96, 78, ${(isDark ? 0.11 : 0.14) * intensity})`
          : `rgba(74, 85, 104, ${(isDark ? 0.09 : 0.11) * intensity})`;
      ctx.lineWidth = 0.8 + rand() * 0.9;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
      ctx.stroke();
    }
  } else if (texture === 'brushed-slate') {
    const streakCount = Math.round(320 * intensity + 120);
    for (let i = 0; i < streakCount; i++) {
      const x = rand() * width;
      const y = rand() * height;
      const w = 24 + rand() * (width * 0.2);
      ctx.strokeStyle =
        rand() > 0.5
          ? `rgba(255, 255, 255, ${(isDark ? 0.065 : 0.045) * intensity})`
          : `rgba(15, 23, 42, ${(isDark ? 0.1 : 0.04) * intensity})`;
      ctx.lineWidth = 0.9 + rand() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w, y + (rand() - 0.5) * 4);
      ctx.stroke();
    }
  } else if (texture === 'parchment') {
    // Warm aged perimeter vignette + mottled cloud washes
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.48,
      Math.min(width, height) * 0.2,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(
      1,
      isDark
        ? `rgba(0, 0, 0, ${0.26 * intensity})`
        : `rgba(146, 108, 62, ${0.18 * intensity})`
    );
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);

    const cloudCount = Math.round(18 * intensity + 8);
    for (let i = 0; i < cloudCount; i++) {
      const cx = rand() * width;
      const cy = rand() * height;
      const rad = (0.08 + rand() * 0.16) * Math.max(width, height);
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      g.addColorStop(
        0,
        isDark
          ? `rgba(255,255,255,${0.03 * intensity})`
          : `rgba(166, 124, 72, ${0.06 * intensity})`
      );
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    }
  }

  ctx.restore();
}

export function paintSurfaceBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  surface: SurfaceStyle,
  style: DrawingSettings['style'],
  customBgHex?: string,
  ledgerStyle: LedgerBookStyle = 'plain',
  appearance?: SurfaceAppearanceOptions
) {
  if (style === 'blueprint') {
    ctx.fillStyle = '#0F2744';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(147, 197, 253, 0.08)';
    ctx.lineWidth = 1;
    const step = Math.round(width / 28);
    for (let x = 0; x < width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y < height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    paintSurfaceTextureOverlay(ctx, width, height, 'chalkboard', appearance);
    return;
  }

  if (surface === 'transparent') {
    ctx.clearRect(0, 0, width, height);
    return;
  }

  if (surface === 'colour') {
    ctx.fillStyle = /^#[0-9a-fA-F]{6}$/.test(customBgHex || '') ? customBgHex! : '#F3F1EC';
    ctx.fillRect(0, 0, width, height);
    paintSurfaceTextureOverlay(ctx, width, height, surface, appearance);
    paintLedgerBookOverlay(ctx, width, height, surface, ledgerStyle, appearance);
    return;
  }

  if (surface === 'chalkboard') {
    ctx.fillStyle = '#1B221F';
    ctx.fillRect(0, 0, width, height);
    paintSurfaceTextureOverlay(ctx, width, height, surface, appearance);
    paintLedgerBookOverlay(ctx, width, height, surface, ledgerStyle, appearance);
    return;
  }

  if (surface === 'wood') {
    const baseGrad = ctx.createLinearGradient(0, 0, width * 0.85, height);
    baseGrad.addColorStop(0, '#D7A56E');
    baseGrad.addColorStop(0.5, '#C28950');
    baseGrad.addColorStop(1, '#A9703C');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    const plankCount = 3;
    const plankH = height / plankCount;
    const plankTints = [
      'rgba(255, 232, 200, 0.06)',
      'rgba(92, 48, 16, 0.045)',
      'rgba(255, 224, 185, 0.035)',
    ];
    for (let p = 0; p < plankCount; p++) {
      ctx.fillStyle = plankTints[p % plankTints.length];
      ctx.fillRect(0, p * plankH, width, plankH);
      if (p > 0) {
        const seamY = p * plankH;
        ctx.strokeStyle = 'rgba(72, 36, 10, 0.24)';
        ctx.lineWidth = Math.max(1, height * 0.0022);
        ctx.beginPath();
        ctx.moveTo(0, seamY);
        ctx.lineTo(width, seamY);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 232, 198, 0.16)';
        ctx.lineWidth = Math.max(0.8, height * 0.0014);
        ctx.beginPath();
        ctx.moveTo(0, seamY + Math.max(1.2, height * 0.0024));
        ctx.lineTo(width, seamY + Math.max(1.2, height * 0.0024));
        ctx.stroke();
      }
    }

    const grainStep = Math.max(6, Math.round(height / 64));
    for (let i = 0; i * grainStep < height + 16; i++) {
      const baseY = i * grainStep;
      const isHighlight = i % 4 === 0;
      ctx.strokeStyle = isHighlight
        ? 'rgba(255, 234, 206, 0.085)'
        : `rgba(88, 46, 14, ${0.045 + (i % 5) * 0.012})`;
      ctx.lineWidth = isHighlight ? 1.1 : 1.3 + (i % 3) * 0.45;
      ctx.beginPath();
      const freq = 0.006 + (i % 4) * 0.0022;
      const amp = 2.5 + (i % 5) * 1.4;
      const phase = i * 0.7;
      for (let x = 0; x <= width; x += Math.max(20, Math.round(width / 28))) {
        const y = baseY + Math.sin(x * freq + phase) * amp;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    const knots = [
      { x: width * 0.18, y: height * 0.21, rx: width * 0.032, ry: height * 0.022 },
      { x: width * 0.79, y: height * 0.64, rx: width * 0.038, ry: height * 0.024 },
      { x: width * 0.34, y: height * 0.84, rx: width * 0.026, ry: height * 0.018 },
    ];
    for (const knot of knots) {
      for (let ring = 1; ring <= 3; ring++) {
        ctx.strokeStyle = `rgba(74, 38, 12, ${0.1 - ring * 0.022})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.ellipse(knot.x, knot.y, knot.rx * ring * 0.52, knot.ry * ring * 0.48, 0.08, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    const glow = ctx.createRadialGradient(
      width * 0.28,
      height * 0.22,
      0,
      width * 0.35,
      height * 0.3,
      Math.max(width, height) * 0.85
    );
    glow.addColorStop(0, 'rgba(255, 244, 224, 0.16)');
    glow.addColorStop(0.55, 'rgba(255, 244, 224, 0)');
    glow.addColorStop(1, 'rgba(54, 26, 8, 0.14)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
    paintSurfaceTextureOverlay(ctx, width, height, surface, appearance);
    paintLedgerBookOverlay(ctx, width, height, surface, ledgerStyle, appearance);
    return;
  }

  if (surface === 'whiteboard') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    paintSurfaceTextureOverlay(ctx, width, height, surface, appearance);
    paintLedgerBookOverlay(ctx, width, height, surface, ledgerStyle, appearance);
    return;
  }

  ctx.fillStyle = '#FAF8F3';
  ctx.fillRect(0, 0, width, height);
  paintSurfaceTextureOverlay(ctx, width, height, surface, appearance);
  paintLedgerBookOverlay(ctx, width, height, surface, ledgerStyle, appearance);
}

const DEFAULT_VIS: LayerVisibility = {
  showFg: true,
  showBg: true,
  showLines: true,
  showColor: true,
};

export interface FrameRenderExtras {
  customBgHex?: string;
  watermark?: boolean;
  ledgerStyle?: LedgerBookStyle;
  surfaceTexture?: SurfaceTexture;
  surfaceTextureIntensity?: number;
  templateLineColor?: string;
  templateLineOpacity?: number;
  videoTheme?: VideoTheme;
  videoEffect?: VideoEffect;
  videoEffectIntensity?: number;
  engagement?: EngagementSettings;
}

function wrapCanvasTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length >= maxLines - 1) {
        // Append remaining words cleanly on last line with ellipsis if needed
        const rest = words.slice(i + 1);
        const fullLast = rest.length > 0 ? `${current} ${rest.join(' ')}` : current;
        let trimmed = fullLast;
        while (trimmed.length > 4 && ctx.measureText(trimmed).width > maxWidth) {
          trimmed = `${trimmed.slice(0, -4).trimEnd()}...`;
        }
        lines.push(trimmed);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines;
}

function drawPatternUnderlay(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  pattern: DrawingPattern;
  plan: DrawingPlan;
  surface: SurfaceStyle;
  settings: DrawingSettings;
  activeSeg: TimelineClipSegment | null;
}) {
  const { ctx, width, height, pattern, plan, surface, settings, activeSeg } = params;
  if (!pattern || pattern === 'clean-stroke') return;

  const isDark = surface === 'chalkboard' || settings.style === 'blueprint';
  const guideStroke = isDark ? 'rgba(148, 210, 255, 0.24)' : 'rgba(37, 99, 235, 0.18)';
  const subtleStroke = isDark ? 'rgba(255, 255, 255, 0.13)' : 'rgba(30, 41, 59, 0.12)';
  const fontColor = isDark ? 'rgba(226, 232, 240, 0.65)' : 'rgba(30, 58, 138, 0.52)';

  if (pattern === 'proportion-grid') {
    ctx.save();
    ctx.strokeStyle = guideStroke;
    ctx.lineWidth = Math.max(1.2, width * 0.0014);
    ctx.setLineDash([Math.round(width * 0.012), Math.round(width * 0.009)]);

    const col1 = Math.round(width / 3);
    const col2 = Math.round((width * 2) / 3);
    const row1 = Math.round(height / 3);
    const row2 = Math.round((height * 2) / 3);
    const midX = Math.round(width / 2);
    const midY = Math.round(height / 2);

    ctx.beginPath();
    ctx.moveTo(col1, 0);
    ctx.lineTo(col1, height);
    ctx.moveTo(col2, 0);
    ctx.lineTo(col2, height);
    ctx.moveTo(0, row1);
    ctx.lineTo(width, row1);
    ctx.moveTo(0, row2);
    ctx.lineTo(width, row2);
    ctx.stroke();

    ctx.strokeStyle = subtleStroke;
    ctx.setLineDash([Math.round(width * 0.006), Math.round(width * 0.01)]);
    ctx.beginPath();
    ctx.moveTo(midX, 0);
    ctx.lineTo(midX, height);
    ctx.moveTo(0, midY);
    ctx.lineTo(width, midY);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.fillStyle = fontColor;
    ctx.font = `600 ${Math.max(14, Math.round(width * 0.014))}px ui-monospace, monospace`;
    ctx.fillText('1/3', col1 + 8, 22);
    ctx.fillText('2/3', col2 + 8, 22);
    ctx.fillText('1/3', 12, row1 - 8);
    ctx.fillText('2/3', 12, row2 - 8);
    ctx.restore();
    return;
  }

  if (pattern === 'trace-ghost') {
    ctx.save();
    const isTracingSheet = settings.beginnerOutput === 'tracing-sheet';
    const traceColor = isTracingSheet
      ? isDark
        ? 'rgba(226, 232, 240, 0.26)'
        : 'rgba(37, 99, 235, 0.22)'
      : isDark
      ? 'rgba(203, 213, 225, 0.16)'
      : 'rgba(59, 130, 246, 0.13)';
    ctx.strokeStyle = traceColor;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (isTracingSheet) {
      ctx.setLineDash([Math.max(6, width * 0.008), Math.max(5, width * 0.006)]);
    }
    const allStrokes = [...plan.bgSketchStrokes, ...plan.fgSketchStrokes];
    const maxTrace = Math.min(allStrokes.length, 320);
    for (let i = 0; i < maxTrace; i++) {
      const s = allStrokes[i];
      if (s.points.length < 2) continue;
      ctx.lineWidth = Math.max(1.2, s.thickness * (isTracingSheet ? 1.05 : 0.9));
      ctx.beginPath();
      ctx.moveTo(s.points[0].x, s.points[0].y);
      for (let j = 1; j < s.points.length; j++) {
        ctx.lineTo(s.points[j].x, s.points[j].y);
      }
      ctx.stroke();
    }
    if (isTracingSheet) {
      ctx.setLineDash([]);
      ctx.fillStyle = isDark ? 'rgba(96, 165, 250, 0.65)' : 'rgba(37, 99, 235, 0.55)';
      const startDots = Math.min(plan.fgSketchStrokes.length, 16);
      const r = Math.max(4, width * 0.0045);
      for (let i = 0; i < startDots; i++) {
        const pt = plan.fgSketchStrokes[i].points[0];
        if (!pt) continue;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  if (pattern === 'construction-shapes') {
    const subjects = plan.subjects;
    if (subjects.length === 0) return;
    ctx.save();
    const dash = Math.round(width * 0.01);
    const gap = Math.round(width * 0.008);
    for (let i = 0; i < subjects.length; i++) {
      const s = subjects[i];
      const isActiveSubj = activeSeg?.subjectId === s.id;
      const bw = Math.max(24, s.bbox.maxX - s.bbox.minX);
      const bh = Math.max(24, s.bbox.maxY - s.bbox.minY);
      const cx = (s.bbox.minX + s.bbox.maxX) / 2;
      const cy = (s.bbox.minY + s.bbox.maxY) / 2;

      ctx.strokeStyle = isActiveSubj
        ? isDark
          ? 'rgba(96, 165, 250, 0.55)'
          : 'rgba(37, 99, 235, 0.42)'
        : isDark
        ? 'rgba(148, 163, 184, 0.22)'
        : 'rgba(37, 99, 235, 0.16)';
      ctx.lineWidth = isActiveSubj ? Math.max(2, width * 0.0022) : Math.max(1.2, width * 0.0014);
      ctx.setLineDash([dash, gap]);

      // Basic oval / bounding construction shape
      ctx.beginPath();
      ctx.ellipse(cx, cy, bw * 0.52, bh * 0.52, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Axis crosshairs through center of basic shape
      ctx.setLineDash([Math.round(dash * 0.6), Math.round(gap * 0.9)]);
      ctx.beginPath();
      ctx.moveTo(cx - bw * 0.55, cy);
      ctx.lineTo(cx + bw * 0.55, cy);
      ctx.moveTo(cx, cy - bh * 0.55);
      ctx.lineTo(cx, cy + bh * 0.55);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (pattern === 'anchor-dots') {
    const targetStrokes =
      activeSeg && activeSeg.phase === 'sketch'
        ? (activeSeg.layerId === 'bg-0' ? plan.bgSketchStrokes : plan.fgSketchStrokes).filter(
            (st) =>
              (activeSeg.subjectId === undefined || st.subjectId === activeSeg.subjectId) &&
              (activeSeg.stepStage === undefined || (st.stepStage ?? 1) === activeSeg.stepStage)
          )
        : plan.fgSketchStrokes;
    const isConnectDots = settings.beginnerOutput === 'connect-the-dots';
    const dotRadius = isConnectDots
      ? Math.max(8, width * 0.01)
      : Math.max(3, width * 0.0036);
    ctx.save();
    ctx.fillStyle = isDark ? 'rgba(96, 165, 250, 0.78)' : 'rgba(37, 99, 235, 0.72)';
    ctx.strokeStyle = isDark ? 'rgba(15, 23, 42, 0.8)' : 'rgba(255, 255, 255, 0.95)';
    ctx.lineWidth = Math.max(1.5, width * 0.0016);
    const maxDots = Math.min(targetStrokes.length, isConnectDots ? 24 : 45);
    for (let i = 0; i < maxDots; i++) {
      const pts = targetStrokes[i].points;
      if (pts.length === 0) continue;
      const startPt = pts[0];
      const endPt = pts[pts.length - 1];
      ctx.beginPath();
      ctx.arc(startPt.x, startPt.y, dotRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (isConnectDots) {
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 ${Math.max(9, Math.round(dotRadius * 1.15))}px ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(i + 1), startPt.x, startPt.y + 0.5);
        ctx.fillStyle = isDark ? 'rgba(96, 165, 250, 0.78)' : 'rgba(37, 99, 235, 0.72)';
      } else if (pts.length >= 3) {
        ctx.beginPath();
        ctx.arc(endPt.x, endPt.y, dotRadius * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

function drawPatternOverlay(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  pattern: DrawingPattern;
  plan: DrawingPlan;
  surface: SurfaceStyle;
  settings: DrawingSettings;
  activeSeg: TimelineClipSegment | null;
}) {
  const { ctx, width, pattern, plan, surface, settings, activeSeg } = params;
  if (pattern !== 'step-numbers') return;
  if (!activeSeg || (activeSeg.phase !== 'sketch' && activeSeg.phase !== 'color' && activeSeg.phase !== 'hold')) {
    return;
  }

  const isDark = surface === 'chalkboard' || settings.style === 'blueprint';
  const stepText =
    activeSeg.phase === 'color'
      ? `Colour · ${activeSeg.brushName || activeSeg.label}`
      : activeSeg.stepStage === 1
      ? 'Step 1 · Main Outline'
      : activeSeg.stepStage === 2
      ? 'Step 2 · Inner Shapes'
      : activeSeg.stepStage === 3
      ? 'Step 3 · Fine Details'
      : activeSeg.label;

  const subjIndex =
    activeSeg.subjectId !== undefined
      ? plan.subjects.findIndex((s) => s.id === activeSeg.subjectId)
      : -1;
  const badgeNum =
    activeSeg.stepStage ?? (subjIndex >= 0 ? subjIndex + 1 : activeSeg.phase === 'color' ? 4 : 1);

  ctx.save();
  // Clean floating tutorial corner step card
  const padX = Math.round(width * 0.028);
  const padY = Math.round(width * 0.028);
  const badgeR = Math.max(14, Math.round(width * 0.017));
  const fontSize = Math.max(16, Math.round(width * 0.019));
  ctx.font = `700 ${fontSize}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  const textW = ctx.measureText(stepText).width;
  const cardW = Math.min(width - padX * 2, badgeR * 2 + textW + Math.round(width * 0.04));
  const cardH = Math.max(38, badgeR * 2 + 14);

  ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.84)' : 'rgba(255, 255, 255, 0.90)';
  ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.35)' : 'rgba(209, 201, 184, 0.95)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(padX, padY, cardW, cardH, 10);
  ctx.fill();
  ctx.stroke();

  const circleCx = padX + 12 + badgeR;
  const circleCy = padY + cardH / 2;
  ctx.fillStyle = activeSeg.phase === 'color' ? activeSeg.brushColor || '#2563EB' : '#2563EB';
  ctx.beginPath();
  ctx.arc(circleCx, circleCy, badgeR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${Math.max(13, Math.round(fontSize * 0.85))}px ui-monospace, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(badgeNum), circleCx, circleCy + 0.5);

  ctx.fillStyle = isDark ? '#F8FAFC' : '#1A1916';
  ctx.font = `700 ${fontSize}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(stepText, circleCx + badgeR + 12, circleCy + 1, cardW - badgeR * 2 - 28);

  // Also anchor a small step badge near the active subject bounding box so learners follow where on paper
  if (subjIndex >= 0 && plan.subjects[subjIndex]) {
    const subj = plan.subjects[subjIndex];
    const ax = Math.max(badgeR + 10, Math.min(width - badgeR - 10, subj.bbox.minX + badgeR));
    const ay = Math.max(padY + cardH + badgeR + 8, Math.min(width * 1.6, subj.bbox.minY + badgeR));
    ctx.fillStyle = 'rgba(37, 99, 235, 0.88)';
    ctx.beginPath();
    ctx.arc(ax, ay, Math.max(11, badgeR * 0.8), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.max(11, Math.round(fontSize * 0.72))}px ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(subjIndex + 1), ax, ay + 0.5);
  }
  ctx.restore();
}

function renderIntroQuestionOverlay(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  surface: SurfaceStyle;
  settings: DrawingSettings;
  questionText: string;
  progress: number;
}) {
  const { ctx, width, height, surface, settings, questionText, progress } = params;
  const cleanQ = questionText.trim() || 'Can you guess what I am drawing today?';
  const isDark = surface === 'chalkboard' || settings.style === 'blueprint';

  // Smooth fade in (0..0.18) and smooth fade out (0.85..1.0)
  const fadeIn = Math.min(1, progress / 0.18);
  const fadeOut = progress > 0.85 ? Math.max(0, (1 - progress) / 0.15) : 1;
  const alpha = Math.max(0, Math.min(1, fadeIn * fadeOut));
  const slideY = (1 - fadeIn) * 26;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(0, slideY);

  const cardW = Math.round(width * 0.84);
  const cardX = Math.round((width - cardW) / 2);
  const headlineFontPx = Math.max(30, Math.round(width * 0.044));
  ctx.font = `800 ${headlineFontPx}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  const lines = wrapCanvasTextLines(ctx, cleanQ, cardW - Math.round(width * 0.12), 4);
  const lineH = Math.round(headlineFontPx * 1.28);
  const cardH = Math.max(260, 150 + lines.length * lineH);
  const cardY = Math.round((height - cardH) * 0.44);

  // Soft card shadow
  ctx.save();
  ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.48)' : 'rgba(26, 25, 22, 0.14)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = isDark ? 'rgba(24, 30, 36, 0.94)' : 'rgba(255, 255, 255, 0.96)';
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 24);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = isDark ? 'rgba(147, 197, 253, 0.45)' : 'rgba(37, 99, 235, 0.25)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 24);
  ctx.stroke();

  // Accent bar at top of question card
  ctx.fillStyle = '#2563EB';
  ctx.beginPath();
  ctx.roundRect(Math.round(width / 2 - 44), cardY + 26, 88, 6, 3);
  ctx.fill();

  const tagFontPx = Math.max(15, Math.round(width * 0.02));
  ctx.fillStyle = isDark ? '#93C5FD' : '#2563EB';
  ctx.font = `700 ${tagFontPx}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BEFORE WE START', width / 2, cardY + 62);

  // Main question text
  ctx.fillStyle = isDark ? '#F8FAFC' : '#1A1916';
  ctx.font = `800 ${headlineFontPx}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  const textStartY = cardY + 106;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], width / 2, textStartY + i * lineH + lineH * 0.35);
  }

  const subFontPx = Math.max(16, Math.round(width * 0.022));
  ctx.fillStyle = isDark ? 'rgba(226, 232, 240, 0.8)' : '#5C5952';
  ctx.font = `600 ${subFontPx}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.fillText('Watch step-by-step & guess in the comments!', width / 2, cardY + cardH - 36);

  ctx.restore();
}

function renderOutroCtaOverlay(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  surface: SurfaceStyle;
  settings: DrawingSettings;
  ctaText: string;
  progress: number;
}) {
  const { ctx, width, height, surface, settings, ctaText, progress } = params;
  const cleanCta =
    ctaText.trim() || 'Like, Subscribe & Comment what you want me to draw next!';
  const isDark = surface === 'chalkboard' || settings.style === 'blueprint';

  const fadeIn = Math.min(1, progress / 0.22);
  const slideY = (1 - fadeIn) * 36;

  ctx.save();
  ctx.globalAlpha = fadeIn;
  ctx.translate(0, slideY);

  const cardW = Math.round(width * 0.88);
  const cardX = Math.round((width - cardW) / 2);
  const headlinePx = Math.max(24, Math.round(width * 0.032));
  ctx.font = `800 ${headlinePx}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  const lines = wrapCanvasTextLines(ctx, cleanCta, cardW - Math.round(width * 0.1), 3);
  const lineH = Math.round(headlinePx * 1.28);
  const cardH = Math.max(220, 146 + lines.length * lineH);
  const cardY = height - cardH - Math.round(height * 0.045);

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.94)' : 'rgba(26, 25, 22, 0.94)';
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 22);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 22);
  ctx.stroke();

  // Three clean action tiles: LIKE, SUBSCRIBE, COMMENT
  const actions = [
    { label: 'LIKE', bg: '#2563EB' },
    { label: 'SUBSCRIBE', bg: '#DC2626' },
    { label: 'COMMENT NEXT', bg: '#059669' },
  ];
  const tileGap = Math.round(width * 0.018);
  const tileRowW = cardW - Math.round(width * 0.08);
  const tileW = Math.round((tileRowW - tileGap * 2) / 3);
  const tileH = Math.max(42, Math.round(width * 0.048));
  const tileStartX = cardX + Math.round((cardW - tileRowW) / 2);
  const tileY = cardY + 26;
  const tileFontPx = Math.max(13, Math.round(width * 0.017));

  actions.forEach((act, idx) => {
    const tx = tileStartX + idx * (tileW + tileGap);
    ctx.fillStyle = act.bg;
    ctx.beginPath();
    ctx.roundRect(tx, tileY, tileW, tileH, 10);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${tileFontPx}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(act.label, tx + tileW / 2, tileY + tileH / 2 + 1);
  });

  // Main CTA sentence
  ctx.fillStyle = '#FAF8F3';
  ctx.font = `800 ${headlinePx}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const textStartY = tileY + tileH + 34;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], width / 2, textStartY + i * lineH + lineH * 0.3);
  }

  ctx.restore();
}

function renderResultPreviewBannerOverlay(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  surface: SurfaceStyle;
  settings: DrawingSettings;
  progress: number;
}) {
  const { ctx, width, surface, settings, progress } = params;
  const isDark = surface === 'chalkboard' || settings.style === 'blueprint';
  const fadeIn = Math.min(1, progress / 0.16);
  const fadeOut = progress > 0.86 ? Math.max(0, (1 - progress) / 0.14) : 1;
  const alpha = Math.max(0, Math.min(1, fadeIn * fadeOut));
  const slideY = (1 - fadeIn) * -14;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(0, slideY);

  const label = 'FINAL RESULT · WATCH STEP-BY-STEP NEXT';
  const fontPx = Math.max(15, Math.round(width * 0.02));
  ctx.font = `800 ${fontPx}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  const textW = ctx.measureText(label).width;
  const dotR = Math.max(5, Math.round(width * 0.007));
  const padX = Math.round(width * 0.032);
  const cardW = Math.min(Math.round(width * 0.9), Math.round(textW + padX * 2 + dotR * 3));
  const cardH = Math.max(44, Math.round(width * 0.056));
  const cardX = Math.round((width - cardW) / 2);
  const cardY = Math.round(width * 0.035);

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
  ctx.shadowBlur = 20;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.92)' : 'rgba(26, 25, 22, 0.92)';
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 12);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 12);
  ctx.stroke();

  const dotX = cardX + padX * 0.8 + dotR;
  const cy = cardY + cardH / 2;
  ctx.fillStyle = '#22C55E';
  ctx.beginPath();
  ctx.arc(dotX, cy, dotR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, dotX + dotR + 12, cy + 1, cardW - (dotX - cardX + dotR + 24));

  ctx.restore();
}

function renderSubscribePopupOverlay(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  surface: SurfaceStyle;
  settings: DrawingSettings;
  segments: TimelineClipSegment[];
  timeSec: number;
  buttonText?: string;
  messageText?: string;
}) {
  const { ctx, width, height, surface, settings, segments, timeSec, buttonText, messageText } = params;

  let drawStart = Infinity;
  let drawEnd = -Infinity;
  for (const seg of segments) {
    if (seg.phase === 'sketch' || seg.phase === 'color') {
      if (seg.startTime < drawStart) drawStart = seg.startTime;
      if (seg.endTime > drawEnd) drawEnd = seg.endTime;
    } else if (seg.phase === 'hold' && seg.endTime > drawEnd && drawStart < Infinity) {
      drawEnd = seg.endTime;
    }
  }
  if (!Number.isFinite(drawStart) || !Number.isFinite(drawEnd)) return;
  const drawSpan = drawEnd - drawStart;
  if (drawSpan < 0.6 || timeSec < drawStart || timeSec > drawEnd) return;

  const rel = timeSec - drawStart;
  let winT = -1;
  let winDur = 0;

  if (drawSpan <= 4.8) {
    const startOff = Math.min(0.55, drawSpan * 0.14);
    const endOff = Math.max(startOff + 1.2, drawSpan * 0.86);
    if (rel >= startOff && rel <= endOff) {
      winT = rel - startOff;
      winDur = endOff - startOff;
    }
  } else {
    const initialDelay = Math.min(0.95, drawSpan * 0.08);
    const visibleDur = Math.min(3.4, Math.max(2.1, drawSpan * 0.34));
    const hiddenDur = Math.min(3.6, Math.max(1.8, drawSpan * 0.25));
    const cycleDur = visibleDur + hiddenDur;
    if (rel >= initialDelay && rel <= drawSpan - 0.22) {
      const elapsedAfterDelay = rel - initialDelay;
      const cyclePos = elapsedAfterDelay % cycleDur;
      if (cyclePos <= visibleDur) {
        const cycleStart = initialDelay + Math.floor(elapsedAfterDelay / cycleDur) * cycleDur;
        const maxCycleEnd = Math.min(drawSpan - 0.18, cycleStart + visibleDur);
        const actualDur = maxCycleEnd - cycleStart;
        if (actualDur >= 0.8 && rel <= maxCycleEnd) {
          winT = cyclePos;
          winDur = actualDur;
        }
      }
    }
  }

  if (winT < 0 || winDur <= 0) return;

  const inDur = Math.min(0.3, winDur * 0.24);
  const outDur = Math.min(0.28, winDur * 0.24);
  const inT = Math.min(1, winT / Math.max(0.05, inDur));
  const outT = winT > winDur - outDur ? Math.max(0, (winDur - winT) / Math.max(0.05, outDur)) : 1;

  // Smooth spring entrance and crisp fade-out exit
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const invIn = inT - 1;
  const springIn = inT >= 1 ? 1 : 1 + c3 * invIn * invIn * invIn + c1 * invIn * invIn;
  const outEase = 1 - Math.pow(1 - outT, 2);

  const alpha = Math.max(0, Math.min(1, Math.min(1, inT * 2.2) * outEase));
  if (alpha <= 0.01) return;

  const scale = (0.84 + 0.16 * springIn) * (0.9 + 0.1 * outEase);
  const slideY = (1 - Math.min(1.06, springIn)) * 18 + (1 - outEase) * 14;

  const cleanBtn = (buttonText || 'Subscribe').trim() || 'Subscribe';
  const cleanMsg =
    (messageText || 'If you can draw better than me let me know').trim() ||
    'If you can draw better than me let me know';

  const isDark = surface === 'chalkboard' || settings.style === 'blueprint';
  const cardW = Math.min(Math.round(width * 0.9), 940);
  const btnFontPx = Math.max(16, Math.round(width * 0.022));
  const msgFontPx = Math.max(16, Math.round(width * 0.0215));

  ctx.save();
  ctx.font = `700 ${msgFontPx}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  const msgMaxW = cardW - Math.round(width * 0.34);
  const msgLines = wrapCanvasTextLines(ctx, cleanMsg, Math.max(220, msgMaxW), 2);
  const lineH = Math.round(msgFontPx * 1.28);

  const btnH = Math.max(48, Math.round(width * 0.058));
  ctx.font = `800 ${btnFontPx}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  const btnLabelUpper = cleanBtn.toUpperCase();
  const btnTextW = ctx.measureText(btnLabelUpper).width;
  const bellSize = Math.max(16, Math.round(btnFontPx * 0.92));
  const btnW = Math.min(Math.round(cardW * 0.38), Math.round(btnTextW + bellSize + 44));

  const cardH = Math.max(btnH + 24, msgLines.length * lineH + 28);
  const cardX = Math.round((width - cardW) / 2);
  const cardY = Math.round(height * 0.775 - cardH / 2);
  const cx = cardX + cardW / 2;
  const cy = cardY + cardH / 2;

  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy + slideY);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);

  // Floating popup card
  ctx.save();
  ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.52)' : 'rgba(26, 25, 22, 0.22)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.95)' : 'rgba(255, 255, 255, 0.97)';
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 18);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = isDark ? 'rgba(248, 113, 113, 0.55)' : 'rgba(220, 38, 38, 0.35)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 18);
  ctx.stroke();

  // Prominent pulsing red SUBSCRIBE button on the left
  const btnPadLeft = Math.round(width * 0.02);
  const btnX = cardX + btnPadLeft;
  const btnY = cardY + Math.round((cardH - btnH) / 2);
  const pulse = 1 + Math.sin(winT * 6.5) * 0.024;
  const btnCx = btnX + btnW / 2;
  const btnCy = btnY + btnH / 2;

  ctx.save();
  ctx.translate(btnCx, btnCy);
  ctx.scale(pulse, pulse);
  ctx.translate(-btnCx, -btnCy);

  const btnGrad = ctx.createLinearGradient(btnX, btnY, btnX, btnY + btnH);
  btnGrad.addColorStop(0, '#EF4444');
  btnGrad.addColorStop(1, '#B91C1C');
  ctx.fillStyle = btnGrad;
  ctx.beginPath();
  ctx.roundRect(btnX, btnY, btnW, btnH, 12);
  ctx.fill();

  // Subtle top highlight sheen on button
  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.beginPath();
  ctx.roundRect(btnX + 3, btnY + 3, btnW - 6, Math.max(8, btnH * 0.38), 9);
  ctx.fill();

  // Bell icon + SUBSCRIBE label inside button
  const iconX = btnX + 16 + bellSize * 0.45;
  const iconY = btnCy;
  ctx.save();
  ctx.translate(iconX, iconY);
  ctx.rotate(Math.sin(winT * 10) * 0.08 * Math.max(0, 1 - winT * 0.5));
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(0, -bellSize * 0.08, bellSize * 0.34, Math.PI, 0);
  ctx.lineTo(bellSize * 0.44, bellSize * 0.28);
  ctx.lineTo(-bellSize * 0.44, bellSize * 0.28);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, bellSize * 0.38, bellSize * 0.13, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${btnFontPx}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(btnLabelUpper, btnX + 16 + bellSize + 10, btnCy + 1, btnW - bellSize - 32);
  ctx.restore();

  // Challenge text beside the Subscribe button
  const msgAreaX = btnX + btnW + Math.round(width * 0.022);
  const msgAreaW = cardX + cardW - msgPadRight(width) - msgAreaX;
  ctx.fillStyle = isDark ? '#F8FAFC' : '#1A1916';
  ctx.font = `700 ${msgFontPx}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const totalMsgH = msgLines.length * lineH;
  const msgStartY = cy - totalMsgH / 2 + lineH / 2;
  for (let i = 0; i < msgLines.length; i++) {
    ctx.fillText(msgLines[i], msgAreaX, msgStartY + i * lineH, Math.max(120, msgAreaW));
  }

  ctx.restore();
}

function msgPadRight(width: number): number {
  return Math.round(width * 0.024);
}

function renderCommentFullVideoPopupOverlay(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  surface: SurfaceStyle;
  settings: DrawingSettings;
  segments: TimelineClipSegment[];
  timeSec: number;
  messageText?: string;
  shortOnly?: boolean;
  subscribeEnabled?: boolean;
}) {
  const {
    ctx,
    width,
    height,
    surface,
    settings,
    segments,
    timeSec,
    messageText,
    shortOnly = true,
    subscribeEnabled = true,
  } = params;

  const isShortFormat =
    (settings.canvasAspect || '9:16') === '9:16' ||
    (height > width && height / Math.max(1, width) >= 1.5);
  if (shortOnly && !isShortFormat) return;

  let drawStart = Infinity;
  let drawEnd = -Infinity;
  for (const seg of segments) {
    if (seg.phase === 'sketch' || seg.phase === 'color') {
      if (seg.startTime < drawStart) drawStart = seg.startTime;
      if (seg.endTime > drawEnd) drawEnd = seg.endTime;
    } else if (seg.phase === 'hold' && seg.endTime > drawEnd && drawStart < Infinity) {
      drawEnd = seg.endTime;
    }
  }
  if (!Number.isFinite(drawStart) || !Number.isFinite(drawEnd)) return;
  const drawSpan = drawEnd - drawStart;
  if (drawSpan < 0.8 || timeSec < drawStart || timeSec > drawEnd) return;

  const rel = timeSec - drawStart;
  let winT = -1;
  let winDur = 0;
  let useUpperSlot = false;

  if (drawSpan <= 4.8) {
    useUpperSlot = subscribeEnabled;
    const startOff = Math.min(drawSpan * 0.35, 1.4);
    const endOff = Math.max(startOff + 1.0, drawSpan * 0.92);
    if (rel >= startOff && rel <= endOff) {
      winT = rel - startOff;
      winDur = endOff - startOff;
    }
  } else if (subscribeEnabled) {
    // Alternate cleanly inside the Subscribe pop-up's hidden window so cards never overlap
    const initialDelay = Math.min(0.95, drawSpan * 0.08);
    const subVisibleDur = Math.min(3.4, Math.max(2.1, drawSpan * 0.34));
    const subHiddenDur = Math.min(3.6, Math.max(1.8, drawSpan * 0.25));
    const cycleDur = subVisibleDur + subHiddenDur;
    const commentOffsetInCycle = subVisibleDur + 0.22;
    const commentMaxDur = Math.max(1.1, subHiddenDur - 0.44);

    if (rel >= initialDelay && rel <= drawSpan - 0.18) {
      const elapsedAfterDelay = rel - initialDelay;
      const cycleIdx = Math.floor(elapsedAfterDelay / cycleDur);
      const cyclePos = elapsedAfterDelay % cycleDur;
      const winStartInRel = initialDelay + cycleIdx * cycleDur + commentOffsetInCycle;
      const winEndInRel = Math.min(drawSpan - 0.16, winStartInRel + commentMaxDur);
      const actualDur = winEndInRel - winStartInRel;
      if (actualDur >= 0.75 && cyclePos >= commentOffsetInCycle && rel <= winEndInRel) {
        winT = rel - winStartInRel;
        winDur = actualDur;
      }
    }
  } else {
    const initialDelay = Math.min(0.9, drawSpan * 0.08);
    const visibleDur = Math.min(3.2, Math.max(2.0, drawSpan * 0.32));
    const hiddenDur = Math.min(3.0, Math.max(1.6, drawSpan * 0.24));
    const cycleDur = visibleDur + hiddenDur;
    if (rel >= initialDelay && rel <= drawSpan - 0.2) {
      const elapsedAfterDelay = rel - initialDelay;
      const cyclePos = elapsedAfterDelay % cycleDur;
      if (cyclePos <= visibleDur) {
        const cycleStart = initialDelay + Math.floor(elapsedAfterDelay / cycleDur) * cycleDur;
        const maxCycleEnd = Math.min(drawSpan - 0.18, cycleStart + visibleDur);
        const actualDur = maxCycleEnd - cycleStart;
        if (actualDur >= 0.8 && rel <= maxCycleEnd) {
          winT = cyclePos;
          winDur = actualDur;
        }
      }
    }
  }

  if (winT < 0 || winDur <= 0) return;

  const inDur = Math.min(0.28, winDur * 0.24);
  const outDur = Math.min(0.26, winDur * 0.24);
  const inT = Math.min(1, winT / Math.max(0.05, inDur));
  const outT = winT > winDur - outDur ? Math.max(0, (winDur - winT) / Math.max(0.05, outDur)) : 1;

  const c1 = 1.70158;
  const c3 = c1 + 1;
  const invIn = inT - 1;
  const springIn = inT >= 1 ? 1 : 1 + c3 * invIn * invIn * invIn + c1 * invIn * invIn;
  const outEase = 1 - Math.pow(1 - outT, 2);

  const alpha = Math.max(0, Math.min(1, Math.min(1, inT * 2.2) * outEase));
  if (alpha <= 0.01) return;

  const scale = (0.86 + 0.14 * springIn) * (0.92 + 0.08 * outEase);
  const slideY = (1 - Math.min(1.05, springIn)) * 16 + (1 - outEase) * 12;

  const cleanText = (messageText || 'Comment for the full video').trim() || 'Comment for the full video';
  const isDark = surface === 'chalkboard' || settings.style === 'blueprint';

  const fontPx = Math.max(17, Math.round(width * 0.025));
  ctx.save();
  ctx.font = `800 ${fontPx}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  const textW = ctx.measureText(cleanText).width;

  const iconBoxSize = Math.max(38, Math.round(fontPx * 1.65));
  const padX = Math.max(18, Math.round(width * 0.024));
  const gap = Math.max(12, Math.round(width * 0.016));
  const cardW = Math.min(Math.round(width * 0.88), Math.round(padX * 2 + iconBoxSize + gap + textW + 10));
  const cardH = Math.max(iconBoxSize + 20, Math.round(fontPx * 2.35));
  const cardX = Math.round((width - cardW) / 2);
  const anchorY = useUpperSlot ? height * 0.165 : height * 0.775;
  const cardY = Math.round(anchorY - cardH / 2);
  const cx = cardX + cardW / 2;
  const cy = cardY + cardH / 2;

  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy + slideY);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);

  // Floating pill card with soft elevation shadow
  ctx.save();
  ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.52)' : 'rgba(26, 25, 22, 0.22)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 9;
  ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.98)';
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, cardH / 2);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = isDark ? 'rgba(96, 165, 250, 0.65)' : 'rgba(37, 99, 235, 0.42)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, cardH / 2);
  ctx.stroke();

  // Blue comment bubble badge on the left
  const iconX = cardX + padX;
  const iconY = cardY + Math.round((cardH - iconBoxSize) / 2);
  const badgeGrad = ctx.createLinearGradient(iconX, iconY, iconX, iconY + iconBoxSize);
  badgeGrad.addColorStop(0, '#3B82F6');
  badgeGrad.addColorStop(1, '#1D4ED8');
  ctx.fillStyle = badgeGrad;
  ctx.beginPath();
  ctx.arc(iconX + iconBoxSize / 2, iconY + iconBoxSize / 2, iconBoxSize / 2, 0, Math.PI * 2);
  ctx.fill();

  // Speech bubble glyph inside badge
  const bx = iconX + iconBoxSize / 2;
  const by = iconY + iconBoxSize / 2;
  const br = iconBoxSize * 0.26;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(bx - br, by - br * 0.85, br * 2, br * 1.5, br * 0.42);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(bx - br * 0.45, by + br * 0.58);
  ctx.lineTo(bx - br * 0.72, by + br * 1.05);
  ctx.lineTo(bx + br * 0.08, by + br * 0.58);
  ctx.closePath();
  ctx.fill();

  // Text message
  const textX = iconX + iconBoxSize + gap;
  const maxTextW = cardX + cardW - padX - textX;
  ctx.fillStyle = isDark ? '#F8FAFC' : '#1A1916';
  ctx.font = `800 ${fontPx}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(cleanText, textX, cy + 1, Math.max(120, maxTextW));

  ctx.restore();
}

function sampleStrokesTipAtLength(
  strokes: Array<{ points: StrokePoint[]; cumLengths: number[]; totalLength: number }>,
  progressLen: number
): { x: number; y: number; angle: number } | null {
  if (progressLen <= 0 || strokes.length === 0) return null;
  let remaining = progressLen;
  for (let i = 0; i < strokes.length; i++) {
    const s = strokes[i];
    if (remaining <= 0) break;
    if (remaining >= s.totalLength) {
      remaining -= s.totalLength;
      if (i === strokes.length - 1 || remaining <= 0) {
        const pt = interpolatePointOnStroke(s.points, s.cumLengths, s.totalLength);
        return pt;
      }
    } else {
      return interpolatePointOnStroke(s.points, s.cumLengths, remaining);
    }
  }
  return null;
}

function renderVideoThemeAndEffectOverlay(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  surface: SurfaceStyle;
  timeSec: number;
  videoTheme?: VideoTheme;
  videoEffect?: VideoEffect;
  intensity?: number;
  tip?: { x: number; y: number } | null;
}) {
  const { ctx, width, height, surface, timeSec, videoTheme, videoEffect, intensity, tip } = params;
  if (surface === 'transparent') return;

  const theme: VideoTheme = videoTheme || 'classic-studio';
  const effect: VideoEffect = videoEffect || 'none';
  const fxAlpha = Math.max(0.1, Math.min(1, intensity ?? 0.6));
  const isDarkSurface = surface === 'chalkboard';
  const minDim = Math.min(width, height);

  // 1. Video Theme grading & thematic framing
  if (theme !== 'classic-studio') {
    ctx.save();
    if (theme === 'warm-notebook') {
      ctx.fillStyle = 'rgba(251, 191, 36, 0.065)';
      ctx.fillRect(0, 0, width, height);
      const edgeGrad = ctx.createLinearGradient(0, 0, 0, height);
      edgeGrad.addColorStop(0, 'rgba(180, 83, 9, 0.14)');
      edgeGrad.addColorStop(0.08, 'rgba(180, 83, 9, 0)');
      edgeGrad.addColorStop(0.92, 'rgba(180, 83, 9, 0)');
      edgeGrad.addColorStop(1, 'rgba(180, 83, 9, 0.14)');
      ctx.fillStyle = edgeGrad;
      ctx.fillRect(0, 0, width, height);
    } else if (theme === 'neon-cyber') {
      const neonTint = ctx.createLinearGradient(0, 0, width, height);
      neonTint.addColorStop(0, 'rgba(6, 182, 212, 0.065)');
      neonTint.addColorStop(1, 'rgba(217, 70, 239, 0.065)');
      ctx.fillStyle = neonTint;
      ctx.fillRect(0, 0, width, height);

      const pad = Math.round(minDim * 0.028);
      const arm = Math.round(minDim * 0.065);
      ctx.lineWidth = Math.max(2.5, minDim * 0.0045);
      ctx.strokeStyle = 'rgba(6, 182, 212, 0.72)';
      ctx.beginPath();
      ctx.moveTo(pad, pad + arm);
      ctx.lineTo(pad, pad);
      ctx.lineTo(pad + arm, pad);
      ctx.moveTo(width - pad - arm, pad);
      ctx.lineTo(width - pad, pad);
      ctx.lineTo(width - pad, pad + arm);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(217, 70, 239, 0.72)';
      ctx.beginPath();
      ctx.moveTo(pad, height - pad - arm);
      ctx.lineTo(pad, height - pad);
      ctx.lineTo(pad + arm, height - pad);
      ctx.moveTo(width - pad - arm, height - pad);
      ctx.lineTo(width - pad, height - pad);
      ctx.lineTo(width - pad, height - pad - arm);
      ctx.stroke();
    } else if (theme === 'vintage-film') {
      ctx.fillStyle = 'rgba(161, 114, 52, 0.095)';
      ctx.fillRect(0, 0, width, height);
      const stripW = Math.max(12, Math.round(width * 0.018));
      ctx.fillStyle = 'rgba(41, 30, 18, 0.18)';
      ctx.fillRect(0, 0, stripW, height);
      ctx.fillRect(width - stripW, 0, stripW, height);
      ctx.fillStyle = 'rgba(255, 248, 231, 0.55)';
      const holeH = Math.max(12, Math.round(height * 0.014));
      const holeStep = holeH * 2.3;
      for (let y = Math.round(holeH * 0.6); y < height; y += holeStep) {
        ctx.fillRect(Math.round(stripW * 0.25), y, Math.round(stripW * 0.5), holeH);
        ctx.fillRect(width - Math.round(stripW * 0.75), y, Math.round(stripW * 0.5), holeH);
      }
    } else if (theme === 'pastel-classroom') {
      const barH = Math.max(10, Math.round(height * 0.012));
      ctx.fillStyle = 'rgba(52, 211, 153, 0.22)';
      ctx.fillRect(0, 0, width, barH);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.fillRect(0, height - barH, width, barH);
      ctx.fillStyle = 'rgba(244, 114, 182, 0.16)';
      ctx.beginPath();
      ctx.arc(width * 0.05, barH * 2.1, Math.max(5, minDim * 0.008), 0, Math.PI * 2);
      ctx.arc(width * 0.95, barH * 2.1, Math.max(5, minDim * 0.008), 0, Math.PI * 2);
      ctx.fill();
    } else if (theme === 'blueprint-pro') {
      ctx.fillStyle = 'rgba(14, 116, 144, 0.055)';
      ctx.fillRect(0, 0, width, height);
      const pad = Math.round(minDim * 0.026);
      ctx.strokeStyle = isDarkSurface ? 'rgba(125, 211, 252, 0.34)' : 'rgba(2, 132, 199, 0.28)';
      ctx.lineWidth = Math.max(1.2, minDim * 0.0022);
      ctx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);

      const tickStep = Math.max(36, Math.round(minDim * 0.048));
      ctx.beginPath();
      for (let x = pad + tickStep; x < width - pad; x += tickStep) {
        ctx.moveTo(x, pad);
        ctx.lineTo(x, pad + Math.round(pad * 0.35));
      }
      for (let y = pad + tickStep; y < height - pad; y += tickStep) {
        ctx.moveTo(pad, y);
        ctx.lineTo(pad + Math.round(pad * 0.35), y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. Video Effect layer
  if (effect === 'none') return;

  ctx.save();
  if (effect === 'studio-spotlight') {
    const focusX = tip ? tip.x : width * 0.5;
    const focusY = tip ? tip.y : height * 0.48;
    const radius = Math.max(width, height) * 0.72;
    const spot = ctx.createRadialGradient(focusX, focusY, minDim * 0.12, focusX, focusY, radius);
    spot.addColorStop(0, `rgba(255, 252, 240, ${0.1 * fxAlpha})`);
    spot.addColorStop(0.55, 'rgba(0, 0, 0, 0)');
    spot.addColorStop(1, `rgba(12, 10, 9, ${0.26 * fxAlpha})`);
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, width, height);
  } else if (effect === 'paper-vignette') {
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      minDim * 0.3,
      width * 0.5,
      height * 0.5,
      Math.hypot(width, height) * 0.58
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(0.68, `rgba(24, 20, 16, ${0.08 * fxAlpha})`);
    vig.addColorStop(1, `rgba(20, 16, 12, ${0.34 * fxAlpha})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
  } else if (effect === 'film-grain') {
    const frameSeed = Math.floor(timeSec * 24) + 19;
    const rand = seededRandom(frameSeed * 9301 + 49297);
    const speckCount = Math.round(80 + fxAlpha * 110);
    for (let i = 0; i < speckCount; i++) {
      const gx = rand() * width;
      const gy = rand() * height;
      const gw = 1 + rand() * 2.6;
      const isLight = rand() > 0.55;
      ctx.fillStyle = isLight
        ? `rgba(255, 255, 255, ${0.14 * fxAlpha})`
        : `rgba(28, 25, 23, ${0.13 * fxAlpha})`;
      ctx.fillRect(gx, gy, gw, gw);
    }
    if (rand() > 0.35) {
      const lx = rand() * width;
      ctx.strokeStyle = `rgba(120, 113, 108, ${0.16 * fxAlpha})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx + (rand() - 0.5) * 8, height);
      ctx.stroke();
    }
  } else if (effect === 'warm-sunbeam') {
    const beamGrad = ctx.createLinearGradient(0, 0, width * 0.9, height * 0.75);
    beamGrad.addColorStop(0, `rgba(253, 224, 71, ${0.22 * fxAlpha})`);
    beamGrad.addColorStop(0.42, `rgba(254, 240, 138, ${0.1 * fxAlpha})`);
    beamGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = beamGrad;
    ctx.fillRect(0, 0, width, height);
  } else if (effect === 'ink-sparkle') {
    const sparkRand = seededRandom(Math.floor(timeSec * 12) * 313 + 7);
    const anchorX = tip ? tip.x : width * 0.5;
    const anchorY = tip ? tip.y : height * 0.45;
    const starCount = tip ? 9 : 6;
    for (let i = 0; i < starCount; i++) {
      const ang = sparkRand() * Math.PI * 2;
      const dist = (tip ? 18 : 60) + sparkRand() * (tip ? minDim * 0.12 : minDim * 0.35);
      const sx = anchorX + Math.cos(ang) * dist;
      const sy = anchorY + Math.sin(ang) * dist;
      const r = (3.5 + sparkRand() * 6.5) * (0.65 + fxAlpha * 0.5);
      ctx.fillStyle =
        i % 2 === 0
          ? `rgba(250, 204, 21, ${0.72 * fxAlpha})`
          : `rgba(56, 189, 248, ${0.65 * fxAlpha})`;
      ctx.beginPath();
      ctx.moveTo(sx, sy - r);
      ctx.lineTo(sx + r * 0.28, sy - r * 0.28);
      ctx.lineTo(sx + r, sy);
      ctx.lineTo(sx + r * 0.28, sy + r * 0.28);
      ctx.lineTo(sx, sy + r);
      ctx.lineTo(sx - r * 0.28, sy + r * 0.28);
      ctx.lineTo(sx - r, sy);
      ctx.lineTo(sx - r * 0.28, sy - r * 0.28);
      ctx.closePath();
      ctx.fill();
    }
  } else if (effect === 'retro-camcorder') {
    // Subtle scanlines
    ctx.fillStyle = `rgba(15, 23, 42, ${0.065 * fxAlpha})`;
    const step = Math.max(4, Math.round(height / 240));
    for (let y = 0; y < height; y += step * 2) {
      ctx.fillRect(0, y, width, 1);
    }
    const pad = Math.round(minDim * 0.036);
    const arm = Math.round(minDim * 0.055);
    const hudColor = isDarkSurface
      ? `rgba(248, 250, 252, ${0.78 * fxAlpha})`
      : `rgba(24, 24, 27, ${0.62 * fxAlpha})`;
    ctx.strokeStyle = hudColor;
    ctx.lineWidth = Math.max(2, minDim * 0.0035);
    ctx.beginPath();
    ctx.moveTo(pad, pad + arm);
    ctx.lineTo(pad, pad);
    ctx.lineTo(pad + arm, pad);
    ctx.moveTo(width - pad - arm, pad);
    ctx.lineTo(width - pad, pad);
    ctx.lineTo(width - pad, pad + arm);
    ctx.moveTo(pad, height - pad - arm);
    ctx.lineTo(pad, height - pad);
    ctx.lineTo(pad + arm, height - pad);
    ctx.moveTo(width - pad - arm, height - pad);
    ctx.lineTo(width - pad, height - pad);
    ctx.lineTo(width - pad, height - pad - arm);
    ctx.stroke();

    const fontSize = Math.max(14, Math.round(minDim * 0.022));
    ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    const blink = Math.floor(timeSec * 2) % 2 === 0;
    if (blink) {
      ctx.fillStyle = `rgba(239, 68, 68, ${0.9 * fxAlpha})`;
      ctx.beginPath();
      ctx.arc(pad + Math.round(fontSize * 0.65), pad + Math.round(fontSize * 0.8), fontSize * 0.34, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = hudColor;
    ctx.fillText('REC', pad + Math.round(fontSize * 1.25), pad + Math.round(fontSize * 0.32));

    const mins = Math.floor(timeSec / 60);
    const secs = Math.floor(timeSec % 60);
    const cs = Math.floor((timeSec % 1) * 100);
    const tc = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
    ctx.textAlign = 'right';
    ctx.fillText(tc, width - pad - Math.round(fontSize * 0.4), pad + Math.round(fontSize * 0.32));
  }
  ctx.restore();
}

/**
 * Pure lightweight cursor geometry sampler for audio synthesis (no canvas pixel rendering).
 */
export function sampleCursorStateAtTime(
  plan: DrawingPlan,
  segments: TimelineClipSegment[],
  timeSec: number
): TipCursor {
  const activeSeg = segments.find((seg) => timeSec >= seg.startTime && timeSec < seg.endTime) || null;
  if (!activeSeg) {
    return { x: plan.width * 0.85, y: plan.height * 0.85, angle: 0, phase: 'done', active: false };
  }
  if (activeSeg.phase === 'intro' || activeSeg.phase === 'hold' || activeSeg.phase === 'outro') {
    return {
      x: plan.width * 0.5,
      y: plan.height * 0.5,
      angle: 0,
      phase: activeSeg.phase === 'outro' ? 'done' : 'hold',
      active: activeSeg.phase === 'hold',
      brushSwapping: activeSeg.phase === 'hold',
    };
  }

  const p = Math.min(
    1,
    Math.max(0, (timeSec - activeSeg.startTime) / Math.max(0.001, activeSeg.duration))
  );

  if (activeSeg.phase === 'sketch') {
    const base =
      activeSeg.layerId === 'bg-0' ? plan.bgSketchStrokes : plan.fgSketchStrokes;
    let sub =
      activeSeg.subjectId !== undefined
        ? base.filter((st) => st.subjectId === activeSeg.subjectId)
        : base;
    if (activeSeg.stepStage !== undefined) {
      sub = sub.filter((st) => (st.stepStage ?? 1) === activeSeg.stepStage);
    }
    const len = sub.reduce((acc, st) => acc + st.totalLength, 0);
    const tip = sampleStrokesTipAtLength(sub, p * len);
    if (tip) {
      return { ...tip, phase: 'sketch', active: true };
    }
  } else if (activeSeg.phase === 'color') {
    const base =
      activeSeg.id === 'all.color'
        ? [...plan.fgColorStrokes, ...plan.bgColorStrokes]
        : activeSeg.layerId === 'bg-0'
        ? plan.bgColorStrokes
        : plan.fgColorStrokes;
    let sub =
      activeSeg.subjectId !== undefined
        ? base.filter((st) => st.subjectId === activeSeg.subjectId)
        : base;
    if (activeSeg.brushGroupId !== undefined) {
      sub = sub.filter((st) => (st.brushGroupId ?? 0) === activeSeg.brushGroupId);
    }
    const len = sub.reduce((acc, st) => acc + st.totalLength, 0);
    const tip = sampleStrokesTipAtLength(sub, p * len);
    if (tip) {
      return { ...tip, phase: 'color', active: true, inkColor: activeSeg.brushColor };
    }
  }

  return { x: plan.width * 0.5, y: plan.height * 0.5, angle: 0, phase: 'hold', active: false };
}

export function resolveStrokeColor(
  settings: Pick<DrawingSettings, 'style' | 'inkColor'>,
  surface: SurfaceStyle,
  isLineArtView = false
): string {
  if (settings.inkColor && /^#[0-9a-fA-F]{6}$/.test(settings.inkColor)) {
    return settings.inkColor;
  }
  if (settings.style === 'blueprint') return '#E0F2FE';
  if (surface === 'chalkboard') return isLineArtView ? '#F3F4F6' : '#ECEAE2';
  if (surface === 'wood') {
    return settings.style === 'pencil' || settings.style === 'charcoal' ? '#2B1F16' : '#211710';
  }
  if (settings.style === 'pencil') return '#34322E';
  if (settings.style === 'charcoal') return '#36332E';
  return '#1B1A17';
}

export function hasCustomInkColor(settings: Pick<DrawingSettings, 'inkColor'>): boolean {
  return Boolean(settings.inkColor && /^#[0-9a-fA-F]{6}$/.test(settings.inkColor));
}

export function isOriginalInkMode(settings: Pick<DrawingSettings, 'inkColor'>): boolean {
  return !settings.inkColor || settings.inkColor === 'original';
}

/**
 * Renders the exact whiteboard animation frame at timestamp `timeSec`.
 */
export function renderAnimationFrame(
  ctx: CanvasRenderingContext2D,
  plan: DrawingPlan,
  segments: TimelineClipSegment[],
  settings: DrawingSettings,
  surface: SurfaceStyle,
  viewMode: ViewLayerMode,
  timeSec: number,
  buffers: ScratchBuffers,
  visibility: LayerVisibility = DEFAULT_VIS,
  extras: FrameRenderExtras = {}
): TipCursor {
  const { width, height } = plan;
  const cache = getFrameCache(buffers, plan);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (surface === 'transparent' && settings.style !== 'blueprint') {
    ctx.clearRect(0, 0, width, height);
  } else {
    const ledgerKey = extras.ledgerStyle ?? 'plain';
    const texKey = extras.surfaceTexture ?? 'smooth';
    const texInt = extras.surfaceTextureIntensity ?? 0.55;
    const lineCol = extras.templateLineColor ?? 'auto';
    const lineOp = extras.templateLineOpacity ?? 0.75;
    const bgKey = `${width}x${height}|${surface}|${settings.style}|${extras.customBgHex ?? ''}|${ledgerKey}|${texKey}|${texInt}|${lineCol}|${lineOp}`;
    if (!cache.bgCanvas || cache.bgKey !== bgKey) {
      const bgC = cache.bgCanvas ?? document.createElement('canvas');
      bgC.width = width;
      bgC.height = height;
      const bgCtx = bgC.getContext('2d')!;
      bgCtx.imageSmoothingEnabled = true;
      bgCtx.imageSmoothingQuality = 'high';
      bgCtx.clearRect(0, 0, width, height);
      paintSurfaceBackground(
        bgCtx,
        width,
        height,
        surface,
        settings.style,
        extras.customBgHex,
        ledgerKey,
        {
          surfaceTexture: texKey,
          surfaceTextureIntensity: texInt,
          templateLineColor: lineCol,
          templateLineOpacity: lineOp,
        }
      );
      cache.bgCanvas = bgC;
      cache.bgKey = bgKey;
    }
    ctx.drawImage(cache.bgCanvas, 0, 0);
  }

  if (viewMode === 'original') {
    if (visibility.showBg && visibility.showFg) {
      ctx.drawImage(plan.sourceCanvas, 0, 0);
    } else {
      if (visibility.showBg) ctx.drawImage(plan.bgColorCanvas, 0, 0);
      if (visibility.showFg) ctx.drawImage(plan.fgColorCanvas, 0, 0);
    }
    return { x: width * 0.5, y: height * 0.5, angle: 0, phase: 'done', active: false };
  }

  const isPencilMode = settings.style === 'pencil';
  const useOriginalInk = !isPencilMode && isOriginalInkMode(settings);
  // Prefer crisp anti-aliased vector strokes whenever source was upscaled from low resolution
  const exactOriginalSketch =
    useOriginalInk &&
    !plan.isLowResSource &&
    settings.style !== 'blueprint' &&
    settings.style !== 'charcoal' &&
    surface !== 'chalkboard' &&
    Boolean(plan.fgSketchCanvas && plan.bgSketchCanvas);

  if (viewMode === 'line-art') {
    if (exactOriginalSketch) {
      if (visibility.showBg && plan.bgSketchCanvas) {
        ctx.drawImage(plan.bgSketchCanvas, 0, 0);
      }
      if (visibility.showFg && plan.fgSketchCanvas) {
        ctx.drawImage(plan.fgSketchCanvas, 0, 0);
      }
    } else {
      const strokeColor = resolveStrokeColor(settings, surface, true);
      if (visibility.showFg) {
        drawInkStrokesUpTo(
          ctx,
          plan.fgSketchStrokes,
          plan.fgSketchTotalLen,
          strokeColor,
          settings.style === 'charcoal',
          useOriginalInk,
          isPencilMode
        );
      }
      if (visibility.showBg) {
        drawInkStrokesUpTo(
          ctx,
          plan.bgSketchStrokes,
          plan.bgSketchTotalLen,
          strokeColor,
          settings.style === 'charcoal',
          useOriginalInk,
          isPencilMode
        );
      }
    }
    return { x: width * 0.5, y: height * 0.5, angle: 0, phase: 'done', active: false };
  }

  const progressByClip: Record<string, number> = {};
  let activeSeg: TimelineClipSegment | null = null;

  for (const seg of segments) {
    if (timeSec >= seg.endTime) {
      progressByClip[seg.id] = 1;
    } else if (timeSec > seg.startTime) {
      progressByClip[seg.id] = Math.min(1, Math.max(0, (timeSec - seg.startTime) / Math.max(0.001, seg.duration)));
      activeSeg = seg;
    } else {
      progressByClip[seg.id] = 0;
    }
  }

  const activePattern: DrawingPattern = settings.drawingPattern || 'step-numbers';

  if (activeSeg?.phase === 'intro') {
    if (activeSeg.id === 'intro.result') {
      const resultP = progressByClip[activeSeg.id] ?? 0;
      const fadeIn = Math.min(1, resultP / 0.16);
      const fadeOut = resultP > 0.86 ? Math.max(0, (1 - resultP) / 0.14) : 1;
      const artAlpha = Math.max(0, Math.min(1, fadeIn * fadeOut));
      const zoomScale = 0.965 + 0.035 * (1 - Math.pow(1 - fadeIn, 3));

      const hasColorRes = settings.style === 'colour' || settings.style === 'wash';
      const strokeColorRes = resolveStrokeColor(settings, surface, false);
      const customInkRes = hasCustomInkColor(settings);
      const isCharcoalRes = settings.style === 'charcoal';

      ctx.save();
      ctx.globalAlpha = artAlpha;
      ctx.translate(width / 2, height / 2);
      ctx.scale(zoomScale, zoomScale);
      ctx.translate(-width / 2, -height / 2);

      if (visibility.showColor && hasColorRes) {
        const bgSrc = getTintedLayerColorCanvas({
          layerId: 'bg-0',
          sourceColorCanvas: plan.bgColorCanvas,
          colorStrokes: plan.bgColorStrokes,
          subjects: plan.subjects,
          objectColors: settings.objectColors,
          width,
          height,
          cache,
        });
        const fgSrc = getTintedLayerColorCanvas({
          layerId: 'fg-0',
          sourceColorCanvas: plan.fgColorCanvas,
          colorStrokes: plan.fgColorStrokes,
          subjects: plan.subjects,
          objectColors: settings.objectColors,
          width,
          height,
          cache,
        });
        const colorAlpha = settings.style === 'wash' ? 0.68 : 1;
        ctx.save();
        ctx.globalAlpha *= colorAlpha;
        if (visibility.showBg) ctx.drawImage(bgSrc, 0, 0);
        if (visibility.showFg) ctx.drawImage(fgSrc, 0, 0);
        ctx.restore();
      }

      if (visibility.showLines) {
        if (exactOriginalSketch) {
          if (visibility.showBg && plan.bgSketchCanvas) {
            ctx.drawImage(plan.bgSketchCanvas, 0, 0);
          }
          if (visibility.showFg && plan.fgSketchCanvas) {
            ctx.drawImage(plan.fgSketchCanvas, 0, 0);
          }
        } else {
          const inkAlpha =
            settings.style === 'blueprint' || surface === 'chalkboard'
              ? settings.style === 'colour'
                ? customInkRes || useOriginalInk
                  ? 0.85
                  : 0.55
                : 0.95
              : settings.style === 'pencil' ||
                settings.style === 'line-art' ||
                settings.style === 'charcoal' ||
                !visibility.showColor ||
                !hasColorRes
              ? 1
              : useOriginalInk
              ? 0.88
              : customInkRes
              ? 0.72
              : 0.28;

          ctx.save();
          ctx.globalAlpha *= inkAlpha;
          if (visibility.showFg) {
            drawInkStrokesCached(
              ctx,
              'full-fg',
              width,
              height,
              plan.fgSketchStrokes,
              plan.fgSketchTotalLen,
              strokeColorRes,
              isCharcoalRes,
              useOriginalInk,
              isPencilMode,
              cache
            );
          }
          if (visibility.showBg) {
            drawInkStrokesCached(
              ctx,
              'full-bg',
              width,
              height,
              plan.bgSketchStrokes,
              plan.bgSketchTotalLen,
              strokeColorRes,
              isCharcoalRes,
              useOriginalInk,
              isPencilMode,
              cache
            );
          }
          ctx.restore();
        }
      }

      ctx.restore();

      renderVideoThemeAndEffectOverlay({
        ctx,
        width,
        height,
        surface,
        timeSec,
        videoTheme: extras.videoTheme,
        videoEffect: extras.videoEffect,
        intensity: extras.videoEffectIntensity,
      });

      renderResultPreviewBannerOverlay({
        ctx,
        width,
        height,
        surface,
        settings,
        progress: resultP,
      });

      if (extras.watermark) {
        ctx.save();
        const fontSize = Math.max(12, Math.round(width / 62));
        ctx.font = `600 ${fontSize}px ui-sans-serif, system-ui, sans-serif`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = surface === 'chalkboard' || settings.style === 'blueprint'
          ? 'rgba(255,255,255,0.42)'
          : 'rgba(26,25,22,0.34)';
        ctx.fillText('WhiteboardAnimation.ai', width - Math.round(width * 0.025), height - Math.round(height * 0.025));
        ctx.restore();
      }
      return { x: width * 0.5, y: height * 0.5, angle: 0, phase: 'hold', active: false };
    }

    if (activePattern === 'proportion-grid') {
      drawPatternUnderlay({
        ctx,
        width,
        height,
        pattern: 'proportion-grid',
        plan,
        surface,
        settings,
        activeSeg,
      });
    }
    renderVideoThemeAndEffectOverlay({
      ctx,
      width,
      height,
      surface,
      timeSec,
      videoTheme: extras.videoTheme,
      videoEffect: extras.videoEffect,
      intensity: extras.videoEffectIntensity,
    });
    const introP = progressByClip[activeSeg.id] ?? 0;
    renderIntroQuestionOverlay({
      ctx,
      width,
      height,
      surface,
      settings,
      questionText: extras.engagement?.introQuestion || 'Can you guess what I am drawing today?',
      progress: introP,
    });
    return { x: width * 0.5, y: height * 0.5, angle: 0, phase: 'hold', active: false };
  }

  drawPatternUnderlay({
    ctx,
    width,
    height,
    pattern: activePattern,
    plan,
    surface,
    settings,
    activeSeg,
  });

  const getMatchingSegments = (
    layerId: 'fg-0' | 'bg-0',
    phase: 'sketch' | 'color',
    subjectId?: number
  ): TimelineClipSegment[] =>
    segments.filter((seg) => {
      if (seg.phase !== phase) return false;
      if (subjectId !== undefined) return seg.subjectId === subjectId;
      if (phase === 'color' && seg.id === 'all.color') return true;
      return seg.layerId === layerId;
    });

  const getGroupAggregateProgress = (
    matchingSegs: TimelineClipSegment[],
    strokes: Array<{ totalLength: number; subjectId?: number; stepStage?: 1 | 2 | 3; brushGroupId?: number }>,
    phase: 'sketch' | 'color'
  ): number => {
    if (matchingSegs.length === 0) return phase === 'sketch' ? 1 : 0;
    const allDone = matchingSegs.every((sg) => (progressByClip[sg.id] ?? 0) >= 0.999);
    if (allDone) return 1;
    const anyStarted = matchingSegs.some((sg) => (progressByClip[sg.id] ?? 0) > 0);
    if (!anyStarted) return 0;

    if (
      matchingSegs.length === 1 &&
      matchingSegs[0].subjectId === undefined &&
      matchingSegs[0].stepStage === undefined &&
      matchingSegs[0].brushGroupId === undefined
    ) {
      return progressByClip[matchingSegs[0].id] ?? 0;
    }

    let totalLen = 0;
    let drawnLen = 0;
    for (const sg of matchingSegs) {
      let subStrokes =
        sg.subjectId !== undefined
          ? strokes.filter((st) => st.subjectId === sg.subjectId)
          : strokes;
      if (phase === 'sketch' && sg.stepStage !== undefined) {
        subStrokes = subStrokes.filter((st) => (st.stepStage ?? 1) === sg.stepStage);
      } else if (phase === 'color' && sg.brushGroupId !== undefined) {
        subStrokes = subStrokes.filter((st) => (st.brushGroupId ?? 0) === sg.brushGroupId);
      }
      const len = subStrokes.reduce((acc, st) => acc + st.totalLength, 0);
      const p = progressByClip[sg.id] ?? 0;
      totalLen += len;
      drawnLen += p * len;
    }
    return totalLen > 0 ? Math.min(1, drawnLen / totalLen) : 0;
  };

  const renderSegmentedSketch = (
    slotPrefix: string,
    strokes: InkStroke[],
    matchingSegs: TimelineClipSegment[],
    strokeColor: string,
    isCharcoal: boolean,
    useOriginalInk: boolean,
    isPencil: boolean
  ): RenderTip | null => {
    let segTip: RenderTip | null = null;
    if (matchingSegs.length === 0) {
      const totalLen = strokes.reduce((acc, st) => acc + st.totalLength, 0);
      drawInkStrokesCached(
        ctx,
        `${slotPrefix}|all`,
        width,
        height,
        strokes,
        totalLen,
        strokeColor,
        isCharcoal,
        useOriginalInk,
        isPencil,
        cache
      );
      return null;
    }

    for (const sg of matchingSegs) {
      const p = progressByClip[sg.id] ?? 0;
      if (p <= 0) continue;
      let sgStrokes =
        sg.subjectId !== undefined
          ? strokes.filter((st) => st.subjectId === sg.subjectId)
          : strokes;
      if (sg.stepStage !== undefined) {
        sgStrokes = sgStrokes.filter((st) => (st.stepStage ?? 1) === sg.stepStage);
      }
      const sgLen = sgStrokes.reduce((acc, st) => acc + st.totalLength, 0);
      const t = drawInkStrokesCached(
        ctx,
        `${slotPrefix}|${sg.id}`,
        width,
        height,
        sgStrokes,
        p * sgLen,
        strokeColor,
        isCharcoal,
        useOriginalInk,
        isPencil,
        cache
      );
      if (activeSeg?.id === sg.id && t) {
        segTip = t;
      }
    }
    return segTip;
  };

  const renderSegmentedExactSketch = (
    slotPrefix: string,
    strokes: InkStroke[],
    matchingSegs: TimelineClipSegment[],
    sketchCanvas: HTMLCanvasElement,
    allLayerDone: boolean
  ): RenderTip | null => {
    if (allLayerDone || matchingSegs.length === 0) {
      ctx.drawImage(sketchCanvas, 0, 0);
      return null;
    }

    let segTip: RenderTip | null = null;
    const inkCtx = buffers.inkBuffer.getContext('2d')!;
    inkCtx.clearRect(0, 0, width, height);
    inkCtx.globalCompositeOperation = 'source-over';

    let anyDrawn = false;
    for (const sg of matchingSegs) {
      const p = progressByClip[sg.id] ?? 0;
      if (p <= 0) continue;
      let sgStrokes =
        sg.subjectId !== undefined
          ? strokes.filter((st) => st.subjectId === sg.subjectId)
          : strokes;
      if (sg.stepStage !== undefined) {
        sgStrokes = sgStrokes.filter((st) => (st.stepStage ?? 1) === sg.stepStage);
      }
      const sgLen = sgStrokes.reduce((acc, st) => acc + st.totalLength, 0);
      if (sgLen <= 0) continue;
      anyDrawn = true;
      const t = drawExactInkMaskCached(
        inkCtx,
        `exact|${slotPrefix}|${sg.id}`,
        width,
        height,
        sgStrokes,
        p * sgLen,
        cache
      );
      if (activeSeg?.id === sg.id && t) {
        segTip = t;
      }
    }

    if (!anyDrawn) return null;

    inkCtx.globalCompositeOperation = 'source-in';
    inkCtx.drawImage(sketchCanvas, 0, 0);
    inkCtx.globalCompositeOperation = 'source-over';
    ctx.drawImage(buffers.inkBuffer, 0, 0);
    return segTip;
  };

  const renderSegmentedColorMask = (
    slotPrefix: string,
    maskCtx: CanvasRenderingContext2D,
    colorStrokes: ColorStroke[],
    matchingSegs: TimelineClipSegment[]
  ): RenderTip | null => {
    let segTip: RenderTip | null = null;
    if (matchingSegs.length === 0) return null;

    for (const sg of matchingSegs) {
      const p = progressByClip[sg.id] ?? 0;
      if (p <= 0) continue;
      let brushStrokes =
        sg.subjectId !== undefined
          ? colorStrokes.filter((st) => st.subjectId === sg.subjectId)
          : colorStrokes;
      if (sg.brushGroupId !== undefined) {
        brushStrokes = brushStrokes.filter((st) => (st.brushGroupId ?? 0) === sg.brushGroupId);
      }
      const brushLen = brushStrokes.reduce((acc, st) => acc + st.totalLength, 0);
      const t = drawColorMaskCached(
        maskCtx,
        `${slotPrefix}|${sg.id}`,
        width,
        height,
        brushStrokes,
        p * brushLen,
        cache
      );
      if (activeSeg?.id === sg.id && t) {
        segTip = { ...t, inkColor: t.inkColor || sg.brushColor || brushStrokes[0]?.brushColor };
      }
    }
    return segTip;
  };

  const buildColorSegSig = (layerPrefix: string, segs: TimelineClipSegment[]): string => {
    let sig = layerPrefix;
    for (let i = 0; i < segs.length; i++) {
      const sg = segs[i];
      const p = progressByClip[sg.id] ?? 0;
      if (p > 0) {
        sig += `|${sg.id}:${p.toFixed(6)}`;
      }
    }
    return sig;
  };

  const fgSketchSegs = getMatchingSegments('fg-0', 'sketch');
  const bgSketchSegs = getMatchingSegments('bg-0', 'sketch');
  const fgColorSegs = getMatchingSegments('fg-0', 'color');
  const bgColorSegs = getMatchingSegments('bg-0', 'color');

  const fgSketchP = getGroupAggregateProgress(fgSketchSegs, plan.fgSketchStrokes, 'sketch');
  const bgSketchP = getGroupAggregateProgress(bgSketchSegs, plan.bgSketchStrokes, 'sketch');
  const fgColorP = getGroupAggregateProgress(fgColorSegs, plan.fgColorStrokes, 'color');
  const bgColorP = getGroupAggregateProgress(bgColorSegs, plan.bgColorStrokes, 'color');

  const strokeColor = resolveStrokeColor(settings, surface, false);
  const customInkActive = hasCustomInkColor(settings);

  let tip: { x: number; y: number; angle: number; inkColor?: string } | null = null;
  const isCharcoal = settings.style === 'charcoal';
  const hasColorPhase = settings.style === 'colour' || settings.style === 'wash';

  if (settings.colorOrder === 'per-subject' && plan.subjects.length > 0) {
    // Render color per subject onto layer masks
    if (visibility.showColor && hasColorPhase) {
      const colorAlpha = settings.style === 'wash' ? 0.68 : 1;

      const renderLayerPerSubjectColor = (
        layerId: 'fg-0' | 'bg-0',
        allColorStrokes: ColorStroke[],
        maskCanvas: HTMLCanvasElement,
        maskedOutCanvas: HTMLCanvasElement,
        sourceColorCanvas: HTMLCanvasElement
      ) => {
        const layerSubjects = plan.subjects.filter((s) => s.layerId === layerId && s.colorTotalLen > 0);
        if (layerSubjects.length === 0) return;

        const subjProgresses = layerSubjects.map((s) => {
          const sSegs = getMatchingSegments(layerId, 'color', s.id);
          const sStrokes = allColorStrokes.filter((st) => st.subjectId === s.id);
          return {
            subj: s,
            segs: sSegs,
            strokes: sStrokes,
            p: getGroupAggregateProgress(sSegs, sStrokes, 'color'),
          };
        });

        const allDone = subjProgresses.every((sp) => sp.p >= 0.999);
        const anyStarted = subjProgresses.some((sp) => sp.p > 0);
        if (!anyStarted) return;

        const effectiveSource = getTintedLayerColorCanvas({
          layerId,
          sourceColorCanvas,
          colorStrokes: allColorStrokes,
          subjects: plan.subjects,
          objectColors: settings.objectColors,
          width,
          height,
          cache,
        });

        if (allDone) {
          ctx.save();
          ctx.globalAlpha = colorAlpha;
          ctx.drawImage(effectiveSource, 0, 0);
          ctx.restore();
          return;
        }

        const allSegs = subjProgresses.flatMap((sp) => sp.segs);
        const colorSig = buildObjectColorsSignature(layerId, settings.objectColors, plan.subjects);
        const maskSig = `${buildColorSegSig(`per-subj|${layerId}`, allSegs)}#c=${colorSig}`;
        const isBgLayer = layerId === 'bg-0';
        const cachedSig = isBgLayer ? cache.bgMaskedSig : cache.fgMaskedSig;

        if (cachedSig === maskSig) {
          const cachedTip = isBgLayer ? cache.bgMaskedTip : cache.fgMaskedTip;
          if (cachedTip) tip = cachedTip;
        } else {
          const maskCtx = maskCanvas.getContext('2d')!;
          maskCtx.clearRect(0, 0, width, height);
          let layerTip: RenderTip | null = null;
          for (const sp of subjProgresses) {
            if (sp.p <= 0) continue;
            const t = renderSegmentedColorMask(`col-subj-${layerId}-${sp.subj.id}`, maskCtx, sp.strokes, sp.segs);
            if (t) layerTip = t;
          }

          const outCtx = maskedOutCanvas.getContext('2d')!;
          outCtx.clearRect(0, 0, width, height);
          outCtx.globalCompositeOperation = 'source-over';
          outCtx.drawImage(maskCanvas, 0, 0);
          outCtx.globalCompositeOperation = 'source-in';
          outCtx.drawImage(effectiveSource, 0, 0);
          outCtx.globalCompositeOperation = 'source-over';

          if (isBgLayer) {
            cache.bgMaskedSig = maskSig;
            cache.bgMaskedTip = layerTip;
          } else {
            cache.fgMaskedSig = maskSig;
            cache.fgMaskedTip = layerTip;
          }
          if (layerTip) tip = layerTip;
        }

        ctx.save();
        ctx.globalAlpha = colorAlpha;
        ctx.drawImage(maskedOutCanvas, 0, 0);
        ctx.restore();
      };

      if (visibility.showBg) {
        renderLayerPerSubjectColor(
          'bg-0',
          plan.bgColorStrokes,
          buffers.bgMask,
          buffers.bgMaskedColor,
          plan.bgColorCanvas
        );
      }
      if (visibility.showFg) {
        renderLayerPerSubjectColor(
          'fg-0',
          plan.fgColorStrokes,
          buffers.fgMask,
          buffers.fgMaskedColor,
          plan.fgColorCanvas
        );
      }
    } else if (activeSeg?.phase === 'color' && activeSeg.subjectId !== undefined) {
      const s = plan.subjects.find((x) => x.id === activeSeg!.subjectId);
      if (s) {
        const maskCanvas = s.layerId === 'bg-0' ? buffers.bgMask : buffers.fgMask;
        const allColor = s.layerId === 'bg-0' ? plan.bgColorStrokes : plan.fgColorStrokes;
        const maskCtx = maskCanvas.getContext('2d')!;
        maskCtx.clearRect(0, 0, width, height);
        const sSegs = getMatchingSegments(s.layerId, 'color', s.id);
        const t = renderSegmentedColorMask(
          `col-subj-${s.layerId}-${s.id}`,
          maskCtx,
          allColor.filter((st) => st.subjectId === s.id),
          sSegs
        );
        if (t) tip = t;
      }
    }

    // Render ink strokes per subject
    if (visibility.showLines) {
      for (const s of plan.subjects) {
        const visible = s.layerId === 'fg-0' ? visibility.showFg : visibility.showBg;
        if (!visible) continue;
        const sSketchSegs = getMatchingSegments(s.layerId, 'sketch', s.id);
        const subjStrokes = (s.layerId === 'fg-0' ? plan.fgSketchStrokes : plan.bgSketchStrokes).filter(
          (st) => st.subjectId === s.id
        );
        const sketchP = getGroupAggregateProgress(sSketchSegs, subjStrokes, 'sketch');
        if (sketchP <= 0) continue;

        if (exactOriginalSketch) {
          const sketchCanvas = s.layerId === 'fg-0' ? plan.fgSketchCanvas! : plan.bgSketchCanvas!;
          const t = renderSegmentedExactSketch(`subj-${s.id}`, subjStrokes, sSketchSegs, sketchCanvas, false);
          if (t) tip = t;
          continue;
        }

        const sColorSegs = getMatchingSegments(s.layerId, 'color', s.id);
        const subjColorStrokes = (
          s.layerId === 'fg-0' ? plan.fgColorStrokes : plan.bgColorStrokes
        ).filter((st) => st.subjectId === s.id);
        const colorP = getGroupAggregateProgress(sColorSegs, subjColorStrokes, 'color');

        let inkAlpha = 1;
        if (sketchP >= 0.999) {
          if (settings.style === 'blueprint' || surface === 'chalkboard') {
            inkAlpha = settings.style === 'colour' ? (customInkActive || useOriginalInk ? 0.85 : 0.55) : 0.95;
          } else if (hasColorPhase && visibility.showColor && colorP > 0.05) {
            inkAlpha = useOriginalInk ? 0.88 : customInkActive ? 0.72 : 0.28;
          }
        }

        ctx.save();
        ctx.globalAlpha = inkAlpha;
        const t = renderSegmentedSketch(
          `ink-subj-${s.layerId}-${s.id}`,
          subjStrokes,
          sSketchSegs,
          strokeColor,
          isCharcoal,
          useOriginalInk,
          isPencilMode
        );
        ctx.restore();
        if (t) tip = t;
      }
    }
  } else {
    // 1. Render revealed color fills underneath line art
    if (visibility.showColor && hasColorPhase) {
      const colorAlpha = settings.style === 'wash' ? 0.68 : 1;

      if (visibility.showBg && bgColorP > 0) {
        const bgEffective = getTintedLayerColorCanvas({
          layerId: 'bg-0',
          sourceColorCanvas: plan.bgColorCanvas,
          colorStrokes: plan.bgColorStrokes,
          subjects: plan.subjects,
          objectColors: settings.objectColors,
          width,
          height,
          cache,
        });
        if (bgColorP >= 0.999) {
          ctx.save();
          ctx.globalAlpha = colorAlpha;
          ctx.drawImage(bgEffective, 0, 0);
          ctx.restore();
        } else {
          const bgColorSig = buildObjectColorsSignature('bg-0', settings.objectColors, plan.subjects);
          const bgSig = `${buildColorSegSig('std|bg-0', bgColorSegs)}#c=${bgColorSig}`;
          if (cache.bgMaskedSig === bgSig) {
            if (cache.bgMaskedTip) tip = cache.bgMaskedTip;
          } else {
            const bgMaskCtx = buffers.bgMask.getContext('2d')!;
            bgMaskCtx.clearRect(0, 0, width, height);
            const t = renderSegmentedColorMask('col-std-bg', bgMaskCtx, plan.bgColorStrokes, bgColorSegs);
            if (t) tip = t;

            const bgOutCtx = buffers.bgMaskedColor.getContext('2d')!;
            bgOutCtx.clearRect(0, 0, width, height);
            bgOutCtx.globalCompositeOperation = 'source-over';
            bgOutCtx.drawImage(buffers.bgMask, 0, 0);
            bgOutCtx.globalCompositeOperation = 'source-in';
            bgOutCtx.drawImage(bgEffective, 0, 0);
            bgOutCtx.globalCompositeOperation = 'source-over';

            cache.bgMaskedSig = bgSig;
            cache.bgMaskedTip = t;
          }

          ctx.save();
          ctx.globalAlpha = colorAlpha;
          ctx.drawImage(buffers.bgMaskedColor, 0, 0);
          ctx.restore();
        }
      }

      if (visibility.showFg && fgColorP > 0) {
        const fgEffective = getTintedLayerColorCanvas({
          layerId: 'fg-0',
          sourceColorCanvas: plan.fgColorCanvas,
          colorStrokes: plan.fgColorStrokes,
          subjects: plan.subjects,
          objectColors: settings.objectColors,
          width,
          height,
          cache,
        });
        if (fgColorP >= 0.999) {
          ctx.save();
          ctx.globalAlpha = colorAlpha;
          ctx.drawImage(fgEffective, 0, 0);
          ctx.restore();
        } else {
          const fgColorSig = buildObjectColorsSignature('fg-0', settings.objectColors, plan.subjects);
          const fgSig = `${buildColorSegSig('std|fg-0', fgColorSegs)}#c=${fgColorSig}`;
          if (cache.fgMaskedSig === fgSig) {
            if (cache.fgMaskedTip) tip = cache.fgMaskedTip;
          } else {
            const fgMaskCtx = buffers.fgMask.getContext('2d')!;
            fgMaskCtx.clearRect(0, 0, width, height);
            const t = renderSegmentedColorMask('col-std-fg', fgMaskCtx, plan.fgColorStrokes, fgColorSegs);
            if (t) tip = t;

            const fgOutCtx = buffers.fgMaskedColor.getContext('2d')!;
            fgOutCtx.clearRect(0, 0, width, height);
            fgOutCtx.globalCompositeOperation = 'source-over';
            fgOutCtx.drawImage(buffers.fgMask, 0, 0);
            fgOutCtx.globalCompositeOperation = 'source-in';
            fgOutCtx.drawImage(fgEffective, 0, 0);
            fgOutCtx.globalCompositeOperation = 'source-over';

            cache.fgMaskedSig = fgSig;
            cache.fgMaskedTip = t;
          }

          ctx.save();
          ctx.globalAlpha = colorAlpha;
          ctx.drawImage(buffers.fgMaskedColor, 0, 0);
          ctx.restore();
        }
      }
    }

    // 2. Render ink strokes on top
    if (visibility.showLines) {
      if (exactOriginalSketch) {
        if (
          visibility.showFg &&
          fgSketchP > 0 &&
          plan.fgSketchCanvas &&
          (fgSketchSegs.length > 0 || bgSketchP >= 0.999)
        ) {
          const t = renderSegmentedExactSketch(
            'std-fg',
            plan.fgSketchStrokes,
            fgSketchSegs,
            plan.fgSketchCanvas,
            fgSketchP >= 0.999
          );
          if (t) tip = t;
        }
        if (
          visibility.showBg &&
          bgSketchP > 0 &&
          plan.bgSketchCanvas &&
          (bgSketchSegs.length > 0 || fgSketchP >= 0.999)
        ) {
          const t = renderSegmentedExactSketch(
            'std-bg',
            plan.bgSketchStrokes,
            bgSketchSegs,
            plan.bgSketchCanvas,
            bgSketchP >= 0.999
          );
          if (t) tip = t;
        }
      } else if (fgSketchP >= 0.999 && bgSketchP >= 0.999) {
        if (settings.style === 'blueprint' || surface === 'chalkboard') {
          const inkAlpha = settings.style === 'colour' ? (customInkActive || useOriginalInk ? 0.85 : 0.55) : 0.95;
          ctx.save();
          ctx.globalAlpha = inkAlpha;
          if (visibility.showFg) {
            drawInkStrokesCached(
              ctx,
              'full-fg',
              width,
              height,
              plan.fgSketchStrokes,
              plan.fgSketchTotalLen,
              strokeColor,
              isCharcoal,
              useOriginalInk,
              isPencilMode,
              cache
            );
          }
          if (visibility.showBg) {
            drawInkStrokesCached(
              ctx,
              'full-bg',
              width,
              height,
              plan.bgSketchStrokes,
              plan.bgSketchTotalLen,
              strokeColor,
              isCharcoal,
              useOriginalInk,
              isPencilMode,
              cache
            );
          }
          ctx.restore();
        } else if (
          settings.style === 'pencil' ||
          settings.style === 'line-art' ||
          settings.style === 'charcoal' ||
          !visibility.showColor
        ) {
          if (visibility.showFg) {
            drawInkStrokesCached(
              ctx,
              'full-fg',
              width,
              height,
              plan.fgSketchStrokes,
              plan.fgSketchTotalLen,
              strokeColor,
              isCharcoal,
              useOriginalInk,
              isPencilMode,
              cache
            );
          }
          if (visibility.showBg) {
            drawInkStrokesCached(
              ctx,
              'full-bg',
              width,
              height,
              plan.bgSketchStrokes,
              plan.bgSketchTotalLen,
              strokeColor,
              isCharcoal,
              useOriginalInk,
              isPencilMode,
              cache
            );
          }
        } else {
          ctx.save();
          ctx.globalAlpha = useOriginalInk ? 0.88 : customInkActive ? 0.72 : 0.28;
          if (visibility.showFg) {
            drawInkStrokesCached(
              ctx,
              'full-fg',
              width,
              height,
              plan.fgSketchStrokes,
              plan.fgSketchTotalLen,
              strokeColor,
              isCharcoal,
              useOriginalInk,
              isPencilMode,
              cache
            );
          }
          if (visibility.showBg) {
            drawInkStrokesCached(
              ctx,
              'full-bg',
              width,
              height,
              plan.bgSketchStrokes,
              plan.bgSketchTotalLen,
              strokeColor,
              isCharcoal,
              useOriginalInk,
              isPencilMode,
              cache
            );
          }
          ctx.restore();
        }
      } else {
        if (visibility.showFg && fgSketchP > 0) {
          const t = renderSegmentedSketch(
            'ink-std-fg',
            plan.fgSketchStrokes,
            fgSketchSegs,
            strokeColor,
            isCharcoal,
            useOriginalInk,
            isPencilMode
          );
          if (t) tip = t;
        }
        if (visibility.showBg && bgSketchP > 0) {
          const t = renderSegmentedSketch(
            'ink-std-bg',
            plan.bgSketchStrokes,
            bgSketchSegs,
            strokeColor,
            isCharcoal,
            useOriginalInk,
            isPencilMode
          );
          if (t) tip = t;
        }
      }
    }

    // Determine tip during active color phase even when that layer is hidden
    if (activeSeg?.phase === 'color' && !tip) {
      if (activeSeg.layerId === 'bg-0') {
        const maskCtx = buffers.bgMask.getContext('2d')!;
        maskCtx.clearRect(0, 0, width, height);
        const t = renderSegmentedColorMask('col-std-bg', maskCtx, plan.bgColorStrokes, bgColorSegs);
        if (t) tip = t;
      } else {
        const maskCtx = buffers.fgMask.getContext('2d')!;
        maskCtx.clearRect(0, 0, width, height);
        const t = renderSegmentedColorMask('col-std-fg', maskCtx, plan.fgColorStrokes, fgColorSegs);
        if (t) tip = t;
      }
    }
  }

  drawPatternOverlay({
    ctx,
    width,
    height,
    pattern: activePattern,
    plan,
    surface,
    settings,
    activeSeg,
  });

  renderVideoThemeAndEffectOverlay({
    ctx,
    width,
    height,
    surface,
    timeSec,
    videoTheme: extras.videoTheme,
    videoEffect: extras.videoEffect,
    intensity: extras.videoEffectIntensity,
    tip,
  });

  if (extras.engagement?.subscribePopupEnabled !== false && activeSeg && activeSeg.phase !== 'outro') {
    renderSubscribePopupOverlay({
      ctx,
      width,
      height,
      surface,
      settings,
      segments,
      timeSec,
      buttonText: extras.engagement?.subscribePopupText,
      messageText: extras.engagement?.subscribePopupMessage,
    });
  }

  if (extras.engagement?.commentFullVideoPopupEnabled !== false && activeSeg && activeSeg.phase !== 'outro') {
    renderCommentFullVideoPopupOverlay({
      ctx,
      width,
      height,
      surface,
      settings,
      segments,
      timeSec,
      messageText: extras.engagement?.commentFullVideoPopupText,
      shortOnly: extras.engagement?.commentFullVideoPopupShortOnly !== false,
      subscribeEnabled: extras.engagement?.subscribePopupEnabled !== false,
    });
  }

  if (extras.watermark) {
    ctx.save();
    const fontSize = Math.max(12, Math.round(width / 62));
    ctx.font = `600 ${fontSize}px ui-sans-serif, system-ui, sans-serif`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = surface === 'chalkboard' || settings.style === 'blueprint'
      ? 'rgba(255,255,255,0.42)'
      : 'rgba(26,25,22,0.34)';
    ctx.fillText('WhiteboardAnimation.ai', width - Math.round(width * 0.025), height - Math.round(height * 0.025));
    ctx.restore();
  }

  if (activeSeg?.phase === 'outro') {
    const outroP = progressByClip[activeSeg.id] ?? 0;
    renderOutroCtaOverlay({
      ctx,
      width,
      height,
      surface,
      settings,
      ctaText:
        extras.engagement?.outroText ||
        'Like, Subscribe & Comment what you want me to draw next!',
      progress: outroP,
    });
    return { x: width * 0.85, y: height * 0.85, angle: 0, phase: 'done', active: false };
  }

  if (!activeSeg) {
    const outroSeg = segments.find((s) => s.phase === 'outro');
    if (outroSeg && timeSec >= outroSeg.endTime) {
      renderOutroCtaOverlay({
        ctx,
        width,
        height,
        surface,
        settings,
        ctaText:
          extras.engagement?.outroText ||
          'Like, Subscribe & Comment what you want me to draw next!',
        progress: 1,
      });
    }
    return { x: width * 0.85, y: height * 0.85, angle: 0, phase: 'done', active: false };
  }

  if (activeSeg.phase === 'hold') {
    if (activeSeg.brushGroupId !== undefined && activeSeg.brushColor) {
      const candidateStrokes = [...plan.fgColorStrokes, ...plan.bgColorStrokes].filter(
        (st) =>
          (st.brushGroupId ?? 0) === activeSeg!.brushGroupId &&
          (activeSeg!.subjectId === undefined || st.subjectId === activeSeg!.subjectId)
      );
      const startPt = candidateStrokes[0]?.points[0] || { x: width * 0.5, y: height * 0.5 };
      const u = Math.min(1, Math.max(0, (timeSec - activeSeg.startTime) / Math.max(0.001, activeSeg.duration)));
      const lift = Math.sin(u * Math.PI) * Math.max(10, width * 0.015);
      const subjOverride =
        activeSeg.subjectId !== undefined ? settings.objectColors?.[String(activeSeg.subjectId)] : undefined;
      const validOverride =
        subjOverride && /^#[0-9a-fA-F]{6}$/.test(subjOverride) ? subjOverride : undefined;
      return {
        x: startPt.x + lift * 0.25,
        y: startPt.y - lift,
        angle: -0.045 * Math.sin(u * Math.PI),
        phase: 'color',
        active: true,
        inkColor: validOverride || activeSeg.brushColor,
        brushSwapping: true,
        subjectId: activeSeg.subjectId,
      };
    }

    // Smoothly lift and glide the pencil/pen between consecutive objects or sketch steps
    const holdIdx = segments.findIndex((s) => s.id === activeSeg!.id);
    if (holdIdx >= 0) {
      const getSketchSegStrokes = (seg: TimelineClipSegment | undefined): InkStroke[] => {
        if (!seg || seg.phase !== 'sketch') return [];
        const base =
          seg.layerId === 'bg-0' ? plan.bgSketchStrokes : plan.fgSketchStrokes;
        return base.filter(
          (st) =>
            (seg.subjectId === undefined || st.subjectId === seg.subjectId) &&
            (seg.stepStage === undefined || (st.stepStage ?? 1) === seg.stepStage)
        );
      };

      let prevSeg: TimelineClipSegment | undefined;
      for (let i = holdIdx - 1; i >= 0; i--) {
        if (segments[i].phase === 'sketch') {
          prevSeg = segments[i];
          break;
        }
      }
      let nextSeg: TimelineClipSegment | undefined;
      for (let i = holdIdx + 1; i < segments.length; i++) {
        if (segments[i].phase === 'sketch') {
          nextSeg = segments[i];
          break;
        }
      }

      const prevStrokes = getSketchSegStrokes(prevSeg);
      const nextStrokes = getSketchSegStrokes(nextSeg);
      if (prevStrokes.length > 0 && nextStrokes.length > 0) {
        const lastS = prevStrokes[prevStrokes.length - 1];
        const fromPt = lastS.points[lastS.points.length - 1];
        const toPt = nextStrokes[0].points[0];
        const u = Math.min(1, Math.max(0, (timeSec - activeSeg.startTime) / Math.max(0.001, activeSeg.duration)));
        const ease = 0.5 - 0.5 * Math.cos(u * Math.PI);
        const lift = Math.sin(u * Math.PI) * Math.max(9, width * 0.014);
        return {
          x: fromPt.x + (toPt.x - fromPt.x) * ease,
          y: fromPt.y + (toPt.y - fromPt.y) * ease - lift,
          angle: -0.035 * Math.sin(u * Math.PI),
          phase: 'sketch',
          active: true,
          inkColor: strokeColor,
          brushSwapping: true,
        };
      }
    }

    return { x: width * 0.5, y: height * 0.5, angle: 0, phase: 'hold', active: false };
  }

  if (tip) {
    const subjOverride =
      activeSeg.phase === 'color' && activeSeg.subjectId !== undefined
        ? settings.objectColors?.[String(activeSeg.subjectId)]
        : undefined;
    const validOverride =
      subjOverride && /^#[0-9a-fA-F]{6}$/.test(subjOverride) ? subjOverride : undefined;
    return {
      x: tip.x,
      y: tip.y,
      angle: tip.angle,
      phase: activeSeg.phase,
      active: true,
      inkColor: validOverride || tip.inkColor,
      subjectId: activeSeg.subjectId,
    };
  }

  return { x: width * 0.5, y: height * 0.5, angle: 0, phase: activeSeg.phase, active: false };
}

export interface WireDrawingSettings {
  line_duration?: number;
  color_duration?: number;
  hold?: number;
  color_order?: string;
  strategy?: string;
  style?: DrawingSettings['style'];
  ink_threshold?: number;
  ink_color?: string;
  subject_radius?: number;
  hd_mode?: boolean;
  brush?: {
    seed?: number;
    size?: number;
    swing?: number;
  };
}

export function mapWireSettingsToDrawingSettings(wire?: WireDrawingSettings | null): DrawingSettings {
  const colorOrderMap: Record<string, DrawingSettings['colorOrder']> = {
    subject: 'subject',
    natural: 'subject',
    regions: 'subject',
    background: 'background',
    simultaneous: 'simultaneous',
    'per-subject': 'per-subject',
  };
  const strategyMap: Record<string, DrawingSettings['strategy']> = {
    'step-by-step': 'step-by-step',
    cohesion: 'cohesion',
    attention: 'cohesion',
    regions: 'cohesion',
    'nearest-path': 'nearest-path',
    sweep: 'sweep',
    baseline: 'sweep',
    'bottom-up': 'bottom-up',
    'left-to-right': 'left-to-right',
    'right-to-left': 'right-to-left',
    diagonal: 'diagonal',
    'center-out': 'center-out',
    'outside-in': 'outside-in',
    spiral: 'spiral',
    detail: 'detail',
    'fine-to-bold': 'fine-to-bold',
    organic: 'organic',
  };
  const allowedStyles: DrawingSettings['style'][] = [
    'pencil',
    'colour',
    'line-art',
    'blueprint',
    'wash',
    'charcoal',
  ];
  const resolvedStyle =
    wire?.style && allowedStyles.includes(wire.style) ? wire.style : 'pencil';
  const resolvedInkColor =
    typeof wire?.ink_color === 'string' &&
    (wire.ink_color === 'original' ||
      wire.ink_color === 'auto' ||
      /^#[0-9a-fA-F]{6}$/.test(wire.ink_color))
      ? wire.ink_color
      : 'original';

  return {
    style: resolvedStyle,
    colorOrder: colorOrderMap[wire?.color_order || 'subject'] || 'subject',
    lineDuration: Math.max(1, Math.min(600, wire?.line_duration ?? 12)),
    colorDuration: Math.max(1, Math.min(600, wire?.color_duration ?? 16)),
    hold: Math.max(0, Math.min(30, wire?.hold ?? 0.32)),
    strategy: strategyMap[wire?.strategy || 'step-by-step'] || 'step-by-step',
    inkThreshold:
      typeof wire?.ink_threshold === 'number'
        ? Math.max(0.15, Math.min(0.85, wire.ink_threshold))
        : 0.48,
    inkColor: resolvedInkColor,
    subjectRadius:
      typeof wire?.subject_radius === 'number'
        ? Math.max(0.25, Math.min(0.9, wire.subject_radius))
        : 0.52,
    hdMode: Boolean(wire?.hd_mode),
    brush: {
      seed: Math.round(wire?.brush?.seed ?? 17),
      size: Math.max(0.65, Math.min(1.65, wire?.brush?.size ?? 1)),
      swing: Math.max(0, Math.min(2, wire?.brush?.swing ?? 1)),
    },
  };
}

