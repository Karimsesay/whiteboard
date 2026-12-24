import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { ArrayBufferTarget as WebmArrayBufferTarget, Muxer as WebmMuxer } from 'webm-muxer';
import {
  CameraMotionMode,
  DrawingSettings,
  EngagementSettings,
  ExportFormat,
  ExportFps,
  ExportResolution,
  MultiSceneAspect,
  MusicSettings,
  PlaybackSettings,
  SceneTransitionType,
  ScriptCue,
  ScriptSettings,
  StoryScene,
  TimelineClipSegment,
} from '../types/studio';
import { getAudioBlob } from '../utils/audioStore';
import {
  applyCameraTransformToContext,
  CameraState,
  computeCameraTransform,
} from './cameraRig';
import { ExportVideoResult, downloadBlob } from './exporter';
import { drawHandCursorOnCanvas, preloadHandAssets } from './handOverlay';
import { synthesizeRoyaltyFreeTrackBlob } from './royaltyFreeMusic';
import { drawScriptCaptionOnCanvas, parseScriptToCues } from './scriptEngine';
import { renderSketchAudioBuffer } from './sketchAudio';
import { synthesizePageTurnSamples } from './soundEffectsLibrary';
import {
  analyzeImageToPlan,
  buildTimelineSegments,
  createScratchBuffers,
  loadImageElement,
  renderAnimationFrame,
  resolveStrokeColor,
} from './whiteboardEngine';

export interface MultiSceneExportParams {
  scenes: StoryScene[];
  baseSettings: DrawingSettings;
  playback: PlaybackSettings;
  script?: ScriptSettings;
  engagement?: EngagementSettings;
  music?: MusicSettings;
  musicPresetTrackId?: string;
  musicVolume?: number;
  cameraMotion?: CameraMotionMode;
  customBgHex?: string;
  resolution?: ExportResolution;
  aspect?: MultiSceneAspect;
  fps?: ExportFps;
  format?: ExportFormat;
  includeHand?: boolean;
  includeSfx?: boolean;
  filename: string;
  autoDownload?: boolean;
  onProgress?: (pct: number, stage?: string) => void;
  signal?: AbortSignal;
}

const TRANSITION_SEC = 0.45;

export function resolveMultiSceneSize(
  resolution: ExportResolution,
  aspect: MultiSceneAspect = '9:16'
): { width: number; height: number } {
  const is720 = resolution === '720p';
  if (aspect === '16:9') {
    return is720 ? { width: 1280, height: 720 } : { width: 1920, height: 1080 };
  }
  if (aspect === '1:1') {
    return is720 ? { width: 720, height: 720 } : { width: 1080, height: 1080 };
  }
  return is720 ? { width: 720, height: 1280 } : { width: 1080, height: 1920 };
}

interface PreparedScene {
  scene: StoryScene;
  settings: DrawingSettings;
  plan: ReturnType<typeof analyzeImageToPlan>;
  segments: TimelineClipSegment[];
  buffers: ReturnType<typeof createScratchBuffers>;
  scratchCanvas: HTMLCanvasElement;
  cues: ScriptCue[];
  totalDuration: number;
  startSec: number;
  endSec: number;
  transitionIn: SceneTransitionType;
  transitionDur: number;
  cameraState?: CameraState;
}

function buildSceneScriptCues(
  captionText: string,
  durationSec: number,
  baseScript?: ScriptSettings
): ScriptCue[] {
  const trimmed = captionText.trim();
  if (!trimmed) return [];
  const sceneScript: ScriptSettings = {
    text: trimmed,
    showCaptions: true,
    captionPosition: baseScript?.captionPosition || 'bottom',
    captionStyle: baseScript?.captionStyle || 'card',
    fontSize: baseScript?.fontSize || 'md',
    fontScale: baseScript?.fontScale ?? 1,
    fontFamily: baseScript?.fontFamily || 'sans',
    fontTone: baseScript?.fontTone || 'bold',
    textColor: baseScript?.textColor || 'auto',
    bgColor: baseScript?.bgColor || 'auto',
    highlightMode: baseScript?.highlightMode || 'word-pop',
    highlightColor: baseScript?.highlightColor || '#FACC15',
    transition: baseScript?.transition || 'fade',
    transitionDuration: baseScript?.transitionDuration ?? 0.35,
    afterReadMode: baseScript?.afterReadMode || 'move',
    timingMode: 'full',
    startTimeSec: 0,
    endTimeSec: durationSec,
    readAloud: false,
  };
  return parseScriptToCues(trimmed, durationSec, { script: sceneScript });
}

