import {
  DrawingProject,
  ExportAspect,
  ExportFormat,
  ExportFps,
  ExportQualityPreset,
  ExportResolution,
  ScriptCue,
} from '../types/studio';
import {
  analyzeImageToPlan,
  buildTimelineSegments,
  loadImageElement,
} from './whiteboardEngine';
import {
  ExportVideoResult,
  exportAnimationVideo,
  normalizeExportSpeed,
} from './exporter';
import { parseScriptToCues } from './scriptEngine';

export interface BatchExportOptions {
  format: ExportFormat | 'layers-zip';
  resolution: ExportResolution;
  aspect: ExportAspect;
  fps: ExportFps;
  quality: ExportQualityPreset;
  speed?: number | 'project';
  includeHand: boolean;
  includeTable: boolean;
  includeMusic: boolean;
  includeVoiceover?: boolean;
  includeSketchSound?: boolean;
  includeCaptions: boolean;
  customBgHex?: string;
}

export type BatchItemStatus =
  | 'queued'
  | 'analyzing'
  | 'rendering'
  | 'completed'
  | 'error'
  | 'cancelled';

export interface BatchExportItemResult extends ExportVideoResult {
  durationSec: number;
}

export function sanitizeExportFileBase(title: string): string {
  const cleaned = title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'whiteboard-animation';
}

export function resolveBatchProjectSpeed(
  project: DrawingProject,
  speed?: number | 'project'
): number {
  if (speed === 'project') {
    return normalizeExportSpeed(project.playback.speed || 1);
  }
  return normalizeExportSpeed(speed ?? 1);
}

export function computeEstimatedProjectDurationSec(
  project: DrawingProject,
  speed?: number | 'project'
): number {
  const s = project.settings;
  const hasColorPhase =
    s.style !== 'pencil' &&
    s.style !== 'line-art' &&
    s.style !== 'blueprint' &&
    s.style !== 'charcoal';
  const base =
    (Number(s.lineDuration) || 0) +
    (hasColorPhase ? Number(s.colorDuration) || 0 : 0) +
    (Number(s.hold) || 0) +
    (project.engagement?.showResultFirst !== false
      ? Number(project.engagement?.resultPreviewDurationSec) || 2.0
      : 0) +
    (project.engagement?.introEnabled ? Number(project.engagement.introDurationSec) || 2.5 : 0) +
    (project.engagement?.outroEnabled ? Number(project.engagement.outroDurationSec) || 3.2 : 0);
  const resolvedSpeed = resolveBatchProjectSpeed(project, speed);
  return Math.max(0.5, base / resolvedSpeed);
}

export async function exportProjectHeadless(
  project: DrawingProject,
  options: BatchExportOptions,
  callbacks: {
    onStage?: (stage: 'analyzing' | 'rendering') => void;
    onProgress?: (pct: number) => void;
    signal?: AbortSignal;
    autoDownload?: boolean;
  }
): Promise<BatchExportItemResult> {
  const { onStage, onProgress, signal, autoDownload = true } = callbacks;

  if (signal?.aborted) {
    throw new DOMException('Batch export cancelled', 'AbortError');
  }

  onStage?.('analyzing');
  onProgress?.(0);

  const img = await loadImageElement(project.imageUrl);
  if (signal?.aborted) {
    throw new DOMException('Batch export cancelled', 'AbortError');
  }

  const plan = analyzeImageToPlan(img, project.settings);
  if (signal?.aborted) {
    throw new DOMException('Batch export cancelled', 'AbortError');
  }

  const { segments, totalDuration } = buildTimelineSegments(
    plan,
    project.settings,
    project.engagement
  );
  const sketchSegments = segments.filter((seg) => seg.phase === 'sketch');
  const sketchEndSec =
    sketchSegments.length > 0
      ? sketchSegments[sketchSegments.length - 1].endTime
      : totalDuration * 0.55;

  const shouldRenderCaptions =
    options.includeCaptions &&
    Boolean(project.script?.text?.trim()) &&
    project.script?.showCaptions !== false;

  const scriptCues: ScriptCue[] =
    shouldRenderCaptions && project.script
      ? parseScriptToCues(project.script.text, totalDuration, {
          script: project.script,
          sketchEndSec,
        })
      : [];

  const effectiveScript =
    shouldRenderCaptions && project.script
      ? project.script
      : project.script
      ? { ...project.script, showCaptions: false }
      : undefined;

  onStage?.('rendering');

  const resolvedSpeed = resolveBatchProjectSpeed(project, options.speed);

  const result = await exportAnimationVideo({
    plan,
    segments,
    settings: project.settings,
    surface: project.playback.surface,
    ledgerStyle: project.playback.ledgerStyle,
    surfaceTexture: project.playback.surfaceTexture,
    surfaceTextureIntensity: project.playback.surfaceTextureIntensity,
    templateLineColor: project.playback.templateLineColor,
    templateLineOpacity: project.playback.templateLineOpacity,
    customBgHex: options.customBgHex || '#FAF8F3',
    handStyle: project.playback.handStyle,
    handColor: project.playback.handColor,
    handSize: project.playback.handSize,
    resolution: options.resolution,
    aspect: options.aspect,
    format: options.format,
    fps: options.fps,
    quality: options.quality,
    exportSpeed: resolvedSpeed,
    includeHand: options.includeHand,
    includeTable:
      project.playback.surface !== 'transparent' &&
      options.format !== 'layers-zip' &&
      options.includeTable,
    includeMusic: options.includeMusic,
    music: project.music,
    includeVoiceover: options.includeVoiceover ?? true,
    voiceover: project.voiceover,
    includeSketchSound:
      options.includeSketchSound ?? (project.playback.sketchSoundEnabled !== false),
    sketchSoundVolume: project.playback.sketchSoundVolume ?? 0.65,
    sketchSoundTimbre:
      !project.playback.sketchSoundTimbre || project.playback.sketchSoundTimbre === 'auto'
        ? 'agent'
        : project.playback.sketchSoundTimbre,
    sfx: project.playback.sfx,
    videoTheme: project.playback.videoTheme,
    videoEffect: project.playback.videoEffect,
    videoEffectIntensity: project.playback.videoEffectIntensity,
    engagement: project.engagement,
    script: effectiveScript,
    scriptCues,
    visibility: project.layerVisibility,
    filename: sanitizeExportFileBase(project.title),
    autoDownload,
    onProgress: (pct) => {
      onProgress?.(Math.max(0, Math.min(100, pct)));
    },
    signal,
  });

  return {
    ...result,
    durationSec: totalDuration / resolvedSpeed,
  };
}
