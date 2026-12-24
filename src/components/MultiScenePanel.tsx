import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  Film,
  Layers,
  Loader2,
  Mic,
  Music,
  Play,
  Plus,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import { STORYTELLING_TEMPLATES } from '../data/storyTemplates';
import { exportMultiSceneVideo } from '../engine/multiSceneExporter';
import { ROYALTY_FREE_TRACKS } from '../engine/royaltyFreeMusic';
import { drawScriptCaptionOnCanvas, parseScriptToCues } from '../engine/scriptEngine';
import { getAudioBlob, saveAudioBlob } from '../utils/audioStore';
import {
  AnimationStyle,
  CameraMotionMode,
  DrawingProject,
  ExportFormat,
  ExportFps,
  ExportResolution,
  MultiSceneAspect,
  SceneTransitionType,
  StoryScene,
  StoryTemplate,
} from '../types/studio';

interface MultiScenePanelProps {
  project: DrawingProject;
  allProjects: DrawingProject[];
  customBgHex?: string;
  onUpdateScenes: (scenes: StoryScene[], storyTemplateId?: string) => void;
  onApplyStoryTemplate: (template: StoryTemplate, replaceScenes: boolean) => void;
  onUpdateCameraMotion?: (mode: CameraMotionMode) => void;
  onOpenYouTubeKit?: () => void;
  onNotify?: (message: string) => void;
}

const STYLE_OPTIONS: Array<{ value: AnimationStyle; label: string }> = [
  { value: 'colour', label: 'Full Color' },
  { value: 'line-art', label: 'Line Art' },
  { value: 'pencil', label: 'Pencil Sketch' },
  { value: 'wash', label: 'Watercolor Wash' },
  { value: 'charcoal', label: 'Charcoal' },
  { value: 'blueprint', label: 'Blueprint' },
];

const TRANSITION_OPTIONS: Array<{ value: SceneTransitionType; label: string }> = [
  { value: 'fade', label: 'Fade' },
  { value: 'wipe', label: 'Wipe' },
  { value: 'cut', label: 'Cut' },
];

const VOICE_OPTIONS = ['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir'];

