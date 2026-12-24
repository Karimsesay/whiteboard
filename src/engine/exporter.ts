import JSZip from 'jszip';
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { ArrayBufferTarget as WebmArrayBufferTarget, Muxer as WebmMuxer } from 'webm-muxer';
import {
  CameraMotionMode,
  DrawingPlan,
  DrawingSettings,
  EngagementSettings,
  ExportAspect,
  ExportBackground,
  ExportFormat,
  ExportFps,
  ExportQualityPreset,
  ExportResolution,
  HandDirection,
  HandStyle,
  HeadlessExportChoice,
  LayerTiming,
  LayerVisibility,
  LedgerBookStyle,
  MusicSettings,
  PaintTool,
  ScriptCue,
  ScriptSettings,
  SketchSoundTimbre,
  SoundEffectSettings,
  StillImageFormat,
  SurfaceStyle,
  SurfaceTexture,
  TimelineClipSegment,
  VideoEffect,
  VideoTheme,
  VoiceoverSettings,
} from '../types/studio';
import { getAudioBlob } from '../utils/audioStore';
import {
  applyCameraTransformToContext,
  CameraState,
  CameraTransform,
  computeCameraTransform,
} from './cameraRig';
import { drawHandCursorOnCanvas, preloadHandAssets } from './handOverlay';
import { drawScriptCaptionOnCanvas, parseScriptToCues } from './scriptEngine';
import { renderSketchAudioBuffer } from './sketchAudio';
import {
  computeTableExportLayout,
  createTableBackdropCanvas,
  drawDynamicTableLightingOnCanvas,
  drawPaperSurfaceFrame,
  TableExportLayout,
} from './tableBackdrop';
import {
  createScratchBuffers,
  FIXED_VIDEO_ASPECT,
  FIXED_VIDEO_HEIGHT,
  FIXED_VIDEO_WIDTH,
  renderAnimationFrame,
  resolveStrokeColor,
} from './whiteboardEngine';

export interface ExportVideoOptions {
  plan: DrawingPlan;
  segments: TimelineClipSegment[];
  settings: DrawingSettings;
  surface: SurfaceStyle;
  ledgerStyle?: LedgerBookStyle;
  surfaceTexture?: SurfaceTexture;
  surfaceTextureIntensity?: number;
  templateLineColor?: string;
  templateLineOpacity?: number;
  customBgHex?: string;
  handStyle: HandStyle;
  handColor?: string;
  handSize?: number;
  paintTool?: PaintTool;
  cameraMotion?: CameraMotionMode;
  resolution: ExportResolution;
  aspect?: ExportAspect;
  format?: ExportFormat | 'layers-zip';
  fps: ExportFps;
  quality?: ExportQualityPreset;
  exportSpeed?: number;
  includeHand: boolean;
  includeTable?: boolean;
  includeMusic?: boolean;
  music?: MusicSettings;
  includeVoiceover?: boolean;
  voiceover?: VoiceoverSettings;
  includeSketchSound?: boolean;
  sketchSoundVolume?: number;
  sketchSoundTimbre?: SketchSoundTimbre;
  sfx?: SoundEffectSettings;
  videoTheme?: VideoTheme;
  videoEffect?: VideoEffect;
  videoEffectIntensity?: number;
  engagement?: EngagementSettings;
  script?: ScriptSettings;
  scriptCues?: ScriptCue[];
  visibility?: LayerVisibility;
  filename: string;
  autoDownload?: boolean;
  onProgress: (pct: number) => void;
  signal?: AbortSignal;
}

export function normalizeExportSpeed(speed?: number): number {
  if (typeof speed !== 'number' || !Number.isFinite(speed)) return 1;
  return Math.max(0.25, Math.min(4, Math.round(speed * 100) / 100));
}

function scaleSegmentsForSpeed(
  segments: TimelineClipSegment[],
  speed: number
): TimelineClipSegment[] {
  if (Math.abs(speed - 1) < 0.001) return segments;
  return segments.map((seg) => ({
    ...seg,
    startTime: seg.startTime / speed,
    endTime: seg.endTime / speed,
    duration: seg.duration / speed,
  }));
}

function scaleScriptCuesForSpeed(
  cues: ScriptCue[],
  speed: number
): ScriptCue[] {
  if (Math.abs(speed - 1) < 0.001) return cues;
  return cues.map((cue) => ({
    ...cue,
    startTime: cue.startTime / speed,
    endTime: cue.endTime / speed,
  }));
}

export interface ExportVideoResult {
  fileName: string;
  blob: Blob;
  bytes: number;
  downloadUrl: string;
  mimeType: string;
}

export interface ExportStillResult {
  fileName: string;
  downloadUrl: string;
}

export function downloadDataUrl(url: string, filename: string) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  downloadDataUrl(url, filename);
  setTimeout(() => URL.revokeObjectURL(url), 8000);
}

export function computeCropRect(
  srcW: number,
  srcH: number,
  aspect: ExportAspect
): { sx: number; sy: number; sw: number; sh: number } {
  if (aspect === 'original') {
    return { sx: 0, sy: 0, sw: srcW, sh: srcH };
  }
  const targetRatio = aspect === '16:9' ? 16 / 9 : aspect === '9:16' ? 9 / 16 : 1;
  const srcRatio = srcW / srcH;

  if (srcRatio > targetRatio) {
    const sw = Math.max(2, Math.round(srcH * targetRatio));
    const sx = Math.round((srcW - sw) / 2);
    return { sx, sy: 0, sw, sh: srcH };
  }
  const sh = Math.max(2, Math.round(srcW / targetRatio));
  const sy = Math.round((srcH - sh) / 2);
  return { sx: 0, sy, sw: srcW, sh };
}

export function computeTargetDimensions(
  srcW: number,
  srcH: number,
  _aspect: ExportAspect,
  _resolution: ExportResolution
): { outW: number; outH: number; crop: { sx: number; sy: number; sw: number; sh: number } } {
  // Video canvas & export resolution are permanently locked to 1080x1920 (9:16 YouTube Shorts)
  return {
    outW: FIXED_VIDEO_WIDTH,
    outH: FIXED_VIDEO_HEIGHT,
    crop: { sx: 0, sy: 0, sw: Math.max(2, srcW), sh: Math.max(2, srcH) },
  };
}

export function buildHeadlessFilename(params: {
  title: string;
  drawingId: string;
  background: ExportBackground;
  format: ExportFormat;
  aspect: ExportAspect;
  resolution: ExportResolution;
}): string {
  const safeTitle =
    params.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'drawing';

  const parts: string[] = [safeTitle, params.drawingId];
  if (params.background !== 'paper') {
    parts.push(params.background);
  }
  parts.push(params.format);
  parts.push(FIXED_VIDEO_ASPECT.replace(':', 'x'));
  parts.push('1080x1920');

  const ext =
    params.format === 'png' || params.background === 'layers'
      ? 'zip'
      : params.format === 'mp4'
      ? 'mp4'
      : 'webm';

  return `${parts.join('-')}.${ext}`;
}

export function isMp4RecordingSupported(): boolean {
  if (typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined') {
    return true;
  }
  if (typeof MediaRecorder === 'undefined') return false;
  return [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=avc1.4d002a',
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4',
  ].some((m) => MediaRecorder.isTypeSupported(m));
}

export function resolveVideoBitrate(
  _resolution: ExportResolution,
  quality: ExportQualityPreset = 'standard'
): { videoBitsPerSecond: number; audioBitsPerSecond: number } {
  // Always encode at 1080x1920 high-quality Shorts bitrates
  if (quality === 'high') {
    return {
      videoBitsPerSecond: 8_500_000,
      audioBitsPerSecond: 160_000,
    };
  }
  return {
    videoBitsPerSecond: 4_800_000,
    audioBitsPerSecond: 128_000,
  };
}

export function estimateVideoSizeBytes(
  durationSec: number,
  resolution: ExportResolution,
  quality: ExportQualityPreset = 'standard',
  hasAudio = false
): number {
  const { videoBitsPerSecond, audioBitsPerSecond } = resolveVideoBitrate(resolution, quality);
  const totalBps = videoBitsPerSecond + (hasAudio ? audioBitsPerSecond : 0);
  // Whiteboard animations compress well (~55% of target VBR ceiling on average)
  return Math.max(40_000, Math.round(((totalBps * Math.max(1, durationSec)) / 8) * 0.55));
}