/**
 * Draws the scene scratch canvas onto an output canvas of any aspect ratio (9:16, 16:9, 1:1)
 * using a clean matched paper backdrop with zero black bars or image stretching.
 */
function blitSceneToAspectCanvas(
  ctx: CanvasRenderingContext2D,
  srcCanvas: HTMLCanvasElement,
  outW: number,
  outH: number,
  surface: PlaybackSettings['surface'],
  customBgHex?: string
) {
  const bg =
    surface === 'chalkboard'
      ? '#17201B'
      : surface === 'colour' && customBgHex
      ? customBgHex
      : '#FAF8F3';
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, outW, outH);

  const srcW = srcCanvas.width;
  const srcH = srcCanvas.height;
  const srcRatio = srcW / Math.max(1, srcH);
  const dstRatio = outW / Math.max(1, outH);

  if (Math.abs(srcRatio - dstRatio) < 0.03) {
    ctx.drawImage(srcCanvas, 0, 0, outW, outH);
    return;
  }

  // Fit full drawing cleanly inside 16:9 / 1:1 without cropping key strokes or stretching
  const scale = Math.min(outW / srcW, outH / srcH);
  const dw = srcW * scale;
  const dh = srcH * scale;
  const dx = (outW - dw) / 2;
  const dy = (outH - dh) / 2;
  ctx.drawImage(srcCanvas, dx, dy, dw, dh);
}

function renderPreparedSceneFrame(
  ctx: CanvasRenderingContext2D,
  prepared: PreparedScene,
  localTime: number,
  outW: number,
  outH: number,
  playback: PlaybackSettings,
  baseScript: ScriptSettings | undefined,
  customBgHex: string | undefined,
  includeHand: boolean,
  cameraMotion: CameraMotionMode,
  dtSec: number
) {
  const clampedTime = Math.max(0, Math.min(prepared.totalDuration, localTime));
  const scratchCanvas = prepared.scratchCanvas;
  const sCtx = scratchCanvas.getContext('2d');
  if (!sCtx) return;

  // Render drawing frame onto scratch canvas
  const cursor = renderAnimationFrame(
    sCtx,
    prepared.plan,
    prepared.segments,
    prepared.settings,
    playback.surface,
    'animation',
    clampedTime,
    prepared.buffers,
    undefined,
    {
      customBgHex,
      ledgerStyle: playback.ledgerStyle,
      surfaceTexture: playback.surfaceTexture,
      surfaceTextureIntensity: playback.surfaceTextureIntensity,
      templateLineColor: playback.templateLineColor,
      templateLineOpacity: playback.templateLineOpacity,
      videoTheme: playback.videoTheme,
      videoEffect: playback.videoEffect,
      videoEffectIntensity: playback.videoEffectIntensity,
    }
  );

  if (includeHand && playback.handStyle !== 'none' && cursor.active) {
    drawHandCursorOnCanvas(sCtx, cursor, playback.handStyle, prepared.plan.width, {
      handSize: playback.handSize ?? 1,
      inkColor: resolveStrokeColor(prepared.settings, playback.surface),
      handColor: playback.handColor,
      paintTool: playback.paintTool || 'brush',
      sprayTimeSec: clampedTime,
      canvasHeight: prepared.plan.height,
    });
  }

  // Compute smooth edge-safe hand-tracking camera transform
  const { transform, nextState } = computeCameraTransform({
    mode: cameraMotion,
    cursor,
    timeSec: clampedTime,
    totalDuration: prepared.totalDuration,
    canvasWidth: outW,
    canvasHeight: outH,
    prevState: prepared.cameraState,
    dtSec,
  });
  prepared.cameraState = nextState;

  ctx.save();
  applyCameraTransformToContext(ctx, transform, outW, outH);
  blitSceneToAspectCanvas(ctx, scratchCanvas, outW, outH, playback.surface, customBgHex);
  ctx.restore();

  // Draw crisp captions un-zoomed on top of the camera layer
  if (prepared.cues.length > 0 && baseScript?.showCaptions !== false) {
    const sceneScript: ScriptSettings = {
      text: prepared.scene.captionText,
      showCaptions: true,
      captionPosition: baseScript?.captionPosition || 'bottom',
      captionStyle: baseScript?.captionStyle || 'card',
      fontSize: baseScript?.fontSize || 'md',
      fontScale: baseScript?.fontScale ?? 1,
      fontFamily: baseScript?.fontFamily || 'sans',
      fontTone: baseScript?.fontTone || 'bold',
      textColor: baseScript?.textColor || 'auto',
      bgColor: baseScript?.bgColor || 'auto',
      highlightMode: baseScript?.highlightMode || 'word-pop',
      highlightColor: baseScript?.highlightColor || '#FACC15',
      transition: baseScript?.transition || 'fade',
      transitionDuration: baseScript?.transitionDuration ?? 0.35,
      afterReadMode: baseScript?.afterReadMode || 'move',
      timingMode: 'full',
      startTimeSec: 0,
      readAloud: false,
    };
    drawScriptCaptionOnCanvas(
      ctx,
      outW,
      outH,
      playback.surface,
      prepared.settings,
      sceneScript,
      prepared.cues,
      clampedTime,
      customBgHex
    );
  }
}

