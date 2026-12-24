import { KidsSavedArtwork, KidsShapeType } from './kidsTypes';

const KIDS_GALLERY_KEY = 'whiteboardanimation_kids_gallery_v1';

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (clean.length !== 6) return [30, 41, 59];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

/**
 * Scanline flood fill on a paint canvas, respecting an optional outline mask
 * (e.g. black cartoon outlines on a separate overlay canvas) so fills stop cleanly at outlines.
 */
export function floodFillCanvas(
  ctx: CanvasRenderingContext2D,
  startX: number,
  startY: number,
  fillHex: string,
  outlineMask?: ImageData | null,
  tolerance = 36
): boolean {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  const sx = Math.floor(startX);
  const sy = Math.floor(startY);
  if (sx < 0 || sy < 0 || sx >= width || sy >= height) return false;

  const [fillR, fillG, fillB] = hexToRgb(fillHex);
  const img = ctx.getImageData(0, 0, width, height);
  const data = img.data;
  const mask = outlineMask?.data;

  const isBarrier = (idx: number): boolean => {
    if (!mask) return false;
    // Any semi-opaque outline pixel (>= 90 alpha) acts as a solid wall
    return mask[idx + 3] >= 90;
  };

  const startIdx = (sy * width + sx) * 4;
  if (isBarrier(startIdx)) return false;

  const targetR = data[startIdx];
  const targetG = data[startIdx + 1];
  const targetB = data[startIdx + 2];
  const targetA = data[startIdx + 3];

  // Already same color
  if (
    Math.abs(targetR - fillR) <= 4 &&
    Math.abs(targetG - fillG) <= 4 &&
    Math.abs(targetB - fillB) <= 4 &&
    targetA >= 250
  ) {
    return false;
  }

  const visited = new Uint8Array(width * height);

  const matchesTarget = (pIdx: number): boolean => {
    const idx = pIdx * 4;
    if (isBarrier(idx)) return false;
    return (
      Math.abs(data[idx] - targetR) <= tolerance &&
      Math.abs(data[idx + 1] - targetG) <= tolerance &&
      Math.abs(data[idx + 2] - targetB) <= tolerance &&
      Math.abs(data[idx + 3] - targetA) <= tolerance
    );
  };

  const paintPixel = (pIdx: number) => {
    const idx = pIdx * 4;
    data[idx] = fillR;
    data[idx + 1] = fillG;
    data[idx + 2] = fillB;
    data[idx + 3] = 255;
  };

  const stack: number[] = [sy * width + sx];

  while (stack.length > 0) {
    const pos = stack.pop()!;
    if (visited[pos]) continue;

    let x = pos % width;
    const y = (pos - x) / width;

    // Walk to the leftmost matching unvisited pixel on this row
    while (x > 0 && !visited[y * width + (x - 1)] && matchesTarget(y * width + (x - 1))) {
      x--;
    }

    let spanUp = false;
    let spanDown = false;

    while (x < width) {
      const p = y * width + x;
      if (visited[p] || !matchesTarget(p)) break;

      visited[p] = 1;
      paintPixel(p);

      if (y > 0) {
        const up = (y - 1) * width + x;
        const upMatch = !visited[up] && matchesTarget(up);
        if (!spanUp && upMatch) {
          stack.push(up);
          spanUp = true;
        } else if (spanUp && !upMatch) {
          spanUp = false;
        }
      }

      if (y < height - 1) {
        const down = (y + 1) * width + x;
        const downMatch = !visited[down] && matchesTarget(down);
        if (!spanDown && downMatch) {
          stack.push(down);
          spanDown = true;
        } else if (spanDown && !downMatch) {
          spanDown = false;
        }
      }

      x++;
    }
  }

  // Soften 1px fringe right underneath anti-aliased outline edges so no white halo remains
  if (mask) {
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const p = y * width + x;
        const idx = p * 4;
        if (!visited[p] && mask[idx + 3] > 0 && mask[idx + 3] < 245) {
          if (
            visited[p - 1] ||
            visited[p + 1] ||
            visited[p - width] ||
            visited[p + width]
          ) {
            paintPixel(p);
          }
        }
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  return true;
}

export function drawShapeStamp(
  ctx: CanvasRenderingContext2D,
  shape: KidsShapeType,
  cx: number,
  cy: number,
  size: number,
  colorHex: string,
  filled = true
) {
  const half = size / 2;
  ctx.save();
  ctx.fillStyle = colorHex;
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = Math.max(3, Math.round(size * 0.065));
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  ctx.beginPath();
  if (shape === 'circle') {
    ctx.arc(cx, cy, half, 0, Math.PI * 2);
  } else if (shape === 'oval') {
    ctx.ellipse(cx, cy, half * 1.22, half * 0.78, 0, 0, Math.PI * 2);
  } else if (shape === 'square') {
    ctx.roundRect(cx - half, cy - half, size, size, Math.max(6, size * 0.14));
  } else if (shape === 'triangle') {
    ctx.moveTo(cx, cy - half);
    ctx.lineTo(cx + half, cy + half * 0.85);
    ctx.lineTo(cx - half, cy + half * 0.85);
    ctx.closePath();
  } else if (shape === 'star') {
    const outerR = half * 1.05;
    const innerR = half * 0.45;
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const angle = (i * Math.PI) / 5 - Math.PI / 2;
      const x = cx + Math.cos(angle) * r;
      const y = cy + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  } else if (shape === 'heart') {
    const hs = half * 0.95;
    const topY = cy - hs * 0.35;
    ctx.moveTo(cx, cy + hs * 0.88);
    ctx.bezierCurveTo(cx - hs * 1.35, cy + hs * 0.1, cx - hs * 0.95, topY - hs * 0.65, cx, topY + hs * 0.2);
    ctx.bezierCurveTo(cx + hs * 0.95, topY - hs * 0.65, cx + hs * 1.35, cy + hs * 0.1, cx, cy + hs * 0.88);
    ctx.closePath();
  }

  if (filled) {
    ctx.fill();
  }
  ctx.stroke();
  ctx.restore();
}

export function drawCrayonDab(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  colorHex: string
) {
  const [r, g, b] = hexToRgb(colorHex);
  ctx.save();
  ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.72)`;
  const grains = Math.max(10, Math.round(radius * 1.6));
  for (let i = 0; i < grains; i++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.sqrt(Math.random()) * radius;
    const gx = x + Math.cos(angle) * dist;
    const gy = y + Math.sin(angle) * dist;
    const gr = Math.max(1.2, radius * (0.12 + Math.random() * 0.16));
    ctx.beginPath();
    ctx.arc(gx, gy, gr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function loadKidsGallery(): KidsSavedArtwork[] {
  try {
    const raw = localStorage.getItem(KIDS_GALLERY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveKidsGallery(items: KidsSavedArtwork[]): boolean {
  try {
    localStorage.setItem(KIDS_GALLERY_KEY, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}