export function canShareVideoFile(blob: Blob, fileName: string, mimeType?: string): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
  if (typeof File === 'undefined') return false;
  if (typeof navigator.canShare !== 'function') return true;
  try {
    const file = new File([blob], fileName, { type: mimeType || blob.type || 'video/mp4' });
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export async function shareVideoFile(params: {
  blob: Blob;
  fileName: string;
  title: string;
  mimeType?: string;
}): Promise<'shared' | 'unsupported'> {
  if (!canShareVideoFile(params.blob, params.fileName, params.mimeType)) {
    return 'unsupported';
  }
  const file = new File([params.blob], params.fileName, {
    type: params.mimeType || params.blob.type || 'video/mp4',
  });
  await navigator.share({
    title: params.title,
    text: `Whiteboard animation: ${params.title}`,
    files: [file],
  });
  return 'shared';
}

function pickVideoMimeType(
  format: 'mp4' | 'webm',
  hasAudio: boolean
): { mimeType: string; actualExt: 'mp4' | 'webm' } {
  if (format === 'mp4') {
    const mp4Candidates = hasAudio
      ? [
          'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
          'video/mp4;codecs=avc1.4d002a,mp4a.40.2',
          'video/mp4;codecs=avc1.42E01E,opus',
          'video/mp4',
        ]
      : [
          'video/mp4;codecs=avc1.42E01E',
          'video/mp4;codecs=avc1.4d002a',
          'video/mp4',
        ];
    const mp4Match = mp4Candidates.find((m) => MediaRecorder.isTypeSupported(m));
    if (mp4Match) return { mimeType: mp4Match, actualExt: 'mp4' };
  }
  const webmCandidates = hasAudio
    ? [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm;codecs=vp9',
        'video/webm',
      ]
    : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  const webmMatch = webmCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';
  return { mimeType: webmMatch, actualExt: 'webm' };
}

function buildActiveScriptCueKey(cues: ScriptCue[] | undefined, timeSec: number): string {
  if (!cues || cues.length === 0) return '';
  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    if (timeSec >= c.startTime && timeSec <= c.endTime) {
      return `${i}:${c.text}`;
    }
  }
  return '';
}

function buildPrebakedTutorialStageBackdrop(params: {
  plan: DrawingPlan;
  layout: TableExportLayout;
  surface: SurfaceStyle;
  inkColor?: string;
  handStyle: HandStyle;
}): HTMLCanvasElement {
  return createTableBackdropCanvas({
    layout: params.layout,
    surface: params.surface,
    inkColor: params.inkColor,
    handStyle: params.handStyle,
  });
}

function composeTutorialStageFrame(params: {
  outCtx: CanvasRenderingContext2D;
  workCanvas: HTMLCanvasElement;
  backdropCanvas: HTMLCanvasElement | null;
  layout: TableExportLayout;
  plan: DrawingPlan;
  settings: DrawingSettings;
  surface: SurfaceStyle;
  handStyle: HandStyle;
  handColor?: string;
  handSize?: number;
  paintTool?: PaintTool;
  sprayTimeSec?: number;
  handDirection?: HandDirection;
  handTilt?: number;
  trace?: boolean;
  includeHand: boolean;
  transparentMode: boolean;
  cursor: ReturnType<typeof renderAnimationFrame>;
  cameraTransform?: CameraTransform;
}) {
  const { outCtx, workCanvas, backdropCanvas, layout, plan, cursor, cameraTransform } = params;
  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';

  const hasCamera =
    cameraTransform &&
    (Math.abs(cameraTransform.scale - 1) > 0.001 ||
      Math.abs(cameraTransform.offsetX) > 0.5 ||
      Math.abs(cameraTransform.offsetY) > 0.5);

  if (params.transparentMode) {
    outCtx.clearRect(0, 0, layout.outW, layout.outH);
    outCtx.drawImage(workCanvas, layout.paperX, layout.paperY, layout.paperW, layout.paperH);
    if (params.includeHand || params.trace) {
      outCtx.save();
      outCtx.translate(layout.paperX, layout.paperY);
      const sx = layout.paperW / Math.max(1, plan.width);
      const sy = layout.paperH / Math.max(1, plan.height);
      if (sx !== 1 || sy !== 1) outCtx.scale(sx, sy);
      drawHandCursorOnCanvas(
        outCtx,
        cursor,
        params.includeHand ? params.handStyle : 'none',
        plan.width,
        {
          handSize: params.handSize ?? 1,
          paintTool: params.paintTool,
          sprayTimeSec: params.sprayTimeSec,
          handDirection: params.handDirection,
          handTilt: params.handTilt,
          trace: params.trace,
          inkColor: cursor.inkColor || resolveStrokeColor(params.settings, params.surface),
          handColor: params.handColor,
          canvasHeight: plan.height,
        }
      );
      outCtx.restore();
    }
    return;
  }

  if (layout.paperRadius > 0 || layout.paperX > 0 || layout.paperY > 0) {
    if (backdropCanvas) {
      outCtx.drawImage(backdropCanvas, 0, 0, layout.outW, layout.outH);
    } else {
      outCtx.fillStyle = '#FFFFFF';
      outCtx.fillRect(0, 0, layout.outW, layout.outH);
    }
    outCtx.save();
    outCtx.beginPath();
    outCtx.roundRect(layout.paperX, layout.paperY, layout.paperW, layout.paperH, layout.paperRadius);
    outCtx.clip();
    if (hasCamera) {
      outCtx.save();
      outCtx.translate(layout.paperX, layout.paperY);
      applyCameraTransformToContext(outCtx, cameraTransform!, layout.paperW, layout.paperH);
      outCtx.drawImage(workCanvas, 0, 0, layout.paperW, layout.paperH);
      outCtx.restore();
    } else {
      outCtx.drawImage(workCanvas, layout.paperX, layout.paperY, layout.paperW, layout.paperH);
    }
    outCtx.restore();
    drawPaperSurfaceFrame(outCtx, layout, params.surface);
  } else {
    if (hasCamera) {
      outCtx.save();
      applyCameraTransformToContext(outCtx, cameraTransform!, layout.outW, layout.outH);
      outCtx.drawImage(workCanvas, 0, 0, layout.outW, layout.outH);
      outCtx.restore();
    } else {
      outCtx.drawImage(workCanvas, 0, 0, layout.outW, layout.outH);
    }
  }

  if (params.includeHand || params.trace) {
    const effectiveHandSize = params.handSize ?? 1;
    outCtx.save();
    if (hasCamera) {
      outCtx.beginPath();
      outCtx.roundRect(layout.paperX, layout.paperY, layout.paperW, layout.paperH, layout.paperRadius);
      outCtx.clip();
    }
    outCtx.translate(layout.paperX, layout.paperY);
    if (hasCamera) {
      applyCameraTransformToContext(outCtx, cameraTransform!, layout.paperW, layout.paperH);
    }
    const sx = layout.paperW / Math.max(1, plan.width);
    const sy = layout.paperH / Math.max(1, plan.height);
    if (sx !== 1 || sy !== 1) outCtx.scale(sx, sy);

    if (params.includeHand) {
      drawDynamicTableLightingOnCanvas(
        outCtx,
        cursor,
        params.handStyle,
        plan.width,
        effectiveHandSize
      );
    }
    drawHandCursorOnCanvas(
      outCtx,
      cursor,
      params.includeHand ? params.handStyle : 'none',
      plan.width,
      {
        handSize: effectiveHandSize,
        paintTool: params.paintTool,
        sprayTimeSec: params.sprayTimeSec,
        handDirection: params.handDirection,
        handTilt: params.handTilt,
        trace: params.trace,
        inkColor: cursor.inkColor || resolveStrokeColor(params.settings, params.surface),
        handColor: params.handColor,
        canvasHeight: plan.height,
      }
    );
    outCtx.restore();
  }
}