async function decodeBlobToMonoResampled(
  blob: Blob,
  targetSampleRate: number
): Promise<Float32Array | null> {
  if (typeof AudioContext === 'undefined' && typeof (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext === 'undefined') {
    return null;
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  const tmp = new AudioCtx();
  try {
    const arr = await blob.arrayBuffer();
    const decoded = await tmp.decodeAudioData(arr.slice(0));
    const offlineLen = Math.max(1, Math.ceil(decoded.duration * targetSampleRate));
    const offline = new OfflineAudioContext(1, offlineLen, targetSampleRate);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start(0);
    const rendered = await offline.startRendering();
    return rendered.getChannelData(0).slice();
  } catch {
    return null;
  } finally {
    await tmp.close().catch(() => {});
  }
}

async function buildCombinedMultiSceneAudio(params: {
  preparedScenes: PreparedScene[];
  totalDurationSec: number;
  playback: PlaybackSettings;
  includeSfx: boolean;
  music?: MusicSettings;
  musicPresetTrackId?: string;
  musicVolume?: number;
  sampleRate?: number;
}): Promise<Float32Array | null> {
  const {
    preparedScenes,
    totalDurationSec,
    playback,
    includeSfx,
    music,
    musicPresetTrackId,
    musicVolume = 0.35,
    sampleRate = 48000,
  } = params;

  const totalSamples = Math.max(1, Math.ceil(totalDurationSec * sampleRate));
  const mix = new Float32Array(totalSamples);
  const voiceActivity = new Uint8Array(totalSamples);
  let hasAnyAudio = false;

  // 1. Mix per-scene AI voiceover clips & track speaking windows for music auto-ducking
  for (const ps of preparedScenes) {
    if (!ps.scene.voiceoverAudioId) continue;
    try {
      const voBlob = await getAudioBlob(ps.scene.voiceoverAudioId);
      if (!voBlob) continue;
      const voSamples = await decodeBlobToMonoResampled(voBlob, sampleRate);
      if (!voSamples || voSamples.length === 0) continue;
      const startIdx = Math.floor(ps.startSec * sampleRate);
      for (let k = 0; k < voSamples.length && startIdx + k < totalSamples; k++) {
        mix[startIdx + k] += voSamples[k] * 0.96;
        voiceActivity[startIdx + k] = 1;
      }
      hasAnyAudio = true;
    } catch {
      // Skip individual missing voiceover clip cleanly
    }
  }

  // 2. Mix optional background music track (royalty-free preset or uploaded track) with auto-ducking
  let musicSamples: Float32Array | null = null;
  const effectiveMusicVol = Math.max(0, Math.min(1, musicVolume));

  if (effectiveMusicVol > 0.01) {
    if (musicPresetTrackId && musicPresetTrackId !== 'none') {
      try {
        const synthesizedBlob = await synthesizeRoyaltyFreeTrackBlob(musicPresetTrackId);
        musicSamples = await decodeBlobToMonoResampled(synthesizedBlob, sampleRate);
      } catch {
        musicSamples = null;
      }
    } else if (music && !music.muted && music.id) {
      try {
        const musicBlob = await getAudioBlob(music.id);
        if (musicBlob) {
          musicSamples = await decodeBlobToMonoResampled(musicBlob, sampleRate);
        }
      } catch {
        musicSamples = null;
      }
    }
  }

  if (musicSamples && musicSamples.length > 0) {
    let duckGain = 1;
    const mLen = musicSamples.length;
    const fadeOutSamples = Math.min(Math.floor(totalSamples * 0.15), Math.floor(sampleRate * 1.4));
    for (let i = 0; i < totalSamples; i++) {
      const targetDuck = voiceActivity[i] ? 0.3 : 1.0;
      duckGain += (targetDuck - duckGain) * 0.0005;
      const tailFade =
        i > totalSamples - fadeOutSamples
          ? Math.max(0, (totalSamples - i) / Math.max(1, fadeOutSamples))
          : 1;
      mix[i] += musicSamples[i % mLen] * effectiveMusicVol * duckGain * tailFade;
    }
    hasAnyAudio = true;
  }

  // 3. Mix marker & page-turn SFX
  if (includeSfx) {
    const sfx = playback.sfx;
    const pageTurnEnabled =
      sfx?.pageTurnEnabled !== false && sfx?.pageTurnPreset !== 'none';
    const pagePreset =
      sfx?.pageTurnPreset && sfx.pageTurnPreset !== 'none'
        ? sfx.pageTurnPreset
        : 'page-crisp';
    const pageVol = Math.max(0, Math.min(1, sfx?.pageTurnVolume ?? 0.72));
    const pageSamples = pageTurnEnabled
      ? synthesizePageTurnSamples(pagePreset, sampleRate)
      : null;

    for (let i = 0; i < preparedScenes.length; i++) {
      const ps = preparedScenes[i];
      try {
        const sceneBuf = renderSketchAudioBuffer({
          plan: ps.plan,
          segments: ps.segments,
          settings: ps.settings,
          surface: playback.surface,
          handStyle: playback.handStyle,
          startSec: 0,
          endSec: ps.totalDuration,
          sampleRate,
          channels: 1,
          volume: playback.sketchSoundVolume ?? 0.6,
          timbre: playback.sketchSoundTimbre,
          sfx: playback.sfx,
        });
        if (sceneBuf) {
          const ch = sceneBuf.getChannelData(0);
          const startIdx = Math.floor(ps.startSec * sampleRate);
          for (let k = 0; k < ch.length && startIdx + k < totalSamples; k++) {
            const voScale = voiceActivity[startIdx + k] ? 0.45 : 0.85;
            mix[startIdx + k] += ch[k] * voScale;
          }
          hasAnyAudio = true;
        }
      } catch {
        // Ignore scene SFX synthesis errors
      }

      if (i > 0 && pageSamples && pageSamples.length > 0 && pageVol > 0.01) {
        const startIdx = Math.max(0, Math.floor((ps.startSec - 0.14) * sampleRate));
        for (let k = 0; k < pageSamples.length && startIdx + k < totalSamples; k++) {
          mix[startIdx + k] += pageSamples[k] * pageVol * 0.85;
        }
        hasAnyAudio = true;
      }
    }
  }

  if (!hasAnyAudio) return null;

  for (let i = 0; i < totalSamples; i++) {
    const v = mix[i];
    mix[i] = v > 0.96 ? 0.96 : v < -0.96 ? -0.96 : v;
  }
  return mix;
}

async function encodeWebCodecsMultiScene(params: {
  outCanvas: HTMLCanvasElement;
  totalDurationSec: number;
  width: number;
  height: number;
  fps: ExportFps;
  format: ExportFormat;
  audioSamples: Float32Array | null;
  renderFrameAt: (timeSec: number, dtSec: number) => void;
  onProgress?: (pct: number, stage?: string) => void;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; mimeType: string } | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return null;
  }

  const {
    outCanvas,
    totalDurationSec,
    width,
    height,
    fps,
    format,
    audioSamples,
    renderFrameAt,
    onProgress,
    signal,
  } = params;

  const isMp4 = format === 'mp4';
  const candidateCodecs = isMp4
    ? ['avc1.640028', 'avc1.4d0028', 'avc1.42001f']
    : ['vp09.00.10.08', 'vp8'];

  let selectedCodec: string | null = null;
  for (const codec of candidateCodecs) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate: Math.max(width, height) >= 1080 ? 8_000_000 : 4_500_000,
        framerate: fps,
      });
      if (support.supported) {
        selectedCodec = codec;
        break;
      }
    } catch {
      // Next codec
    }
  }
  if (!selectedCodec) return null;

  const sampleRate = 48000;
  let audioCodec: 'aac' | 'opus' | null = null;
  let audioEncoder: AudioEncoder | null = null;

  if (audioSamples && typeof AudioEncoder !== 'undefined' && typeof AudioData !== 'undefined') {
    const codecStr = isMp4 ? 'mp4a.40.2' : 'opus';
    try {
      const aSupport = await AudioEncoder.isConfigSupported({
        codec: codecStr,
        sampleRate,
        numberOfChannels: 1,
        bitrate: 128_000,
      });
      if (aSupport.supported) {
        audioCodec = isMp4 ? 'aac' : 'opus';
      }
    } catch {
      audioCodec = null;
    }
  }

  const mp4Target = isMp4 ? new ArrayBufferTarget() : null;
  const webmTarget = !isMp4 ? new WebmArrayBufferTarget() : null;

  const mp4Muxer = mp4Target
    ? new Muxer({
        target: mp4Target,
        video: { codec: 'avc', width, height },
        audio: audioCodec === 'aac' ? { codec: 'aac', sampleRate, numberOfChannels: 1 } : undefined,
        fastStart: 'in-memory',
      })
    : null;

  const webmMuxer = webmTarget
    ? new WebmMuxer({
        target: webmTarget,
        video: { codec: selectedCodec.startsWith('vp09') ? 'V_VP9' : 'V_VP8', width, height },
        audio: audioCodec === 'opus' ? { codec: 'A_OPUS', sampleRate, numberOfChannels: 1 } : undefined,
      })
    : null;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      mp4Muxer?.addVideoChunk(chunk, meta);
      webmMuxer?.addVideoChunk(chunk, meta);
    },
    error: () => {},
  });

  videoEncoder.configure({
    codec: selectedCodec,
    width,
    height,
    bitrate: Math.max(width, height) >= 1080 ? 8_000_000 : 4_500_000,
    framerate: fps,
  });

  if (audioCodec && audioSamples) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => {
        mp4Muxer?.addAudioChunk(chunk, meta);
        webmMuxer?.addAudioChunk(chunk, meta);
      },
      error: () => {},
    });
    audioEncoder.configure({
      codec: audioCodec === 'aac' ? 'mp4a.40.2' : 'opus',
      sampleRate,
      numberOfChannels: 1,
      bitrate: 128_000,
    });
  }

  const totalFrames = Math.max(1, Math.ceil(totalDurationSec * fps));
  const frameDurationUs = Math.round(1_000_000 / fps);
  const dtSec = 1 / fps;

  for (let i = 0; i < totalFrames; i++) {
    if (signal?.aborted) {
      videoEncoder.close();
      audioEncoder?.close();
      throw new DOMException('Multi-scene export cancelled', 'AbortError');
    }

    renderFrameAt(i / fps, dtSec);

    const frame = new VideoFrame(outCanvas, {
      timestamp: i * frameDurationUs,
      duration: frameDurationUs,
    });
    videoEncoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
    frame.close();

    if (videoEncoder.encodeQueueSize > 8) {
      await new Promise((r) => setTimeout(r, 0));
    }

    if (i % 6 === 0 || i === totalFrames - 1) {
      onProgress?.(Math.min(92, Math.round(22 + (i / totalFrames) * 70)), 'Encoding scenes...');
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  await videoEncoder.flush();
  videoEncoder.close();

  if (audioEncoder && audioSamples) {
    const chunkSize = 4096;
    for (let offset = 0; offset < audioSamples.length; offset += chunkSize) {
      const end = Math.min(audioSamples.length, offset + chunkSize);
      const slice = audioSamples.subarray(offset, end);
      const data = new AudioData({
        format: 'f32',
        sampleRate,
        numberOfFrames: slice.length,
        numberOfChannels: 1,
        timestamp: Math.round((offset / sampleRate) * 1_000_000),
        data: slice.slice(),
      });
      audioEncoder.encode(data);
      data.close();
    }
    await audioEncoder.flush();
    audioEncoder.close();
  }

  onProgress?.(96, 'Finalizing file...');
  if (mp4Muxer && mp4Target) {
    mp4Muxer.finalize();
    return {
      blob: new Blob([mp4Target.buffer], { type: 'video/mp4' }),
      mimeType: 'video/mp4',
    };
  }
  if (webmMuxer && webmTarget) {
    webmMuxer.finalize();
    return {
      blob: new Blob([webmTarget.buffer], { type: 'video/webm' }),
      mimeType: 'video/webm',
    };
  }
  return null;
}

/**
 * Stitches multiple StoryScene items into a single seamless MP4/WebM video (9:16, 16:9, or 1:1)
 * with Cut / Fade / Wipe transitions, hand-tracking camera zoom/pan, word-by-word captions,
 * per-scene AI voiceovers, auto-ducked background music, and marker + page-turn SFX.
 */
export async function exportMultiSceneVideo(
  params: MultiSceneExportParams
): Promise<ExportVideoResult> {
  const {
    scenes,
    baseSettings,
    playback,
    script,
    music,
    musicPresetTrackId,
    musicVolume = 0.35,
    cameraMotion = playback.cameraMotion || 'off',
    customBgHex,
    resolution = '1080p',
    aspect = '9:16',
    fps = 30,
    format = 'mp4',
    includeHand = true,
    includeSfx = true,
    filename,
    autoDownload = true,
    onProgress,
    signal,
  } = params;

  if (!scenes.length) {
    throw new Error('Add at least one scene before exporting.');
  }

  if (includeHand && playback.handStyle !== 'none' && playback.handStyle !== 'nib-only') {
    await preloadHandAssets();
  }

  onProgress?.(4, 'Preparing scenes...');

  const preparedScenes: PreparedScene[] = [];
  let cursorSec = 0;

  for (let i = 0; i < scenes.length; i++) {
    if (signal?.aborted) {
      throw new DOMException('Multi-scene export cancelled', 'AbortError');
    }
    const scene = scenes[i];
    onProgress?.(Math.round(4 + (i / scenes.length) * 10), `Analyzing scene ${i + 1}/${scenes.length}...`);

    const img = await loadImageElement(scene.imageUrl);
    const minVoDur = scene.voiceoverDurationSec ? scene.voiceoverDurationSec + 0.35 : 0;
    const dur = Math.max(2, Math.min(60, Math.max(Number(scene.durationSec) || 6, minVoDur)));
    const hasColor =
      scene.style !== 'pencil' &&
      scene.style !== 'line-art' &&
      scene.style !== 'blueprint' &&
      scene.style !== 'charcoal';

    const sceneSettings: DrawingSettings = {
      ...baseSettings,
      style: scene.style,
      lineDuration: Number((dur * (hasColor ? 0.56 : 0.86)).toFixed(2)),
      colorDuration: hasColor ? Number((dur * 0.3).toFixed(2)) : 0,
      hold: Number(Math.max(0.45, dur * 0.14).toFixed(2)),
      canvasAspect: aspect === '1:1' ? '1:1' : aspect === '16:9' ? '16:9' : '9:16',
    };

    const plan = analyzeImageToPlan(img, sceneSettings);
    const { segments, totalDuration: builtDuration } = buildTimelineSegments(
      plan,
      sceneSettings,
      {
        showResultFirst: false,
        introEnabled: false,
        introQuestion: '',
        introDurationSec: 0,
        outroEnabled: false,
        outroText: '',
        outroDurationSec: 0,
      }
    );
    const totalSceneDur = builtDuration > 0.1 ? builtDuration : dur;
    const buffers = createScratchBuffers(plan.width, plan.height);
    const scratchCanvas = document.createElement('canvas');
    scratchCanvas.width = plan.width;
    scratchCanvas.height = plan.height;
    const cues = buildSceneScriptCues(scene.captionText, totalSceneDur, script);

    const transitionIn: SceneTransitionType = i === 0 ? 'cut' : scene.transition || 'fade';
    const transitionDur =
      transitionIn === 'cut' ? 0 : Math.min(TRANSITION_SEC, totalSceneDur * 0.25);

    const startSec = i === 0 ? 0 : Math.max(0, cursorSec - transitionDur);
    const endSec = startSec + totalSceneDur;
    cursorSec = endSec;

    preparedScenes.push({
      scene,
      settings: sceneSettings,
      plan,
      segments,
      buffers,
      scratchCanvas,
      cues,
      totalDuration: totalSceneDur,
      startSec,
      endSec,
      transitionIn,
      transitionDur,
    });
  }

  const totalDurationSec = Math.max(0.5, cursorSec);
  const { width: outW, height: outH } = resolveMultiSceneSize(resolution, aspect);
  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d', { alpha: false })!;

  const prevCanvas = document.createElement('canvas');
  prevCanvas.width = outW;
  prevCanvas.height = outH;
  const prevCtx = prevCanvas.getContext('2d', { alpha: false })!;

  const nextCanvas = document.createElement('canvas');
  nextCanvas.width = outW;
  nextCanvas.height = outH;
  const nextCtx = nextCanvas.getContext('2d', { alpha: false })!;

  const renderFrameAt = (globalTime: number, dtSec: number) => {
    const t = Math.max(0, Math.min(totalDurationSec, globalTime));
    outCtx.fillStyle = playback.surface === 'chalkboard' ? '#17201B' : '#FAF8F3';
    outCtx.fillRect(0, 0, outW, outH);

    let activeIdx = preparedScenes.length - 1;
    for (let i = 0; i < preparedScenes.length; i++) {
      if (t <= preparedScenes[i].endSec) {
        activeIdx = i;
        break;
      }
    }

    const curr = preparedScenes[activeIdx];
    const prev = activeIdx > 0 ? preparedScenes[activeIdx - 1] : null;
    const inTransition =
      prev &&
      curr.transitionIn !== 'cut' &&
      curr.transitionDur > 0.01 &&
      t >= curr.startSec &&
      t < curr.startSec + curr.transitionDur;

    if (inTransition && prev) {
      const p = Math.max(0, Math.min(1, (t - curr.startSec) / curr.transitionDur));
      const eased = p * p * (3 - 2 * p);

      renderPreparedSceneFrame(
        prevCtx,
        prev,
        t - prev.startSec,
        outW,
        outH,
        playback,
        script,
        customBgHex,
        includeHand,
        cameraMotion,
        dtSec
      );
      renderPreparedSceneFrame(
        nextCtx,
        curr,
        t - curr.startSec,
        outW,
        outH,
        playback,
        script,
        customBgHex,
        includeHand,
        cameraMotion,
        dtSec
      );

      outCtx.drawImage(prevCanvas, 0, 0);
      if (curr.transitionIn === 'fade') {
        outCtx.save();
        outCtx.globalAlpha = eased;
        outCtx.drawImage(nextCanvas, 0, 0);
        outCtx.restore();
      } else {
        const wipeX = Math.round(outW * eased);
        outCtx.save();
        outCtx.beginPath();
        outCtx.rect(0, 0, wipeX, outH);
        outCtx.clip();
        outCtx.drawImage(nextCanvas, 0, 0);
        outCtx.restore();

        outCtx.save();
        outCtx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        outCtx.fillRect(Math.max(0, wipeX - 3), 0, 6, outH);
        outCtx.restore();
      }
    } else {
      renderPreparedSceneFrame(
        outCtx,
        curr,
        t - curr.startSec,
        outW,
        outH,
        playback,
        script,
        customBgHex,
        includeHand,
        cameraMotion,
        dtSec
      );
    }
  };

  onProgress?.(16, 'Mixing voiceovers, music & SFX...');
  const audioSamples = await buildCombinedMultiSceneAudio({
    preparedScenes,
    totalDurationSec,
    playback,
    includeSfx,
    music,
    musicPresetTrackId,
    musicVolume,
    sampleRate: 48000,
  });

  let encoded = await encodeWebCodecsMultiScene({
    outCanvas,
    totalDurationSec,
    width: outW,
    height: outH,
    fps,
    format,
    audioSamples,
    renderFrameAt,
    onProgress,
    signal,
  });

  if (!encoded) {
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';
    const stream = outCanvas.captureStream(fps);
    const recorder = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: Math.max(outW, outH) >= 1080 ? 6_000_000 : 3_500_000,
    });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const donePromise = new Promise<Blob>((resolve) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: mime }));
    });

    recorder.start();
    const startWall = performance.now();
    let prevWall = startWall;
    await new Promise<void>((resolve, reject) => {
      const tick = () => {
        if (signal?.aborted) {
          recorder.stop();
          reject(new DOMException('Multi-scene export cancelled', 'AbortError'));
          return;
        }
        const now = performance.now();
        const elapsedSec = (now - startWall) / 1000;
        const dt = Math.max(0.016, Math.min(0.1, (now - prevWall) / 1000));
        prevWall = now;
        renderFrameAt(Math.min(totalDurationSec, elapsedSec), dt);
        onProgress?.(
          Math.min(96, Math.round(22 + (elapsedSec / totalDurationSec) * 72)),
          'Recording scenes...'
        );
        if (elapsedSec >= totalDurationSec) {
          recorder.stop();
          resolve();
        } else {
          requestAnimationFrame(tick);
        }
      };
      requestAnimationFrame(tick);
    });
    const blob = await donePromise;
    encoded = { blob, mimeType: blob.type || 'video/webm' };
  }

  const ext = encoded.mimeType.includes('mp4') ? 'mp4' : 'webm';
  const cleanBase = filename.replace(/\.(mp4|webm)$/i, '');
  const finalName = `${cleanBase}.${ext}`;

  if (autoDownload) {
    downloadBlob(encoded.blob, finalName);
  }

  onProgress?.(100, 'Complete');
  return {
    fileName: finalName,
    blob: encoded.blob,
    bytes: encoded.blob.size,
    downloadUrl: URL.createObjectURL(encoded.blob),
    mimeType: encoded.mimeType,
  };
}
