import { CameraMotionMode, TipCursor } from '../types/studio';

export interface CameraTransform {
  scale: number;
  /** Translation in canvas pixels applied AFTER scaling around center */
  offsetX: number;
  offsetY: number;
}

export interface CameraState {
  scale: number;
  focusX: number;
  focusY: number;
}

/**
 * Smooth, edge-safe dynamic camera that gently zooms in toward the active drawing tip
 * during sketching/coloring and pulls back to show the full artwork during holds/reveals.
 */
export function computeCameraTransform(params: {
  mode: CameraMotionMode | undefined;
  cursor: TipCursor | null;
  timeSec: number;
  totalDuration: number;
  canvasWidth: number;
  canvasHeight: number;
  prevState?: CameraState;
  dtSec?: number;
}): { transform: CameraTransform; nextState: CameraState } {
  const {
    mode = 'off',
    cursor,
    timeSec,
    totalDuration,
    canvasWidth,
    canvasHeight,
    prevState,
    dtSec = 1 / 30,
  } = params;

  const centerX = canvasWidth * 0.5;
  const centerY = canvasHeight * 0.5;

  if (mode === 'off') {
    const restState: CameraState = { scale: 1, focusX: centerX, focusY: centerY };
    return {
      transform: { scale: 1, offsetX: 0, offsetY: 0 },
      nextState: restState,
    };
  }

  const maxZoom = mode === 'cinematic' ? 1.32 : 1.15;
  const leadInSec = 0.7;
  const pullBackOutSec = 1.6;
  const isDrawingPhase =
    cursor?.active && (cursor.phase === 'sketch' || cursor.phase === 'color');
  const nearEnd = totalDuration > 3 && timeSec >= totalDuration - pullBackOutSec;
  const nearStart = timeSec < leadInSec;

  let targetScale = 1;
  let targetFocusX = centerX;
  let targetFocusY = centerY;

  if (isDrawingPhase && !nearStart && !nearEnd && cursor) {
    targetScale = maxZoom;
    // Slight breathing zoom modulation for natural camera operator feel
    if (mode === 'cinematic') {
      targetScale += Math.sin(timeSec * 0.55) * 0.035;
    }
    const followStrength = mode === 'cinematic' ? 0.72 : 0.48;
    targetFocusX = centerX + (cursor.x - centerX) * followStrength;
    targetFocusY = centerY + (cursor.y - centerY) * followStrength;
  }

  const state = prevState ?? { scale: 1, focusX: centerX, focusY: centerY };
  const clampedDt = Math.max(0.008, Math.min(0.12, dtSec));
  // Smooth exponential damping so camera never jerks between strokes
  const speed = isDrawingPhase && !nearEnd ? 3.2 : 2.6;
  const alpha = 1 - Math.exp(-speed * clampedDt);

  const nextScale = state.scale + (targetScale - state.scale) * alpha;
  const rawFocusX = state.focusX + (targetFocusX - state.focusX) * alpha;
  const rawFocusY = state.focusY + (targetFocusY - state.focusY) * alpha;

  // Strictly clamp focus point so zoomed canvas NEVER reveals empty borders outside [0..width, 0..height]
  const halfViewW = canvasWidth / (2 * Math.max(1, nextScale));
  const halfViewH = canvasHeight / (2 * Math.max(1, nextScale));
  const clampedFocusX =
    halfViewW >= centerX
      ? centerX
      : Math.max(halfViewW, Math.min(canvasWidth - halfViewW, rawFocusX));
  const clampedFocusY =
    halfViewH >= centerY
      ? centerY
      : Math.max(halfViewH, Math.min(canvasHeight - halfViewH, rawFocusY));

  const nextState: CameraState = {
    scale: Math.abs(nextScale - 1) < 0.002 ? 1 : nextScale,
    focusX: clampedFocusX,
    focusY: clampedFocusY,
  };

  return {
    transform: {
      scale: nextState.scale,
      offsetX: (centerX - nextState.focusX) * nextState.scale,
      offsetY: (centerY - nextState.focusY) * nextState.scale,
    },
    nextState,
  };
}

/**
 * Applies a CameraTransform around the canvas center before drawing.
 */
export function applyCameraTransformToContext(
  ctx: CanvasRenderingContext2D,
  transform: CameraTransform,
  width: number,
  height: number
): void {
  if (Math.abs(transform.scale - 1) < 0.001 && Math.abs(transform.offsetX) < 0.5 && Math.abs(transform.offsetY) < 0.5) {
    return;
  }
  const cx = width * 0.5;
  const cy = height * 0.5;
  ctx.translate(cx + transform.offsetX, cy + transform.offsetY);
  ctx.scale(transform.scale, transform.scale);
  ctx.translate(-cx, -cy);
}