async function encodeCanvasRangeWithWebCodecs(params: {
  plan: DrawingPlan;
  segments: TimelineClipSegment[];
  settings: DrawingSettings;
  surface: SurfaceStyle;
  ledgerStyle?: LedgerBookStyle;
  surfaceTexture?: SurfaceTexture;
  surfaceTextureIntensity?: number;
  templateLineColor?: string;
  templateLineOpacity?: number;
  customBgHex?: string;
  handStyle: HandStyle;
  handColor?: string;
  handSize?: number;
  paintTool?: PaintTool;
  handDirection?: HandDirection;
  handTilt?: number;
  cameraMotion?: CameraMotionMode;
  trace?: boolean;
  watermark?: boolean;
  aspect: ExportAspect;
  resolution: ExportResolution;
  format: 'mp4' | 'webm';
  fps: ExportFps;
  quality?: ExportQualityPreset;
  includeHand: boolean;
  includeTable?: boolean;
  includeMusic?: boolean;
  music?: MusicSettings;
  includeVoiceover?: boolean;
  voiceover?: VoiceoverSettings;
  voiceoverPlaybackRate?: number;
  includeSketchSound?: boolean;
  sketchSoundVolume?: number;
  sketchSoundTimbre?: SketchSoundTimbre;
  sfx?: SoundEffectSettings;
  videoTheme?: VideoTheme;
  videoEffect?: VideoEffect;
  videoEffectIntensity?: number;
  engagement?: EngagementSettings;
  script?: ScriptSettings;
  scriptCues?: ScriptCue[];
  visibility: LayerVisibility;
  startSec: number;
  endSec: number;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; actualExt: 'mp4' | 'webm'; mimeType: string } | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return null;
  }

  const targetFormat = params.format;
  // WebCodecs VideoFrame alpha transparency is only reliably preserved via MediaRecorder WebM
  if (targetFormat === 'webm' && params.surface === 'transparent') {
    return null;
  }

  const useTable = Boolean(params.includeTable) && params.surface !== 'transparent';
  const renderSurface: SurfaceStyle =
    params.surface === 'transparent' ? 'paper' : params.surface;
  const layout = computeTableExportLayout(
    params.plan.width,
    params.plan.height,
    FIXED_VIDEO_ASPECT,
    '1080p',
    useTable
  );
  const { outW, outH } = layout;
  const { videoBitsPerSecond, audioBitsPerSecond } = resolveVideoBitrate(
    '1080p',
    params.quality ?? 'standard'
  );

  interface VideoCand {
    codec: string;
    mp4Codec?: 'avc' | 'vp9' | 'av1';
    webmCodec?: string;
    avcFormat?: 'avc';
  }

  const videoCandidates: VideoCand[] =
    targetFormat === 'webm'
      ? [
          { codec: 'vp09.00.10.08', webmCodec: 'V_VP9' },
          { codec: 'vp8', webmCodec: 'V_VP8' },
          { codec: 'av01.0.04M.08', webmCodec: 'V_AV1' },
        ]
      : [
          { codec: 'avc1.42E01E', mp4Codec: 'avc', avcFormat: 'avc' },
          { codec: 'avc1.4d002a', mp4Codec: 'avc', avcFormat: 'avc' },
          { codec: 'avc1.64002a', mp4Codec: 'avc', avcFormat: 'avc' },
          { codec: 'avc1.420028', mp4Codec: 'avc', avcFormat: 'avc' },
          { codec: 'avc1.42001f', mp4Codec: 'avc', avcFormat: 'avc' },
          { codec: 'vp09.00.10.08', mp4Codec: 'vp9' },
          { codec: 'av01.0.04M.08', mp4Codec: 'av1' },
        ];

  let selectedVideo: {
    config: VideoEncoderConfig;
    mp4Codec?: 'avc' | 'vp9' | 'av1';
    webmCodec?: string;
  } | null = null;

  // Prefer hardware acceleration + realtime latency mode for fastest throughput, then fall back cleanly
  const modeProfiles: Array<Partial<VideoEncoderConfig>> = [
    { hardwareAcceleration: 'prefer-hardware', latencyMode: 'realtime' },
    { latencyMode: 'realtime' },
    {},
  ];

  for (const profile of modeProfiles) {
    if (selectedVideo) break;
    for (const cand of videoCandidates) {
      const config: VideoEncoderConfig = {
        codec: cand.codec,
        width: outW,
        height: outH,
        bitrate: videoBitsPerSecond,
        framerate: params.fps,
        ...profile,
        ...(cand.avcFormat ? { avc: { format: cand.avcFormat } } : {}),
      };
      try {
        const support = await VideoEncoder.isConfigSupported(config);
        if (support.supported) {
          selectedVideo = {
            config: {
              ...(support.config ?? config),
              ...(cand.avcFormat ? { avc: { format: cand.avcFormat } } : {}),
            },
            mp4Codec: cand.mp4Codec,
            webmCodec: cand.webmCodec,
          };
          break;
        }
      } catch {
        // Try next codec candidate
      }
    }
  }

  if (!selectedVideo) {
    return null;
  }

  const totalSpan = Math.max(0.25, params.endSec - params.startSec);
  const shouldMixMusic =
    Boolean(params.includeMusic) &&
    Boolean(params.music) &&
    !params.music!.muted &&
    params.music!.volume > 0;
  const shouldMixVoice =
    params.includeVoiceover !== false &&
    Boolean(params.voiceover) &&
    !params.voiceover!.muted &&
    params.voiceover!.volume > 0;
  const shouldMixSketch =
    params.includeSketchSound !== false &&
    ((params.sfx?.markerEnabled !== false &&
      (params.sfx?.markerVolume ?? params.sketchSoundVolume ?? 0.65) > 0.01) ||
      (Boolean(params.sfx?.pageTurnEnabled) &&
        params.sfx?.pageTurnPreset !== 'none' &&
        (params.sfx?.pageTurnVolume ?? 0.72) > 0.01) ||
      (Boolean(params.sfx?.clickEnabled) &&
        params.sfx?.clickPreset !== 'none' &&
        (params.sfx?.clickVolume ?? 0.65) > 0.01));

  let renderedAudio: AudioBuffer | null = null;
  let selectedAudio: {
    config: AudioEncoderConfig;
    mp4Codec?: 'aac' | 'opus';
    webmCodec?: string;
    channels: number;
    sampleRate: number;
  } | null = null;

  if (
    (shouldMixMusic || shouldMixVoice || shouldMixSketch) &&
    typeof AudioEncoder !== 'undefined' &&
    typeof AudioData !== 'undefined' &&
    typeof OfflineAudioContext !== 'undefined'
  ) {
    let tempCtx: AudioContext | null = null;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

      const [musicBlob, voiceBlob] = await Promise.all([
        shouldMixMusic && params.music ? getAudioBlob(params.music.id) : Promise.resolve(null),
        shouldMixVoice && params.voiceover
          ? getAudioBlob(params.voiceover.id)
          : Promise.resolve(null),
      ]);

      let decodedMusic: AudioBuffer | null = null;
      let decodedVoice: AudioBuffer | null = null;
      if ((musicBlob || voiceBlob) && AudioCtx) {
        tempCtx = new AudioCtx();
        decodedMusic = musicBlob
          ? await tempCtx.decodeAudioData(await musicBlob.arrayBuffer())
          : null;
        decodedVoice = voiceBlob
          ? await tempCtx.decodeAudioData(await voiceBlob.arrayBuffer())
          : null;
        await tempCtx.close().catch(() => {});
        tempCtx = null;
      }

      if (decodedMusic || decodedVoice || shouldMixSketch) {
        const targetSampleRate = 48000;
        const channels = Math.min(
          2,
          Math.max(
            1,
            decodedMusic?.numberOfChannels || 1,
            decodedVoice?.numberOfChannels || 1,
            shouldMixSketch ? 2 : 1
          )
        );
        const audioCandidates: Array<{
          codec: string;
          mp4Codec?: 'aac' | 'opus';
          webmCodec?: string;
        }> =
          targetFormat === 'webm'
            ? [{ codec: 'opus', webmCodec: 'A_OPUS' }]
            : [
                { codec: 'mp4a.40.2', mp4Codec: 'aac' },
                { codec: 'opus', mp4Codec: 'opus' },
              ];

        for (const ac of audioCandidates) {
          const config: AudioEncoderConfig = {
            codec: ac.codec,
            numberOfChannels: channels,
            sampleRate: targetSampleRate,
            bitrate: audioBitsPerSecond,
          };
          try {
            const support = await AudioEncoder.isConfigSupported(config);
            if (support.supported) {
              selectedAudio = {
                config: support.config ?? config,
                mp4Codec: ac.mp4Codec,
                webmCodec: ac.webmCodec,
                channels,
                sampleRate: targetSampleRate,
              };
              break;
            }
          } catch {
            // Try next audio codec
          }
        }

        if (selectedAudio) {
          const totalSamples = Math.max(1, Math.ceil(totalSpan * targetSampleRate));
          const offlineCtx = new OfflineAudioContext(channels, totalSamples, targetSampleRate);
          let scheduledAny = false;

          if (decodedMusic && decodedMusic.duration > 0 && params.music) {
            const musicGain = offlineCtx.createGain();
            musicGain.gain.value = Math.max(0, Math.min(1, params.music.volume));
            musicGain.connect(offlineCtx.destination);

            const musicSrc = offlineCtx.createBufferSource();
            musicSrc.buffer = decodedMusic;
            musicSrc.loop = Boolean(params.music.loop);
            musicSrc.connect(musicGain);

            const trackPos = Math.max(0, (params.music.startOffsetSec || 0) + params.startSec);
            if (params.music.loop) {
              musicSrc.start(0, trackPos % decodedMusic.duration);
              scheduledAny = true;
            } else if (trackPos < decodedMusic.duration) {
              musicSrc.start(0, trackPos);
              scheduledAny = true;
            }
          }

          if (decodedVoice && decodedVoice.duration > 0 && params.voiceover) {
            const voiceRate = normalizeExportSpeed(params.voiceoverPlaybackRate);
            const voiceGain = offlineCtx.createGain();
            voiceGain.gain.value = Math.max(0, Math.min(1, params.voiceover.volume));
            voiceGain.connect(offlineCtx.destination);

            const voiceSrc = offlineCtx.createBufferSource();
            voiceSrc.buffer = decodedVoice;
            voiceSrc.playbackRate.value = voiceRate;
            voiceSrc.loop = false;
            voiceSrc.connect(voiceGain);

            const voiceDelay = Math.max(0, (params.voiceover.startOffsetSec || 0) / voiceRate);
            if (params.startSec >= voiceDelay) {
              const voiceOffset = (params.startSec - voiceDelay) * voiceRate;
              if (voiceOffset < decodedVoice.duration) {
                voiceSrc.start(0, voiceOffset);
                scheduledAny = true;
              }
            } else {
              const when = voiceDelay - params.startSec;
              if (when < totalSpan) {
                voiceSrc.start(when, 0);
                scheduledAny = true;
              }
            }
          }

          if (shouldMixSketch) {
            const sketchBuf = renderSketchAudioBuffer({
              plan: params.plan,
              segments: params.segments,
              settings: params.settings,
              surface: renderSurface,
              handStyle: params.handStyle,
              startSec: params.startSec,
              endSec: params.endSec,
              sampleRate: targetSampleRate,
              channels,
              volume: params.sketchSoundVolume ?? 0.65,
              timbre: params.sketchSoundTimbre,
              sfx: params.sfx,
              audioContext: offlineCtx,
            });
            if (sketchBuf) {
              const sketchSrc = offlineCtx.createBufferSource();
              sketchSrc.buffer = sketchBuf;
              sketchSrc.connect(offlineCtx.destination);
              sketchSrc.start(0);
              scheduledAny = true;
            }
          }

          if (scheduledAny) {
            renderedAudio = await offlineCtx.startRendering();
          } else {
            selectedAudio = null;
          }
        }
      }
    } catch {
      if (tempCtx) {
        await tempCtx.close().catch(() => {});
      }
      renderedAudio = null;
      selectedAudio = null;
    }
  }

  if (params.includeHand && params.handStyle !== 'none' && params.handStyle !== 'nib-only') {
    await preloadHandAssets();
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d', { alpha: false })!;
  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';

  const workCanvas = document.createElement('canvas');
  workCanvas.width = params.plan.width;
  workCanvas.height = params.plan.height;
  const workCtx = workCanvas.getContext('2d')!;
  workCtx.imageSmoothingEnabled = true;
  workCtx.imageSmoothingQuality = 'high';
  const buffers = createScratchBuffers(params.plan.width, params.plan.height);

  const tableBackdropCanvas = buildPrebakedTutorialStageBackdrop({
    plan: params.plan,
    layout,
    surface: renderSurface,
    inkColor: params.settings.inkColor,
    handStyle: params.handStyle,
  });

  const mp4Muxer =
    targetFormat === 'mp4'
      ? new Muxer({
          target: new ArrayBufferTarget(),
          video: {
            codec: selectedVideo.mp4Codec!,
            width: outW,
            height: outH,
            frameRate: params.fps,
          },
          ...(selectedAudio && renderedAudio && selectedAudio.mp4Codec
            ? {
                audio: {
                  codec: selectedAudio.mp4Codec,
                  numberOfChannels: selectedAudio.channels,
                  sampleRate: selectedAudio.sampleRate,
                },
              }
            : {}),
          fastStart: 'in-memory',
          firstTimestampBehavior: 'offset',
        })
      : null;

  const webmMuxer =
    targetFormat === 'webm'
      ? new WebmMuxer({
          target: new WebmArrayBufferTarget(),
          video: {
            codec: selectedVideo.webmCodec!,
            width: outW,
            height: outH,
            frameRate: params.fps,
          },
          ...(selectedAudio && renderedAudio && selectedAudio.webmCodec
            ? {
                audio: {
                  codec: selectedAudio.webmCodec,
                  numberOfChannels: selectedAudio.channels,
                  sampleRate: selectedAudio.sampleRate,
                },
              }
            : {}),
          firstTimestampBehavior: 'offset',
        })
      : null;

  let encoderError: Error | null = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      if (mp4Muxer) mp4Muxer.addVideoChunk(chunk, meta);
      else if (webmMuxer) webmMuxer.addVideoChunk(chunk, meta);
    },
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });
  videoEncoder.configure(selectedVideo.config);

  let audioEncoder: AudioEncoder | null = null;
  if (selectedAudio && renderedAudio) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => {
        if (mp4Muxer) mp4Muxer.addAudioChunk(chunk, meta);
        else if (webmMuxer) webmMuxer.addAudioChunk(chunk, meta);
      },
      error: (err) => {
        encoderError = err instanceof Error ? err : new Error(String(err));
      },
    });
    audioEncoder.configure(selectedAudio.config);
  }

  const totalFrames = Math.max(2, Math.ceil(totalSpan * params.fps) + 1);
  const frameDurationUs = Math.round(1_000_000 / params.fps);
  const lastSegEndSec =
    params.segments.length > 0 ? params.segments[params.segments.length - 1].endTime : 0;

  let hasRenderedFrame = false;
  let prevRenderTime = -1;
  let prevCueKey = '';
  let lastYieldAt = performance.now();
  let lastReportedPct = -1;
  let camState: CameraState | undefined;

  try {
    for (let i = 0; i < totalFrames; i++) {
      if (params.signal?.aborted) {
        throw new Error('Export cancelled');
      }
      if (encoderError) throw encoderError;

      const renderTime = params.startSec + i / params.fps;
      const cueKey = buildActiveScriptCueKey(params.scriptCues, renderTime);
      const isStaticTrailingHold =
        hasRenderedFrame &&
        prevRenderTime > lastSegEndSec + 0.002 &&
        renderTime > lastSegEndSec + 0.002 &&
        cueKey === prevCueKey &&
        (!params.cameraMotion || params.cameraMotion === 'off');

      if (!isStaticTrailingHold) {
        const cursor = renderAnimationFrame(
          workCtx,
          params.plan,
          params.segments,
          params.settings,
          renderSurface,
          'animation',
          renderTime,
          buffers,
          params.visibility,
          {
            customBgHex: params.customBgHex,
            watermark: params.watermark,
            ledgerStyle: params.ledgerStyle,
            surfaceTexture: params.surfaceTexture,
            surfaceTextureIntensity: params.surfaceTextureIntensity,
            templateLineColor: params.templateLineColor,
            templateLineOpacity: params.templateLineOpacity,
            videoTheme: params.videoTheme,
            videoEffect: params.videoEffect,
            videoEffectIntensity: params.videoEffectIntensity,
            engagement: params.engagement,
          }
        );

        const camStep = computeCameraTransform({
          mode: params.cameraMotion,
          cursor,
          timeSec: renderTime,
          totalDuration: params.endSec,
          canvasWidth: layout.paperW,
          canvasHeight: layout.paperH,
          prevState: camState,
          dtSec: 1 / params.fps,
        });
        camState = camStep.nextState;

        composeTutorialStageFrame({
          outCtx,
          workCanvas,
          backdropCanvas: tableBackdropCanvas,
          layout,
          plan: params.plan,
          settings: params.settings,
          surface: renderSurface,
          handStyle: params.handStyle,
          handColor: params.handColor,
          handSize: params.handSize,
          paintTool: params.paintTool,
          sprayTimeSec: renderTime,
          handDirection: params.handDirection,
          handTilt: params.handTilt,
          trace: params.trace,
          includeHand: params.includeHand,
          transparentMode: false,
          cursor,
          cameraTransform: camStep.transform,
        });

        if (params.script && params.scriptCues && params.scriptCues.length > 0) {
          drawScriptCaptionOnCanvas(
            outCtx,
            outW,
            outH,
            renderSurface,
            params.settings,
            params.script,
            params.scriptCues,
            renderTime,
            params.customBgHex
          );
        }

        hasRenderedFrame = true;
      }

      prevRenderTime = renderTime;
      prevCueKey = cueKey;

      while (videoEncoder.encodeQueueSize > 20) {
        if (params.signal?.aborted) throw new Error('Export cancelled');
        if (encoderError) throw encoderError;
        await new Promise((r) => setTimeout(r, 4));
      }

      const frame = new VideoFrame(outCanvas, {
        timestamp: i * frameDurationUs,
        duration: frameDurationUs,
      });
      videoEncoder.encode(frame, { keyFrame: i % (params.fps * 2) === 0 });
      frame.close();

      const now = performance.now();
      if (now - lastYieldAt >= 24 || i === totalFrames - 1) {
        const pct = Math.min(92, Math.round(((i + 1) / totalFrames) * 92));
        if (pct !== lastReportedPct) {
          params.onProgress?.(pct);
          lastReportedPct = pct;
        }
        await new Promise((r) => setTimeout(r, 0));
        lastYieldAt = performance.now();
      }
    }

    if (audioEncoder && renderedAudio && selectedAudio) {
      const { channels, sampleRate } = selectedAudio;
      const chunkFrames = 1024;
      const totalSamples = renderedAudio.length;
      for (let offset = 0; offset < totalSamples; offset += chunkFrames) {
        if (params.signal?.aborted) throw new Error('Export cancelled');
        if (encoderError) throw encoderError;
        while (audioEncoder.encodeQueueSize > 16) {
          await new Promise((r) => setTimeout(r, 4));
        }

        const count = Math.min(chunkFrames, totalSamples - offset);
        const planar = new Float32Array(count * channels);
        for (let ch = 0; ch < channels; ch++) {
          const channelData = renderedAudio.getChannelData(
            Math.min(ch, renderedAudio.numberOfChannels - 1)
          );
          planar.set(channelData.subarray(offset, offset + count), ch * count);
        }

        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate,
          numberOfFrames: count,
          numberOfChannels: channels,
          timestamp: Math.round((offset / sampleRate) * 1_000_000),
          data: planar,
        });
        audioEncoder.encode(audioData);
        audioData.close();
      }
    }

    await videoEncoder.flush();
    if (audioEncoder) {
      await audioEncoder.flush();
    }
    if (encoderError) throw encoderError;

    if (mp4Muxer) {
      mp4Muxer.finalize();
      params.onProgress?.(100);
      return {
        blob: new Blob([mp4Muxer.target.buffer], { type: 'video/mp4' }),
        actualExt: 'mp4',
        mimeType: 'video/mp4',
      };
    }

    webmMuxer!.finalize();
    params.onProgress?.(100);
    return {
      blob: new Blob([webmMuxer!.target.buffer], { type: 'video/webm' }),
      actualExt: 'webm',
      mimeType: 'video/webm',
    };
  } finally {
    try {
      if (videoEncoder.state !== 'closed') videoEncoder.close();
    } catch {
      // Ignore close errors
    }
    if (audioEncoder) {
      try {
        if (audioEncoder.state !== 'closed') audioEncoder.close();
      } catch {
        // Ignore close errors
      }
    }
  }
}

