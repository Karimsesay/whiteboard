import {
  ExportAspect,
  ExportResolution,
  HandStyle,
  SurfaceStyle,
  TipCursor,
} from '../types/studio';
import {
  FIXED_VIDEO_ASPECT,
  FIXED_VIDEO_HEIGHT,
  FIXED_VIDEO_WIDTH,
  TUTORIAL_PAPER_HEIGHT,
  TUTORIAL_PAPER_WIDTH,
} from './whiteboardEngine';

export interface TableExportLayout {
  isTable: boolean;
  aspect: ExportAspect;
  stageW: number;
  stageH: number;
  // 100% full-width & full-height Drawing Paper filling 1080x1920 edge-to-edge
  paperX: number;
  paperY: number;
  paperW: number;
  paperH: number;
  paperRadius: number;
  sidePad: number;
  vertPad: number;
  // Locked final export dimensions (always 1080x1920)
  outW: number;
  outH: number;
  crop: { sx: number; sy: number; sw: number; sh: number };
}

/**
 * Computes the fixed 1080x1920 (9:16) full-bleed stage layout:
 * - Drawing paper & output occupy 100% width & 100% height (0, 0, 1080, 1920)
 * - Zero side margins, zero rounded corners, and zero surrounding borders
 */
export function computeTableExportLayout(
  paperW: number,
  paperH: number,
  _aspect: ExportAspect,
  _resolution: ExportResolution,
  includeTable: boolean
): TableExportLayout {
  const rawW = paperW > 0 ? Math.round(paperW) : TUTORIAL_PAPER_WIDTH;
  const rawH = paperH > 0 ? Math.round(paperH) : TUTORIAL_PAPER_HEIGHT;
  const stageW = Math.max(320, rawW - (rawW % 2));
  const stageH = Math.max(320, rawH - (rawH % 2));
  const resolvedAspect: ExportAspect =
    stageW > stageH ? '16:9' : stageW === stageH ? '1:1' : FIXED_VIDEO_ASPECT;

  return {
    isTable: includeTable,
    aspect: resolvedAspect,
    stageW,
    stageH,
    paperX: 0,
    paperY: 0,
    paperW: stageW,
    paperH: stageH,
    paperRadius: 0,
    sidePad: 0,
    vertPad: 0,
    outW: stageW,
    outH: stageH,
    crop: { sx: 0, sy: 0, sw: stageW, sh: stageH },
  };
}

export function createTableBackdropCanvas(params: {
  layout: TableExportLayout;
  surface: SurfaceStyle;
  inkColor?: string;
  handStyle?: HandStyle;
}): HTMLCanvasElement {
  const { layout, surface } = params;
  const canvas = document.createElement('canvas');
  canvas.width = layout.stageW;
  canvas.height = layout.stageH;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const { stageW, stageH } = layout;
  const baseFill =
    surface === 'chalkboard'
      ? '#1B221F'
      : surface === 'wood'
      ? '#C28950'
      : surface === 'whiteboard'
      ? '#FFFFFF'
      : '#FAF8F3';

  ctx.fillStyle = baseFill;
  ctx.fillRect(0, 0, stageW, stageH);

  return canvas;
}

export function drawPaperSurfaceFrame(
  ctx: CanvasRenderingContext2D,
  layout: TableExportLayout,
  surface: SurfaceStyle
) {
  const { stageW, stageH, paperX, paperY, paperW, paperH, paperRadius } = layout;
  // Paper fills 100% edge-to-edge (0, 0, 1080, 1920): no surrounding margins or border strokes
  if (paperX <= 0 && paperY <= 0 && paperW >= stageW && paperH >= stageH) {
    return;
  }

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(paperX, paperY, paperW, paperH, paperRadius);
  if (surface === 'chalkboard') {
    ctx.strokeStyle = '#6B4828';
    ctx.lineWidth = 3.5;
  } else if (surface === 'wood') {
    ctx.strokeStyle = '#6E4523';
    ctx.lineWidth = 3.5;
  } else if (surface === 'whiteboard') {
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2.2;
  } else {
    ctx.strokeStyle = '#D8D1C2';
    ctx.lineWidth = 1.8;
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws a subtle dynamic studio lamp glow around the active drawing tip and a soft
 * ambient forearm/hand cast shadow across the paper and wooden table surface.
 */
export function drawDynamicTableLightingOnCanvas(
  ctx: CanvasRenderingContext2D,
  cursor: TipCursor,
  handStyle: HandStyle,
  canvasWidth: number,
  handSize = 1
) {
  if (!cursor.active) return;

  const clampedSize = Math.max(0.5, Math.min(2.5, handSize));
  const baseScale = Math.max(0.58, Math.min(1.22, canvasWidth / 1020)) * clampedSize;
  const isLeft = handStyle === 'left-marker';

  const haloRadius = Math.max(90, 175 * baseScale);
  const haloGrad = ctx.createRadialGradient(
    cursor.x - 16 * baseScale,
    cursor.y - 18 * baseScale,
    8 * baseScale,
    cursor.x,
    cursor.y,
    haloRadius
  );
  haloGrad.addColorStop(0, 'rgba(255, 250, 234, 0.085)');
  haloGrad.addColorStop(0.55, 'rgba(255, 246, 222, 0.03)');
  haloGrad.addColorStop(1, 'rgba(255, 246, 222, 0)');
  ctx.save();
  ctx.fillStyle = haloGrad;
  ctx.beginPath();
  ctx.arc(cursor.x, cursor.y, haloRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (handStyle === 'none' || handStyle === 'nib-only') return;

  const armSign = isLeft ? -1 : 1;
  const shadowCx = cursor.x + armSign * 135 * baseScale;
  const shadowCy = cursor.y + 150 * baseScale;
  const rx = 210 * baseScale;
  const ry = 105 * baseScale;
  const armAngle = isLeft ? -0.68 : 0.68;

  ctx.save();
  ctx.translate(shadowCx, shadowCy);
  ctx.rotate(armAngle);
  ctx.scale(1, ry / rx);
  const armShadow = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
  armShadow.addColorStop(0, 'rgba(24, 13, 4, 0.13)');
  armShadow.addColorStop(0.55, 'rgba(24, 13, 4, 0.065)');
  armShadow.addColorStop(1, 'rgba(24, 13, 4, 0)');
  ctx.fillStyle = armShadow;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