function createSceneId(): string {
  return `scene_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

async function measureAudioDuration(blob: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      const d = Number.isFinite(audio.duration) ? audio.duration : 4;
      URL.revokeObjectURL(url);
      resolve(Math.max(1.5, Number(d.toFixed(1))));
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(4);
    };
    audio.src = url;
  });
}

export const MultiScenePanel: React.FC<MultiScenePanelProps> = ({
  project,
  allProjects,
  customBgHex,
  onUpdateScenes,
  onApplyStoryTemplate,
  onUpdateCameraMotion,
  onOpenYouTubeKit,
  onNotify,
}) => {
  const scenes = project.scenes ?? [];
  const [libraryPickerOpen, setLibraryPickerOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('mp4');
  const [exportAspect, setExportAspect] = useState<MultiSceneAspect>('9:16');
  const [exportFps, setExportFps] = useState<ExportFps>(30);
  const [exportResolution, setExportResolution] = useState<ExportResolution>('1080p');
  const [selectedVoice, setSelectedVoice] = useState<string>('Kore');
  const [musicTrackId, setMusicTrackId] = useState<string>(
    project.music?.presetTrackId || 'none'
  );
  const [musicVolume, setMusicVolume] = useState<number>(project.music?.volume ?? 0.32);
  const [generatingVoiceSceneId, setGeneratingVoiceSceneId] = useState<string | null>(null);
  const [playingVoiceSceneId, setPlayingVoiceSceneId] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStage, setExportStage] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [previewTime, setPreviewTime] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewImagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const voiceAudioRef = useRef<HTMLAudioElement | null>(null);

  const cameraMotion: CameraMotionMode = project.playback.cameraMotion || 'off';

  const totalDurationSec = useMemo(() => {
    if (scenes.length === 0) return 0;
    let sum = 0;
    for (let i = 0; i < scenes.length; i++) {
      const dur = Math.max(2, Number(scenes[i].durationSec) || 6);
      const overlap = i > 0 && scenes[i].transition !== 'cut' ? Math.min(0.45, dur * 0.25) : 0;
      sum += dur - overlap;
    }
    return Math.max(1, Number(sum.toFixed(1)));
  }, [scenes]);

  const handleAddCurrentDrawing = () => {
    const next: StoryScene = {
      id: createSceneId(),
      title: `Scene ${scenes.length + 1} · ${project.title}`,
      imageUrl: project.imageUrl,
      durationSec: 6,
      style: project.settings.style,
      captionText: scenes.length === 0 ? 'Watch how this comes together step by step.' : '',
      transition: scenes.length === 0 ? 'cut' : 'fade',
      sourceProjectId: project.id,
    };
    onUpdateScenes([...scenes, next], project.storyTemplateId);
    onNotify?.('Added current drawing as a new scene.');
  };

  const handleAddFromLibrary = (item: DrawingProject) => {
    const next: StoryScene = {
      id: createSceneId(),
      title: `Scene ${scenes.length + 1} · ${item.title}`,
      imageUrl: item.imageUrl,
      durationSec: 6,
      style: item.settings.style,
      captionText: '',
      transition: scenes.length === 0 ? 'cut' : 'fade',
      sourceProjectId: item.id,
    };
    onUpdateScenes([...scenes, next], project.storyTemplateId);
    setLibraryPickerOpen(false);
    onNotify?.(`Added "${item.title}" to storyboard.`);
  };

  const handleUploadSceneImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const baseName = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ').trim();
      const next: StoryScene = {
        id: createSceneId(),
        title: `Scene ${scenes.length + 1} · ${baseName || 'Uploaded Frame'}`,
        imageUrl: dataUrl,
        durationSec: 6,
        style: project.settings.style,
        captionText: '',
        transition: scenes.length === 0 ? 'cut' : 'wipe',
      };
      onUpdateScenes([...scenes, next], project.storyTemplateId);
      onNotify?.('Uploaded new scene image.');
    };
    reader.readAsDataURL(file);
  };

  const handlePatchScene = (id: string, patch: Partial<StoryScene>) => {
    onUpdateScenes(
      scenes.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      project.storyTemplateId
    );
  };

  const handleGenerateSceneVoiceover = async (scene: StoryScene) => {
    const text = scene.captionText.trim();
    if (text.length < 2) {
      onNotify?.('Write a short caption script on this scene first.');
      return;
    }
    setGeneratingVoiceSceneId(scene.id);
    try {
      const resp = await fetch('/api/voiceover/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          voiceName: selectedVoice,
          style: 'Clear, engaging, natural YouTube Shorts narrator',
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.audioBase64) {
        throw new Error(data?.error?.message || data?.message || 'Voiceover generation failed.');
      }
      const mimeType = data.mimeType || 'audio/wav';
      const blob = base64ToBlob(data.audioBase64, mimeType);
      const audioId = `scene_vo_${scene.id}_${Date.now().toString(36)}`;
      await saveAudioBlob(audioId, blob);
      const dur = await measureAudioDuration(blob);
      const nextSceneDur = Math.max(scene.durationSec, Math.ceil(dur + 0.5));
      handlePatchScene(scene.id, {
        voiceoverAudioId: audioId,
        voiceoverDurationSec: dur,
        voiceoverVoice: selectedVoice,
        voiceoverName: `${selectedVoice} · ${dur.toFixed(1)}s`,
        durationSec: nextSceneDur,
      });
      onNotify?.(`Generated ${selectedVoice} voiceover (${dur.toFixed(1)}s) for "${scene.title}".`);
    } catch (err) {
      onNotify?.(`Voiceover error: ${(err as Error)?.message || 'Try again.'}`);
    } finally {
      setGeneratingVoiceSceneId(null);
    }
  };

  const handlePlaySceneVoiceover = async (scene: StoryScene) => {
    if (playingVoiceSceneId === scene.id) {
      voiceAudioRef.current?.pause();
      setPlayingVoiceSceneId(null);
      return;
    }
    if (!scene.voiceoverAudioId) return;
    try {
      const blob = await getAudioBlob(scene.voiceoverAudioId);
      if (!blob) {
        onNotify?.('Voiceover clip missing locally. Regenerate to listen.');
        return;
      }
      if (voiceAudioRef.current) {
        voiceAudioRef.current.pause();
      }
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      voiceAudioRef.current = audio;
      setPlayingVoiceSceneId(scene.id);
      audio.onended = () => {
        URL.revokeObjectURL(url);
        setPlayingVoiceSceneId(null);
      };
      audio.onerror = () => {
        URL.revokeObjectURL(url);
        setPlayingVoiceSceneId(null);
      };
      await audio.play();
    } catch {
      setPlayingVoiceSceneId(null);
    }
  };

  const handleMoveScene = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= scenes.length) return;
    const copy = [...scenes];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    onUpdateScenes(copy, project.storyTemplateId);
  };

  const handleDuplicateScene = (scene: StoryScene, index: number) => {
    const copy: StoryScene = {
      ...scene,
      id: createSceneId(),
      title: `${scene.title} (Copy)`,
      transition: 'fade',
    };
    const next = [...scenes];
    next.splice(index + 1, 0, copy);
    onUpdateScenes(next, project.storyTemplateId);
  };

  const handleDeleteScene = (id: string) => {
    onUpdateScenes(
      scenes.filter((s) => s.id !== id),
      project.storyTemplateId
    );
  };

  const handleExportMultiScene = async () => {
    if (scenes.length === 0 || isExporting) return;
    setIsExporting(true);
    setExportProgress(2);
    setExportStage('Preparing scenes...');
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const safeTitle = project.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      const aspectSlug = exportAspect.replace(':', 'x');
      const result = await exportMultiSceneVideo({
        scenes,
        baseSettings: project.settings,
        playback: project.playback,
        script: project.script,
        engagement: project.engagement,
        music: project.music,
        musicPresetTrackId: musicTrackId === 'none' ? undefined : musicTrackId,
        musicVolume,
        cameraMotion,
        customBgHex,
        resolution: exportResolution,
        aspect: exportAspect,
        fps: exportFps,
        format: exportFormat,
        includeHand: project.playback.handStyle !== 'none',
        includeSfx: true,
        filename: `${safeTitle || 'storyboard'}-${scenes.length}-scenes-${aspectSlug}.${exportFormat}`,
        onProgress: (pct, stage) => {
          setExportProgress(pct);
          if (stage) setExportStage(stage);
        },
        signal: controller.signal,
      });
      onNotify?.(`Exported ${result.fileName} (${Math.max(0.1, result.bytes / 1024 / 1024).toFixed(1)} MB)`);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        onNotify?.('Multi-scene export cancelled.');
      } else {
        onNotify?.(`Export failed: ${(err as Error)?.message || 'Please try again.'}`);
      }
    } finally {
      setIsExporting(false);
      setExportProgress(0);
      setExportStage('');
      abortRef.current = null;
    }
  };

  useEffect(() => {
    if (!previewOpen) return;
    scenes.forEach((scene) => {
      if (!previewImagesRef.current.has(scene.imageUrl)) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = scene.imageUrl;
        previewImagesRef.current.set(scene.imageUrl, img);
      }
    });
  }, [previewOpen, scenes]);

  useEffect(() => {
    if (!previewOpen || !previewPlaying || scenes.length === 0) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setPreviewTime((prev) => {
        const next = prev + dt;
        if (next >= totalDurationSec) {
          setPreviewPlaying(false);
          return totalDurationSec;
        }
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [previewOpen, previewPlaying, scenes.length, totalDurationSec]);

  useEffect(() => {
    if (!previewOpen || !previewCanvasRef.current || scenes.length === 0) return;
    const canvas = previewCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = exportAspect === '16:9' ? 480 : exportAspect === '1:1' ? 380 : 360;
    const h = exportAspect === '16:9' ? 270 : exportAspect === '1:1' ? 380 : 640;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.fillStyle = project.playback.surface === 'chalkboard' ? '#17201B' : '#FAF9F6';
    ctx.fillRect(0, 0, w, h);

    const windows: Array<{
      scene: StoryScene;
      start: number;
      end: number;
      dur: number;
      transitionIn: SceneTransitionType;
      overlap: number;
    }> = [];
    let cursor = 0;
    for (let i = 0; i < scenes.length; i++) {
      const s = scenes[i];
      const dur = Math.max(2, Number(s.durationSec) || 6);
      const transitionIn: SceneTransitionType = i === 0 ? 'cut' : s.transition || 'fade';
      const overlap = transitionIn === 'cut' ? 0 : Math.min(0.45, dur * 0.25);
      const start = i === 0 ? 0 : Math.max(0, cursor - overlap);
      const end = start + dur;
      cursor = end;
      windows.push({ scene: s, start, end, dur, transitionIn, overlap });
    }

    let activeIdx = windows.length - 1;
    for (let i = 0; i < windows.length; i++) {
      if (previewTime <= windows[i].end) {
        activeIdx = i;
        break;
      }
    }

    const curr = windows[activeIdx];
    const prev = activeIdx > 0 ? windows[activeIdx - 1] : null;
    const drawContainImg = (url: string, alpha = 1, clipX?: number) => {
      const img = previewImagesRef.current.get(url);
      if (!img || !img.complete || img.naturalWidth === 0) return;
      const scale = Math.min((w * 0.92) / img.naturalWidth, (h * 0.84) / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      const dx = (w - dw) / 2;
      const dy = (h - dh) / 2;
      ctx.save();
      ctx.globalAlpha = alpha;
      if (typeof clipX === 'number') {
        ctx.beginPath();
        ctx.rect(0, 0, clipX, h);
        ctx.clip();
      }
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();
    };

    const inTransition =
      prev &&
      curr.transitionIn !== 'cut' &&
      curr.overlap > 0 &&
      previewTime >= curr.start &&
      previewTime < curr.start + curr.overlap;

    if (inTransition && prev) {
      const p = Math.max(0, Math.min(1, (previewTime - curr.start) / curr.overlap));
      const eased = p * p * (3 - 2 * p);
      drawContainImg(prev.scene.imageUrl, 1);
      if (curr.transitionIn === 'fade') {
        drawContainImg(curr.scene.imageUrl, eased);
      } else {
        drawContainImg(curr.scene.imageUrl, 1, Math.round(w * eased));
      }
    } else {
      drawContainImg(curr.scene.imageUrl, 1);
    }

    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.beginPath();
    ctx.roundRect(14, 14, Math.min(w - 28, 220), 28, 8);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 12px "DM Sans", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(curr.scene.title.slice(0, 28), 24, 28);
    ctx.restore();

    if (curr.scene.captionText.trim()) {
      const localT = Math.max(0, previewTime - curr.start);
      const sceneScript = {
        text: curr.scene.captionText,
        showCaptions: true,
        captionPosition: project.script?.captionPosition || 'bottom',
        captionStyle: project.script?.captionStyle || 'card',
        fontSize: project.script?.fontSize || 'md',
        fontScale: project.script?.fontScale ?? 1,
        fontFamily: project.script?.fontFamily || 'sans',
        fontTone: project.script?.fontTone || 'bold',
        textColor: project.script?.textColor || 'auto',
        bgColor: project.script?.bgColor || 'auto',
        highlightMode: project.script?.highlightMode || 'word-pop',
        highlightColor: project.script?.highlightColor || '#FACC15',
        transition: project.script?.transition || 'fade',
        transitionDuration: project.script?.transitionDuration ?? 0.35,
        afterReadMode: project.script?.afterReadMode || 'move',
        timingMode: 'full' as const,
        startTimeSec: 0,
        readAloud: false,
      };
      const cues = parseScriptToCues(curr.scene.captionText, curr.dur, { script: sceneScript });
      drawScriptCaptionOnCanvas(
        ctx,
        w,
        h,
        project.playback.surface,
        { ...project.settings, style: curr.scene.style },
        sceneScript,
        cues,
        localT,
        customBgHex
      );
    }
  }, [previewOpen, previewTime, scenes, project, customBgHex, exportAspect]);

  const dimsLabel =
    exportAspect === '16:9'
      ? exportResolution === '720p' ? '1280×720' : '1920×1080'
      : exportAspect === '1:1'
      ? exportResolution === '720p' ? '720×720' : '1080×1080'
      : exportResolution === '720p' ? '720×1280' : '1080×1920';

  return (
    <div className="space-y-4">
      {/* Storytelling Templates */}
      <section className="rounded-xl border border-stone-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-[12px] font-semibold tracking-tight text-stone-900 dark:text-zinc-100 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              Storytelling Templates
            </h3>
            <p className="text-[11px] text-stone-500 dark:text-zinc-400 mt-0.5">
              One click configures look, hooks, captions &amp; scene sequence.
            </p>
          </div>
          {onOpenYouTubeKit && (
            <button
              type="button"
              onClick={onOpenYouTubeKit}
              className="shrink-0 px-2 py-1 rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-[10px] font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 cursor-pointer"
            >
              YouTube Kit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2">
          {STORYTELLING_TEMPLATES.map((tpl) => {
            const isActive = project.storyTemplateId === tpl.id;
            return (
              <div
                key={tpl.id}
                className={`rounded-lg border p-2.5 transition-colors ${
                  isActive
                    ? 'border-blue-600/80 bg-blue-50/60 dark:border-blue-500 dark:bg-blue-950/30'
                    : 'border-stone-200 dark:border-zinc-800 bg-stone-50/60 dark:bg-zinc-950/40 hover:border-stone-300 dark:hover:border-zinc-700'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[12px] font-semibold text-stone-900 dark:text-zinc-100 truncate">
                        {tpl.name}
                      </span>
                      <span className="text-[10px] font-medium text-stone-500 dark:text-zinc-400 shrink-0">
                        {tpl.category} · {tpl.sceneBlueprints.length} scenes
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-500 dark:text-zinc-400 mt-0.5 leading-snug">
                      {tpl.tagline}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onApplyStoryTemplate(tpl, true)}
                    className={`shrink-0 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-blue-600 text-white hover:bg-blue-700'
                        : 'bg-stone-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:bg-stone-800 dark:hover:bg-white'
                    }`}
                  >
                    {isActive ? (
                      <span className="inline-flex items-center gap-1">
                        <Check className="w-3 h-3" /> Active
                      </span>
                    ) : (
                      'Apply'
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Camera Motion & Multi-Scene Audio Settings */}
      <section className="rounded-xl border border-stone-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 space-y-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-stone-800 dark:text-zinc-200 inline-flex items-center gap-1.5">
              <Video className="w-3.5 h-3.5 text-stone-500" />
              Hand-Tracking Camera
            </span>
            <span className="text-[10px] text-stone-400 dark:text-zinc-500">
              Auto zoom &amp; pull-back
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-stone-100 dark:bg-zinc-800">
            {(
              [
                { id: 'off', label: 'Off' },
                { id: 'subtle', label: 'Subtle' },
                { id: 'cinematic', label: 'Cinematic' },
              ] as Array<{ id: CameraMotionMode; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdateCameraMotion?.(opt.id)}
                className={`py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                  cameraMotion === opt.id
                    ? 'bg-white dark:bg-zinc-900 text-stone-900 dark:text-zinc-100 shadow-xs'
                    : 'text-stone-500 dark:text-zinc-400 hover:text-stone-800 dark:hover:text-zinc-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-stone-200/80 dark:border-zinc-800">
          <label className="space-y-1">
            <span className="text-[10px] font-semibold text-stone-500 dark:text-zinc-400 inline-flex items-center gap-1">
              <Mic className="w-3 h-3" />
              AI Voice
            </span>
            <select
              value={selectedVoice}
              onChange={(e) => setSelectedVoice(e.target.value)}
              className="w-full rounded-md border border-stone-200 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950 px-2 py-1 text-[11px] text-stone-800 dark:text-zinc-200"
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[10px] font-semibold text-stone-500 dark:text-zinc-400 inline-flex items-center gap-1">
              <Music className="w-3 h-3" />
              Background Music
            </span>
            <select
              value={musicTrackId}
              onChange={(e) => setMusicTrackId(e.target.value)}
              className="w-full rounded-md border border-stone-200 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950 px-2 py-1 text-[11px] text-stone-800 dark:text-zinc-200"
            >
              <option value="none">None</option>
              {ROYALTY_FREE_TRACKS.map((tr) => (
                <option key={tr.id} value={tr.id}>
                  {tr.title}
                </option>
              ))}
            </select>
          </label>
        </div>

        {musicTrackId !== 'none' && (
          <div className="flex items-center gap-2 text-[10px] text-stone-500 dark:text-zinc-400">
            <Volume2 className="w-3 h-3 shrink-0" />
            <span className="shrink-0">Music Level</span>
            <input
              type="range"
              min={0}
              max={0.8}
              step={0.04}
              value={musicVolume}
              onChange={(e) => setMusicVolume(Number(e.target.value))}
              className="flex-1 accent-blue-600"
            />
            <span className="font-mono tabular-nums w-8 text-right">
              {Math.round(musicVolume * 100)}%
            </span>
          </div>
        )}
      </section>

      {/* Storyboard Scenes */}
      <section className="rounded-xl border border-stone-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-[12px] font-semibold tracking-tight text-stone-900 dark:text-zinc-100 flex items-center gap-1.5">
              <Film className="w-3.5 h-3.5 text-stone-600 dark:text-zinc-400" />
              Storyboard Scenes
            </h3>
            <p className="text-[11px] text-stone-500 dark:text-zinc-400 tabular-nums mt-0.5">
              {scenes.length} {scenes.length === 1 ? 'scene' : 'scenes'} · Total {totalDurationSec.toFixed(1)}s
            </p>
          </div>

          {scenes.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setPreviewTime(0);
                setPreviewPlaying(true);
                setPreviewOpen(true);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-stone-200 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-800 text-[11px] font-medium text-stone-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-700 cursor-pointer"
            >
              <Play className="w-3 h-3" />
              Preview
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={handleAddCurrentDrawing}
            className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950/60 hover:bg-stone-50 dark:hover:bg-zinc-800 text-[11px] font-medium text-stone-700 dark:text-zinc-200 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            Current
          </button>
          <button
            type="button"
            onClick={() => setLibraryPickerOpen((v) => !v)}
            className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950/60 hover:bg-stone-50 dark:hover:bg-zinc-800 text-[11px] font-medium text-stone-700 dark:text-zinc-200 cursor-pointer"
          >
            <Layers className="w-3 h-3" />
            Library
          </button>
          <button
            type="button"
            onClick={() => uploadInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-950/60 hover:bg-stone-50 dark:hover:bg-zinc-800 text-[11px] font-medium text-stone-700 dark:text-zinc-200 cursor-pointer"
          >
            <Upload className="w-3 h-3" />
            Upload
          </button>
          <input
            ref={uploadInputRef}
            type="file"
            accept="image/*"
            onChange={handleUploadSceneImage}
            className="hidden"
          />
        </div>

        {libraryPickerOpen && (
          <div className="rounded-lg border border-stone-200 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950 p-2 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-stone-700 dark:text-zinc-200">
                Choose from your drawings
              </span>
              <button
                type="button"
                onClick={() => setLibraryPickerOpen(false)}
                className="text-stone-400 hover:text-stone-700 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5 max-h-44 overflow-y-auto pr-0.5">
              {allProjects.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleAddFromLibrary(item)}
                  className="group rounded-md border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden text-left hover:border-blue-500 cursor-pointer"
                >
                  <div className="aspect-square bg-stone-100 dark:bg-zinc-800 overflow-hidden">
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      className="w-full h-full object-contain group-hover:scale-105 transition-transform"
                    />
                  </div>
                  <div className="px-1.5 py-1 text-[10px] font-medium text-stone-700 dark:text-zinc-300 truncate">
                    {item.title}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {scenes.length === 0 ? (
          <div className="rounded-lg border border-dashed border-stone-300 dark:border-zinc-700 py-5 px-3 text-center space-y-1.5">
            <p className="text-[12px] font-medium text-stone-700 dark:text-zinc-300">
              No scenes yet
            </p>
            <p className="text-[11px] text-stone-500 dark:text-zinc-400 leading-relaxed">
              Apply a Storytelling Template above or add drawings to stitch a multi-scene video.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {scenes.map((scene, idx) => (
              <div
                key={scene.id}
                className="rounded-lg border border-stone-200 dark:border-zinc-800 bg-stone-50/70 dark:bg-zinc-950/50 p-2.5 space-y-2"
              >
                <div className="flex items-start gap-2">
                  <img
                    src={scene.imageUrl}
                    alt={scene.title}
                    className="w-11 h-14 rounded-md object-cover border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shrink-0"
                  />
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] font-mono text-stone-400 dark:text-zinc-500 tabular-nums shrink-0">
                        #{idx + 1}
                      </span>
                      <input
                        type="text"
                        value={scene.title}
                        onChange={(e) => handlePatchScene(scene.id, { title: e.target.value })}
                        className="flex-1 min-w-0 bg-transparent text-[12px] font-semibold text-stone-900 dark:text-zinc-100 border-b border-transparent focus:border-blue-500 focus:outline-none truncate"
                        aria-label={`Scene ${idx + 1} title`}
                      />
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <label className="inline-flex items-center gap-1 text-[10px] text-stone-500 dark:text-zinc-400">
                        <span>Sec</span>
                        <input
                          type="number"
                          min={2}
                          max={60}
                          step={0.5}
                          value={scene.durationSec}
                          onChange={(e) =>
                            handlePatchScene(scene.id, {
                              durationSec: Math.max(2, Math.min(60, Number(e.target.value) || 6)),
                            })
                          }
                          className="w-12 rounded border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-1 py-0.5 text-[11px] font-mono text-stone-800 dark:text-zinc-200 tabular-nums"
                        />
                      </label>

                      <select
                        value={scene.style}
                        onChange={(e) =>
                          handlePatchScene(scene.id, { style: e.target.value as AnimationStyle })
                        }
                        className="rounded border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-1.5 py-0.5 text-[10px] text-stone-800 dark:text-zinc-200"
                      >
                        {STYLE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>

                      {idx > 0 && (
                        <select
                          value={scene.transition}
                          onChange={(e) =>
                            handlePatchScene(scene.id, {
                              transition: e.target.value as SceneTransitionType,
                            })
                          }
                          className="rounded border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-1.5 py-0.5 text-[10px] text-stone-800 dark:text-zinc-200"
                          title="Transition from previous scene"
                        >
                          {TRANSITION_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              In: {opt.label}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveScene(idx, -1)}
                      className="p-0.5 text-stone-400 hover:text-stone-700 dark:hover:text-zinc-200 disabled:opacity-30 cursor-pointer"
                      title="Move up"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === scenes.length - 1}
                      onClick={() => handleMoveScene(idx, 1)}
                      className="p-0.5 text-stone-400 hover:text-stone-700 dark:hover:text-zinc-200 disabled:opacity-30 cursor-pointer"
                      title="Move down"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicateScene(scene, idx)}
                      className="p-0.5 text-stone-400 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                      title="Duplicate scene"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteScene(scene.id)}
                      className="p-0.5 text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                      title="Remove scene"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <textarea
                  value={scene.captionText}
                  onChange={(e) => handlePatchScene(scene.id, { captionText: e.target.value })}
                  rows={2}
                  placeholder="Scene caption & AI voiceover script..."
                  className="w-full resize-none rounded-md border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-1 text-[11px] text-stone-800 dark:text-zinc-200 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-blue-500"
                />

                {/* Per-Scene AI Voiceover Row */}
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <button
                      type="button"
                      disabled={generatingVoiceSceneId === scene.id || scene.captionText.trim().length < 2}
                      onClick={() => void handleGenerateSceneVoiceover(scene)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-stone-100 dark:hover:bg-zinc-800 disabled:opacity-50 text-[10px] font-semibold text-stone-700 dark:text-zinc-200 cursor-pointer"
                    >
                      {generatingVoiceSceneId === scene.id ? (
                        <Loader2 className="w-3 h-3 animate-spin text-blue-600" />
                      ) : (
                        <Mic className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                      )}
                      {scene.voiceoverAudioId ? 'Regen Voice' : `AI Voice (${selectedVoice})`}
                    </button>

                    {scene.voiceoverAudioId && (
                      <button
                        type="button"
                        onClick={() => void handlePlaySceneVoiceover(scene)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-[10px] font-semibold cursor-pointer"
                      >
                        {playingVoiceSceneId === scene.id ? (
                          <Square className="w-2.5 h-2.5 fill-current" />
                        ) : (
                          <Play className="w-2.5 h-2.5 fill-current" />
                        )}
                        {scene.voiceoverDurationSec ? `${scene.voiceoverDurationSec.toFixed(1)}s` : 'Play'}
                      </button>
                    )}
                  </div>

                  {scene.voiceoverAudioId && (
                    <button
                      type="button"
                      onClick={() =>
                        handlePatchScene(scene.id, {
                          voiceoverAudioId: undefined,
                          voiceoverDurationSec: undefined,
                          voiceoverName: undefined,
                          voiceoverVoice: undefined,
                        })
                      }
                      className="text-[10px] text-stone-400 hover:text-rose-600 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Multi-Scene Export Controls (9:16, 16:9, 1:1) */}
      <section className="rounded-xl border border-stone-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-semibold text-stone-900 dark:text-zinc-100">
            Stitch &amp; Export Video
          </span>
          <span className="text-[11px] font-mono text-stone-500 dark:text-zinc-400 tabular-nums">
            {dimsLabel} · {totalDurationSec.toFixed(1)}s
          </span>
        </div>

        {/* Aspect Ratio Selector */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-stone-100 dark:bg-zinc-800">
          {(
            [
              { id: '9:16', label: '9:16 Shorts' },
              { id: '16:9', label: '16:9 YouTube' },
              { id: '1:1', label: '1:1 Square' },
            ] as Array<{ id: MultiSceneAspect; label: string }>
          ).map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setExportAspect(a.id)}
              className={`py-1 rounded-md text-[10px] font-semibold cursor-pointer transition-colors ${
                exportAspect === a.id
                  ? 'bg-white dark:bg-zinc-900 text-stone-900 dark:text-zinc-100 shadow-xs'
                  : 'text-stone-500 dark:text-zinc-400 hover:text-stone-800 dark:hover:text-zinc-200'
              }`}
            >
              {a.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <select
            value={exportFormat}
            onChange={(e) => setExportFormat(e.target.value as ExportFormat)}
            className="rounded-md border border-stone-200 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-800 px-2 py-1 text-[11px] font-medium text-stone-800 dark:text-zinc-200"
          >
            <option value="mp4">MP4</option>
            <option value="webm">WebM</option>
          </select>
          <select
            value={exportResolution}
            onChange={(e) => setExportResolution(e.target.value as ExportResolution)}
            className="rounded-md border border-stone-200 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-800 px-2 py-1 text-[11px] font-medium text-stone-800 dark:text-zinc-200"
          >
            <option value="1080p">1080p</option>
            <option value="720p">720p</option>
          </select>
          <select
            value={exportFps}
            onChange={(e) => setExportFps(Number(e.target.value) as ExportFps)}
            className="rounded-md border border-stone-200 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-800 px-2 py-1 text-[11px] font-medium text-stone-800 dark:text-zinc-200"
          >
            <option value={30}>30 fps</option>
            <option value={60}>60 fps</option>
            <option value={24}>24 fps</option>
          </select>
        </div>

        {isExporting ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-medium text-stone-700 dark:text-zinc-200">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                {exportStage || 'Rendering...'}
              </span>
              <span className="font-mono text-stone-500 dark:text-zinc-400 tabular-nums">
                {exportProgress}%
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-stone-200 dark:bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-blue-600 transition-all duration-150"
                style={{ width: `${exportProgress}%` }}
              />
            </div>
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="w-full py-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 text-[11px] font-medium text-stone-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              Cancel Export
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={scenes.length === 0}
            onClick={handleExportMultiScene}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-stone-300 dark:disabled:bg-zinc-800 disabled:text-stone-500 text-white text-[12px] font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Download className="w-3.5 h-3.5" />
            Export {scenes.length}-Scene {exportAspect} {exportFormat.toUpperCase()}
          </button>
        )}
      </section>

      {/* Inline Multi-Scene Preview Modal */}
      {previewOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => {
            setPreviewPlaying(false);
            setPreviewOpen(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-stone-200 dark:border-zinc-800">
              <div className="text-[13px] font-semibold text-stone-900 dark:text-zinc-100">
                Preview ({exportAspect} · {scenes.length} scenes)
              </div>
              <button
                type="button"
                onClick={() => {
                  setPreviewPlaying(false);
                  setPreviewOpen(false);
                }}
                className="p-1 text-stone-400 hover:text-stone-700 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-stone-950 flex justify-center">
              <canvas
                ref={previewCanvasRef}
                width={360}
                height={640}
                className={`rounded-lg bg-white ${
                  exportAspect === '16:9'
                    ? 'w-full aspect-video'
                    : exportAspect === '1:1'
                    ? 'w-[280px] aspect-square'
                    : 'w-[240px] aspect-[9/16]'
                }`}
              />
            </div>
            <div className="px-4 py-3 flex items-center gap-2.5 border-t border-stone-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => {
                  if (previewTime >= totalDurationSec) setPreviewTime(0);
                  setPreviewPlaying((p) => !p);
                }}
                className="w-8 h-8 rounded-full bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center shrink-0 cursor-pointer"
              >
                {previewPlaying ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 ml-0.5 fill-current" />}
              </button>
              <input
                type="range"
                min={0}
                max={totalDurationSec || 1}
                step={0.05}
                value={previewTime}
                onChange={(e) => {
                  setPreviewPlaying(false);
                  setPreviewTime(Number(e.target.value));
                }}
                className="flex-1 accent-blue-600"
              />
              <span className="text-[11px] font-mono text-stone-600 dark:text-zinc-400 tabular-nums shrink-0">
                {previewTime.toFixed(1)}s / {totalDurationSec.toFixed(1)}s
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