async function recordCanvasRangeToBlob(params: {
  plan: DrawingPlan;
  segments: TimelineClipSegment[];
  settings: DrawingSettings;
  surface: SurfaceStyle;
  ledgerStyle?: LedgerBookStyle;
  surfaceTexture?: SurfaceTexture;
  surfaceTextureIntensity?: number;
  templateLineColor?: string;
  templateLineOpacity?: number;
  customBgHex?: string;
  handStyle: HandStyle;
  handColor?: string;
  handSize?: number;
  paintTool?: PaintTool;
  handDirection?: HandDirection;
  handTilt?: number;
  cameraMotion?: CameraMotionMode;
  trace?: boolean;
  watermark?: boolean;
  aspect: ExportAspect;
  resolution: ExportResolution;
  format: 'mp4' | 'webm';
  fps: ExportFps;
  quality?: ExportQualityPreset;
  includeHand: boolean;
  includeTable?: boolean;
  includeMusic?: boolean;
  music?: MusicSettings;
  includeVoiceover?: boolean;
  voiceover?: VoiceoverSettings;
  voiceoverPlaybackRate?: number;
  includeSketchSound?: boolean;
  sketchSoundVolume?: number;
  sketchSoundTimbre?: SketchSoundTimbre;
  sfx?: SoundEffectSettings;
  videoTheme?: VideoTheme;
  videoEffect?: VideoEffect;
  videoEffectIntensity?: number;
  engagement?: EngagementSettings;
  script?: ScriptSettings;
  scriptCues?: ScriptCue[];
  visibility: LayerVisibility;
  startSec: number;
  endSec: number;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; actualExt: 'mp4' | 'webm'; mimeType: string }> {
  if (
    params.format === 'mp4' ||
    (params.format === 'webm' && params.surface !== 'transparent')
  ) {
    try {
      const encodedResult = await encodeCanvasRangeWithWebCodecs(params);
      if (encodedResult) return encodedResult;
    } catch (err) {
      if (err instanceof Error && err.message === 'Export cancelled') {
        throw err;
      }
      // Fall back to MediaRecorder if WebCodecs encoding is unsupported or fails
    }
  }

  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Video recording is not supported in this browser.');
  }

  const transparentWebm = params.format === 'webm' && params.surface === 'transparent';
  const useTable = Boolean(params.includeTable) && !transparentWebm;
  const renderSurface: SurfaceStyle =
    !transparentWebm && params.surface === 'transparent' ? 'paper' : params.surface;
  const layout = computeTableExportLayout(
    params.plan.width,
    params.plan.height,
    FIXED_VIDEO_ASPECT,
    '1080p',
    useTable
  );
  const { outW, outH } = layout;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d')!;
  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';

  const workCanvas = document.createElement('canvas');
  workCanvas.width = params.plan.width;
  workCanvas.height = params.plan.height;
  const workCtx = workCanvas.getContext('2d')!;
  workCtx.imageSmoothingEnabled = true;
  workCtx.imageSmoothingQuality = 'high';
  const buffers = createScratchBuffers(params.plan.width, params.plan.height);

  const tableBackdropCanvas = transparentWebm
    ? null
    : buildPrebakedTutorialStageBackdrop({
        plan: params.plan,
        layout,
        surface: renderSurface,
        inkColor: params.settings.inkColor,
        handStyle: params.handStyle,
      });

  if (params.includeHand && params.handStyle !== 'none' && params.handStyle !== 'nib-only') {
    await preloadHandAssets();
  }

  let audioCtx: AudioContext | null = null;
  let audioSource: AudioBufferSourceNode | null = null;
  let decodedAudio: AudioBuffer | null = null;
  let voiceSource: AudioBufferSourceNode | null = null;
  let decodedVoice: AudioBuffer | null = null;
  let sketchSource: AudioBufferSourceNode | null = null;
  let decodedSketch: AudioBuffer | null = null;
  let audioTracks: MediaStreamTrack[] = [];

  const shouldMixAudio =
    Boolean(params.includeMusic) &&
    Boolean(params.music) &&
    !params.music!.muted &&
    params.music!.volume > 0;
  const shouldMixVoice =
    params.includeVoiceover !== false &&
    Boolean(params.voiceover) &&
    !params.voiceover!.muted &&
    params.voiceover!.volume > 0;
  const shouldMixSketch =
    params.includeSketchSound !== false &&
    ((params.sfx?.markerEnabled !== false &&
      (params.sfx?.markerVolume ?? params.sketchSoundVolume ?? 0.65) > 0.01) ||
      (Boolean(params.sfx?.pageTurnEnabled) &&
        params.sfx?.pageTurnPreset !== 'none' &&
        (params.sfx?.pageTurnVolume ?? 0.72) > 0.01) ||
      (Boolean(params.sfx?.clickEnabled) &&
        params.sfx?.clickPreset !== 'none' &&
        (params.sfx?.clickVolume ?? 0.65) > 0.01));

  if (shouldMixAudio || shouldMixVoice || shouldMixSketch) {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const [audioBlob, voiceBlob] = await Promise.all([
          shouldMixAudio && params.music ? getAudioBlob(params.music.id) : Promise.resolve(null),
          shouldMixVoice && params.voiceover
            ? getAudioBlob(params.voiceover.id)
            : Promise.resolve(null),
        ]);
        if (audioBlob || voiceBlob || shouldMixSketch) {
          audioCtx = new AudioCtx();
          if (audioCtx.state === 'suspended') {
            await audioCtx.resume().catch(() => {});
          }
          const dest = audioCtx.createMediaStreamDestination();

          if (audioBlob && params.music) {
            const buf = await audioBlob.arrayBuffer();
            decodedAudio = await audioCtx.decodeAudioData(buf);
            const gainNode = audioCtx.createGain();
            gainNode.gain.value = Math.max(0, Math.min(1, params.music.volume));
            audioSource = audioCtx.createBufferSource();
            audioSource.buffer = decodedAudio;
            audioSource.loop = Boolean(params.music.loop);
            audioSource.connect(gainNode);
            gainNode.connect(dest);
          }

          if (voiceBlob && params.voiceover) {
            const vBuf = await voiceBlob.arrayBuffer();
            decodedVoice = await audioCtx.decodeAudioData(vBuf);
            const voiceGain = audioCtx.createGain();
            voiceGain.gain.value = Math.max(0, Math.min(1, params.voiceover.volume));
            voiceSource = audioCtx.createBufferSource();
            voiceSource.buffer = decodedVoice;
            voiceSource.playbackRate.value = normalizeExportSpeed(params.voiceoverPlaybackRate);
            voiceSource.loop = false;
            voiceSource.connect(voiceGain);
            voiceGain.connect(dest);
          }

          if (shouldMixSketch) {
            decodedSketch = renderSketchAudioBuffer({
              plan: params.plan,
              segments: params.segments,
              settings: params.settings,
              surface: renderSurface,
              handStyle: params.handStyle,
              startSec: params.startSec,
              endSec: params.endSec,
              sampleRate: audioCtx.sampleRate,
              channels: 2,
              volume: params.sketchSoundVolume ?? 0.65,
              timbre: params.sketchSoundTimbre,
              sfx: params.sfx,
              audioContext: audioCtx,
            });
            if (decodedSketch) {
              sketchSource = audioCtx.createBufferSource();
              sketchSource.buffer = decodedSketch;
              sketchSource.connect(dest);
            }
          }

          audioTracks = dest.stream.getAudioTracks();
        }
      }
    } catch {
      if (audioCtx) {
        await audioCtx.close().catch(() => {});
        audioCtx = null;
      }
      audioSource = null;
      decodedAudio = null;
      voiceSource = null;
      decodedVoice = null;
      sketchSource = null;
      decodedSketch = null;
      audioTracks = [];
    }
  }

  const canvasStream = outCanvas.captureStream(params.fps);
  const combinedStream =
    audioTracks.length > 0
      ? new MediaStream([...canvasStream.getVideoTracks(), ...audioTracks])
      : canvasStream;

  let { mimeType, actualExt } = pickVideoMimeType(params.format, audioTracks.length > 0);
  let recorder: MediaRecorder;
  const { videoBitsPerSecond, audioBitsPerSecond } = resolveVideoBitrate(
    params.resolution,
    params.quality ?? 'standard'
  );

  try {
    recorder = new MediaRecorder(combinedStream, {
      mimeType,
      videoBitsPerSecond,
      ...(audioTracks.length > 0 ? { audioBitsPerSecond } : {}),
    });
  } catch {
    // Fallback to WebM with audio if MP4 container rejects audio track in this browser
    const fallback = pickVideoMimeType('webm', audioTracks.length > 0);
    mimeType = fallback.mimeType;
    actualExt = fallback.actualExt;
    try {
      recorder = new MediaRecorder(combinedStream, {
        mimeType,
        videoBitsPerSecond,
        ...(audioTracks.length > 0 ? { audioBitsPerSecond } : {}),
      });
    } catch {
      // Last-resort fallback without audio track if browser MediaRecorder forbids combined tracks
      const videoOnly = pickVideoMimeType(params.format, false);
      mimeType = videoOnly.mimeType;
      actualExt = videoOnly.actualExt;
      recorder = new MediaRecorder(canvasStream, {
        mimeType,
        videoBitsPerSecond,
      });
    }
  }

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const stoppedPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || mimeType }));
    recorder.onerror = (e) => reject(e);
  });

  const totalSpan = Math.max(0.25, params.endSec - params.startSec);
  const frameIntervalMs = 1000 / params.fps;

  try {
    recorder.start(400);

    if (audioSource && decodedAudio && decodedAudio.duration > 0) {
      const trackPos = Math.max(0, (params.music?.startOffsetSec || 0) + params.startSec);
      if (params.music?.loop) {
        audioSource.start(0, trackPos % decodedAudio.duration);
      } else if (trackPos < decodedAudio.duration) {
        audioSource.start(0, trackPos);
      }
    }

    if (voiceSource && decodedVoice && decodedVoice.duration > 0 && audioCtx && params.voiceover) {
      const voiceRate = normalizeExportSpeed(params.voiceoverPlaybackRate);
      const voiceDelay = Math.max(0, (params.voiceover.startOffsetSec || 0) / voiceRate);
      if (params.startSec >= voiceDelay) {
        const voiceOffset = (params.startSec - voiceDelay) * voiceRate;
        if (voiceOffset < decodedVoice.duration) {
          voiceSource.start(0, voiceOffset);
        }
      } else {
        const when = audioCtx.currentTime + (voiceDelay - params.startSec);
        voiceSource.start(when, 0);
      }
    }

    if (sketchSource && decodedSketch) {
      sketchSource.start(0);
    }

    let elapsedSec = 0;
    let camState: CameraState | undefined;
    while (elapsedSec <= totalSpan) {
      if (params.signal?.aborted) {
        if (recorder.state !== 'inactive') recorder.stop();
        throw new Error('Export cancelled');
      }

      const tStart = performance.now();
      const renderTime = params.startSec + elapsedSec;

      const cursor = renderAnimationFrame(
        workCtx,
        params.plan,
        params.segments,
        params.settings,
        renderSurface,
        'animation',
        renderTime,
        buffers,
        params.visibility,
        {
          customBgHex: params.customBgHex,
          watermark: params.watermark,
          ledgerStyle: params.ledgerStyle,
          surfaceTexture: params.surfaceTexture,
          surfaceTextureIntensity: params.surfaceTextureIntensity,
          templateLineColor: params.templateLineColor,
          templateLineOpacity: params.templateLineOpacity,
          videoTheme: params.videoTheme,
          videoEffect: params.videoEffect,
          videoEffectIntensity: params.videoEffectIntensity,
          engagement: params.engagement,
        }
      );

      const camStep = computeCameraTransform({
        mode: params.cameraMotion,
        cursor,
        timeSec: renderTime,
        totalDuration: params.endSec,
        canvasWidth: layout.paperW,
        canvasHeight: layout.paperH,
        prevState: camState,
        dtSec: 1 / params.fps,
      });
      camState = camStep.nextState;

      composeTutorialStageFrame({
        outCtx,
        workCanvas,
        backdropCanvas: tableBackdropCanvas,
        layout,
        plan: params.plan,
        settings: params.settings,
        surface: renderSurface,
        handStyle: params.handStyle,
        handColor: params.handColor,
        handSize: params.handSize,
        paintTool: params.paintTool,
        sprayTimeSec: renderTime,
        handDirection: params.handDirection,
        handTilt: params.handTilt,
        trace: params.trace,
        includeHand: params.includeHand,
        transparentMode: transparentWebm,
        cursor,
        cameraTransform: camStep.transform,
      });

      if (params.script && params.scriptCues && params.scriptCues.length > 0) {
        drawScriptCaptionOnCanvas(
          outCtx,
          outW,
          outH,
          renderSurface,
          params.settings,
          params.script,
          params.scriptCues,
          renderTime,
          params.customBgHex
        );
      }

      params.onProgress?.(Math.min(99, Math.round((elapsedSec / totalSpan) * 100)));

      elapsedSec += 1 / params.fps;
      const renderElapsed = performance.now() - tStart;
      const waitMs = Math.max(4, frameIntervalMs - renderElapsed);
      await new Promise((r) => setTimeout(r, waitMs));
    }

    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    const blob = await stoppedPromise;
    params.onProgress?.(100);
    return { blob, actualExt, mimeType: blob.type || mimeType };
  } finally {
    if (audioSource) {
      try {
        audioSource.stop();
      } catch {
        // Ignore if not started or already stopped
      }
      try {
        audioSource.disconnect();
      } catch {
        // Ignore
      }
    }
    if (voiceSource) {
      try {
        voiceSource.stop();
      } catch {
        // Ignore if not started or already stopped
      }
      try {
        voiceSource.disconnect();
      } catch {
        // Ignore
      }
    }
    if (sketchSource) {
      try {
        sketchSource.stop();
      } catch {
        // Ignore if not started or already stopped
      }
      try {
        sketchSource.disconnect();
      } catch {
        // Ignore
      }
    }
    if (audioCtx) {
      await audioCtx.close().catch(() => {});
    }
    canvasStream.getTracks().forEach((t) => t.stop());
    audioTracks.forEach((t) => t.stop());
  }
}

async function renderPngSequenceZip(params: {
  plan: DrawingPlan;
  segments: TimelineClipSegment[];
  settings: DrawingSettings;
  surface: SurfaceStyle;
  ledgerStyle?: LedgerBookStyle;
  surfaceTexture?: SurfaceTexture;
  surfaceTextureIntensity?: number;
  templateLineColor?: string;
  templateLineOpacity?: number;
  customBgHex?: string;
  handStyle: HandStyle;
  handColor?: string;
  handSize?: number;
  handDirection?: HandDirection;
  handTilt?: number;
  trace?: boolean;
  watermark?: boolean;
  aspect: ExportAspect;
  resolution: ExportResolution;
  fps: ExportFps;
  includeHand: boolean;
  includeTable?: boolean;
  videoTheme?: VideoTheme;
  videoEffect?: VideoEffect;
  videoEffectIntensity?: number;
  engagement?: EngagementSettings;
  script?: ScriptSettings;
  scriptCues?: ScriptCue[];
  visibility: LayerVisibility;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}): Promise<Blob> {
  const transparentPng = params.surface === 'transparent';
  const useTable = Boolean(params.includeTable) && !transparentPng;
  const layout = computeTableExportLayout(
    params.plan.width,
    params.plan.height,
    FIXED_VIDEO_ASPECT,
    '1080p',
    useTable
  );
  const { outW, outH } = layout;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d')!;
  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';

  const workCanvas = document.createElement('canvas');
  workCanvas.width = params.plan.width;
  workCanvas.height = params.plan.height;
  const workCtx = workCanvas.getContext('2d')!;
  workCtx.imageSmoothingEnabled = true;
  workCtx.imageSmoothingQuality = 'high';
  const buffers = createScratchBuffers(params.plan.width, params.plan.height);

  const tableBackdropCanvas = transparentPng
    ? null
    : buildPrebakedTutorialStageBackdrop({
        plan: params.plan,
        layout,
        surface: params.surface,
        inkColor: params.settings.inkColor,
        handStyle: params.handStyle,
      });

  if (params.includeHand && params.handStyle !== 'none' && params.handStyle !== 'nib-only') {
    await preloadHandAssets();
  }

  const totalDuration = params.segments.length > 0 ? params.segments[params.segments.length - 1].endTime : 4;
  const frameCount = Math.min(240, Math.max(12, Math.round(totalDuration * Math.min(params.fps, 12))));
  const zip = new JSZip();

  for (let i = 0; i < frameCount; i++) {
    if (params.signal?.aborted) throw new Error('Export cancelled');
    const t = (i / Math.max(1, frameCount - 1)) * (totalDuration + 0.05);

    const cursor = renderAnimationFrame(
      workCtx,
      params.plan,
      params.segments,
      params.settings,
      params.surface,
      'animation',
      t,
      buffers,
      params.visibility,
      {
        customBgHex: params.customBgHex,
        watermark: params.watermark,
        ledgerStyle: params.ledgerStyle,
        surfaceTexture: params.surfaceTexture,
        surfaceTextureIntensity: params.surfaceTextureIntensity,
        templateLineColor: params.templateLineColor,
        templateLineOpacity: params.templateLineOpacity,
        videoTheme: params.videoTheme,
        videoEffect: params.videoEffect,
        videoEffectIntensity: params.videoEffectIntensity,
        engagement: params.engagement,
      }
    );

    composeTutorialStageFrame({
      outCtx,
      workCanvas,
      backdropCanvas: tableBackdropCanvas,
      layout,
      plan: params.plan,
      settings: params.settings,
      surface: params.surface,
      handStyle: params.handStyle,
      handColor: params.handColor,
      handSize: params.handSize,
      handDirection: params.handDirection,
      handTilt: params.handTilt,
      trace: params.trace,
      includeHand: params.includeHand,
      transparentMode: transparentPng,
      cursor,
    });

    if (params.script && params.scriptCues && params.scriptCues.length > 0) {
      drawScriptCaptionOnCanvas(
        outCtx,
        outW,
        outH,
        params.surface,
        params.settings,
        params.script,
        params.scriptCues,
        t,
        params.customBgHex
      );
    }

    const frameBlob = await new Promise<Blob>((resolve) =>
      outCanvas.toBlob((b) => resolve(b || new Blob()), 'image/png')
    );
    const num = String(i + 1).padStart(4, '0');
    zip.file(`frame_${num}.png`, frameBlob);
    params.onProgress?.(Math.min(95, Math.round(((i + 1) / frameCount) * 95)));
  }

  zip.file(
    'manifest.json',
    JSON.stringify({ width: outW, height: outH, frame_count: frameCount, duration_sec: totalDuration }, null, 2)
  );
  const archive = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
  params.onProgress?.(100);
  return archive;
}

async function renderLayeredClipsZip(params: {
  plan: DrawingPlan;
  segments: TimelineClipSegment[];
  settings: DrawingSettings;
  handStyle: HandStyle;
  handColor?: string;
  handSize?: number;
  handDirection?: HandDirection;
  handTilt?: number;
  trace?: boolean;
  watermark?: boolean;
  aspect: ExportAspect;
  resolution: ExportResolution;
  format: 'mp4' | 'webm';
  fps: ExportFps;
  includeHand: boolean;
  skip?: string[];
  timing?: LayerTiming;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}): Promise<Blob> {
  const skipSet = new Set(params.skip || []);
  const totalDuration = params.segments.length > 0 ? params.segments[params.segments.length - 1].endTime : 4;
  const trimMode = params.timing === 'trim';
  const zip = new JSZip();

  const layerTasks: Array<{
    clipName: string;
    layerId: 'fg-0' | 'bg-0';
    pass: 'sketch' | 'color';
    visibility: LayerVisibility;
    startSec: number;
    endSec: number;
  }> = [];

  for (const seg of params.segments) {
    if (seg.layerId === 'hold' || seg.phase === 'intro' || seg.phase === 'outro') continue;
    if (skipSet.has(seg.layerId)) continue;
    if (seg.id === 'all.color') {
      if (!skipSet.has('bg-0')) {
        layerTasks.push({
          clipName: `bg-0.color.${params.format}`,
          layerId: 'bg-0',
          pass: 'color',
          visibility: { showFg: false, showBg: true, showLines: false, showColor: true },
          startSec: trimMode ? seg.startTime : 0,
          endSec: trimMode ? seg.endTime : totalDuration,
        });
      }
      if (!skipSet.has('fg-0')) {
        layerTasks.push({
          clipName: `fg-0.color.${params.format}`,
          layerId: 'fg-0',
          pass: 'color',
          visibility: { showFg: true, showBg: false, showLines: false, showColor: true },
          startSec: trimMode ? seg.startTime : 0,
          endSec: trimMode ? seg.endTime : totalDuration,
        });
      }
      continue;
    }

    const isFg = seg.layerId === 'fg-0';
    const isSketch = seg.phase === 'sketch';
    layerTasks.push({
      clipName: `${seg.id}.${params.format}`,
      layerId: seg.layerId,
      pass: isSketch ? 'sketch' : 'color',
      visibility: {
        showFg: isFg,
        showBg: !isFg,
        showLines: isSketch,
        showColor: !isSketch,
      },
      startSec: trimMode ? seg.startTime : 0,
      endSec: trimMode ? seg.endTime : totalDuration,
    });
  }

  for (let i = 0; i < layerTasks.length; i++) {
    const task = layerTasks[i];
    const { blob: clipBlob } = await recordCanvasRangeToBlob({
      plan: params.plan,
      segments: params.segments,
      settings: params.settings,
      surface: 'transparent',
      handStyle: params.handStyle,
      handColor: params.handColor,
      handSize: params.handSize,
      handDirection: params.handDirection,
      handTilt: params.handTilt,
      trace: params.trace,
      watermark: params.watermark,
      aspect: params.aspect,
      resolution: params.resolution,
      format: params.format,
      fps: params.fps,
      includeHand: params.includeHand,
      includeSketchSound: false,
      visibility: task.visibility,
      startSec: task.startSec,
      endSec: task.endSec,
      onProgress: (subPct) => {
        const overall = Math.round(((i + subPct / 100) / Math.max(1, layerTasks.length)) * 95);
        params.onProgress?.(overall);
      },
      signal: params.signal,
    });
    zip.file(task.clipName, clipBlob);
  }

  zip.file(
    'layers.json',
    JSON.stringify(
      {
        timing: params.timing || 'keep',
        skipped: Array.from(skipSet),
        clips: layerTasks.map((t) => ({
          file: t.clipName,
          layer: t.layerId,
          pass: t.pass,
          start_sec: t.startSec,
          end_sec: t.endSec,
        })),
      },
      null,
      2
    )
  );

  const archive = await zip.generateAsync({ type: 'blob' });
  params.onProgress?.(100);
  return archive;
}

export async function renderExportChoiceBlob(opts: {
  drawingId: string;
  title: string;
  plan: DrawingPlan;
  segments: TimelineClipSegment[];
  settings: DrawingSettings;
  choice: HeadlessExportChoice;
  watermark?: boolean;
  fps?: ExportFps;
  speed?: number;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; fileName: string; bytes: number }> {
  const background: ExportBackground = opts.choice.background ?? 'paper';
  const format: ExportFormat = opts.choice.format ?? (background === 'transparent' ? 'webm' : 'mp4');
  const aspect: ExportAspect = opts.choice.aspect ?? 'original';
  const resolution: ExportResolution = opts.choice.resolution ?? 'original';
  const handStyle = (opts.choice.hand as HandStyle | undefined) ?? 'marker';
  const includeHand = handStyle !== 'none';
  const fps = opts.fps ?? 24;
  const speed = normalizeExportSpeed(opts.speed ?? opts.choice.speed);
  const scaledSegments = scaleSegmentsForSpeed(opts.segments, speed);

  const fileName = buildHeadlessFilename({
    title: opts.title,
    drawingId: opts.drawingId,
    background,
    format,
    aspect,
    resolution,
  });

  const includeTable = Boolean(opts.choice.include_table);
  const totalDuration =
    scaledSegments.length > 0 ? scaledSegments[scaledSegments.length - 1].endTime : 4 / speed;
  const trailingHoldSec = Math.min(1.0, Math.max(0.35, 0.8 / speed));
  const defaultVis: LayerVisibility = {
    showFg: !(opts.choice.skip || []).includes('fg-0'),
    showBg: !(opts.choice.skip || []).includes('bg-0'),
    showLines: true,
    showColor: true,
  };

  let blob: Blob;

  let finalFileName = fileName;

  if (background === 'layers') {
    blob = await renderLayeredClipsZip({
      plan: opts.plan,
      segments: scaledSegments,
      settings: opts.settings,
      handStyle,
      handSize: opts.choice.hand_size,
      handDirection: opts.choice.hand_direction,
      handTilt: opts.choice.hand_tilt,
      trace: opts.choice.trace,
      watermark: opts.watermark,
      aspect,
      resolution,
      format: format === 'png' ? 'webm' : format,
      fps,
      includeHand,
      skip: opts.choice.skip,
      timing: opts.choice.timing,
      onProgress: opts.onProgress,
      signal: opts.signal,
    });
  } else if (format === 'png') {
    const surface: SurfaceStyle =
      background === 'transparent' ? 'transparent' : background === 'colour' ? 'colour' : 'paper';
    blob = await renderPngSequenceZip({
      plan: opts.plan,
      segments: scaledSegments,
      settings: opts.settings,
      surface,
      customBgHex: opts.choice.colour,
      handStyle,
      handSize: opts.choice.hand_size,
      handDirection: opts.choice.hand_direction,
      handTilt: opts.choice.hand_tilt,
      trace: opts.choice.trace,
      watermark: opts.watermark,
      aspect,
      resolution,
      fps,
      includeHand,
      includeTable,
      visibility: defaultVis,
      onProgress: opts.onProgress,
      signal: opts.signal,
    });
  } else {
    const surface: SurfaceStyle =
      background === 'transparent' ? 'transparent' : background === 'colour' ? 'colour' : 'paper';
    const recorded = await recordCanvasRangeToBlob({
      plan: opts.plan,
      segments: scaledSegments,
      settings: opts.settings,
      surface,
      customBgHex: opts.choice.colour,
      handStyle,
      handSize: opts.choice.hand_size,
      handDirection: opts.choice.hand_direction,
      handTilt: opts.choice.hand_tilt,
      trace: opts.choice.trace,
      watermark: opts.watermark,
      aspect,
      resolution,
      format,
      fps,
      includeHand,
      includeTable,
      visibility: defaultVis,
      startSec: 0,
      endSec: totalDuration + trailingHoldSec,
      onProgress: opts.onProgress,
      signal: opts.signal,
    });
    blob = recorded.blob;
    if (recorded.actualExt !== format) {
      finalFileName = finalFileName.replace(/\.(mp4|webm)$/i, `.${recorded.actualExt}`);
    }
  }

  return { blob, fileName: finalFileName, bytes: blob.size };
}

export function exportStillImage(
  plan: DrawingPlan,
  segments: TimelineClipSegment[],
  settings: DrawingSettings,
  surface: SurfaceStyle,
  mode: 'line-art' | 'final',
  filenameBase: string,
  stillFormat: StillImageFormat = 'png',
  visibility?: LayerVisibility,
  customBgHex?: string,
  ledgerStyle?: LedgerBookStyle,
  surfaceAppearance?: {
    surfaceTexture?: SurfaceTexture;
    surfaceTextureIntensity?: number;
    templateLineColor?: string;
    templateLineOpacity?: number;
    videoTheme?: VideoTheme;
    videoEffect?: VideoEffect;
    videoEffectIntensity?: number;
  }
): ExportStillResult {
  const renderSurface: SurfaceStyle =
    stillFormat === 'jpeg' && surface === 'transparent' ? 'paper' : surface;
  const transparentMode = renderSurface === 'transparent';
  const layout = computeTableExportLayout(
    plan.width,
    plan.height,
    FIXED_VIDEO_ASPECT,
    '1080p',
    !transparentMode
  );

  const outCanvas = document.createElement('canvas');
  outCanvas.width = layout.outW;
  outCanvas.height = layout.outH;
  const outCtx = outCanvas.getContext('2d')!;
  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';

  const workCanvas = document.createElement('canvas');
  workCanvas.width = plan.width;
  workCanvas.height = plan.height;
  const workCtx = workCanvas.getContext('2d')!;
  workCtx.imageSmoothingEnabled = true;
  workCtx.imageSmoothingQuality = 'high';

  const buffers = createScratchBuffers(plan.width, plan.height);
  const totalDuration = segments.length > 0 ? segments[segments.length - 1].endTime : 1;

  const cursor = renderAnimationFrame(
    workCtx,
    plan,
    segments,
    settings,
    renderSurface,
    mode === 'line-art' ? 'line-art' : 'animation',
    mode === 'line-art' ? 0 : totalDuration + 0.1,
    buffers,
    visibility,
    {
      customBgHex,
      ledgerStyle,
      surfaceTexture: surfaceAppearance?.surfaceTexture,
      surfaceTextureIntensity: surfaceAppearance?.surfaceTextureIntensity,
      templateLineColor: surfaceAppearance?.templateLineColor,
      templateLineOpacity: surfaceAppearance?.templateLineOpacity,
      videoTheme: surfaceAppearance?.videoTheme,
      videoEffect: surfaceAppearance?.videoEffect,
      videoEffectIntensity: surfaceAppearance?.videoEffectIntensity,
    }
  );

  const backdropCanvas = transparentMode
    ? null
    : buildPrebakedTutorialStageBackdrop({
        plan,
        layout,
        surface: renderSurface,
        inkColor: settings.inkColor,
        handStyle: 'none',
      });

  composeTutorialStageFrame({
    outCtx,
    workCanvas,
    backdropCanvas,
    layout,
    plan,
    settings,
    surface: renderSurface,
    handStyle: 'none',
    includeHand: false,
    transparentMode,
    cursor,
  });

  const mimeType =
    stillFormat === 'jpeg'
      ? 'image/jpeg'
      : stillFormat === 'webp'
      ? 'image/webp'
      : 'image/png';
  const ext = stillFormat === 'jpeg' ? 'jpg' : stillFormat;
  const cleanBase = filenameBase.replace(/\.(png|jpe?g|webp)$/i, '');
  const fullName = `${cleanBase}.${ext}`;

  const url = outCanvas.toDataURL(mimeType, stillFormat === 'png' ? undefined : 0.92);
  downloadDataUrl(url, fullName);
  return { fileName: fullName, downloadUrl: url };
}

export function exportStillPng(
  plan: DrawingPlan,
  segments: TimelineClipSegment[],
  settings: DrawingSettings,
  surface: SurfaceStyle,
  mode: 'line-art' | 'final',
  filename: string,
  visibility?: LayerVisibility,
  customBgHex?: string
): ExportStillResult {
  return exportStillImage(
    plan,
    segments,
    settings,
    surface,
    mode,
    filename,
    'png',
    visibility,
    customBgHex
  );
}

export async function exportAnimationVideo(opts: ExportVideoOptions): Promise<ExportVideoResult> {
  const {
    plan,
    segments,
    settings,
    surface,
    ledgerStyle,
    surfaceTexture,
    surfaceTextureIntensity,
    templateLineColor,
    templateLineOpacity,
    customBgHex,
    handStyle,
    handColor,
    handSize,
    paintTool,
    cameraMotion,
    resolution,
    aspect = 'original',
    format = 'mp4',
    fps,
    quality = 'standard',
    exportSpeed = 1,
    includeHand,
    includeTable = false,
    includeMusic = true,
    music,
    includeVoiceover = true,
    voiceover,
    includeSketchSound = true,
    sketchSoundVolume = 0.65,
    sketchSoundTimbre = 'agent',
    sfx,
    videoTheme,
    videoEffect,
    videoEffectIntensity,
    engagement,
    script,
    scriptCues,
    visibility = { showFg: true, showBg: true, showLines: true, showColor: true },
    filename,
    autoDownload = true,
    onProgress,
    signal,
  } = opts;

  const speed = normalizeExportSpeed(exportSpeed);
  const baseTotalDuration = segments.length > 0 ? segments[segments.length - 1].endTime : 5;
  const baseSketchSegments = segments.filter((s) => s.phase === 'sketch');
  const baseSketchEndSec =
    baseSketchSegments.length > 0
      ? baseSketchSegments[baseSketchSegments.length - 1].endTime
      : baseTotalDuration * 0.55;
  const baseCues =
    scriptCues ??
    (script?.text
      ? parseScriptToCues(script.text, baseTotalDuration, { script, sketchEndSec: baseSketchEndSec })
      : []);

  const scaledSegments = scaleSegmentsForSpeed(segments, speed);
  const resolvedCues = scaleScriptCuesForSpeed(baseCues, speed);
  const totalDuration =
    scaledSegments.length > 0 ? scaledSegments[scaledSegments.length - 1].endTime : 5 / speed;
  const trailingHoldSec = Math.min(1.2, Math.max(0.4, 1.0 / speed));

  let blob: Blob;
  let fullName: string;
  let mimeType = 'application/zip';

  if (format === 'layers-zip') {
    blob = await renderLayeredClipsZip({
      plan,
      segments: scaledSegments,
      settings,
      handStyle,
      handColor,
      handSize,
      aspect,
      resolution,
      format: 'webm',
      fps,
      includeHand,
      onProgress,
      signal,
    });
    fullName = `${filename}-layers.zip`;
  } else if (format === 'png') {
    blob = await renderPngSequenceZip({
      plan,
      segments: scaledSegments,
      settings,
      surface,
      ledgerStyle,
      surfaceTexture,
      surfaceTextureIntensity,
      templateLineColor,
      templateLineOpacity,
      customBgHex,
      handStyle,
      handColor,
      handSize,
      aspect,
      resolution,
      fps,
      includeHand,
      includeTable,
      videoTheme,
      videoEffect,
      videoEffectIntensity,
      engagement,
      script,
      scriptCues: resolvedCues,
      visibility,
      onProgress,
      signal,
    });
    fullName = `${filename}-frames.zip`;
  } else {
    const recorded = await recordCanvasRangeToBlob({
      plan,
      segments: scaledSegments,
      settings,
      surface,
      ledgerStyle,
      surfaceTexture,
      surfaceTextureIntensity,
      templateLineColor,
      templateLineOpacity,
      customBgHex,
      handStyle,
      handColor,
      handSize,
      paintTool,
      cameraMotion,
      aspect,
      resolution,
      format,
      fps,
      quality,
      includeHand,
      includeTable,
      includeMusic,
      music,
      includeVoiceover,
      voiceover,
      voiceoverPlaybackRate: speed,
      includeSketchSound,
      sketchSoundVolume,
      sketchSoundTimbre,
      sfx,
      videoTheme,
      videoEffect,
      videoEffectIntensity,
      engagement,
      script,
      scriptCues: resolvedCues,
      visibility,
      startSec: 0,
      endSec: totalDuration + trailingHoldSec,
      onProgress,
      signal,
    });
    blob = recorded.blob;
    mimeType = recorded.mimeType;
    fullName = `${filename}.${recorded.actualExt}`;
  }

  const downloadUrl = URL.createObjectURL(blob);
  if (autoDownload) {
    downloadDataUrl(downloadUrl, fullName);
  }
  return {
    fileName: fullName,
    blob,
    bytes: blob.size,
    downloadUrl,
    mimeType,
  };
}
