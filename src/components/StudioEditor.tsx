import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Eraser,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  FileText,
  Folder,
  FolderPlus,
  Gauge,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  MessageSquare,
  Mic,
  Music,
  Paintbrush,
  PaintBucket,
  Pause,
  Pencil,
  PenTool,
  Play,
  Redo2,
  RefreshCw,
  Search,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  AnimationStyle,
  BeginnerOutputMode,
  CameraMotionMode,
  CanvasAspectMode,
  ClickSfxId,
  ColorOrder,
  CustomStylePreset,
  DrawingPattern,
  DrawingPlan,
  DrawingProject,
  DrawingSettings,
  EngagementSettings,
  ExportAspect,
  ExportBackground,
  ExportFormat,
  ExportFps,
  ExportQualityPreset,
  ExportResolution,
  HandStyle,
  LayerVisibility,
  LedgerBookStyle,
  MarkerSfxId,
  MusicSettings,
  PageTurnSfxId,
  PaintTool,
  PlaybackSettings,
  ScriptAfterReadMode,
  ScriptCaptionPosition,
  ScriptCaptionStyle,
  ScriptFontFamily,
  ScriptFontSize,
  ScriptFontTone,
  ScriptHighlightMode,
  ScriptSettings,
  ScriptTimingMode,
  ScriptTransitionStyle,
  StoryScene,
  StoryTemplate,
  SketchSoundTimbre,
  SoundEffectSettings,
  StillImageFormat,
  StrokeStrategy,
  StudioPreferences,
  SurfaceStyle,
  SurfaceTexture,
  TimelineBookmark,
  TimelineClipSegment,
  VideoEffect,
  VideoTheme,
  ViewLayerMode,
  VoiceoverSettings,
} from '../types/studio';
import { BatchExportOptions } from '../engine/batchExporter';
import {
  BEGINNER_OUTPUT_OPTIONS,
  BUILTIN_PRESETS,
  CANVAS_ASPECT_OPTIONS,
  DEFAULT_ENGAGEMENT,
  DEFAULT_LAYER_VISIBILITY,
  DEFAULT_PRESET_CATEGORY,
  DEFAULT_SFX_SETTINGS,
  DRAWING_PATTERN_OPTIONS,
  HAND_COLOR_SWATCHES,
  INK_COLOR_SWATCHES,
  INTRO_QUESTION_PRESETS,
  LEDGER_BOOK_OPTIONS,
  OBJECT_PAINT_COLOR_SWATCHES,
  OUTRO_CTA_PRESETS,
  SCRIPT_BG_COLOR_SWATCHES,
  SCRIPT_TEXT_COLOR_SWATCHES,
  SURFACE_TEXTURE_OPTIONS,
  VIDEO_EFFECT_OPTIONS,
  VIDEO_THEME_OPTIONS,
  WHITEBOARD_TEMPLATE_COLOR_SWATCHES,
} from '../data/samples';
import {
  analyzeImageToPlan,
  buildTimelineSegments,
  createScratchBuffers,
  FIXED_VIDEO_ASPECT,
  loadImageElement,
  paintSurfaceBackground,
  renderAnimationFrame,
  resolvePaperDimensions,
  resolveStrokeColor,
  ScratchBuffers,
  TUTORIAL_PAPER_HEIGHT,
  TUTORIAL_PAPER_WIDTH,
} from '../engine/whiteboardEngine';
import {
  applyCameraTransformToContext,
  CameraState,
  computeCameraTransform,
} from '../engine/cameraRig';
import { generateDrawingFromPrompt } from '../utils/promptDrawing';
import { drawHandCursorOnCanvas, onHandAssetsReady } from '../engine/handOverlay';
import { LiveSketchSoundController } from '../engine/sketchAudio';
import { drawDynamicTableLightingOnCanvas } from '../engine/tableBackdrop';
import {
  buildScriptSrt,
  buildStarterScript,
  countScriptWords,
  DEFAULT_SCRIPT_SETTINGS,
  drawScriptCaptionOnCanvas,
  estimateScriptReadingDurationSec,
  getActiveScriptCue,
  hasManualScriptTimestamps,
  parseScriptToCues,
  resolveScriptTimeWindow,
  stripScriptTimestamps,
  updateScriptCueTimestamp,
} from '../engine/scriptEngine';
import {
  canShareVideoFile,
  downloadBlob,
  estimateVideoSizeBytes,
  exportAnimationVideo,
  exportStillImage,
  isMp4RecordingSupported,
  normalizeExportSpeed,
  shareVideoFile,
} from '../engine/exporter';
import { useProjectHistory } from '../hooks/useProjectHistory';
import { getAudioBlob, saveAudioBlob } from '../utils/audioStore';
import {
  ROYALTY_FREE_TRACKS,
  RoyaltyFreeTrackMeta,
  synthesizeRoyaltyFreeTrackBlob,
} from '../engine/royaltyFreeMusic';
import {
  CLICK_SFX_LIBRARY,
  MARKER_SFX_LIBRARY,
  PAGE_TURN_SFX_LIBRARY,
  playClickSfx,
  playMarkerSfxPreview,
  playPageTurnSfx,
} from '../engine/soundEffectsLibrary';
import {
  CAPTION_HIGHLIGHT_COLOR_SWATCHES,
  STORYTELLING_TEMPLATES,
} from '../data/storyTemplates';
import { MultiScenePanel } from './MultiScenePanel';
import { ObjectColorPicker } from './ObjectColorPicker';
import { YouTubeKitModal } from './YouTubeKitModal';
import { autoRenameUploadedAudio } from '../utils/autoRename';
import { formatTimeDisplay, TimelineBar } from './TimelineBar';
import { formatBytes, useToast } from './ToastProvider';

interface StudioEditorProps {
  project: DrawingProject;
  allProjects?: DrawingProject[];
  preferences: StudioPreferences;
  onUpdatePreferences?: (patch: Partial<StudioPreferences>) => void;
  customPresets: CustomStylePreset[];
  presetCategories: string[];
  lastAutoSavedAt?: number | null;
  hasUnsavedChanges?: boolean;
  onSaveCustomPreset: (preset: CustomStylePreset) => void;
  onUpdateCustomPreset: (preset: CustomStylePreset) => void;
  onDeleteCustomPreset: (id: string) => void;
  onCreatePresetCategory: (name: string) => void;
  onRenamePresetCategory: (oldName: string, newName: string) => void;
  onDeletePresetCategory: (name: string) => void;
  onUpdateProject: (updated: DrawingProject) => void;
  onCreateProjectFromImage?: (opts: {
    title: string;
    imageUrl: string;
    width?: number;
    height?: number;
    folderId?: string;
    surface?: SurfaceStyle;
    style?: AnimationStyle;
    scriptText?: string;
  }) => void;
  onNavigatePath?: (pathWithHash: string) => void;
  kidFriendlyPacing?: boolean;
  onHoldPauseChange?: (isHoldPause: boolean, segmentLabel?: string) => void;
  onPlaybackSnapshot?: (snapshot: {
    currentTime: number;
    totalDuration: number;
    isPlaying: boolean;
    segments: TimelineClipSegment[];
    activeSegment?: TimelineClipSegment;
  }) => void;
  seekRequest?: { time: number; play?: boolean; nonce: number } | null;
  onVirtualPenDraw?: (event: {
    active: boolean;
    x: number;
    y: number;
    phase: 'sketch' | 'color' | 'hold' | 'done';
    brushSwapping?: boolean;
    isPlaying: boolean;
    timeSec: number;
  }) => void;
  onOpenBatchExport?: (
    initialProjectIds?: string[],
    defaultOptions?: Partial<BatchExportOptions>
  ) => void;
}

type InspectorTab = 'timing' | 'script' | 'scenes' | 'layers' | 'style' | 'export';

const DURATION_PRESETS = [
  { label: '20s', targetSec: 20 },
  { label: '1m', targetSec: 60 },
  { label: '3m', targetSec: 180 },
  { label: '5m', targetSec: 300 },
  { label: '10m', targetSec: 600 },
];

export const StudioEditor: React.FC<StudioEditorProps> = ({
  project,
  allProjects,
  preferences,
  onUpdatePreferences,
  customPresets,
  presetCategories,
  lastAutoSavedAt,
  hasUnsavedChanges,
  onSaveCustomPreset,
  onUpdateCustomPreset,
  onDeleteCustomPreset,
  onCreatePresetCategory,
  onRenamePresetCategory,
  onDeletePresetCategory,
  onUpdateProject,
  onCreateProjectFromImage,
  onNavigatePath,
  kidFriendlyPacing = false,
  onHoldPauseChange,
  onPlaybackSnapshot,
  seekRequest,
  onVirtualPenDraw,
  onOpenBatchExport,
}) => {
  const onVirtualPenDrawRef = useRef(onVirtualPenDraw);
  onVirtualPenDrawRef.current = onVirtualPenDraw;
  const { showToast } = useToast();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tableStageRef = useRef<HTMLDivElement>(null);
  const handOverlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const boardViewportRef = useRef<HTMLDivElement>(null);
  const [boardBounds, setBoardBounds] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const buffersRef = useRef<ScratchBuffers | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameTsRef = useRef<number | null>(null);

  const [plan, setPlan] = useState<DrawingPlan | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const [currentTime, setCurrentTime] = useState(0);
  const currentTimeRef = useRef(0);

  const [viewMode, setViewMode] = useState<ViewLayerMode>('animation');
  const [previewFitMode, setPreviewFitMode] = useState<'full-width' | 'fit-page'>('full-width');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('timing');
  const [editorMode, setEditorMode] = useState<'quick' | 'pro'>(preferences.editorMode || 'pro');
  const [quickTemplateName, setQuickTemplateName] = useState('');
  const [showQuickSaveTemplate, setShowQuickSaveTemplate] = useState(false);
  const [youtubeKitOpen, setYoutubeKitOpen] = useState(false);
  const [highlightedObjectId, setHighlightedObjectId] = useState<number | null>(null);
  const [pickObjectOnCanvas, setPickObjectOnCanvas] = useState(false);
  const previewWorkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraStateRef = useRef<CameraState | undefined>(undefined);
  const lastCamTimeRef = useRef<number>(0);

  useEffect(() => {
    setHighlightedObjectId(null);
    setPickObjectOnCanvas(false);
  }, [project.id]);

  useEffect(() => {
    if (preferences.editorMode && preferences.editorMode !== editorMode) {
      setEditorMode(preferences.editorMode);
    }
  }, [preferences.editorMode]);

  const handleSetEditorMode = (nextMode: 'quick' | 'pro') => {
    setEditorMode(nextMode);
    onUpdatePreferences?.({ editorMode: nextMode });
  };

  // Live Paint interactive board state
  const livePaintCanvasRef = useRef<HTMLCanvasElement>(null);
  const liveHistoryRef = useRef<ImageData[]>([]);
  const liveHistoryIdxRef = useRef<number>(-1);
  const liveDrawingRef = useRef<{
    active: boolean;
    pointerId: number | null;
    lastX: number;
    lastY: number;
  }>({ active: false, pointerId: null, lastX: 0, lastY: 0 });
  const [liveTool, setLiveTool] = useState<'brush' | 'pen' | 'pencil' | 'fill' | 'eraser'>('brush');
  const [liveColor, setLiveColor] = useState<string>('#1B1A17');
  const [liveBrushSize, setLiveBrushSize] = useState<number>(12);
  const [liveBrushOpacity, setLiveBrushOpacity] = useState<number>(0.95);
  const [liveShowGuide, setLiveShowGuide] = useState<boolean>(true);
  const [liveCanUndo, setLiveCanUndo] = useState<boolean>(false);
  const [liveCanRedo, setLiveCanRedo] = useState<boolean>(false);
  const [liveHasPainted, setLiveHasPainted] = useState<boolean>(false);

  // In-Studio Prompt-to-Draw modal state
  const [showPromptModal, setShowPromptModal] = useState(false);
  const [studioPromptInput, setStudioPromptInput] = useState('');
  const [studioPromptStyle, setStudioPromptStyle] = useState<'auto' | 'pencil' | 'colour'>('pencil');
  const [studioPromptSurface, setStudioPromptSurface] = useState<SurfaceStyle>(project.playback.surface);
  const [isGeneratingStudioPrompt, setIsGeneratingStudioPrompt] = useState(false);
  const [studioPromptError, setStudioPromptError] = useState<string | null>(null);

  // Inline title rename
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(project.title);

  // Preset & category organization UI
  const [presetNameDraft, setPresetNameDraft] = useState('');
  const [presetCategoryDraft, setPresetCategoryDraft] = useState<string>(DEFAULT_PRESET_CATEGORY);
  const [newCategoryInlineDraft, setNewCategoryInlineDraft] = useState('');
  const [isCreatingInlineCatInSave, setIsCreatingInlineCatInSave] = useState(false);
  const [showPresetForm, setShowPresetForm] = useState(false);
  const [showCategoryForm, setShowCategoryForm] = useState(false);
  const [categoryNameDraft, setCategoryNameDraft] = useState('');
  const [activePresetCategoryFilter, setActivePresetCategoryFilter] = useState<string>('all');
  const [presetSearch, setPresetSearch] = useState('');
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});
  const [renamingCategory, setRenamingCategory] = useState<string | null>(null);
  const [renameCategoryDraft, setRenameCategoryDraft] = useState('');

  // Export state (permanently locked to 1080 × 1920 vertical 9:16 Shorts output)
  const [exportResolution] = useState<ExportResolution>('1080p');
  const [exportAspect] = useState<ExportAspect>(FIXED_VIDEO_ASPECT);
  const [exportFormat, setExportFormat] = useState<ExportFormat | 'layers-zip'>(
    preferences.defaultExportFormat || 'mp4'
  );
  const [stillFormat, setStillFormat] = useState<StillImageFormat>('png');
  const [customBgHex, setCustomBgHex] = useState('#F3EFE6');
  const [exportFps, setExportFps] = useState<ExportFps>(preferences.defaultExportFps);
  const [exportQuality, setExportQuality] = useState<ExportQualityPreset>('standard');
  const [exportSpeed, setExportSpeed] = useState<number>(() =>
    normalizeExportSpeed(
      kidFriendlyPacing
        ? project.playback.speed || 0.75
        : preferences.defaultExportSpeed ?? 1
    )
  );
  const [exportIncludeHand, setExportIncludeHand] = useState(preferences.defaultIncludeHand);
  const [exportIncludeTable, setExportIncludeTable] = useState(true);
  const [exportIncludeMusic, setExportIncludeMusic] = useState(true);
  const [exportIncludeVoiceover, setExportIncludeVoiceover] = useState(true);
  const [exportIncludeSketchSound, setExportIncludeSketchSound] = useState(
    project.playback.sketchSoundEnabled !== false
  );
  const sketchAudioRef = useRef<LiveSketchSoundController | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [exportedVideoClip, setExportedVideoClip] = useState<{
    fileName: string;
    blob: Blob;
    bytes: number;
    downloadUrl: string;
    mimeType: string;
    resolution: ExportResolution;
    fps: ExportFps;
    quality: ExportQualityPreset;
    speed?: number;
    hasMusic: boolean;
  } | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const mp4Supported = useMemo(() => isMp4RecordingSupported(), []);

  // Background music state
  const musicFileInputRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [musicObjectUrl, setMusicObjectUrl] = useState<string | null>(null);
  const [isLoadingMusic, setIsLoadingMusic] = useState(false);
  const [loadingPresetTrackId, setLoadingPresetTrackId] = useState<string | null>(null);
  const [previewingTrackId, setPreviewingTrackId] = useState<string | null>(null);
  const musicPreviewAudioRef = useRef<HTMLAudioElement | null>(null);
  const musicPreviewUrlRef = useRef<string | null>(null);

  // Human voiceover state (AI human voice, mic recording, or audio upload)
  const voiceoverFileInputRef = useRef<HTMLInputElement>(null);
  const voiceoverAudioRef = useRef<HTMLAudioElement | null>(null);
  const voiceAuditionAudioRef = useRef<HTMLAudioElement | null>(null);
  const [isAuditioningVoice, setIsAuditioningVoice] = useState(false);
  const [voiceoverObjectUrl, setVoiceoverObjectUrl] = useState<string | null>(null);
  const [aiVoiceName, setAiVoiceName] = useState<'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir'>(
    'Kore'
  );
  const [aiVoiceStyle, setAiVoiceStyle] = useState('Warm Tutorial Teacher');
  const [isGeneratingVoiceover, setIsGeneratingVoiceover] = useState(false);
  const [voiceoverError, setVoiceoverError] = useState<string | null>(null);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [micRecordSeconds, setMicRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micChunksRef = useRef<BlobPart[]>([]);

  useEffect(() => {
    return () => {
      if (musicPreviewAudioRef.current) {
        musicPreviewAudioRef.current.pause();
        musicPreviewAudioRef.current = null;
      }
      if (musicPreviewUrlRef.current) {
        URL.revokeObjectURL(musicPreviewUrlRef.current);
        musicPreviewUrlRef.current = null;
      }
      if (voiceAuditionAudioRef.current) {
        voiceAuditionAudioRef.current.pause();
        voiceAuditionAudioRef.current = null;
      }
    };
  }, []);

  // Render link (/api/v1/renders) state
  const [renderLinkFormat, setRenderLinkFormat] = useState<ExportFormat>('mp4');
  const [isCreatingRenderLink, setIsCreatingRenderLink] = useState(false);
  const [renderLinkStatus, setRenderLinkStatus] = useState<string | null>(null);
  const [renderLinkError, setRenderLinkError] = useState<string | null>(null);
  const [createdRenderLink, setCreatedRenderLink] = useState<{
    renderId: string;
    url: string;
    pathWithHash: string;
    format: ExportFormat;
    expiresAt: string;
  } | null>(null);
  const [copiedRenderUrl, setCopiedRenderUrl] = useState(false);

  useEffect(() => {
    if (preferences.defaultExportFormat) {
      setExportFormat(preferences.defaultExportFormat);
    }
  }, [preferences.defaultExportFormat]);

  useEffect(() => {
    if (!kidFriendlyPacing && typeof preferences.defaultExportSpeed === 'number') {
      setExportSpeed(normalizeExportSpeed(preferences.defaultExportSpeed));
    }
  }, [kidFriendlyPacing, preferences.defaultExportSpeed]);

  const visibility: LayerVisibility = project.layerVisibility || DEFAULT_LAYER_VISIBILITY;
  const scriptSettings: ScriptSettings = project.script || DEFAULT_SCRIPT_SETTINGS;
  const [completedCueIds, setCompletedCueIds] = useState<string[]>([]);
  const completedCueIdSet = useMemo(() => new Set(completedCueIds), [completedCueIds]);
  const completedCueIdSetRef = useRef<ReadonlySet<string>>(completedCueIdSet);
  completedCueIdSetRef.current = completedCueIdSet;
  const lastSpokenCueRef = useRef<string | null>(null);
  const speechSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';
  const [speechVoices, setSpeechVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    if (!speechSupported) return;
    const loadVoices = () => {
      try {
        setSpeechVoices(window.speechSynthesis.getVoices() || []);
      } catch {
        setSpeechVoices([]);
      }
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
    };
  }, [speechSupported]);

  const projectRef = useRef(project);
  projectRef.current = project;

  const engagementSettings: EngagementSettings = project.engagement || DEFAULT_ENGAGEMENT;

  const sfxSettings: SoundEffectSettings = useMemo(() => {
    const base = project.playback.sfx;
    const rawTimbre = project.playback.sketchSoundTimbre;
    const fallbackMarker: MarkerSfxId =
      rawTimbre === 'pencil' ||
      rawTimbre === 'chalk' ||
      rawTimbre === 'brush' ||
      rawTimbre === 'agent' ||
      rawTimbre === 'marker-chisel' ||
      rawTimbre === 'marker-fine'
        ? rawTimbre
        : rawTimbre === 'marker'
        ? 'marker-chisel'
        : DEFAULT_SFX_SETTINGS.markerPreset;
    return {
      markerEnabled: base?.markerEnabled ?? project.playback.sketchSoundEnabled !== false,
      markerPreset: base?.markerPreset || fallbackMarker,
      markerVolume: base?.markerVolume ?? project.playback.sketchSoundVolume ?? 0.65,
      pageTurnEnabled: base?.pageTurnEnabled ?? DEFAULT_SFX_SETTINGS.pageTurnEnabled,
      pageTurnPreset: base?.pageTurnPreset || DEFAULT_SFX_SETTINGS.pageTurnPreset,
      pageTurnVolume: base?.pageTurnVolume ?? DEFAULT_SFX_SETTINGS.pageTurnVolume,
      clickEnabled: base?.clickEnabled ?? DEFAULT_SFX_SETTINGS.clickEnabled,
      clickPreset: base?.clickPreset || DEFAULT_SFX_SETTINGS.clickPreset,
      clickVolume: base?.clickVolume ?? DEFAULT_SFX_SETTINGS.clickVolume,
    };
  }, [
    project.playback.sfx,
    project.playback.sketchSoundEnabled,
    project.playback.sketchSoundVolume,
    project.playback.sketchSoundTimbre,
  ]);

  const lastSfxCueRef = useRef<{ segId: string; phase: string; lastClickAt: number }>({
    segId: '',
    phase: '',
    lastClickAt: -1,
  });

  useEffect(() => {
    setExportIncludeSketchSound(
      sfxSettings.markerEnabled || sfxSettings.pageTurnEnabled || sfxSettings.clickEnabled
    );
  }, [project.id, sfxSettings.markerEnabled, sfxSettings.pageTurnEnabled, sfxSettings.clickEnabled]);

  useEffect(() => {
    return () => {
      sketchAudioRef.current?.dispose();
      sketchAudioRef.current = null;
    };
  }, []);

  const {
    canUndo,
    canRedo,
    nextUndoLabel,
    nextRedoLabel,
    recordChange,
    undo: undoHistory,
    redo: redoHistory,
  } = useProjectHistory({
    settings: project.settings,
    playback: project.playback,
    layerVisibility: visibility,
    script: project.script,
    engagement: project.engagement,
  });

  const handleUndo = useCallback(() => {
    const snapshot = undoHistory();
    if (!snapshot) return;
    const latest = projectRef.current;
    onUpdateProject({
      ...latest,
      updatedAt: Date.now(),
      settings: snapshot.settings,
      playback: snapshot.playback,
      layerVisibility: snapshot.layerVisibility,
      script: snapshot.script,
      engagement: snapshot.engagement,
    });
  }, [undoHistory, onUpdateProject]);

  const handleRedo = useCallback(() => {
    const snapshot = redoHistory();
    if (!snapshot) return;
    const latest = projectRef.current;
    onUpdateProject({
      ...latest,
      updatedAt: Date.now(),
      settings: snapshot.settings,
      playback: snapshot.playback,
      layerVisibility: snapshot.layerVisibility,
      script: snapshot.script,
      engagement: snapshot.engagement,
    });
  }, [redoHistory, onUpdateProject]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;

      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (target.isContentEditable || tag === 'TEXTAREA' || tag === 'SELECT') {
          return;
        }
        if (tag === 'INPUT') {
          const inputType = (target as HTMLInputElement).type;
          if (inputType !== 'range' && inputType !== 'checkbox' && inputType !== 'button') {
            return;
          }
        }
      }

      const key = e.key.toLowerCase();
      if (key === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if (key === 'y' && !e.shiftKey && !e.metaKey) {
        e.preventDefault();
        handleRedo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, handleRedo]);

  useEffect(() => {
    setTitleDraft(project.title);
    setIsEditingTitle(false);
    setExportMessage(null);
    setExportedVideoClip(null);
    setCreatedRenderLink(null);
    setRenderLinkError(null);
    setRenderLinkStatus(null);
    setExportSpeed(
      normalizeExportSpeed(
        kidFriendlyPacing
          ? project.playback.speed || 0.75
          : preferences.defaultExportSpeed ?? 1
      )
    );
  }, [
    project.id,
    project.title,
    kidFriendlyPacing,
    project.playback.speed,
    preferences.defaultExportSpeed,
  ]);

  useEffect(() => {
    const url = exportedVideoClip?.downloadUrl;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [exportedVideoClip?.downloadUrl]);

  const { segments, totalDuration } = useMemo(() => {
    if (!plan) return { segments: [], totalDuration: 1 };
    return buildTimelineSegments(plan, project.settings, project.engagement);
  }, [plan, project.settings, project.engagement]);

  const sketchEndSec = useMemo(() => {
    const sketchSegs = segments.filter((s) => s.phase === 'sketch');
    return sketchSegs.length > 0
      ? sketchSegs[sketchSegs.length - 1].endTime
      : totalDuration * 0.55;
  }, [segments, totalDuration]);

  const scriptTimeWindow = useMemo(
    () => resolveScriptTimeWindow(scriptSettings, totalDuration, sketchEndSec),
    [scriptSettings, totalDuration, sketchEndSec]
  );

  const scriptCues = useMemo(
    () =>
      parseScriptToCues(scriptSettings.text, totalDuration, {
        script: scriptSettings,
        sketchEndSec,
      }),
    [scriptSettings, totalDuration, sketchEndSec]
  );
  const scriptHasManualTimestamps = useMemo(
    () => hasManualScriptTimestamps(scriptSettings.text),
    [scriptSettings.text]
  );
  const scriptWordCount = useMemo(
    () => countScriptWords(scriptSettings.text),
    [scriptSettings.text]
  );
  const scriptReadDurationSec = useMemo(
    () => estimateScriptReadingDurationSec(scriptSettings.text),
    [scriptSettings.text]
  );
  const activeScriptCue = useMemo(
    () =>
      getActiveScriptCue(scriptCues, currentTime, {
        afterReadMode: scriptSettings.afterReadMode || 'move',
        hiddenCueIds:
          (scriptSettings.afterReadMode || 'move') === 'hide' ? completedCueIdSet : undefined,
      }),
    [scriptCues, currentTime, scriptSettings.afterReadMode, completedCueIdSet]
  );

  // Reset read/hidden cues if script text changes, project switches, or user switches back to 'move'
  useEffect(() => {
    setCompletedCueIds([]);
    lastSpokenCueRef.current = null;
  }, [project.id, scriptSettings.text, scriptSettings.afterReadMode]);

  // Mark cues as read once playback finishes reading them when afterReadMode === 'hide'
  useEffect(() => {
    if (
      (scriptSettings.afterReadMode || 'move') !== 'hide' ||
      !isPlaying ||
      viewMode !== 'animation' ||
      isExporting ||
      scriptCues.length === 0
    ) {
      return;
    }

    const newlyCompleted = scriptCues
      .filter((cue) => currentTime >= cue.endTime - 0.015 || currentTime >= totalDuration - 0.02)
      .map((cue) => cue.id);

    if (newlyCompleted.length === 0) return;

    setCompletedCueIds((prev) => {
      const prevSet = new Set(prev);
      let changed = false;
      for (const id of newlyCompleted) {
        if (!prevSet.has(id)) {
          prevSet.add(id);
          changed = true;
        }
      }
      return changed ? Array.from(prevSet) : prev;
    });
  }, [
    scriptSettings.afterReadMode,
    isPlaying,
    viewMode,
    isExporting,
    currentTime,
    totalDuration,
    scriptCues,
  ]);

  const normalizedExportSpeed = useMemo(
    () => normalizeExportSpeed(exportSpeed),
    [exportSpeed]
  );

  const exportDurationSec = useMemo(
    () => totalDuration / normalizedExportSpeed,
    [totalDuration, normalizedExportSpeed]
  );

  const estimatedVideoBytes = useMemo(() => {
    if (exportFormat !== 'webm' && exportFormat !== 'mp4') return 0;
    const hasMusic =
      exportIncludeMusic &&
      Boolean(project.music) &&
      !project.music!.muted &&
      project.music!.volume > 0;
    const hasVoice =
      exportIncludeVoiceover &&
      Boolean(project.voiceover) &&
      !project.voiceover!.muted &&
      project.voiceover!.volume > 0;
    const hasSketch =
      exportIncludeSketchSound &&
      ((sfxSettings.markerEnabled && sfxSettings.markerVolume > 0.01) ||
        (sfxSettings.pageTurnEnabled && sfxSettings.pageTurnPreset !== 'none' && sfxSettings.pageTurnVolume > 0.01) ||
        (sfxSettings.clickEnabled && sfxSettings.clickPreset !== 'none' && sfxSettings.clickVolume > 0.01));
    const tailHold = Math.min(1.2, Math.max(0.4, 1.0 / normalizedExportSpeed));
    return estimateVideoSizeBytes(
      exportDurationSec + tailHold,
      exportResolution,
      exportQuality,
      hasMusic || hasVoice || hasSketch
    );
  }, [
    exportFormat,
    exportIncludeMusic,
    exportIncludeVoiceover,
    exportIncludeSketchSound,
    sfxSettings,
    project.music,
    project.voiceover,
    exportDurationSec,
    normalizedExportSpeed,
    exportResolution,
    exportQuality,
  ]);

  useEffect(() => {
    const el = boardViewportRef.current;
    if (!el) return;

    const updateBounds = (width: number, height: number) => {
      const nextW = Math.floor(width);
      const nextH = Math.floor(height);
      setBoardBounds((prev) =>
        Math.abs(prev.width - nextW) >= 2 || Math.abs(prev.height - nextH) >= 2
          ? { width: nextW, height: nextH }
          : prev
      );
    };

    const rect = el.getBoundingClientRect();
    updateBounds(rect.width, rect.height);

    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        updateBounds(entry.contentRect.width, entry.contentRect.height);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const resolvedPaperDims = useMemo(
    () => resolvePaperDimensions(project.settings),
    [project.settings]
  );
  const activePaperWidth = plan?.width || resolvedPaperDims.width;
  const activePaperHeight = plan?.height || resolvedPaperDims.height;
  const boardAspectRatio = activePaperWidth / Math.max(1, activePaperHeight);

  const fittedBoardSize = useMemo(() => {
    if (boardBounds.width <= 0) return null;
    const maxW = Math.min(1240, boardBounds.width);
    const isDesktop = typeof window !== 'undefined' ? window.innerWidth >= 1024 : true;
    const maxH = isDesktop
      ? boardBounds.height > 0
        ? boardBounds.height
        : 640
      : Math.max(300, Math.round((typeof window !== 'undefined' ? window.innerHeight : 760) * 0.68));

    let width = maxW;
    let height = width / boardAspectRatio;
    if (maxH > 0 && height > maxH) {
      height = maxH;
      width = height * boardAspectRatio;
    }

    return {
      width: Math.max(120, Math.floor(width)),
      height: Math.max(90, Math.floor(height)),
    };
  }, [boardBounds.width, boardBounds.height, boardAspectRatio]);

  const analysisKey = `${project.id}|${project.imageUrl}|${project.settings.style}|${project.settings.strategy}|${project.settings.inkThreshold}|${project.settings.subjectRadius}|${project.settings.hdMode}|${project.settings.brush.size}|${project.settings.brush.swing}|${project.settings.brush.seed}|${(project.settings.colorBrushPause ?? 0) > 0.02 ? 'brush-grouped' : 'brush-flat'}|${project.settings.difficultyMode ?? 'default'}|${project.settings.canvasAspect ?? '9:16'}|${project.settings.customPaperWidth ?? 0}|${project.settings.artworkWidthRatio ?? 1}`;

  useEffect(() => {
    let cancelled = false;
    setIsAnalyzing(true);
    setLoadError(null);

    const timer = setTimeout(async () => {
      try {
        const img =
          imgRef.current && imgRef.current.src === project.imageUrl
            ? imgRef.current
            : await loadImageElement(project.imageUrl);
        if (cancelled) return;
        imgRef.current = img;

        const computedPlan = analyzeImageToPlan(img, project.settings);
        if (cancelled) return;

        let effectiveSettings = project.settings;
        if (project.settings.smartSuggest && computedPlan.metrics) {
          const paceScale = kidFriendlyPacing ? 1.65 : 1;
          const nextLine = Math.min(600, Math.round(computedPlan.metrics.suggestedLineDuration * paceScale));
          const nextColor = Math.min(600, Math.round(computedPlan.metrics.suggestedColorDuration * paceScale));
          if (
            project.settings.lineDuration !== nextLine ||
            project.settings.colorDuration !== nextColor
          ) {
            effectiveSettings = {
              ...project.settings,
              lineDuration: nextLine,
              colorDuration: nextColor,
            };
            onUpdateProject({
              ...project,
              updatedAt: Date.now(),
              settings: effectiveSettings,
            });
          }
        }

        buffersRef.current = createScratchBuffers(computedPlan.width, computedPlan.height);
        setPlan(computedPlan);
        setIsAnalyzing(false);

        const prefersReduced =
          typeof window !== 'undefined' &&
          window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

        if (prefersReduced) {
          const { totalDuration: dur } = buildTimelineSegments(
            computedPlan,
            effectiveSettings,
            project.engagement
          );
          currentTimeRef.current = dur;
          setCurrentTime(dur);
          setIsPlaying(false);
        } else {
          currentTimeRef.current = 0;
          setCurrentTime(0);
          setIsPlaying(true);
        }
      } catch {
        if (!cancelled) {
          setLoadError('This illustration could not be loaded. Try uploading a PNG, JPEG, or WEBP file.');
          setIsAnalyzing(false);
        }
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [analysisKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const paintFrame = useCallback(
    (timeSec: number) => {
      const canvas = canvasRef.current;
      if (!canvas || !plan || !buffersRef.current) return;

      if (canvas.width !== plan.width || canvas.height !== plan.height) {
        canvas.width = plan.width;
        canvas.height = plan.height;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const overlayCanvas = handOverlayCanvasRef.current;

      if (viewMode === 'live-paint') {
        ctx.clearRect(0, 0, plan.width, plan.height);
        paintSurfaceBackground(
          ctx,
          plan.width,
          plan.height,
          project.playback.surface,
          project.settings.style,
          customBgHex,
          project.playback.ledgerStyle || 'plain',
          {
            surfaceTexture: project.playback.surfaceTexture || 'smooth',
            surfaceTextureIntensity: project.playback.surfaceTextureIntensity ?? 0.55,
            templateLineColor: project.playback.templateLineColor || 'auto',
            templateLineOpacity: project.playback.templateLineOpacity ?? 0.75,
          }
        );
        if (liveShowGuide) {
          ctx.save();
          ctx.globalAlpha = 0.22;
          if (plan.bgSketchCanvas && visibility.showBg) {
            ctx.drawImage(plan.bgSketchCanvas, 0, 0);
          }
          if (plan.fgSketchCanvas && visibility.showFg) {
            ctx.drawImage(plan.fgSketchCanvas, 0, 0);
          }
          if (!plan.fgSketchCanvas && !plan.bgSketchCanvas) {
            ctx.drawImage(plan.lineCanvas, 0, 0);
          }
          ctx.restore();
        }
        if (overlayCanvas) {
          const octx = overlayCanvas.getContext('2d');
          if (octx) {
            octx.setTransform(1, 0, 0, 1, 0, 0);
            octx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
          }
        }
        sketchAudioRef.current?.silence();
        onVirtualPenDrawRef.current?.({
          active: false,
          x: 0,
          y: 0,
          phase: 'hold',
          isPlaying: false,
          timeSec,
        });
        return;
      }

      const camMode: CameraMotionMode =
        viewMode === 'animation' ? project.playback.cameraMotion || 'off' : 'off';
      const useCamZoom = camMode !== 'off';
      let drawTargetCtx: CanvasRenderingContext2D = ctx;
      let workCanvas: HTMLCanvasElement | null = null;
      if (useCamZoom) {
        if (!previewWorkCanvasRef.current) {
          previewWorkCanvasRef.current = document.createElement('canvas');
        }
        workCanvas = previewWorkCanvasRef.current;
        if (workCanvas.width !== plan.width || workCanvas.height !== plan.height) {
          workCanvas.width = plan.width;
          workCanvas.height = plan.height;
        }
        const wctx = workCanvas.getContext('2d');
        if (wctx) drawTargetCtx = wctx;
      }

      const cursor = renderAnimationFrame(
        drawTargetCtx,
        plan,
        segments,
        project.settings,
        project.playback.surface,
        viewMode,
        timeSec,
        buffersRef.current,
        visibility,
        {
          customBgHex,
          ledgerStyle: project.playback.ledgerStyle || 'plain',
          surfaceTexture: project.playback.surfaceTexture || 'smooth',
          surfaceTextureIntensity: project.playback.surfaceTextureIntensity ?? 0.55,
          templateLineColor: project.playback.templateLineColor || 'auto',
          templateLineOpacity: project.playback.templateLineOpacity ?? 0.75,
          videoTheme: project.playback.videoTheme || 'classic-studio',
          videoEffect: project.playback.videoEffect || 'none',
          videoEffectIntensity: project.playback.videoEffectIntensity ?? 0.6,
          engagement: project.engagement,
        }
      );

      const totalPreviewDur = segments.length > 0 ? segments[segments.length - 1].endTime : 1;
      const dtCam =
        lastCamTimeRef.current > 0 && Math.abs(timeSec - lastCamTimeRef.current) < 0.25
          ? Math.max(0.016, Math.abs(timeSec - lastCamTimeRef.current))
          : 1 / 30;
      lastCamTimeRef.current = timeSec;

      const camStep = computeCameraTransform({
        mode: camMode,
        cursor,
        timeSec,
        totalDuration: totalPreviewDur,
        canvasWidth: plan.width,
        canvasHeight: plan.height,
        prevState: cameraStateRef.current,
        dtSec: dtCam,
      });
      cameraStateRef.current = camStep.nextState;

      if (useCamZoom && workCanvas) {
        ctx.save();
        ctx.clearRect(0, 0, plan.width, plan.height);
        applyCameraTransformToContext(ctx, camStep.transform, plan.width, plan.height);
        ctx.drawImage(workCanvas, 0, 0);
        ctx.restore();
      }

      if (viewMode === 'animation') {
        const sketchEnabled = sfxSettings.markerEnabled && sfxSettings.markerVolume > 0.01;
        if (sketchEnabled && isPlayingRef.current && !isExporting && !sketchAudioRef.current) {
          sketchAudioRef.current = new LiveSketchSoundController();
        }
        sketchAudioRef.current?.updateFrame({
          isPlaying: isPlayingRef.current,
          isExporting,
          viewMode,
          active: cursor.active,
          phase: cursor.phase,
          brushSwapping: cursor.brushSwapping,
          x: cursor.x,
          y: cursor.y,
          width: plan.width,
          speed: project.playback.speed || 1,
          enabled: sketchEnabled,
          volume: sfxSettings.markerVolume,
          timbre: sfxSettings.markerPreset,
          handStyle: project.playback.handStyle,
          style: project.settings.style,
          surface: project.playback.surface,
        });

        // Trigger discrete Page Turn and Click SFX live during playback
        if (isPlayingRef.current && !isExporting) {
          const activeSeg = segments.find((s) => timeSec >= s.startTime && timeSec < s.endTime);
          if (activeSeg && activeSeg.id !== lastSfxCueRef.current.segId) {
            const prevPhase = lastSfxCueRef.current.phase;
            if (prevPhase && activeSeg.phase !== prevPhase) {
              if (sfxSettings.pageTurnEnabled && sfxSettings.pageTurnPreset !== 'none') {
                playPageTurnSfx(sfxSettings.pageTurnPreset, sfxSettings.pageTurnVolume * 0.8);
              }
            } else if (
              (activeSeg.phase === 'sketch' || activeSeg.phase === 'color') &&
              (lastSfxCueRef.current.lastClickAt < 0 ||
                Math.abs(timeSec - lastSfxCueRef.current.lastClickAt) >= 1.25)
            ) {
              if (sfxSettings.clickEnabled && sfxSettings.clickPreset !== 'none') {
                playClickSfx(sfxSettings.clickPreset, sfxSettings.clickVolume * 0.72);
                lastSfxCueRef.current.lastClickAt = timeSec;
              }
            }
            lastSfxCueRef.current.segId = activeSeg.id;
            lastSfxCueRef.current.phase = activeSeg.phase;
          }
        }
        onVirtualPenDrawRef.current?.({
          active: cursor.active,
          x: cursor.x,
          y: cursor.y,
          phase: cursor.phase,
          brushSwapping: cursor.brushSwapping,
          isPlaying: isPlayingRef.current,
          timeSec,
        });
        if (scriptSettings.showCaptions && scriptCues.length > 0) {
          drawScriptCaptionOnCanvas(
            ctx,
            plan.width,
            plan.height,
            project.playback.surface,
            project.settings,
            scriptSettings,
            scriptCues,
            timeSec,
            customBgHex,
            {
              previewReveal: !isPlayingRef.current,
              hiddenCueIds:
                (scriptSettings.afterReadMode || 'move') === 'hide'
                  ? completedCueIdSetRef.current
                  : undefined,
            }
          );
        }

        const overlayHost = boardViewportRef.current || tableStageRef.current;
        if (overlayCanvas && overlayHost) {
          const tableRect = overlayHost.getBoundingClientRect();
          const paperRect = canvas.getBoundingClientRect();
          if (
            tableRect.width > 0 &&
            tableRect.height > 0 &&
            paperRect.width > 0 &&
            paperRect.height > 0
          ) {
            const dpr =
              typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
            const targetW = Math.max(1, Math.round(tableRect.width * dpr));
            const targetH = Math.max(1, Math.round(tableRect.height * dpr));
            if (overlayCanvas.width !== targetW || overlayCanvas.height !== targetH) {
              overlayCanvas.width = targetW;
              overlayCanvas.height = targetH;
            }
            const octx = overlayCanvas.getContext('2d');
            if (octx) {
              octx.setTransform(1, 0, 0, 1, 0, 0);
              octx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);

              const highlightedSubj =
                !isAnalyzing && !loadError && !isPlayingRef.current && highlightedObjectId !== null
                  ? plan.subjects.find((s) => s.id === highlightedObjectId) || null
                  : null;

              if (!isAnalyzing && !loadError && (cursor.active || highlightedSubj)) {
                const offsetX = paperRect.left - tableRect.left;
                const offsetY = paperRect.top - tableRect.top;
                const scaleX = paperRect.width / plan.width;
                const scaleY = paperRect.height / plan.height;
                octx.save();
                if (useCamZoom) {
                  octx.beginPath();
                  octx.rect(
                    offsetX * dpr,
                    offsetY * dpr,
                    paperRect.width * dpr,
                    paperRect.height * dpr
                  );
                  octx.clip();
                }
                octx.setTransform(
                  dpr * scaleX,
                  0,
                  0,
                  dpr * scaleY,
                  offsetX * dpr,
                  offsetY * dpr
                );
                if (useCamZoom) {
                  applyCameraTransformToContext(octx, camStep.transform, plan.width, plan.height);
                }

                if (highlightedSubj) {
                  const pad = Math.max(8, Math.round(plan.width * 0.01));
                  const bx = Math.max(2, highlightedSubj.bbox.minX - pad);
                  const by = Math.max(2, highlightedSubj.bbox.minY - pad);
                  const bw = Math.min(plan.width - bx - 2, Math.max(24, highlightedSubj.bbox.maxX - highlightedSubj.bbox.minX + pad * 2));
                  const bh = Math.min(plan.height - by - 2, Math.max(24, highlightedSubj.bbox.maxY - highlightedSubj.bbox.minY + pad * 2));
                  const customHex = project.settings.objectColors?.[String(highlightedSubj.id)];
                  const validHex =
                    customHex && /^#[0-9a-fA-F]{6}$/.test(customHex) ? customHex : '#2563EB';
                  const subjIdx = plan.subjects.findIndex((s) => s.id === highlightedSubj.id);

                  octx.save();
                  octx.fillStyle = `${validHex}18`;
                  octx.beginPath();
                  octx.roundRect(bx, by, bw, bh, 10);
                  octx.fill();

                  octx.strokeStyle = validHex;
                  octx.lineWidth = Math.max(2.5, plan.width / 260);
                  octx.setLineDash([Math.max(8, plan.width / 80), Math.max(6, plan.width / 110)]);
                  octx.beginPath();
                  octx.roundRect(bx, by, bw, bh, 10);
                  octx.stroke();
                  octx.setLineDash([]);

                  const badgeText = `#${subjIdx + 1} ${highlightedSubj.label || `Object ${subjIdx + 1}`}`;
                  const fontSize = Math.max(13, Math.round(plan.width / 46));
                  octx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
                  const textW = octx.measureText(badgeText).width;
                  const chipPadX = fontSize * 0.65;
                  const chipH = fontSize * 1.65;
                  const chipW = textW + chipPadX * 2;
                  const chipX = Math.max(6, Math.min(plan.width - chipW - 6, bx));
                  const chipY = by > chipH + 8 ? by - chipH - 6 : by + 6;

                  octx.fillStyle = validHex;
                  octx.beginPath();
                  octx.roundRect(chipX, chipY, chipW, chipH, 7);
                  octx.fill();
                  octx.fillStyle = '#FFFFFF';
                  octx.textBaseline = 'middle';
                  octx.fillText(badgeText, chipX + chipPadX, chipY + chipH / 2 + 0.5);
                  octx.restore();
                }

                if (cursor.active) {
                  drawDynamicTableLightingOnCanvas(
                    octx,
                    cursor,
                    project.playback.handStyle,
                    plan.width,
                    project.playback.handSize ?? 1
                  );
                  drawHandCursorOnCanvas(octx, cursor, project.playback.handStyle, plan.width, {
                    inkColor:
                      cursor.inkColor ||
                      resolveStrokeColor(project.settings, project.playback.surface),
                    handColor: project.playback.handColor,
                    handSize: project.playback.handSize ?? 1,
                    paintTool: project.playback.paintTool || 'brush',
                    sprayTimeSec: timeSec,
                    canvasHeight: plan.height,
                  });
                }
                octx.restore();
              }
            }
          }
        } else {
          // Fallback if full-table overlay ref is unavailable
          drawHandCursorOnCanvas(ctx, cursor, project.playback.handStyle, plan.width, {
            inkColor: cursor.inkColor || resolveStrokeColor(project.settings, project.playback.surface),
            handColor: project.playback.handColor,
            handSize: project.playback.handSize ?? 1,
            paintTool: project.playback.paintTool || 'brush',
            sprayTimeSec: timeSec,
            canvasHeight: plan.height,
          });
        }
      } else {
        if (overlayCanvas) {
          const octx = overlayCanvas.getContext('2d');
          if (octx) {
            octx.setTransform(1, 0, 0, 1, 0, 0);
            octx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
          }
        }
        sketchAudioRef.current?.silence();
        onVirtualPenDrawRef.current?.({
          active: false,
          x: 0,
          y: 0,
          phase: 'hold',
          isPlaying: false,
          timeSec,
        });
      }
    },
    [
      plan,
      segments,
      project.settings,
      project.engagement,
      project.playback.surface,
      project.playback.ledgerStyle,
      project.playback.surfaceTexture,
      project.playback.surfaceTextureIntensity,
      project.playback.templateLineColor,
      project.playback.templateLineOpacity,
      project.playback.handStyle,
      project.playback.handColor,
      project.playback.handSize,
      project.playback.paintTool,
      project.playback.speed,
      project.playback.videoTheme,
      project.playback.videoEffect,
      project.playback.videoEffectIntensity,
      project.playback.cameraMotion,
      sfxSettings,
      viewMode,
      liveShowGuide,
      visibility,
      customBgHex,
      scriptSettings,
      scriptCues,
      isAnalyzing,
      isExporting,
      loadError,
      highlightedObjectId,
    ]
  );

  // Live Paint canvas dimension sync & history helpers (matches active full-width paper)
  const liveCanvasDims = useMemo(
    () => ({
      width: activePaperWidth || TUTORIAL_PAPER_WIDTH,
      height: activePaperHeight || TUTORIAL_PAPER_HEIGHT,
    }),
    [activePaperWidth, activePaperHeight]
  );

  const checkLiveHasPixels = useCallback((canvas: HTMLCanvasElement): boolean => {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return false;
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 3; i < data.length; i += 16) {
      if (data[i] > 8) return true;
    }
    return false;
  }, []);

  const syncLiveHistoryFlags = useCallback(() => {
    const idx = liveHistoryIdxRef.current;
    const len = liveHistoryRef.current.length;
    setLiveCanUndo(idx > 0);
    setLiveCanRedo(idx >= 0 && idx < len - 1);
    const canvas = livePaintCanvasRef.current;
    setLiveHasPainted(canvas ? checkLiveHasPixels(canvas) : false);
  }, [checkLiveHasPixels]);

  const pushLiveSnapshot = useCallback(() => {
    const canvas = livePaintCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    const snap = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const sliced = liveHistoryRef.current.slice(0, liveHistoryIdxRef.current + 1);
    sliced.push(snap);
    if (sliced.length > 24) sliced.shift();
    liveHistoryRef.current = sliced;
    liveHistoryIdxRef.current = sliced.length - 1;
    syncLiveHistoryFlags();
  }, [syncLiveHistoryFlags]);

  useEffect(() => {
    liveHistoryRef.current = [];
    liveHistoryIdxRef.current = -1;
    setLiveCanUndo(false);
    setLiveCanRedo(false);
    setLiveHasPainted(false);
    setStudioPromptSurface(project.playback.surface);
  }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (viewMode !== 'live-paint') return;
    const canvas = livePaintCanvasRef.current;
    if (!canvas) return;
    if (canvas.width !== liveCanvasDims.width || canvas.height !== liveCanvasDims.height) {
      canvas.width = liveCanvasDims.width;
      canvas.height = liveCanvasDims.height;
      liveHistoryRef.current = [];
      liveHistoryIdxRef.current = -1;
    }
    if (liveHistoryRef.current.length === 0) {
      pushLiveSnapshot();
    }
  }, [viewMode, liveCanvasDims.width, liveCanvasDims.height, pushLiveSnapshot]);

  const handleLiveUndo = useCallback(() => {
    const canvas = livePaintCanvasRef.current;
    if (!canvas || liveHistoryIdxRef.current <= 0) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    liveHistoryIdxRef.current -= 1;
    const snap = liveHistoryRef.current[liveHistoryIdxRef.current];
    if (snap) ctx.putImageData(snap, 0, 0);
    syncLiveHistoryFlags();
  }, [syncLiveHistoryFlags]);

  const handleLiveRedo = useCallback(() => {
    const canvas = livePaintCanvasRef.current;
    if (!canvas || liveHistoryIdxRef.current >= liveHistoryRef.current.length - 1) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    liveHistoryIdxRef.current += 1;
    const snap = liveHistoryRef.current[liveHistoryIdxRef.current];
    if (snap) ctx.putImageData(snap, 0, 0);
    syncLiveHistoryFlags();
  }, [syncLiveHistoryFlags]);

  const handleClearLivePaint = useCallback(() => {
    const canvas = livePaintCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    pushLiveSnapshot();
  }, [pushLiveSnapshot]);

  const hexToRgbTuple = (hex: string): [number, number, number] => {
    const clean = hex.replace('#', '');
    const full =
      clean.length === 3
        ? clean
            .split('')
            .map((c) => c + c)
            .join('')
        : clean;
    const num = parseInt(full || '1b1a17', 16);
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  };

  const handleLiveFloodFill = useCallback(
    (startX: number, startY: number) => {
      const canvas = livePaintCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      const sx = Math.max(0, Math.min(w - 1, Math.floor(startX)));
      const sy = Math.max(0, Math.min(h - 1, Math.floor(startY)));
      const img = ctx.getImageData(0, 0, w, h);
      const data = img.data;
      const startIdx = (sy * w + sx) * 4;
      const sr = data[startIdx];
      const sg = data[startIdx + 1];
      const sb = data[startIdx + 2];
      const sa = data[startIdx + 3];

      const [fr, fg, fb] = hexToRgbTuple(liveColor);
      const fa = Math.round(Math.max(0.1, Math.min(1, liveOpacitySafe(liveBrushOpacity))) * 255);
      if (
        Math.abs(sr - fr) <= 6 &&
        Math.abs(sg - fg) <= 6 &&
        Math.abs(sb - fb) <= 6 &&
        Math.abs(sa - fa) <= 6
      ) {
        return;
      }

      const tolerance = 34;
      const matches = (idx: number) =>
        Math.abs(data[idx] - sr) <= tolerance &&
        Math.abs(data[idx + 1] - sg) <= tolerance &&
        Math.abs(data[idx + 2] - sb) <= tolerance &&
        Math.abs(data[idx + 3] - sa) <= tolerance;

      const visited = new Uint8Array(w * h);
      const stack: number[] = [sx, sy];
      let filled = 0;

      while (stack.length > 0 && filled < w * h) {
        const y = stack.pop()!;
        const x = stack.pop()!;
        const pIdx = y * w + x;
        if (visited[pIdx]) continue;
        const idx = pIdx * 4;
        if (!matches(idx)) continue;

        let lx = x;
        while (lx > 0 && !visited[y * w + (lx - 1)] && matches((y * w + (lx - 1)) * 4)) {
          lx--;
        }
        let rx = x;
        while (rx < w - 1 && !visited[y * w + (rx + 1)] && matches((y * w + (rx + 1)) * 4)) {
          rx++;
        }

        for (let cx = lx; cx <= rx; cx++) {
          const curP = y * w + cx;
          visited[curP] = 1;
          const curIdx = curP * 4;
          data[curIdx] = fr;
          data[curIdx + 1] = fg;
          data[curIdx + 2] = fb;
          data[curIdx + 3] = fa;
          filled++;
          if (y > 0 && !visited[(y - 1) * w + cx] && matches(((y - 1) * w + cx) * 4)) {
            stack.push(cx, y - 1);
          }
          if (y < h - 1 && !visited[(y + 1) * w + cx] && matches(((y + 1) * w + cx) * 4)) {
            stack.push(cx, y + 1);
          }
        }
      }

      ctx.putImageData(img, 0, 0);
      pushLiveSnapshot();
    },
    [liveColor, liveBrushOpacity, pushLiveSnapshot]
  );

  function liveOpacitySafe(val: number): number {
    return Number.isFinite(val) ? Math.max(0.15, Math.min(1, val)) : 1;
  }

  const getLiveCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const canvas = livePaintCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const drawLiveSegment = useCallback(
    (x0: number, y0: number, x1: number, y1: number) => {
      const canvas = livePaintCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const scaleFactor = Math.max(0.75, canvas.width / 880);
      const strokeW = Math.max(1.5, liveBrushSize * scaleFactor);

      ctx.save();
      if (liveTool === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = strokeW * 1.35;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      } else if (liveTool === 'pencil') {
        const dist = Math.hypot(x1 - x0, y1 - y0);
        const steps = Math.max(1, Math.ceil(dist / 1.8));
        ctx.fillStyle = liveColor;
        const r = Math.max(1, strokeW * 0.32);
        for (let i = 0; i <= steps; i++) {
          const t = steps === 0 ? 0 : i / steps;
          const px = x0 + (x1 - x0) * t;
          const py = y0 + (y1 - y0) * t;
          ctx.globalAlpha = liveOpacitySafe(liveBrushOpacity) * 0.52;
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fill();
          // Subtle graphite tooth jitter
          ctx.globalAlpha = liveOpacitySafe(liveBrushOpacity) * 0.25;
          ctx.beginPath();
          ctx.arc(
            px + (Math.sin(px * 0.7 + py) * r * 0.5),
            py + (Math.cos(py * 0.7 - px) * r * 0.5),
            Math.max(0.7, r * 0.65),
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
      } else if (liveTool === 'pen') {
        ctx.globalAlpha = liveOpacitySafe(liveBrushOpacity);
        ctx.strokeStyle = liveColor;
        ctx.lineWidth = Math.max(1.5, strokeW * 0.48);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      } else {
        // Painterly artist brush
        ctx.globalAlpha = liveOpacitySafe(liveBrushOpacity) * 0.9;
        ctx.strokeStyle = liveColor;
        ctx.lineWidth = strokeW;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.shadowColor = liveColor;
        ctx.shadowBlur = Math.max(1, strokeW * 0.18);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
      ctx.restore();

      const segDist = Math.hypot(x1 - x0, y1 - y0);
      if (segDist >= 0.8 && project.playback.sketchSoundEnabled !== false) {
        if (!sketchAudioRef.current) {
          sketchAudioRef.current = new LiveSketchSoundController();
        }
        sketchAudioRef.current.pulseLiveStroke({
          distancePx: segDist,
          tool: liveTool === 'eraser' ? 'eraser' : liveTool === 'brush' ? 'brush' : 'pencil',
          enabled: true,
          volume: project.playback.sketchSoundVolume ?? 0.65,
          timbre: project.playback.sketchSoundTimbre,
          handStyle: project.playback.handStyle,
          style: project.settings.style,
          surface: project.playback.surface,
        });
      }
    },
    [
      liveTool,
      liveColor,
      liveBrushSize,
      liveBrushOpacity,
      project.playback.sketchSoundEnabled,
      project.playback.sketchSoundVolume,
      project.playback.sketchSoundTimbre,
      project.playback.handStyle,
      project.playback.surface,
      project.settings.style,
    ]
  );

  const handleLivePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (viewMode !== 'live-paint') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const canvas = livePaintCanvasRef.current;
    if (!canvas) return;
    const pt = getLiveCanvasPoint(e);

    if (liveTool === 'fill') {
      handleLiveFloodFill(pt.x, pt.y);
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    liveDrawingRef.current = {
      active: true,
      pointerId: e.pointerId,
      lastX: pt.x,
      lastY: pt.y,
    };
    drawLiveSegment(pt.x, pt.y, pt.x + 0.01, pt.y + 0.01);
  };

  const handleLivePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = liveDrawingRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    const pt = getLiveCanvasPoint(e);
    drawLiveSegment(st.lastX, st.lastY, pt.x, pt.y);
    st.lastX = pt.x;
    st.lastY = pt.y;
  };

  const finishLiveStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = liveDrawingRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    st.active = false;
    st.pointerId = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    pushLiveSnapshot();
  };

  const handleDownloadLivePng = () => {
    const paintCanvas = livePaintCanvasRef.current;
    if (!paintCanvas) return;
    const out = document.createElement('canvas');
    out.width = paintCanvas.width;
    out.height = paintCanvas.height;
    const ctx = out.getContext('2d');
    if (!ctx) return;

    paintSurfaceBackground(
      ctx,
      out.width,
      out.height,
      project.playback.surface,
      project.settings.style,
      customBgHex,
      project.playback.ledgerStyle || 'plain',
      {
        surfaceTexture: project.playback.surfaceTexture || 'smooth',
        surfaceTextureIntensity: project.playback.surfaceTextureIntensity ?? 0.55,
        templateLineColor: project.playback.templateLineColor || 'auto',
        templateLineOpacity: project.playback.templateLineOpacity ?? 0.75,
      }
    );
    ctx.drawImage(paintCanvas, 0, 0);

    const url = out.toDataURL('image/png');
    const cleanName =
      project.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'painting';
    const a = document.createElement('a');
    a.href = url;
    a.download = `${cleanName}-live-painting.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast({
      variant: 'success',
      title: 'Live painting downloaded',
      description: `${cleanName}-live-painting.png saved.`,
    });
  };

  const handleAnimateLivePainting = () => {
    const paintCanvas = livePaintCanvasRef.current;
    if (!paintCanvas || !liveHasPainted || !onCreateProjectFromImage) return;

    const out = document.createElement('canvas');
    out.width = paintCanvas.width;
    out.height = paintCanvas.height;
    const ctx = out.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    // Composite strokes onto crisp white paper so contour & color extraction maps every brushstroke cleanly
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(paintCanvas, 0, 0);

    // If user painted exclusively with pale white chalk on chalkboard, convert very light strokes to dark ink for tracing
    if (project.playback.surface === 'chalkboard') {
      const pCtx = paintCanvas.getContext('2d', { willReadFrequently: true });
      if (pCtx) {
        const src = pCtx.getImageData(0, 0, out.width, out.height).data;
        const dstImg = ctx.getImageData(0, 0, out.width, out.height);
        const dst = dstImg.data;
        for (let i = 0; i < src.length; i += 4) {
          if (src[i + 3] > 20 && src[i] > 230 && src[i + 1] > 230 && src[i + 2] > 230) {
            dst[i] = 32;
            dst[i + 1] = 30;
            dst[i + 2] = 28;
          }
        }
        ctx.putImageData(dstImg, 0, 0);
      }
    }

    const dataUrl = out.toDataURL('image/png');
    const cleanTitle = project.title.includes('Live Paint')
      ? project.title
      : `${project.title} (Live Paint)`;

    onCreateProjectFromImage({
      title: cleanTitle,
      imageUrl: dataUrl,
      width: out.width,
      height: out.height,
      folderId: project.folderId,
      surface: project.playback.surface,
      style: 'colour',
    });
    setViewMode('animation');
    showToast({
      variant: 'success',
      title: 'Live painting ready to animate',
      description: 'Playing stroke-by-stroke animation on your board.',
    });
  };

  useEffect(() => {
    if (isAnalyzing || loadError || viewMode !== 'animation') {
      const overlayCanvas = handOverlayCanvasRef.current;
      if (overlayCanvas) {
        const octx = overlayCanvas.getContext('2d');
        if (octx) {
          octx.setTransform(1, 0, 0, 1, 0, 0);
          octx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
        }
      }
    }
  }, [isAnalyzing, loadError, viewMode]);

  useEffect(() => {
    if (!isPlaying && plan) {
      paintFrame(currentTimeRef.current);
    }
  }, [
    isPlaying,
    plan,
    paintFrame,
    currentTime,
    completedCueIdSet,
    fittedBoardSize,
    boardBounds.width,
    boardBounds.height,
  ]);

  useEffect(() => {
    return onHandAssetsReady(() => {
      if (!isPlaying && plan) {
        paintFrame(currentTimeRef.current);
      }
    });
  }, [isPlaying, plan, paintFrame]);

  useEffect(() => {
    if (currentTimeRef.current > totalDuration) {
      currentTimeRef.current = totalDuration;
      setCurrentTime(totalDuration);
    }
  }, [totalDuration]);

  useEffect(() => {
    if (!isPlaying || !plan) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      lastFrameTsRef.current = null;
      return;
    }

    let lastUiSyncTs = 0;
    const tick = (now: number) => {
      if (lastFrameTsRef.current === null) {
        lastFrameTsRef.current = now;
      }
      const dt = Math.min(0.1, (now - lastFrameTsRef.current) / 1000) * project.playback.speed;
      lastFrameTsRef.current = now;

      let nextTime = currentTimeRef.current + dt;
      if (nextTime >= totalDuration) {
        nextTime = totalDuration;
        currentTimeRef.current = nextTime;
        setCurrentTime(nextTime);
        paintFrame(nextTime);
        setIsPlaying(false);
        return;
      }

      currentTimeRef.current = nextTime;
      paintFrame(nextTime);
      // Throttle React state sync (~15Hz) so the 60fps canvas stays silky while sidebar controls stay instantly clickable
      if (now - lastUiSyncTs >= 66) {
        lastUiSyncTs = now;
        setCurrentTime(nextTime);
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      lastFrameTsRef.current = null;
    };
  }, [isPlaying, plan, totalDuration, project.playback.speed, paintFrame]);

  useEffect(() => {
    if (
      !isPlaying ||
      viewMode !== 'animation' ||
      isExporting ||
      isAnalyzing ||
      !sfxSettings.markerEnabled
    ) {
      sketchAudioRef.current?.silence();
    }
    if (!isPlaying || viewMode !== 'animation' || isExporting || isAnalyzing) {
      lastSfxCueRef.current = { segId: '', phase: '', lastClickAt: -1 };
      onVirtualPenDrawRef.current?.({
        active: false,
        x: 0,
        y: 0,
        phase: 'hold',
        isPlaying: false,
        timeSec: currentTimeRef.current,
      });
    }
    return () => {
      sketchAudioRef.current?.silence();
      onVirtualPenDrawRef.current?.({
        active: false,
        x: 0,
        y: 0,
        phase: 'hold',
        isPlaying: false,
        timeSec: currentTimeRef.current,
      });
    };
  }, [isPlaying, viewMode, isExporting, isAnalyzing, sfxSettings.markerEnabled]);

  useEffect(() => {
    let active = true;
    let objUrl: string | null = null;
    const audioId = project.music?.id;
    if (!audioId) {
      setMusicObjectUrl(null);
      return;
    }
    getAudioBlob(audioId).then((blob) => {
      if (!active || !blob) return;
      objUrl = URL.createObjectURL(blob);
      setMusicObjectUrl(objUrl);
    });
    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [project.music?.id]);

  useEffect(() => {
    let active = true;
    let objUrl: string | null = null;
    const voiceId = project.voiceover?.id;
    if (!voiceId) {
      setVoiceoverObjectUrl(null);
      return;
    }
    getAudioBlob(voiceId).then((blob) => {
      if (!active || !blob) return;
      objUrl = URL.createObjectURL(blob);
      setVoiceoverObjectUrl(objUrl);
    });
    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [project.voiceover?.id]);

  useEffect(() => {
    if (!isRecordingVoice) {
      setMicRecordSeconds(0);
      return;
    }
    const id = window.setInterval(() => setMicRecordSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isRecordingVoice]);

  useEffect(() => {
    return () => {
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {
        // Ignore recorder stop errors
      }
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => t.stop());
        micStreamRef.current = null;
      }
    };
  }, [project.id]);

  const syncAudioToTimelineTime = useCallback(
    (timeSec: number) => {
      const audio = audioRef.current;
      const music = project.music;
      if (audio && music && musicObjectUrl) {
        const dur =
          Number.isFinite(audio.duration) && audio.duration > 0
            ? audio.duration
            : music.durationSec || 0;
        const rawPos = Math.max(0, timeSec + (music.startOffsetSec || 0));
        if (dur > 0) {
          const target = music.loop ? rawPos % dur : Math.min(rawPos, dur);
          if (Math.abs(audio.currentTime - target) > 0.15) {
            try {
              audio.currentTime = target;
            } catch {
              // Ignore seek if metadata is not yet ready
            }
          }
        }
      }

      const vAudio = voiceoverAudioRef.current;
      const voice = project.voiceover;
      if (vAudio && voice && voiceoverObjectUrl) {
        const vDur =
          Number.isFinite(vAudio.duration) && vAudio.duration > 0
            ? vAudio.duration
            : voice.durationSec || 0;
        const delay = Math.max(0, voice.startOffsetSec || 0);
        const target = Math.max(0, timeSec - delay);
        const clamped = vDur > 0 ? Math.min(target, vDur) : target;
        if (Math.abs(vAudio.currentTime - clamped) > 0.15) {
          try {
            vAudio.currentTime = clamped;
          } catch {
            // Ignore seek if metadata is not yet ready
          }
        }
      }
    },
    [project.music, musicObjectUrl, project.voiceover, voiceoverObjectUrl]
  );

  useEffect(() => {
    const audio = audioRef.current;
    const music = project.music;
    if (!audio || !music || !musicObjectUrl) return;

    audio.volume = music.muted ? 0 : Math.max(0, Math.min(1, music.volume));
    audio.muted = Boolean(music.muted);
    audio.loop = Boolean(music.loop);
    audio.playbackRate = Math.min(4, Math.max(0.25, project.playback.speed || 1));

    const shouldPlay = isPlaying && viewMode === 'animation' && !isExporting && !isAnalyzing;
    if (!shouldPlay) {
      if (!audio.paused) audio.pause();
      return;
    }

    const dur =
      Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : music.durationSec || 0;
    const rawPos = Math.max(0, currentTimeRef.current + (music.startOffsetSec || 0));
    if (!music.loop && dur > 0 && rawPos >= dur) {
      if (!audio.paused) audio.pause();
      return;
    }

    syncAudioToTimelineTime(currentTimeRef.current);
    audio.play().catch(() => {});
  }, [
    isPlaying,
    viewMode,
    isExporting,
    isAnalyzing,
    musicObjectUrl,
    project.music,
    project.playback.speed,
    syncAudioToTimelineTime,
  ]);

  useEffect(() => {
    const vAudio = voiceoverAudioRef.current;
    const voice = project.voiceover;
    if (!vAudio || !voice || !voiceoverObjectUrl) return;

    vAudio.volume = voice.muted ? 0 : Math.max(0, Math.min(1, voice.volume));
    vAudio.muted = Boolean(voice.muted);
    vAudio.playbackRate = Math.min(4, Math.max(0.25, project.playback.speed || 1));

    const shouldPlay = isPlaying && viewMode === 'animation' && !isExporting && !isAnalyzing;
    if (!shouldPlay) {
      if (!vAudio.paused) vAudio.pause();
      return;
    }

    const delay = Math.max(0, voice.startOffsetSec || 0);
    const t = currentTimeRef.current;
    if (t < delay) {
      if (!vAudio.paused) vAudio.pause();
      return;
    }

    const vDur =
      Number.isFinite(vAudio.duration) && vAudio.duration > 0
        ? vAudio.duration
        : voice.durationSec || 0;
    if (vDur > 0 && t - delay >= vDur) {
      if (!vAudio.paused) vAudio.pause();
      return;
    }

    if (vAudio.paused) {
      syncAudioToTimelineTime(t);
      vAudio.play().catch(() => {});
    }
  }, [
    isPlaying,
    viewMode,
    isExporting,
    isAnalyzing,
    currentTime,
    voiceoverObjectUrl,
    project.voiceover,
    project.playback.speed,
    syncAudioToTimelineTime,
  ]);

  const speakUtteranceText = useCallback(
    (textToSpeak: string, applyPlaybackSpeed = true) => {
      if (!speechSupported || !textToSpeak.trim()) return;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(textToSpeak);
      const chosenUri = scriptSettings.voiceUri;
      if (chosenUri && chosenUri !== 'auto') {
        const matched = speechVoices.find(
          (v) => v.voiceURI === chosenUri || v.name === chosenUri
        );
        if (matched) utterance.voice = matched;
      }
      const userRate = scriptSettings.voiceRate ?? 1;
      const playFactor = applyPlaybackSpeed ? project.playback.speed || 1 : 1;
      utterance.rate = Math.min(2, Math.max(0.5, userRate * playFactor));
      utterance.pitch = Math.min(1.6, Math.max(0.6, scriptSettings.voicePitch ?? 1));
      window.speechSynthesis.speak(utterance);
    },
    [
      speechSupported,
      speechVoices,
      scriptSettings.voiceUri,
      scriptSettings.voiceRate,
      scriptSettings.voicePitch,
      project.playback.speed,
    ]
  );

  useEffect(() => {
    if (!speechSupported) return;
    const hasCustomHumanVoice = Boolean(project.voiceover && !project.voiceover.muted);
    const shouldSpeak =
      isPlaying &&
      viewMode === 'animation' &&
      !isExporting &&
      !isAnalyzing &&
      !hasCustomHumanVoice &&
      scriptSettings.readAloud &&
      scriptCues.length > 0;

    if (!shouldSpeak) {
      if (lastSpokenCueRef.current !== null) {
        window.speechSynthesis.cancel();
        lastSpokenCueRef.current = null;
      }
      return;
    }

    if (!activeScriptCue) return;
    const cueKey = `${activeScriptCue.id}:${activeScriptCue.text}:${scriptSettings.voiceUri || 'auto'}`;
    if (lastSpokenCueRef.current === cueKey) return;

    lastSpokenCueRef.current = cueKey;
    speakUtteranceText(activeScriptCue.text, true);
  }, [
    speechSupported,
    isPlaying,
    viewMode,
    isExporting,
    isAnalyzing,
    project.voiceover,
    scriptSettings.readAloud,
    scriptSettings.voiceUri,
    scriptCues.length,
    activeScriptCue,
    speakUtteranceText,
  ]);

  useEffect(() => {
    return () => {
      if (speechSupported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [speechSupported, project.id]);

  const handleTogglePlay = () => {
    if (!plan) return;
    if (!isPlaying && currentTimeRef.current >= totalDuration - 0.05) {
      currentTimeRef.current = 0;
      setCurrentTime(0);
      syncAudioToTimelineTime(0);
    }
    setViewMode('animation');
    setIsPlaying((prev) => !prev);
  };

  const handleRestart = () => {
    if (!plan) return;
    currentTimeRef.current = 0;
    setCurrentTime(0);
    syncAudioToTimelineTime(0);
    setViewMode('animation');
    setIsPlaying(true);
  };

  const handleSeek = (t: number) => {
    const clamped = Math.max(0, Math.min(totalDuration, t));
    currentTimeRef.current = clamped;
    setCurrentTime(clamped);
    lastSpokenCueRef.current = null;
    syncAudioToTimelineTime(clamped);
    setIsPlaying(false);
    setViewMode('animation');
    paintFrame(clamped);
  };

  const handleEnableSpraySequence = () => {
    const needsColor =
      project.settings.style !== 'colour' && project.settings.style !== 'wash';
    updateSettings(
      {
        ...(needsColor ? { style: 'colour' as AnimationStyle } : {}),
        colorOrder: 'per-subject',
        colorBrushPause: Math.max(0.25, project.settings.colorBrushPause ?? 0.35),
      },
      { label: 'Sketch-then-Spray sequence' }
    );
    updatePlayback({ paintTool: 'spray-cup' }, { label: 'Spray Paint Cup' });
  };

  const handleSetObjectColor = (subjectId: number, color: string | null) => {
    const nextColors = { ...(project.settings.objectColors || {}) };
    if (color && /^#[0-9a-fA-F]{6}$/.test(color)) {
      nextColors[String(subjectId)] = color;
    } else {
      delete nextColors[String(subjectId)];
    }
    const needsColor =
      Boolean(color) &&
      project.settings.style !== 'colour' &&
      project.settings.style !== 'wash';
    updateSettings(
      {
        objectColors: nextColors,
        ...(needsColor ? { style: 'colour' as AnimationStyle } : {}),
      },
      { label: 'Object spray color', coalesceKey: `settings.objColor.${subjectId}` }
    );
  };

  const handleResetObjectColors = () => {
    updateSettings({ objectColors: {} }, { label: 'Reset object spray colors' });
  };

  const handleAutoVaryObjectColors = () => {
    if (!plan || plan.subjects.length === 0) return;
    const palette = OBJECT_PAINT_COLOR_SWATCHES.slice(1).map((sw) => sw.value);
    const nextColors: Record<string, string> = {};
    plan.subjects.forEach((subj, idx) => {
      nextColors[String(subj.id)] = palette[idx % palette.length];
    });
    const needsColor =
      project.settings.style !== 'colour' && project.settings.style !== 'wash';
    updateSettings(
      {
        objectColors: nextColors,
        ...(needsColor ? { style: 'colour' as AnimationStyle } : {}),
        colorOrder: 'per-subject',
        colorBrushPause: Math.max(0.25, project.settings.colorBrushPause ?? 0.35),
      },
      { label: 'Vary spray colors by object' }
    );
    updatePlayback({ paintTool: 'spray-cup' }, { label: 'Spray Paint Cup' });
  };

  const handlePreviewObjectSpray = (subjectId: number) => {
    const colorSeg = segments.find(
      (s) => s.phase === 'color' && s.subjectId === subjectId
    );
    if (colorSeg) {
      handleSeek(colorSeg.startTime + colorSeg.duration * 0.45);
      return;
    }
    const anyColorSeg = segments.find((s) => s.phase === 'color');
    if (anyColorSeg) {
      handleSeek(anyColorSeg.startTime + anyColorSeg.duration * 0.5);
      return;
    }
    const sketchSeg = segments.find(
      (s) => s.phase === 'sketch' && s.subjectId === subjectId
    );
    if (sketchSeg) {
      handleSeek(sketchSeg.startTime + sketchSeg.duration * 0.85);
    }
  };

  const handlePreviewCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (viewMode === 'live-paint') return;
    if (pickObjectOnCanvas && plan && plan.subjects.length > 0 && canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const px = ((e.clientX - rect.left) / rect.width) * plan.width;
        const py = ((e.clientY - rect.top) / rect.height) * plan.height;
        // Prefer the smallest bounding box containing the click, otherwise closest object
        let bestId: number | null = null;
        let bestArea = Number.POSITIVE_INFINITY;
        for (const s of plan.subjects) {
          if (
            px >= s.bbox.minX - 10 &&
            px <= s.bbox.maxX + 10 &&
            py >= s.bbox.minY - 10 &&
            py <= s.bbox.maxY + 10
          ) {
            const area = (s.bbox.maxX - s.bbox.minX) * (s.bbox.maxY - s.bbox.minY);
            if (area < bestArea) {
              bestArea = area;
              bestId = s.id;
            }
          }
        }
        if (bestId === null) {
          let bestDist = Number.POSITIVE_INFINITY;
          for (const s of plan.subjects) {
            const cx = (s.bbox.minX + s.bbox.maxX) / 2;
            const cy = (s.bbox.minY + s.bbox.maxY) / 2;
            const d = Math.hypot(px - cx, py - cy);
            if (d < bestDist) {
              bestDist = d;
              bestId = s.id;
            }
          }
        }
        if (bestId !== null) {
          setHighlightedObjectId(bestId);
          setPickObjectOnCanvas(false);
          handlePreviewObjectSpray(bestId);
          return;
        }
      }
    }
    handleTogglePlay();
  };

  const handleJumpToBookmark = useCallback(
    (t: number) => {
      const clamped = Math.max(0, Math.min(totalDuration, t));
      currentTimeRef.current = clamped;
      setCurrentTime(clamped);
      lastSpokenCueRef.current = null;
      syncAudioToTimelineTime(clamped);
      setViewMode('animation');
      paintFrame(clamped);
    },
    [totalDuration, syncAudioToTimelineTime, paintFrame]
  );

  const handleAddBookmark = useCallback(
    (timeSec?: number) => {
      const targetTime = Math.max(
        0,
        Math.min(totalDuration, timeSec ?? currentTimeRef.current)
      );
      const roundedTime = Number(targetTime.toFixed(2));
      const existing = projectRef.current.bookmarks || [];
      const activeSeg = segments.find(
        (s) => roundedTime >= s.startTime && roundedTime <= s.endTime
      );
      const defaultLabel = activeSeg
        ? activeSeg.label
        : `Marker ${existing.length + 1}`;
      const colors = ['blue', 'amber', 'emerald', 'rose'] as const;
      const nextBookmark: TimelineBookmark = {
        id: `bm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        timeSec: roundedTime,
        label: defaultLabel,
        color: colors[existing.length % colors.length],
      };
      const nextBookmarks = [...existing, nextBookmark].sort(
        (a, b) => a.timeSec - b.timeSec
      );
      onUpdateProject({
        ...projectRef.current,
        updatedAt: Date.now(),
        bookmarks: nextBookmarks,
      });
      showToast({
        variant: 'info',
        title: `Bookmark added at ${formatTimeDisplay(roundedTime)}`,
        description: nextBookmark.label,
      });
    },
    [totalDuration, segments, onUpdateProject, showToast]
  );

  const handleUpdateBookmark = useCallback(
    (id: string, patch: Partial<TimelineBookmark>) => {
      const existing = projectRef.current.bookmarks || [];
      const nextBookmarks = existing
        .map((b) => (b.id === id ? { ...b, ...patch } : b))
        .sort((a, b) => a.timeSec - b.timeSec);
      onUpdateProject({
        ...projectRef.current,
        updatedAt: Date.now(),
        bookmarks: nextBookmarks,
      });
    },
    [onUpdateProject]
  );

  const handleDeleteBookmark = useCallback(
    (id: string) => {
      const existing = projectRef.current.bookmarks || [];
      const nextBookmarks = existing.filter((b) => b.id !== id);
      onUpdateProject({
        ...projectRef.current,
        updatedAt: Date.now(),
        bookmarks: nextBookmarks.length > 0 ? nextBookmarks : undefined,
      });
    },
    [onUpdateProject]
  );

  useEffect(() => {
    const onBookmarkShortcut = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          target.isContentEditable ||
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT'
        ) {
          return;
        }
      }
      if (e.key.toLowerCase() === 'm' && plan) {
        e.preventDefault();
        handleAddBookmark(currentTimeRef.current);
      } else if (e.key === '[' && (projectRef.current.bookmarks?.length || 0) > 0) {
        e.preventDefault();
        const sorted = [...(projectRef.current.bookmarks || [])].sort(
          (a, b) => a.timeSec - b.timeSec
        );
        const prev = [...sorted]
          .reverse()
          .find((b) => b.timeSec < currentTimeRef.current - 0.15);
        handleJumpToBookmark((prev ?? sorted[sorted.length - 1]).timeSec);
      } else if (e.key === ']' && (projectRef.current.bookmarks?.length || 0) > 0) {
        e.preventDefault();
        const sorted = [...(projectRef.current.bookmarks || [])].sort(
          (a, b) => a.timeSec - b.timeSec
        );
        const next = sorted.find((b) => b.timeSec > currentTimeRef.current + 0.15);
        handleJumpToBookmark((next ?? sorted[0]).timeSec);
      }
    };
    window.addEventListener('keydown', onBookmarkShortcut);
    return () => window.removeEventListener('keydown', onBookmarkShortcut);
  }, [plan, handleAddBookmark, handleJumpToBookmark]);

  const lastSeekNonceRef = useRef<number | null>(null);
  useEffect(() => {
    if (!seekRequest || !plan) return;
    if (lastSeekNonceRef.current === seekRequest.nonce) return;
    lastSeekNonceRef.current = seekRequest.nonce;
    const clamped = Math.max(0, Math.min(totalDuration, seekRequest.time));
    currentTimeRef.current = clamped;
    setCurrentTime(clamped);
    syncAudioToTimelineTime(clamped);
    setViewMode('animation');
    paintFrame(clamped);
    setIsPlaying(Boolean(seekRequest.play));
  }, [seekRequest, plan, totalDuration, paintFrame, syncAudioToTimelineTime]);

  const stopMusicPreview = useCallback(() => {
    if (musicPreviewAudioRef.current) {
      musicPreviewAudioRef.current.pause();
      musicPreviewAudioRef.current = null;
    }
    if (musicPreviewUrlRef.current) {
      URL.revokeObjectURL(musicPreviewUrlRef.current);
      musicPreviewUrlRef.current = null;
    }
    setPreviewingTrackId(null);
  }, []);

  const handlePreviewRoyaltyFreeTrack = async (track: RoyaltyFreeTrackMeta) => {
    if (previewingTrackId === track.id) {
      stopMusicPreview();
      return;
    }
    stopMusicPreview();
    setLoadingPresetTrackId(track.id);
    try {
      const wavBlob = await synthesizeRoyaltyFreeTrackBlob(track.id);
      const url = URL.createObjectURL(wavBlob);
      const previewPlayer = new Audio(url);
      previewPlayer.loop = true;
      previewPlayer.volume = project.music && !project.music.muted ? project.music.volume : 0.7;
      musicPreviewAudioRef.current = previewPlayer;
      musicPreviewUrlRef.current = url;
      setPreviewingTrackId(track.id);
      await previewPlayer.play();
    } catch {
      stopMusicPreview();
      showToast({
        variant: 'error',
        title: 'Preview unavailable',
        description: 'Could not start audio preview in this browser.',
      });
    } finally {
      setLoadingPresetTrackId(null);
    }
  };

  const handleSelectRoyaltyFreeTrack = async (track: RoyaltyFreeTrackMeta) => {
    stopMusicPreview();
    setLoadingPresetTrackId(track.id);
    try {
      const wavBlob = await synthesizeRoyaltyFreeTrackBlob(track.id);
      const audioId = `aud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      await saveAudioBlob(audioId, wavBlob);

      const nextMusic: MusicSettings = {
        id: audioId,
        name: track.title,
        mimeType: 'audio/wav',
        durationSec: track.durationSec,
        volume: project.music?.volume ?? 0.65,
        startOffsetSec: 0,
        loop: true,
        muted: false,
        presetTrackId: track.id,
      };
      onUpdateProject({
        ...project,
        updatedAt: Date.now(),
        music: nextMusic,
      });
      setExportIncludeMusic(true);
      showToast({
        variant: 'success',
        title: `Track selected: "${track.title}"`,
        description: `${track.genre} (${track.bpm} BPM) ready for preview and video export.`,
      });
    } catch {
      showToast({
        variant: 'error',
        title: 'Could not load track',
        description: 'Failed to prepare royalty-free track audio.',
      });
    } finally {
      setLoadingPresetTrackId(null);
    }
  };

  const updateMusic = (patch: Partial<MusicSettings>) => {
    if (!project.music) return;
    const nextMusic: MusicSettings = { ...project.music, ...patch };
    if (musicPreviewAudioRef.current && typeof patch.volume === 'number') {
      musicPreviewAudioRef.current.volume = nextMusic.muted ? 0 : Math.max(0, Math.min(1, nextMusic.volume));
    }
    onUpdateProject({
      ...project,
      updatedAt: Date.now(),
      music: nextMusic,
    });
  };

  const handleRemoveMusic = () => {
    stopMusicPreview();
    const audio = audioRef.current;
    if (audio && !audio.paused) audio.pause();
    onUpdateProject({
      ...project,
      updatedAt: Date.now(),
      music: undefined,
    });
    showToast({
      variant: 'info',
      title: 'Background music removed',
      description: 'The audio track was detached from this drawing.',
    });
  };

  const handleMusicFileUpload = async (file: File) => {
    if (file.size > 50 * 1024 * 1024) {
      showToast({
        variant: 'error',
        title: 'Audio file too large',
        description: 'Please choose an audio file smaller than 50 MB.',
      });
      return;
    }
    setIsLoadingMusic(true);
    const tempUrl = URL.createObjectURL(file);
    try {
      const durationSec = await new Promise<number>((resolve, reject) => {
        const probe = new Audio();
        probe.preload = 'metadata';
        const timeout = window.setTimeout(() => resolve(0), 4000);
        probe.onloadedmetadata = () => {
          window.clearTimeout(timeout);
          resolve(Number.isFinite(probe.duration) ? probe.duration : 0);
        };
        probe.onerror = () => {
          window.clearTimeout(timeout);
          reject(new Error('Unsupported audio format.'));
        };
        probe.src = tempUrl;
      });

      const audioId = `aud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      await saveAudioBlob(audioId, file);

      const cleanAudioName = autoRenameUploadedAudio(file.name, 'Audio Track');
      const nextMusic: MusicSettings = {
        id: audioId,
        name: cleanAudioName,
        mimeType: file.type || 'audio/mpeg',
        durationSec,
        volume: project.music?.volume ?? 0.8,
        startOffsetSec: 0,
        loop: project.music?.loop ?? true,
        muted: false,
      };
      onUpdateProject({
        ...project,
        updatedAt: Date.now(),
        music: nextMusic,
      });
      setExportIncludeMusic(true);
      showToast({
        variant: 'success',
        title: `Music added as "${cleanAudioName}"`,
        description: `${cleanAudioName}${durationSec > 0 ? ` (${formatTimeDisplay(durationSec)})` : ''} will play while drawing and export with video.`,
      });
    } catch {
      showToast({
        variant: 'error',
        title: 'Could not load audio',
        description: 'Please try an MP3, WAV, M4A, OGG, or AAC audio file.',
      });
    } finally {
      URL.revokeObjectURL(tempUrl);
      setIsLoadingMusic(false);
    }
  };

  const probeAudioDurationSec = async (blob: Blob): Promise<number> => {
    const tempUrl = URL.createObjectURL(blob);
    try {
      const dur = await new Promise<number>((resolve) => {
        const probe = new Audio();
        probe.preload = 'metadata';
        const timeout = window.setTimeout(() => resolve(0), 3500);
        probe.onloadedmetadata = () => {
          window.clearTimeout(timeout);
          resolve(Number.isFinite(probe.duration) ? probe.duration : 0);
        };
        probe.onerror = () => {
          window.clearTimeout(timeout);
          resolve(0);
        };
        probe.src = tempUrl;
      });
      if (dur > 0) return dur;
    } finally {
      URL.revokeObjectURL(tempUrl);
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return 0;
      const ctx = new AudioCtx();
      try {
        const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
        return buf.duration || 0;
      } finally {
        await ctx.close().catch(() => {});
      }
    } catch {
      return 0;
    }
  };

  const stopVoiceAudition = useCallback(() => {
    if (voiceAuditionAudioRef.current) {
      voiceAuditionAudioRef.current.pause();
      voiceAuditionAudioRef.current = null;
    }
    setIsAuditioningVoice(false);
  }, []);

  const handleToggleVoiceAudition = async () => {
    if (isAuditioningVoice) {
      stopVoiceAudition();
      return;
    }
    if (!voiceoverObjectUrl) return;
    stopVoiceAudition();
    try {
      const player = new Audio(voiceoverObjectUrl);
      player.volume = project.voiceover && !project.voiceover.muted ? project.voiceover.volume : 1;
      player.onended = () => setIsAuditioningVoice(false);
      player.onerror = () => setIsAuditioningVoice(false);
      voiceAuditionAudioRef.current = player;
      setIsAuditioningVoice(true);
      await player.play();
    } catch {
      stopVoiceAudition();
    }
  };

  const updateVoiceover = (patch: Partial<VoiceoverSettings>) => {
    if (!project.voiceover) return;
    const nextVoice = { ...project.voiceover, ...patch };
    if (voiceAuditionAudioRef.current && typeof patch.volume === 'number') {
      voiceAuditionAudioRef.current.volume = nextVoice.muted ? 0 : Math.max(0, Math.min(1, nextVoice.volume));
    }
    onUpdateProject({
      ...project,
      updatedAt: Date.now(),
      voiceover: nextVoice,
    });
  };

  const handleRemoveVoiceover = () => {
    if (!project.voiceover) return;
    stopVoiceAudition();
    onUpdateProject({
      ...project,
      updatedAt: Date.now(),
      voiceover: undefined,
    });
    showToast({
      variant: 'info',
      title: 'Voiceover removed',
      description: 'Human voiceover track detached from this project.',
    });
  };

  const handleGenerateAiVoiceover = async () => {
    if (isGeneratingVoiceover) return;
    setVoiceoverError(null);
    const rawText =
      stripScriptTimestamps(scriptSettings.text).trim() ||
      buildStarterScript(project.title, plan ? plan.subjects.map((s) => s.label) : []);

    if (!scriptSettings.text.trim()) {
      updateScript({ text: rawText, showCaptions: true }, { label: 'Starter narration script' });
    }

    setIsGeneratingVoiceover(true);
    try {
      const res = await fetch('/api/voiceover/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: stripScriptTimestamps(rawText),
          voiceName: aiVoiceName,
          style: aiVoiceStyle,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.audioBase64) {
        const errMsg =
          typeof data?.error === 'string'
            ? data.error
            : data?.error?.message || 'Could not generate human voiceover audio.';
        throw new Error(errMsg);
      }

      const binary = atob(data.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const mimeType = data.mimeType || 'audio/wav';
      const wavBlob = new Blob([bytes], { type: mimeType });
      const durationSec = await probeAudioDurationSec(wavBlob);

      const voiceId = `vo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      await saveAudioBlob(voiceId, wavBlob);

      const nextVoice: VoiceoverSettings = {
        id: voiceId,
        name: `${aiVoiceName} · ${aiVoiceStyle}`,
        source: 'ai',
        voiceName: aiVoiceName,
        mimeType,
        durationSec,
        volume: project.voiceover?.volume ?? 1,
        startOffsetSec: project.voiceover?.startOffsetSec ?? 0,
        muted: false,
      };
      onUpdateProject({
        ...project,
        updatedAt: Date.now(),
        voiceover: nextVoice,
      });
      setExportIncludeVoiceover(true);
      showToast({
        variant: 'success',
        title: `Human voiceover ready (${aiVoiceName})`,
        description: `${durationSec > 0 ? formatTimeDisplay(durationSec) + ' · ' : ''}Plays in preview & mixes into video export.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to generate human voiceover.';
      setVoiceoverError(msg);
      showToast({
        variant: 'error',
        title: 'Voiceover generation failed',
        description: msg,
      });
    } finally {
      setIsGeneratingVoiceover(false);
    }
  };

  const handleToggleMicRecording = async () => {
    setVoiceoverError(null);
    if (isRecordingVoice) {
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {
        setIsRecordingVoice(false);
      }
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setVoiceoverError('Microphone recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      micChunksRef.current = [];

      const mimeCandidate = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';
      const recorder = mimeCandidate
        ? new MediaRecorder(stream, { mimeType: mimeCandidate })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) micChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        setIsRecordingVoice(false);
        const stoppedStream = micStreamRef.current;
        if (stoppedStream) {
          stoppedStream.getTracks().forEach((t) => t.stop());
          micStreamRef.current = null;
        }
        const blobType = recorder.mimeType || 'audio/webm';
        const recBlob = new Blob(micChunksRef.current, { type: blobType });
        micChunksRef.current = [];
        if (recBlob.size < 256) return;

        const durationSec = await probeAudioDurationSec(recBlob);
        const voiceId = `vo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        await saveAudioBlob(voiceId, recBlob);

        const nextVoice: VoiceoverSettings = {
          id: voiceId,
          name: `Mic Recording (${new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })})`,
          source: 'mic',
          mimeType: blobType,
          durationSec,
          volume: project.voiceover?.volume ?? 1,
          startOffsetSec: project.voiceover?.startOffsetSec ?? 0,
          muted: false,
        };
        onUpdateProject({
          ...project,
          updatedAt: Date.now(),
          voiceover: nextVoice,
        });
        setExportIncludeVoiceover(true);
        showToast({
          variant: 'success',
          title: 'Voiceover recorded',
          description: `${durationSec > 0 ? formatTimeDisplay(durationSec) + ' · ' : ''}Attached to preview & video export.`,
        });
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setMicRecordSeconds(0);
      setIsRecordingVoice(true);
    } catch {
      setVoiceoverError('Microphone permission denied or unavailable.');
    }
  };

  const handleVoiceoverFileUpload = async (file: File) => {
    setVoiceoverError(null);
    if (file.size > 50 * 1024 * 1024) {
      setVoiceoverError('Please choose an audio file smaller than 50 MB.');
      return;
    }
    const durationSec = await probeAudioDurationSec(file);
    const voiceId = `vo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    await saveAudioBlob(voiceId, file);
    const cleanVoiceName = autoRenameUploadedAudio(file.name, 'Voice Recording');
    const nextVoice: VoiceoverSettings = {
      id: voiceId,
      name: cleanVoiceName,
      source: 'upload',
      mimeType: file.type || 'audio/mpeg',
      durationSec,
      volume: project.voiceover?.volume ?? 1,
      startOffsetSec: project.voiceover?.startOffsetSec ?? 0,
      muted: false,
    };
    onUpdateProject({
      ...project,
      updatedAt: Date.now(),
      voiceover: nextVoice,
    });
    setExportIncludeVoiceover(true);
    showToast({
      variant: 'success',
      title: `Voiceover added as "${cleanVoiceName}"`,
      description: `${cleanVoiceName}${durationSec > 0 ? ` (${formatTimeDisplay(durationSec)})` : ''} attached.`,
    });
  };

  const updateSettings = (
    patch: Partial<DrawingSettings>,
    options?: { label?: string; coalesceKey?: string }
  ) => {
    const nextSettings: DrawingSettings = {
      ...project.settings,
      ...patch,
      brush: patch.brush ? { ...patch.brush } : { ...project.settings.brush },
    };
    recordChange(
      {
        settings: nextSettings,
        playback: project.playback,
        layerVisibility: visibility,
        script: project.script,
        engagement: project.engagement,
        label: options?.label ?? 'Project settings',
      },
      options?.coalesceKey
    );
    onUpdateProject({
      ...project,
      updatedAt: Date.now(),
      settings: nextSettings,
    });
  };

  const updateBrush = (
    patch: Partial<DrawingSettings['brush']>,
    options?: { label?: string; coalesceKey?: string }
  ) => {
    const nextSettings: DrawingSettings = {
      ...project.settings,
      brush: { ...project.settings.brush, ...patch },
    };
    recordChange(
      {
        settings: nextSettings,
        playback: project.playback,
        layerVisibility: visibility,
        script: project.script,
        engagement: project.engagement,
        label: options?.label ?? 'Brush settings',
      },
      options?.coalesceKey
    );
    onUpdateProject({
      ...project,
      updatedAt: Date.now(),
      settings: nextSettings,
    });
  };

  const updatePlayback = (
    patch: Partial<PlaybackSettings>,
    options?: { label?: string; coalesceKey?: string }
  ) => {
    const nextPlayback: PlaybackSettings = { ...project.playback, ...patch };
    recordChange(
      {
        settings: project.settings,
        playback: nextPlayback,
        layerVisibility: visibility,
        script: project.script,
        engagement: project.engagement,
        label: options?.label ?? 'Playback settings',
      },
      options?.coalesceKey
    );
    onUpdateProject({
      ...project,
      updatedAt: Date.now(),
      playback: nextPlayback,
    });
  };

  const updateSfx = (
    patch: Partial<SoundEffectSettings>,
    options?: { label?: string; coalesceKey?: string }
  ) => {
    const nextSfx: SoundEffectSettings = { ...sfxSettings, ...patch };
    updatePlayback(
      {
        sfx: nextSfx,
        sketchSoundEnabled: nextSfx.markerEnabled,
        sketchSoundVolume: nextSfx.markerVolume,
        sketchSoundTimbre: nextSfx.markerPreset,
      },
      options
    );
  };

  const updateVisibility = (patch: Partial<LayerVisibility>, label = 'Layer visibility') => {
    const nextVisibility: LayerVisibility = { ...visibility, ...patch };
    recordChange({
      settings: project.settings,
      playback: project.playback,
      layerVisibility: nextVisibility,
      script: project.script,
      engagement: project.engagement,
      label,
    });
    onUpdateProject({
      ...project,
      updatedAt: Date.now(),
      layerVisibility: nextVisibility,
    });
  };

  const updateScript = (
    patch: Partial<ScriptSettings>,
    options?: { label?: string; coalesceKey?: string }
  ) => {
    const nextScript: ScriptSettings = { ...scriptSettings, ...patch };
    recordChange(
      {
        settings: project.settings,
        playback: project.playback,
        layerVisibility: visibility,
        script: nextScript,
        engagement: project.engagement,
        label: options?.label ?? 'Animation script',
      },
      options?.coalesceKey
    );
    onUpdateProject({
      ...project,
      updatedAt: Date.now(),
      script: nextScript,
    });
  };

  const updateEngagement = (
    patch: Partial<EngagementSettings>,
    options?: { label?: string; coalesceKey?: string }
  ) => {
    const nextEngagement: EngagementSettings = {
      ...engagementSettings,
      ...patch,
    };
    recordChange(
      {
        settings: project.settings,
        playback: project.playback,
        layerVisibility: visibility,
        script: project.script,
        engagement: nextEngagement,
        label: options?.label ?? 'Intro & outro prompts',
      },
      options?.coalesceKey
    );
    onUpdateProject({
      ...project,
      updatedAt: Date.now(),
      engagement: nextEngagement,
    });
  };

  const applyTotalTargetDuration = (targetSec: number) => {
    const hasColor =
      project.settings.style !== 'pencil' &&
      project.settings.style !== 'line-art' &&
      project.settings.style !== 'blueprint' &&
      project.settings.style !== 'charcoal';

    if (!hasColor) {
      updateSettings(
        { lineDuration: Math.min(600, Math.max(2, targetSec)), smartSuggest: false },
        { label: 'Clip length' }
      );
      return;
    }

    const holdVal = targetSec >= 120 ? 1.5 : targetSec >= 60 ? 1.0 : 0.4;
    const drawBudget = Math.max(4, targetSec - holdVal);
    const lineDur = Number((drawBudget * 0.55).toFixed(1));
    const colorDur = Number((drawBudget * 0.45).toFixed(1));

    updateSettings(
      {
        lineDuration: Math.min(600, lineDur),
        colorDuration: Math.min(600, colorDur),
        hold: holdVal,
        smartSuggest: false,
      },
      { label: 'Clip length' }
    );
  };

  const buildCurrentPresetSnapshot = useCallback(
    (id: string, name: string, category: string, autoSaved = false): CustomStylePreset => ({
      id,
      name,
      category,
      autoSaved,
      updatedAt: Date.now(),
      settings: {
        style: project.settings.style,
        colorOrder: project.settings.colorOrder,
        strategy: project.settings.strategy,
        inkThreshold: project.settings.inkThreshold,
        inkColor: project.settings.inkColor ?? 'original',
        subjectRadius: project.settings.subjectRadius,
        brush: { ...project.settings.brush },
        lineDuration: project.settings.lineDuration,
        colorDuration: project.settings.colorDuration,
        drawingPattern: project.settings.drawingPattern,
        beginnerOutput: project.settings.beginnerOutput,
        canvasAspect: project.settings.canvasAspect,
        stepPause: project.settings.stepPause,
      },
      handStyle: project.playback.handStyle,
      handColor: project.playback.handColor ?? 'original',
      handSize: project.playback.handSize ?? 1,
      paintTool: project.playback.paintTool ?? 'brush',
      surface: project.playback.surface,
      ledgerStyle: project.playback.ledgerStyle ?? 'plain',
      surfaceTexture: project.playback.surfaceTexture ?? 'smooth',
      surfaceTextureIntensity: project.playback.surfaceTextureIntensity ?? 0.55,
      templateLineColor: project.playback.templateLineColor ?? 'auto',
      templateLineOpacity: project.playback.templateLineOpacity ?? 0.75,
      videoTheme: project.playback.videoTheme,
      videoEffect: project.playback.videoEffect,
      videoEffectIntensity: project.playback.videoEffectIntensity,
      sfx: project.playback.sfx ? { ...project.playback.sfx } : undefined,
      engagement: project.engagement ? { ...project.engagement } : undefined,
      captionStyle: project.script?.captionStyle,
      highlightMode: project.script?.highlightMode,
      highlightColor: project.script?.highlightColor,
    }),
    [project.settings, project.playback, project.engagement, project.script]
  );

  // Debounced smart auto-save of the "Last Used Setup" preset so uploads can reuse it automatically
  const autoSavePresetMountedRef = useRef(false);
  useEffect(() => {
    if (!autoSavePresetMountedRef.current) {
      autoSavePresetMountedRef.current = true;
      return;
    }
    const timer = window.setTimeout(() => {
      onUpdateCustomPreset(
        buildCurrentPresetSnapshot('__auto_last_used__', 'Last Used Setup (Auto-Saved)', 'Auto-Saved', true)
      );
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [
    project.settings.style,
    project.settings.drawingPattern,
    project.settings.beginnerOutput,
    project.settings.canvasAspect,
    project.playback.handStyle,
    project.playback.surface,
    project.playback.ledgerStyle,
    project.playback.surfaceTexture,
    project.playback.videoTheme,
    project.playback.videoEffect,
    project.playback.videoEffectIntensity,
    project.playback.sfx,
    project.script?.captionStyle,
    project.script?.highlightMode,
    project.script?.highlightColor,
    buildCurrentPresetSnapshot,
    onUpdateCustomPreset,
  ]);

  const handleUpdateScenes = useCallback(
    (nextScenes: StoryScene[], storyTemplateId?: string) => {
      onUpdateProject({
        ...project,
        updatedAt: Date.now(),
        scenes: nextScenes,
        storyTemplateId,
      });
    },
    [project, onUpdateProject]
  );

  const handleApplyStoryTemplate = useCallback(
    (template: StoryTemplate, replaceScenes: boolean) => {
      const nextSettings: DrawingSettings = {
        ...project.settings,
        ...template.settings,
      };
      const nextPlayback: PlaybackSettings = {
        ...project.playback,
        ...template.playback,
        sfx: template.playback.sfx
          ? { ...(project.playback.sfx || DEFAULT_SFX_SETTINGS), ...template.playback.sfx }
          : project.playback.sfx,
      };
      const nextEngagement: EngagementSettings = {
        ...DEFAULT_ENGAGEMENT,
        ...(project.engagement || {}),
        ...template.engagement,
      };
      const nextScript: ScriptSettings = {
        ...(project.script || DEFAULT_SCRIPT_SETTINGS),
        captionStyle: template.captionDefaults.captionStyle,
        highlightMode: template.captionDefaults.highlightMode,
        highlightColor: template.captionDefaults.highlightColor,
        captionPosition: template.captionDefaults.captionPosition,
        fontSize: template.captionDefaults.fontSize,
        transition: template.captionDefaults.transition,
        showCaptions: true,
        text:
          project.script?.text && project.script.text.trim().length > 0
            ? project.script.text
            : template.starterLines.join('\n'),
      };
      const nextScenes: StoryScene[] = replaceScenes
        ? template.sceneBlueprints.map((bp, i) => ({
            id: `scene_${Date.now().toString(36)}_${i}`,
            title: bp.title,
            imageUrl: project.imageUrl,
            durationSec: bp.durationSec,
            style: bp.style,
            captionText: bp.captionText,
            transition: bp.transition,
            sourceProjectId: project.id,
          }))
        : project.scenes || [];

      recordChange({
        settings: nextSettings,
        playback: nextPlayback,
        layerVisibility: visibility,
        script: nextScript,
        engagement: nextEngagement,
        label: `Template "${template.name}"`,
      });
      onUpdateProject({
        ...project,
        updatedAt: Date.now(),
        storyTemplateId: template.id,
        settings: nextSettings,
        playback: nextPlayback,
        engagement: nextEngagement,
        script: nextScript,
        scenes: nextScenes,
      });
      showToast({
        variant: 'success',
        title: `Applied "${template.name}"`,
        description: `${nextScenes.length} scene slots, captions & sound effects ready.`,
      });
    },
    [project, visibility, recordChange, onUpdateProject, showToast]
  );

  const applyPreset = (preset: CustomStylePreset) => {
    const nextSettings: DrawingSettings = {
      ...project.settings,
      ...preset.settings,
      inkColor: preset.settings.inkColor ?? 'original',
      brush: { ...preset.settings.brush },
    };
    const nextPlayback: PlaybackSettings = {
      ...project.playback,
      handStyle: preset.handStyle,
      handColor: preset.handColor ?? 'original',
      handSize: preset.handSize ?? 1,
      paintTool: preset.paintTool ?? project.playback.paintTool ?? 'brush',
      surface: preset.surface,
      ledgerStyle: preset.ledgerStyle ?? project.playback.ledgerStyle ?? 'plain',
      surfaceTexture: preset.surfaceTexture ?? project.playback.surfaceTexture ?? 'smooth',
      surfaceTextureIntensity:
        preset.surfaceTextureIntensity ?? project.playback.surfaceTextureIntensity ?? 0.55,
      templateLineColor: preset.templateLineColor ?? project.playback.templateLineColor ?? 'auto',
      templateLineOpacity:
        preset.templateLineOpacity ?? project.playback.templateLineOpacity ?? 0.75,
      videoTheme: preset.videoTheme ?? project.playback.videoTheme,
      videoEffect: preset.videoEffect ?? project.playback.videoEffect,
      videoEffectIntensity:
        preset.videoEffectIntensity ?? project.playback.videoEffectIntensity,
      sfx: preset.sfx ? { ...(project.playback.sfx || DEFAULT_SFX_SETTINGS), ...preset.sfx } : project.playback.sfx,
    };
    const nextEngagement = preset.engagement
      ? { ...DEFAULT_ENGAGEMENT, ...(project.engagement || {}), ...preset.engagement }
      : project.engagement;
    const nextScript =
      preset.captionStyle || preset.highlightMode || preset.highlightColor
        ? {
            ...(project.script || DEFAULT_SCRIPT_SETTINGS),
            ...(preset.captionStyle ? { captionStyle: preset.captionStyle } : {}),
            ...(preset.highlightMode ? { highlightMode: preset.highlightMode } : {}),
            ...(preset.highlightColor ? { highlightColor: preset.highlightColor } : {}),
          }
        : project.script;

    recordChange({
      settings: nextSettings,
      playback: nextPlayback,
      layerVisibility: visibility,
      script: nextScript,
      engagement: nextEngagement,
      label: `Preset "${preset.name}"`,
    });
    onUpdateProject({
      ...project,
      updatedAt: Date.now(),
      settings: nextSettings,
      playback: nextPlayback,
      engagement: nextEngagement,
      script: nextScript,
    });
  };

  const handleSavePreset = () => {
    const name = presetNameDraft.trim();
    if (!name) return;
    const chosenCat = isCreatingInlineCatInSave
      ? newCategoryInlineDraft.trim() || DEFAULT_PRESET_CATEGORY
      : presetCategoryDraft || DEFAULT_PRESET_CATEGORY;
    onSaveCustomPreset(
      buildCurrentPresetSnapshot(`preset-${Date.now().toString(36)}`, name, chosenCat, false)
    );
    setPresetNameDraft('');
    setNewCategoryInlineDraft('');
    setIsCreatingInlineCatInSave(false);
    setPresetCategoryDraft(chosenCat);
    setCollapsedCategories((prev) => ({ ...prev, [chosenCat]: false }));
    setShowPresetForm(false);
    showToast({
      variant: 'success',
      title: `Saved template "${name}"`,
      description: 'Ready to apply to any drawing with one click.',
    });
  };

  const handleCreateCategorySubmit = () => {
    const clean = categoryNameDraft.trim();
    if (!clean || clean.toLowerCase() === 'built-in') return;
    onCreatePresetCategory(clean);
    setPresetCategoryDraft(clean);
    setCategoryNameDraft('');
    setShowCategoryForm(false);
    setCollapsedCategories((prev) => ({ ...prev, [clean]: false }));
  };

  const commitCategoryRename = (oldName: string) => {
    const clean = renameCategoryDraft.trim();
    if (clean && clean !== oldName && clean.toLowerCase() !== 'built-in') {
      onRenamePresetCategory(oldName, clean);
      if (activePresetCategoryFilter === oldName) {
        setActivePresetCategoryFilter(clean);
      }
      if (presetCategoryDraft === oldName) {
        setPresetCategoryDraft(clean);
      }
    }
    setRenamingCategory(null);
    setRenameCategoryDraft('');
  };

  const commitTitle = () => {
    const clean = titleDraft.trim();
    if (clean && clean !== project.title) {
      onUpdateProject({ ...project, title: clean, updatedAt: Date.now() });
    } else {
      setTitleDraft(project.title);
    }
    setIsEditingTitle(false);
  };

  const handleExportVideo = async () => {
    if (!plan || isExporting) return;
    setIsPlaying(false);
    setIsExporting(true);
    setExportProgress(0);
    setExportMessage(null);

    const controller = new AbortController();
    exportAbortRef.current = controller;

    const safeName =
      project.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'whiteboard-animation';

    try {
      const hasMixedMusic =
        exportIncludeMusic &&
        Boolean(project.music) &&
        !project.music!.muted &&
        project.music!.volume > 0 &&
        exportFormat !== 'png' &&
        exportFormat !== 'layers-zip';
      const hasMixedVoice =
        exportIncludeVoiceover &&
        Boolean(project.voiceover) &&
        !project.voiceover!.muted &&
        project.voiceover!.volume > 0 &&
        exportFormat !== 'png' &&
        exportFormat !== 'layers-zip';

      const hasMixedSketch =
        exportIncludeSketchSound &&
        ((sfxSettings.markerEnabled && sfxSettings.markerVolume > 0.01) ||
          (sfxSettings.pageTurnEnabled && sfxSettings.pageTurnPreset !== 'none' && sfxSettings.pageTurnVolume > 0.01) ||
          (sfxSettings.clickEnabled && sfxSettings.clickPreset !== 'none' && sfxSettings.clickVolume > 0.01)) &&
        exportFormat !== 'png' &&
        exportFormat !== 'layers-zip';

      const result = await exportAnimationVideo({
        plan,
        segments,
        settings: project.settings,
        surface: project.playback.surface,
        ledgerStyle: project.playback.ledgerStyle || 'plain',
        surfaceTexture: project.playback.surfaceTexture || 'smooth',
        surfaceTextureIntensity: project.playback.surfaceTextureIntensity ?? 0.55,
        templateLineColor: project.playback.templateLineColor || 'auto',
        templateLineOpacity: project.playback.templateLineOpacity ?? 0.75,
        customBgHex,
        handStyle: project.playback.handStyle,
        handColor: project.playback.handColor,
        handSize: project.playback.handSize ?? 1,
        paintTool: project.playback.paintTool || 'brush',
        cameraMotion: project.playback.cameraMotion || 'off',
        resolution: exportResolution,
        aspect: exportAspect,
        format: exportFormat,
        fps: exportFps,
        quality: exportQuality,
        exportSpeed: normalizedExportSpeed,
        includeHand: exportIncludeHand,
        includeTable:
          exportIncludeTable &&
          project.playback.surface !== 'transparent' &&
          exportFormat !== 'layers-zip',
        includeMusic: exportIncludeMusic && Boolean(project.music),
        music: project.music,
        includeVoiceover: exportIncludeVoiceover && Boolean(project.voiceover),
        voiceover: project.voiceover,
        includeSketchSound: exportIncludeSketchSound,
        sketchSoundVolume: sfxSettings.markerVolume,
        sketchSoundTimbre: sfxSettings.markerPreset,
        sfx: sfxSettings,
        videoTheme: project.playback.videoTheme || 'classic-studio',
        videoEffect: project.playback.videoEffect || 'none',
        videoEffectIntensity: project.playback.videoEffectIntensity ?? 0.6,
        engagement: project.engagement,
        script: scriptSettings,
        scriptCues,
        visibility,
        filename: safeName,
        onProgress: setExportProgress,
        signal: controller.signal,
      });

      const isVideoClip = exportFormat === 'webm' || exportFormat === 'mp4';
      if (isVideoClip) {
        setExportedVideoClip({
          fileName: result.fileName,
          blob: result.blob,
          bytes: result.bytes,
          downloadUrl: result.downloadUrl,
          mimeType: result.mimeType,
          resolution: exportResolution,
          fps: exportFps,
          quality: exportQuality,
          speed: normalizedExportSpeed,
          hasMusic: hasMixedMusic || hasMixedVoice || hasMixedSketch,
        });
        setInspectorTab('export');
      }

      const audioParts: string[] = [];
      if (hasMixedVoice) audioParts.push('voiceover');
      if (hasMixedSketch) audioParts.push('agent movie sound');
      if (hasMixedMusic) audioParts.push('music');
      const audioBadge =
        audioParts.length > 0 ? ` · with ${audioParts.join(' & ')}` : '';
      const speedBadge =
        Math.abs(normalizedExportSpeed - 1) >= 0.01 ? ` · ${normalizedExportSpeed}×` : '';
      const fallbackNote =
        exportFormat === 'mp4' && result.fileName.endsWith('.webm')
          ? ' (recorded as WebM by browser)'
          : '';

      setExportMessage(
        `Saved ${result.fileName} (${formatBytes(result.bytes)} · ${activePaperWidth}×${activePaperHeight} · ${resolvedPaperDims.aspect} · ${exportFps}fps${speedBadge}${audioBadge})${fallbackNote}`
      );
      showToast({
        variant: 'success',
        title: 'Animation render finished',
        description: `${result.fileName} · ${formatBytes(result.bytes)} · ${activePaperWidth}×${activePaperHeight} · ${exportFps}fps${speedBadge}${audioBadge}${fallbackNote}`,
        downloadLink: {
          label: `Download ${result.fileName}`,
          href: result.downloadUrl,
          download: result.fileName,
        },
        durationMs: 20_000,
        ...(isVideoClip ? {} : { onDismiss: () => URL.revokeObjectURL(result.downloadUrl) }),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Export failed.';
      if (msg !== 'Export cancelled') {
        setExportMessage(msg);
        showToast({
          variant: 'error',
          title: 'Animation render failed',
          description: msg,
        });
      }
    } finally {
      setIsExporting(false);
      exportAbortRef.current = null;
    }
  };

  const handleShareExportedVideo = async () => {
    if (!exportedVideoClip) return;
    try {
      const outcome = await shareVideoFile({
        blob: exportedVideoClip.blob,
        fileName: exportedVideoClip.fileName,
        title: project.title,
        mimeType: exportedVideoClip.mimeType,
      });
      if (outcome === 'unsupported') {
        downloadBlob(exportedVideoClip.blob, exportedVideoClip.fileName);
        showToast({
          variant: 'info',
          title: 'Direct share unavailable in this browser',
          description: `Saved a copy of ${exportedVideoClip.fileName} to your device so you can upload or send it.`,
        });
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      showToast({
        variant: 'error',
        title: 'Share failed',
        description: err instanceof Error ? err.message : 'Could not open system share sheet.',
      });
    }
  };

  const handleDownloadStill = (mode: 'line-art' | 'final', fmt: StillImageFormat = stillFormat) => {
    if (!plan) return;
    const safeName =
      project.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'whiteboard-animation';
    const res = exportStillImage(
      plan,
      segments,
      project.settings,
      project.playback.surface,
      mode,
      `${safeName}-${mode}`,
      fmt,
      visibility,
      customBgHex,
      project.playback.ledgerStyle || 'plain',
      {
        surfaceTexture: project.playback.surfaceTexture || 'smooth',
        surfaceTextureIntensity: project.playback.surfaceTextureIntensity ?? 0.55,
        templateLineColor: project.playback.templateLineColor || 'auto',
        templateLineOpacity: project.playback.templateLineOpacity ?? 0.75,
      }
    );
    setExportMessage(`Downloaded ${res.fileName}`);
    showToast({
      variant: 'success',
      title: 'Still image ready',
      description: res.fileName,
      downloadLink: {
        label: `Download ${res.fileName}`,
        href: res.downloadUrl,
        download: res.fileName,
      },
      durationMs: 15_000,
    });
  };

  const ensureStudioRenderApiKey = async (forceRefresh = false): Promise<string> => {
    const STORAGE_KEY = 'whiteboardanimation_studio_render_key_v1';
    if (!forceRefresh) {
      try {
        const cached = localStorage.getItem(STORAGE_KEY);
        if (cached && cached.startsWith('lede_')) return cached;
      } catch {
        // Ignore storage read issues
      }
    }

    const res = await fetch('/api/studio/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Studio Render Link',
        expiryDays: 30,
        permissions: ['uploads:write', 'drawings:create', 'drawings:read'],
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || 'Unable to obtain a workspace API key.');
    }
    try {
      localStorage.setItem(STORAGE_KEY, data.raw_key);
    } catch {
      // Ignore storage write issues
    }
    return data.raw_key as string;
  };

  const handleCreateRenderLink = async (requestedFormat?: ExportFormat) => {
    if (!plan || isCreatingRenderLink) return;
    const isLayersExport = !requestedFormat && exportFormat === 'layers-zip';
    const targetFormat: ExportFormat =
      requestedFormat ||
      (exportFormat === 'mp4' || exportFormat === 'webm' || exportFormat === 'png'
        ? exportFormat
        : renderLinkFormat === 'png'
        ? 'webm'
        : renderLinkFormat);
    setRenderLinkFormat(targetFormat);
    setIsCreatingRenderLink(true);
    setRenderLinkError(null);
    setRenderLinkStatus('Encoding source image...');
    setCreatedRenderLink(null);
    setCopiedRenderUrl(false);

    try {
      const img =
        imgRef.current && imgRef.current.src === project.imageUrl
          ? imgRef.current
          : await loadImageElement(project.imageUrl);
      const maxSide = 1920;
      const srcW = img.naturalWidth || img.width || plan.width;
      const srcH = img.naturalHeight || img.height || plan.height;
      const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
      const w = Math.max(160, Math.round(srcW * scale));
      const h = Math.max(120, Math.round(srcH * scale));

      const tmpCanvas = document.createElement('canvas');
      tmpCanvas.width = w;
      tmpCanvas.height = h;
      const tmpCtx = tmpCanvas.getContext('2d');
      if (!tmpCtx) throw new Error('Canvas context unavailable.');
      tmpCtx.drawImage(img, 0, 0, w, h);

      const pngBlob = await new Promise<Blob>((resolve, reject) =>
        tmpCanvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Failed to encode PNG payload.'))),
          'image/png'
        )
      );

      const safeSlug =
        project.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'scene';

      let token = await ensureStudioRenderApiKey(false);

      const createUpload = async (bearer: string) =>
        fetch('/api/v1/uploads', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${bearer}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            file_name: `${safeSlug}.png`,
            content_type: 'image/png',
            size: pngBlob.size,
          }),
        });

      setRenderLinkStatus('Uploading illustration...');
      let uplRes = await createUpload(token);
      if (uplRes.status === 401) {
        token = await ensureStudioRenderApiKey(true);
        uplRes = await createUpload(token);
      }
      const uplJson = await uplRes.json();
      if (!uplRes.ok) {
        throw new Error(uplJson?.error?.message || `Upload failed (${uplRes.status}).`);
      }

      const uploadTargetUrl = new URL(uplJson.upload_url, window.location.origin);
      const putRes = await fetch(uploadTargetUrl.pathname + uploadTargetUrl.search, {
        method: 'PUT',
        headers: uplJson.upload_headers,
        body: pngBlob,
      });
      if (!putRes.ok) {
        throw new Error('Failed to transfer image bytes to storage.');
      }

      const authHeaders = {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      };

      const confRes = await fetch('/api/v1/uploads/confirm', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ upload_id: uplJson.upload_id }),
      });
      if (!confRes.ok) {
        const confErr = await confRes.json().catch(() => ({}));
        throw new Error(confErr?.error?.message || 'Upload confirmation failed.');
      }

      setRenderLinkStatus('Queueing drawing plan...');
      const snappedHold =
        project.settings.hold <= 0.02
          ? 0
          : project.settings.hold <= 0.12
          ? 0.08
          : project.settings.hold <= 0.24
          ? 0.16
          : 0.32;

      const idemKey = `studio-${project.id}-${Date.now().toString(36)}`;
      const drwRes = await fetch('/api/v1/drawings', {
        method: 'POST',
        headers: {
          ...authHeaders,
          'Idempotency-Key': idemKey,
        },
        body: JSON.stringify({
          upload_id: uplJson.upload_id,
          title: project.title.slice(0, 120),
          settings: {
            line_duration: Math.max(
              1,
              Math.min(600, Math.round(project.settings.lineDuration / normalizedExportSpeed))
            ),
            color_duration: Math.max(
              1,
              Math.min(600, Math.round(project.settings.colorDuration / normalizedExportSpeed))
            ),
            hold: snappedHold,
            color_order: project.settings.colorOrder,
            strategy: project.settings.strategy,
            style: project.settings.style,
            ink_threshold: project.settings.inkThreshold,
            ink_color: project.settings.inkColor || 'original',
            subject_radius: project.settings.subjectRadius,
            hd_mode: project.settings.hdMode,
            brush: {
              seed: Math.round(project.settings.brush.seed),
              size: project.settings.brush.size,
              swing: project.settings.brush.swing,
            },
          },
        }),
      });
      const drwJson = await drwRes.json();
      if (!drwRes.ok) {
        throw new Error(drwJson?.error?.message || 'Could not queue drawing.');
      }

      let drawingStatus: {
        status?: string;
        export_options?: {
          resolution?: Record<string, Array<{ value: ExportResolution; allowed: boolean }>>;
          format?: Record<string, string[]>;
        };
      } | null = null;

      for (let attempt = 0; attempt < 20; attempt++) {
        await new Promise((r) => setTimeout(r, 400));
        const pollRes = await fetch(`/api/v1/drawings/${drwJson.drawing_id}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        drawingStatus = await pollRes.json();
        if (!pollRes.ok) {
          throw new Error('Failed while checking drawing status.');
        }
        if (drawingStatus?.status === 'succeeded') break;
        if (drawingStatus?.status === 'failed') {
          throw new Error('Drawing pipeline failed before creating render link.');
        }
      }

      if (drawingStatus?.status !== 'succeeded') {
        throw new Error('Drawing analysis timed out.');
      }

      setRenderLinkStatus('Creating /api/v1/renders link...');

      let backgroundChoice: ExportBackground = 'paper';
      let colourChoice: string | undefined;
      if (isLayersExport) {
        backgroundChoice = 'layers';
      } else if (project.playback.surface === 'transparent') {
        backgroundChoice = 'transparent';
      } else if (project.playback.surface === 'colour') {
        backgroundChoice = 'colour';
        colourChoice = customBgHex;
      } else if (project.playback.surface === 'chalkboard') {
        backgroundChoice = 'colour';
        colourChoice = '#1B221F';
      } else if (project.playback.surface === 'whiteboard') {
        backgroundChoice = 'colour';
        colourChoice = '#FFFFFF';
      }

      // Enforce allowed format/background pairing for /api/v1/renders
      const resolvedFormat: ExportFormat =
        backgroundChoice === 'transparent' && targetFormat === 'mp4'
          ? 'webm'
          : backgroundChoice === 'layers' && targetFormat === 'png'
          ? 'webm'
          : targetFormat;

      const allowedResList =
        drawingStatus.export_options?.resolution?.[exportAspect] ||
        drawingStatus.export_options?.resolution?.original ||
        [];
      const isChosenResAllowed = allowedResList.some(
        (r) => r.value === exportResolution && r.allowed
      );
      const resolvedResolution: ExportResolution = isChosenResAllowed
        ? exportResolution
        : 'original';

      const skipLayers: string[] = [];
      if (!visibility.showBg) skipLayers.push('bg-0');
      if (!visibility.showFg) skipLayers.push('fg-0');

      const rndRes = await fetch('/api/v1/renders', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          drawings: [
            {
              drawing_id: drwJson.drawing_id,
              format: resolvedFormat,
              resolution: resolvedResolution,
              aspect: exportAspect,
              background: backgroundChoice,
              ...(colourChoice ? { colour: colourChoice } : {}),
              ...(skipLayers.length > 0 && skipLayers.length < 2 ? { skip: skipLayers } : {}),
              hand: exportIncludeHand ? project.playback.handStyle : 'none',
              hand_size: project.playback.handSize ?? 1,
              include_table:
                exportIncludeTable &&
                backgroundChoice !== 'transparent' &&
                backgroundChoice !== 'layers',
            },
          ],
        }),
      });
      const rndJson = await rndRes.json();
      if (!rndRes.ok) {
        throw new Error(rndJson?.error?.message || `Render link failed (${rndRes.status}).`);
      }

      const parsedUrl = new URL(rndJson.url, window.location.origin);
      setCreatedRenderLink({
        renderId: rndJson.render_id,
        url: rndJson.url,
        pathWithHash: parsedUrl.pathname + parsedUrl.hash,
        format: resolvedFormat,
        expiresAt: rndJson.expires_at,
      });
      setRenderLinkStatus(null);
      setInspectorTab('export');
      showToast({
        variant: 'success',
        title: 'Project export queued',
        description: `Render link ${rndJson.render_id} (${resolvedFormat.toUpperCase()} · ${resolvedResolution}) is ready.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create render link.';
      setRenderLinkError(msg);
      setRenderLinkStatus(null);
      setInspectorTab('export');
      showToast({
        variant: 'error',
        title: 'Project export failed',
        description: msg,
      });
    } finally {
      setIsCreatingRenderLink(false);
    }
  };

  const activePhaseLabel = useMemo(() => {
    if (viewMode === 'live-paint') return 'Live painting';
    if (viewMode === 'line-art') return 'Line art preview';
    if (viewMode === 'original') return 'Source illustration';
    const seg = segments.find((s) => currentTime >= s.startTime && currentTime <= s.endTime);
    if (seg) return seg.label;
    return currentTime >= totalDuration - 0.05 ? 'Completed' : 'Ready';
  }, [viewMode, segments, currentTime, totalDuration]);

  const lastPauseNotifyRef = useRef<string>('');
  useEffect(() => {
    if (!onHoldPauseChange) return;
    const activeSeg = segments.find((s) => currentTime >= s.startTime && currentTime <= s.endTime);
    const isHoldSegment = isPlaying && activeSeg?.phase === 'hold';
    const isPausedMidway = !isPlaying && currentTime > 0.2 && currentTime < totalDuration - 0.05;
    const isPausedOrHolding = viewMode === 'animation' && (isHoldSegment || isPausedMidway);
    const label = isHoldSegment
      ? activeSeg?.label || 'Drawing Pause'
      : isPausedMidway
      ? 'Paused'
      : '';
    const key = `${isPausedOrHolding ? '1' : '0'}:${label}`;
    if (lastPauseNotifyRef.current === key) return;
    lastPauseNotifyRef.current = key;
    onHoldPauseChange(isPausedOrHolding, label || undefined);
  }, [onHoldPauseChange, viewMode, isPlaying, currentTime, totalDuration, segments]);

  const renderSoundEffectsLibraryPanel = () => (
    <div className="p-3 rounded-xl border border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#1B1F28] flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Volume2 className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
              Sound Effect Library
            </div>
            <div className="text-[10px] text-[#5C5952] dark:text-[#9CA3AF]">
              Whiteboard markers, page turns &amp; clicks (live &amp; video export)
            </div>
          </div>
        </div>
      </div>

      {/* 1. Whiteboard Drawing Markers */}
      <div className="p-2.5 rounded-lg border border-[#EAE6DC] dark:border-[#2A303B] bg-white dark:bg-[#14171D] flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-[11px] font-semibold text-[#1A1916] dark:text-[#F1EFEA] cursor-pointer">
            <input
              type="checkbox"
              checked={sfxSettings.markerEnabled}
              onChange={(e) =>
                updateSfx(
                  { markerEnabled: e.target.checked },
                  { label: e.target.checked ? 'Enable marker sound' : 'Mute marker sound' }
                )
              }
              className="w-3.5 h-3.5 accent-[#2563EB] rounded cursor-pointer"
            />
            <span>Whiteboard Drawing Markers</span>
          </label>
          <button
            type="button"
            onClick={() => playMarkerSfxPreview(sfxSettings.markerPreset, sfxSettings.markerVolume)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#1B1F28] hover:border-[#2563EB] text-[10px] font-medium text-[#1A1916] dark:text-[#F1EFEA] cursor-pointer"
          >
            <Play className="w-2.5 h-2.5" />
            <span>Test</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1">
          {MARKER_SFX_LIBRARY.map((item) => {
            const selected = sfxSettings.markerPreset === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.desc}
                onClick={() => {
                  updateSfx(
                    { markerPreset: item.id as MarkerSfxId, markerEnabled: true },
                    { label: `Marker SFX: ${item.label}` }
                  );
                  playMarkerSfxPreview(item.id as MarkerSfxId, sfxSettings.markerVolume);
                }}
                className={`px-2 py-1.5 rounded-md border text-left transition-colors cursor-pointer ${
                  selected
                    ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/60 text-[#1E40AF] dark:text-blue-200'
                    : 'border-[#EAE6DC] dark:border-[#2A303B] bg-[#FAF8F3] dark:bg-[#1B1F28] text-[#1A1916] dark:text-[#D1D5DB] hover:border-[#C5BFB2]'
                }`}
              >
                <div className="text-[10px] font-semibold truncate">{item.label}</div>
                <div className="text-[9px] text-[#5C5952] dark:text-[#9CA3AF] truncate">{item.desc}</div>
              </button>
            );
          })}
        </div>

        {sfxSettings.markerEnabled && (
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-[10px] text-[#5C5952] dark:text-[#9CA3AF]">
              <span>Marker Volume</span>
              <span className="font-mono-tabular">{Math.round(sfxSettings.markerVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={sfxSettings.markerVolume}
              onChange={(e) =>
                updateSfx(
                  { markerVolume: Number(e.target.value) },
                  { label: 'Marker SFX volume', coalesceKey: 'sfx.markerVolume' }
                )
              }
              aria-label="Whiteboard marker sound volume"
              className="studio-slider"
            />
          </div>
        )}
      </div>

      {/* 2. Page Turns */}
      <div className="p-2.5 rounded-lg border border-[#EAE6DC] dark:border-[#2A303B] bg-white dark:bg-[#14171D] flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-[11px] font-semibold text-[#1A1916] dark:text-[#F1EFEA] cursor-pointer">
            <input
              type="checkbox"
              checked={sfxSettings.pageTurnEnabled}
              onChange={(e) =>
                updateSfx(
                  { pageTurnEnabled: e.target.checked },
                  { label: e.target.checked ? 'Enable page turn SFX' : 'Mute page turn SFX' }
                )
              }
              className="w-3.5 h-3.5 accent-[#2563EB] rounded cursor-pointer"
            />
            <span>Page Turns (Phase Transitions)</span>
          </label>
          <button
            type="button"
            disabled={!sfxSettings.pageTurnEnabled || sfxSettings.pageTurnPreset === 'none'}
            onClick={() => playPageTurnSfx(sfxSettings.pageTurnPreset, sfxSettings.pageTurnVolume)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#1B1F28] hover:border-[#2563EB] disabled:opacity-40 text-[10px] font-medium text-[#1A1916] dark:text-[#F1EFEA] cursor-pointer"
          >
            <Play className="w-2.5 h-2.5" />
            <span>Test</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1">
          {PAGE_TURN_SFX_LIBRARY.filter((p) => p.id !== 'none').map((item) => {
            const selected = sfxSettings.pageTurnPreset === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.desc}
                onClick={() => {
                  updateSfx(
                    { pageTurnPreset: item.id as PageTurnSfxId, pageTurnEnabled: true },
                    { label: `Page turn SFX: ${item.label}` }
                  );
                  playPageTurnSfx(item.id as PageTurnSfxId, sfxSettings.pageTurnVolume);
                }}
                className={`px-2 py-1.5 rounded-md border text-left transition-colors cursor-pointer ${
                  selected
                    ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/60 text-[#1E40AF] dark:text-blue-200'
                    : 'border-[#EAE6DC] dark:border-[#2A303B] bg-[#FAF8F3] dark:bg-[#1B1F28] text-[#1A1916] dark:text-[#D1D5DB] hover:border-[#C5BFB2]'
                }`}
              >
                <div className="text-[10px] font-semibold truncate">{item.label}</div>
              </button>
            );
          })}
        </div>

        {sfxSettings.pageTurnEnabled && (
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-[10px] text-[#5C5952] dark:text-[#9CA3AF]">
              <span>Page Turn Volume</span>
              <span className="font-mono-tabular">{Math.round(sfxSettings.pageTurnVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={sfxSettings.pageTurnVolume}
              onChange={(e) =>
                updateSfx(
                  { pageTurnVolume: Number(e.target.value) },
                  { label: 'Page turn SFX volume', coalesceKey: 'sfx.pageTurnVolume' }
                )
              }
              aria-label="Page turn sound volume"
              className="studio-slider"
            />
          </div>
        )}
      </div>

      {/* 3. Clicks */}
      <div className="p-2.5 rounded-lg border border-[#EAE6DC] dark:border-[#2A303B] bg-white dark:bg-[#14171D] flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-[11px] font-semibold text-[#1A1916] dark:text-[#F1EFEA] cursor-pointer">
            <input
              type="checkbox"
              checked={sfxSettings.clickEnabled}
              onChange={(e) =>
                updateSfx(
                  { clickEnabled: e.target.checked },
                  { label: e.target.checked ? 'Enable click SFX' : 'Mute click SFX' }
                )
              }
              className="w-3.5 h-3.5 accent-[#2563EB] rounded cursor-pointer"
            />
            <span>Clicks (Step &amp; Tool Cues)</span>
          </label>
          <button
            type="button"
            disabled={!sfxSettings.clickEnabled || sfxSettings.clickPreset === 'none'}
            onClick={() => playClickSfx(sfxSettings.clickPreset, sfxSettings.clickVolume)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#1B1F28] hover:border-[#2563EB] disabled:opacity-40 text-[10px] font-medium text-[#1A1916] dark:text-[#F1EFEA] cursor-pointer"
          >
            <Play className="w-2.5 h-2.5" />
            <span>Test</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1">
          {CLICK_SFX_LIBRARY.filter((c) => c.id !== 'none').map((item) => {
            const selected = sfxSettings.clickPreset === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.desc}
                onClick={() => {
                  updateSfx(
                    { clickPreset: item.id as ClickSfxId, clickEnabled: true },
                    { label: `Click SFX: ${item.label}` }
                  );
                  playClickSfx(item.id as ClickSfxId, sfxSettings.clickVolume);
                }}
                className={`px-2 py-1.5 rounded-md border text-left transition-colors cursor-pointer ${
                  selected
                    ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/60 text-[#1E40AF] dark:text-blue-200'
                    : 'border-[#EAE6DC] dark:border-[#2A303B] bg-[#FAF8F3] dark:bg-[#1B1F28] text-[#1A1916] dark:text-[#D1D5DB] hover:border-[#C5BFB2]'
                }`}
              >
                <div className="text-[10px] font-semibold truncate">{item.label}</div>
              </button>
            );
          })}
        </div>

        {sfxSettings.clickEnabled && (
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-[10px] text-[#5C5952] dark:text-[#9CA3AF]">
              <span>Click Volume</span>
              <span className="font-mono-tabular">{Math.round(sfxSettings.clickVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={sfxSettings.clickVolume}
              onChange={(e) =>
                updateSfx(
                  { clickVolume: Number(e.target.value) },
                  { label: 'Click SFX volume', coalesceKey: 'sfx.clickVolume' }
                )
              }
              aria-label="Click sound volume"
              className="studio-slider"
            />
          </div>
        )}
      </div>
    </div>
  );

  const lastSnapshotKeyRef = useRef<string>('');
  useEffect(() => {
    if (!onPlaybackSnapshot) return;
    const activeSegment = segments.find(
      (s) => currentTime >= s.startTime && currentTime <= s.endTime
    );
    const snapKey = `${currentTime.toFixed(1)}|${totalDuration.toFixed(1)}|${isPlaying ? '1' : '0'}|${segments.length}|${activeSegment?.id || ''}`;
    if (lastSnapshotKeyRef.current === snapKey) return;
    lastSnapshotKeyRef.current = snapKey;
    onPlaybackSnapshot({
      currentTime,
      totalDuration,
      isPlaying,
      segments,
      activeSegment,
    });
  }, [onPlaybackSnapshot, currentTime, totalDuration, isPlaying, segments]);

  const hasColorPhase =
    project.settings.style !== 'pencil' &&
    project.settings.style !== 'line-art' &&
    project.settings.style !== 'blueprint' &&
    project.settings.style !== 'charcoal';

  const groupedPresetSections = useMemo(() => {
    const query = presetSearch.trim().toLowerCase();
    const matchesSearch = (p: CustomStylePreset) =>
      !query ||
      p.name.toLowerCase().includes(query) ||
      (p.category || '').toLowerCase().includes(query) ||
      p.settings.style.toLowerCase().includes(query);

    const sections: Array<{
      category: string;
      isBuiltin: boolean;
      presets: CustomStylePreset[];
    }> = [];

    // Custom categories first (in user order)
    for (const cat of presetCategories) {
      if (activePresetCategoryFilter !== 'all' && activePresetCategoryFilter !== cat) {
        continue;
      }
      const items = customPresets
        .filter((p) => (p.category || DEFAULT_PRESET_CATEGORY) === cat)
        .filter(matchesSearch);
      if (query && items.length === 0) continue;
      sections.push({ category: cat, isBuiltin: false, presets: items });
    }

    // Built-in section
    if (activePresetCategoryFilter === 'all' || activePresetCategoryFilter === 'Built-in') {
      const builtinItems = BUILTIN_PRESETS.filter(matchesSearch);
      if (!query || builtinItems.length > 0) {
        sections.push({ category: 'Built-in', isBuiltin: true, presets: builtinItems });
      }
    }

    return sections;
  }, [customPresets, presetCategories, activePresetCategoryFilter, presetSearch]);

  return (
    <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_376px]">
      {/* Left Main Stage */}
      <section className="flex flex-col min-w-0 min-h-0 p-3 sm:p-4 lg:p-5 gap-3 bg-[#F6F4EF] overflow-y-auto lg:overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#EAE6DC] rounded-lg">
              {(
                [
                  { id: 'animation', label: 'Animation' },
                  { id: 'line-art', label: 'Line Art' },
                  { id: 'original', label: 'Original' },
                  { id: 'live-paint', label: 'Live Paint' },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => {
                    if (mode.id !== 'animation') setIsPlaying(false);
                    setViewMode(mode.id);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    viewMode === mode.id
                      ? 'bg-white text-[#1A1916] shadow-xs'
                      : 'text-[#5C5952] hover:text-[#1A1916]'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            <div
              className="flex items-center gap-0.5 p-1 bg-[#EAE6DC] rounded-lg"
              role="group"
              aria-label="History controls"
            >
              <button
                type="button"
                onClick={handleUndo}
                disabled={!canUndo}
                aria-label={nextUndoLabel ? `Undo ${nextUndoLabel}` : 'Undo'}
                title={
                  nextUndoLabel
                    ? `Undo ${nextUndoLabel} (Ctrl+Z)`
                    : 'Nothing to undo (Ctrl+Z)'
                }
                className={`px-2 py-1.5 rounded-md inline-flex items-center gap-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  canUndo
                    ? 'bg-white text-[#1A1916] shadow-xs hover:bg-[#FAF8F3] cursor-pointer'
                    : 'text-[#9C968B] opacity-60 cursor-not-allowed'
                }`}
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Undo</span>
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={!canRedo}
                aria-label={nextRedoLabel ? `Redo ${nextRedoLabel}` : 'Redo'}
                title={
                  nextRedoLabel
                    ? `Redo ${nextRedoLabel} (Ctrl+Shift+Z)`
                    : 'Nothing to redo (Ctrl+Shift+Z)'
                }
                className={`px-2 py-1.5 rounded-md inline-flex items-center gap-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  canRedo
                    ? 'bg-white text-[#1A1916] shadow-xs hover:bg-[#FAF8F3] cursor-pointer'
                    : 'text-[#9C968B] opacity-60 cursor-not-allowed'
                }`}
              >
                <Redo2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Redo</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs text-[#5C5952]">
            <span>{activePhaseLabel}</span>
            <span aria-hidden="true" className="text-[#C5BFB3]">·</span>
            <div className="flex items-center gap-1 rounded-md border border-[#DED8CC] bg-white p-0.5">
              <button
                type="button"
                onClick={() => setPreviewFitMode('full-width')}
                className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                  previewFitMode === 'full-width'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-[#5C5952] hover:text-[#1A1916]'
                }`}
              >
                Full Width
              </button>
              <button
                type="button"
                onClick={() => setPreviewFitMode('fit-page')}
                className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                  previewFitMode === 'fit-page'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-[#5C5952] hover:text-[#1A1916]'
                }`}
              >
                Fit Page
              </button>
            </div>
            <span aria-hidden="true" className="text-[#C5BFB3]">·</span>
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'paper', label: 'Paper' },
                  { id: 'wood', label: 'Wood' },
                  { id: 'whiteboard', label: 'Board' },
                  { id: 'chalkboard', label: 'Chalk' },
                  { id: 'transparent', label: 'Clear' },
                ] as const
              ).map((surf) => (
                <button
                  key={surf.id}
                  type="button"
                  onClick={() => updatePlayback({ surface: surf.id }, { label: 'Canvas surface' })}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    project.playback.surface === surf.id
                      ? 'bg-[#1A1916] text-white'
                      : 'text-[#5C5952] hover:text-[#1A1916] hover:bg-[#EAE6DC]'
                  }`}
                >
                  {surf.label}
                </button>
              ))}
            </div>
            {onCreateProjectFromImage && (
              <button
                type="button"
                onClick={() => {
                  setStudioPromptSurface(project.playback.surface);
                  setStudioPromptError(null);
                  setShowPromptModal(true);
                }}
                title="Enter a text prompt and let the app draw it"
                className="h-8 px-2.5 rounded-lg border border-[#D5CFC2] bg-white hover:bg-[#FAF8F3] text-[#1A1916] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#2563EB]" />
                <span>From Prompt</span>
              </button>
            )}
            <button
              type="button"
              disabled={!plan || isAnalyzing || isCreatingRenderLink}
              onClick={() => handleCreateRenderLink()}
              title="Initiate render flow for the active drawing with all current settings"
              className="h-8 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
            >
              {isCreatingRenderLink ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>{renderLinkStatus || 'Exporting...'}</span>
                </>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Export Project</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Interactive Live Painting Toolbar (visible in Live Paint mode) */}
        {viewMode === 'live-paint' && (
          <div className="rounded-xl border border-[#DED8CC] bg-white px-3 py-2 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'brush', label: 'Brush', icon: Paintbrush },
                  { id: 'pen', label: 'Pen', icon: PenTool },
                  { id: 'pencil', label: 'Pencil', icon: Pencil },
                  { id: 'fill', label: 'Fill', icon: PaintBucket },
                  { id: 'eraser', label: 'Eraser', icon: Eraser },
                ] as const
              ).map((tool) => {
                const Icon = tool.icon;
                const active = liveTool === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => setLiveTool(tool.id)}
                    className={`h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1A1916] text-white'
                        : 'bg-[#FAF8F3] border border-[#E5E0D5] text-[#1A1916] hover:bg-[#F2EFE8]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tool.label}</span>
                  </button>
                );
              })}

              <span aria-hidden="true" className="h-5 w-px bg-[#E5E0D5] mx-0.5" />

              <div className="flex items-center gap-1" role="group" aria-label="Quick paint swatches">
                {['#1B1A17', '#DC2626', '#EA580C', '#FACC15', '#16A34A', '#2563EB', '#7C3AED', '#FFFFFF'].map(
                  (swatch) => {
                    const isSelected = liveColor.toLowerCase() === swatch.toLowerCase() && liveTool !== 'eraser';
                    return (
                      <button
                        key={swatch}
                        type="button"
                        onClick={() => {
                          setLiveColor(swatch);
                          if (liveTool === 'eraser') setLiveTool('brush');
                        }}
                        aria-label={`Select color ${swatch}`}
                        className={`w-5 h-5 rounded-full border transition-transform cursor-pointer ${
                          isSelected
                            ? 'ring-2 ring-[#2563EB] ring-offset-1 scale-110 border-[#1A1916]'
                            : 'border-[#C5BFB3] hover:scale-110'
                        }`}
                        style={{ backgroundColor: swatch }}
                      />
                    );
                  }
                )}
                <input
                  type="color"
                  value={liveColor}
                  onChange={(e) => {
                    setLiveColor(e.target.value);
                    if (liveTool === 'eraser') setLiveTool('brush');
                  }}
                  aria-label="Custom paint color"
                  className="w-6 h-6 rounded border border-[#DED8CC] cursor-pointer p-0 bg-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <label className="inline-flex items-center gap-1.5 text-[#5C5952]">
                <span>Size</span>
                <input
                  type="range"
                  min={2}
                  max={44}
                  step={1}
                  value={liveBrushSize}
                  onChange={(e) => setLiveBrushSize(Number(e.target.value))}
                  className="w-16 studio-slider"
                />
                <span className="font-mono-tabular text-[#1A1916] w-6 text-right">{liveBrushSize}</span>
              </label>

              <label className="inline-flex items-center gap-1.5 text-[#5C5952]">
                <span>Opacity</span>
                <input
                  type="range"
                  min={25}
                  max={100}
                  step={5}
                  value={Math.round(liveBrushOpacity * 100)}
                  onChange={(e) => setLiveBrushOpacity(Number(e.target.value) / 100)}
                  className="w-14 studio-slider"
                />
                <span className="font-mono-tabular text-[#1A1916] w-8 text-right">
                  {Math.round(liveBrushOpacity * 100)}%
                </span>
              </label>

              <button
                type="button"
                onClick={() => setLiveShowGuide((v) => !v)}
                aria-pressed={liveShowGuide}
                className={`h-7 px-2.5 rounded-md border text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                  liveShowGuide
                    ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1E40AF]'
                    : 'border-[#DED8CC] bg-[#FAF8F3] text-[#5C5952]'
                }`}
              >
                {liveShowGuide ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                <span>Guide</span>
              </button>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleLiveUndo}
                  disabled={!liveCanUndo}
                  title="Undo brushstroke"
                  className="h-7 px-2 rounded-md border border-[#DED8CC] bg-white hover:bg-[#FAF8F3] disabled:opacity-40 text-[#1A1916] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Undo2 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={handleLiveRedo}
                  disabled={!liveCanRedo}
                  title="Redo brushstroke"
                  className="h-7 px-2 rounded-md border border-[#DED8CC] bg-white hover:bg-[#FAF8F3] disabled:opacity-40 text-[#1A1916] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Redo2 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={handleClearLivePaint}
                  disabled={!liveHasPainted}
                  className="h-7 px-2.5 rounded-md border border-[#DED8CC] bg-white hover:bg-red-50 hover:text-[#DC2626] disabled:opacity-40 text-[#5C5952] text-xs font-medium cursor-pointer"
                >
                  Clear
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleDownloadLivePng}
                  disabled={!liveHasPainted}
                  className="h-7 px-2.5 rounded-md border border-[#DED8CC] bg-white hover:bg-[#FAF8F3] disabled:opacity-45 text-[#1A1916] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>PNG</span>
                </button>
                {onCreateProjectFromImage && (
                  <button
                    type="button"
                    onClick={handleAnimateLivePainting}
                    disabled={!liveHasPainted}
                    className="h-7 px-3 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Play className="w-3 h-3" />
                    <span>Animate Painting</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Canvas Viewport (100% Full-Width Edge-to-Edge Drawing Paper, Zero Dark Spaces) */}
        <div
          ref={tableStageRef}
          className={`flex-1 min-h-[300px] lg:min-h-0 min-w-0 rounded-2xl border border-[#DED8CC] relative p-0 ${
            previewFitMode === 'full-width'
              ? 'overflow-y-auto overflow-x-hidden bg-[#FAF8F3]'
              : 'bg-[#F3EFE6] flex items-center justify-center overflow-hidden'
          }`}
        >
          <div
            ref={boardViewportRef}
            className={
              previewFitMode === 'full-width'
                ? 'relative z-10 w-full min-w-0'
                : 'relative z-10 w-full h-full flex items-center justify-center min-w-0 min-h-0'
            }
          >
            <div
              className={`relative overflow-hidden ${
                previewFitMode === 'full-width'
                  ? 'w-full'
                  : fittedBoardSize
                  ? 'shadow-sm'
                  : 'w-full max-w-[440px] max-h-full'
              } ${
                project.playback.surface === 'transparent'
                  ? 'checkerboard-bg'
                  : 'bg-[#FAF8F3]'
              }`}
              style={
                previewFitMode === 'full-width'
                  ? {
                      width: '100%',
                      aspectRatio: `${boardAspectRatio}`,
                    }
                  : fittedBoardSize
                  ? {
                      width: `${fittedBoardSize.width}px`,
                      height: `${fittedBoardSize.height}px`,
                    }
                  : {
                      aspectRatio: `${boardAspectRatio}`,
                    }
              }
            >
              {/* 100% Full-Width Edge-to-Edge Drawing Paper */}
              <div className="absolute inset-0 w-full h-full">
                <div
                  onClick={viewMode === 'live-paint' ? undefined : handlePreviewCanvasClick}
                  role={viewMode === 'live-paint' ? 'region' : 'button'}
                  tabIndex={viewMode === 'live-paint' ? -1 : 0}
                  aria-label={
                    viewMode === 'live-paint'
                      ? 'Interactive live painting board'
                      : pickObjectOnCanvas
                      ? 'Click an object to choose its spray color'
                      : isPlaying
                      ? 'Pause animation preview'
                      : 'Play animation preview'
                  }
                  onKeyDown={(e) => {
                    if (viewMode === 'live-paint') return;
                    if (e.key === ' ' || e.key === 'Enter') {
                      e.preventDefault();
                      handleTogglePlay();
                    }
                  }}
                  className={`relative w-full h-full overflow-hidden select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${
                    viewMode === 'live-paint' || pickObjectOnCanvas ? 'cursor-crosshair' : 'cursor-pointer'
                  } ${
                    project.playback.surface === 'chalkboard'
                      ? 'bg-[#1B221F]'
                      : project.playback.surface === 'wood'
                      ? 'studio-wood-board'
                      : project.playback.surface === 'whiteboard'
                      ? 'bg-white'
                      : project.playback.surface === 'transparent'
                      ? 'checkerboard-bg'
                      : 'bg-[#FAF8F3]'
                  }`}
                >
                  <canvas ref={canvasRef} className="w-full h-full block" />

                  {viewMode === 'live-paint' && (
                    <canvas
                      ref={livePaintCanvasRef}
                      onPointerDown={handleLivePointerDown}
                      onPointerMove={handleLivePointerMove}
                      onPointerUp={finishLiveStroke}
                      onPointerCancel={finishLiveStroke}
                      className="absolute inset-0 w-full h-full block cursor-crosshair touch-none z-10"
                    />
                  )}

                  {isAnalyzing && viewMode !== 'live-paint' && (
                    <div className="absolute inset-0 bg-[#FAF8F3]/90 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2.5 px-3 text-center">
                      <RefreshCw className="w-5 h-5 text-[#2563EB] animate-spin" />
                      <span className="text-xs font-medium text-[#1A1916]">
                        {project.settings.hdMode
                          ? 'HD Redraw: tracing ultra-fine contours...'
                          : `Tracing ink contours on ${activePaperWidth}×${activePaperHeight} paper...`}
                      </span>
                    </div>
                  )}

                  {loadError && viewMode !== 'live-paint' && (
                    <div className="absolute inset-0 bg-[#FAF8F3] flex flex-col items-center justify-center p-4 text-center gap-2">
                      <p className="text-sm font-semibold text-[#DC2626]">Drawing unavailable</p>
                      <p className="text-xs text-[#5C5952] max-w-sm">{loadError}</p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <canvas
              ref={handOverlayCanvasRef}
              aria-hidden="true"
              className="absolute inset-0 w-full h-full pointer-events-none z-[25]"
            />
          </div>
        </div>

        <div className="max-w-[1240px] w-full mx-auto shrink-0">
          <audio
            ref={audioRef}
            src={musicObjectUrl ?? undefined}
            preload="auto"
            onLoadedMetadata={() => syncAudioToTimelineTime(currentTimeRef.current)}
            className="hidden"
          />
          <audio
            ref={voiceoverAudioRef}
            src={voiceoverObjectUrl ?? undefined}
            preload="auto"
            onLoadedMetadata={() => syncAudioToTimelineTime(currentTimeRef.current)}
            className="hidden"
          />
          <input
            ref={musicFileInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleMusicFileUpload(file);
              e.target.value = '';
            }}
          />
          <input
            ref={voiceoverFileInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleVoiceoverFileUpload(file);
              e.target.value = '';
            }}
          />
          <TimelineBar
            segments={segments}
            totalDuration={totalDuration}
            currentTime={currentTime}
            isPlaying={isPlaying}
            speed={project.playback.speed}
            musicName={project.music?.name}
            musicMuted={project.music?.muted}
            bookmarks={project.bookmarks}
            onTogglePlay={handleTogglePlay}
            onRestart={handleRestart}
            onSeek={handleSeek}
            onJumpToBookmark={handleJumpToBookmark}
            onAddBookmark={handleAddBookmark}
            onUpdateBookmark={handleUpdateBookmark}
            onDeleteBookmark={handleDeleteBookmark}
            onSpeedChange={(speed) => updatePlayback({ speed }, { label: 'Playback speed' })}
            onToggleMusicMute={
              project.music
                ? () => updateMusic({ muted: !project.music!.muted })
                : undefined
            }
            onAddOrEditMusic={() => {
              if (project.music) {
                setInspectorTab('timing');
              } else {
                musicFileInputRef.current?.click();
              }
            }}
          />
        </div>
      </section>

      {/* Right Inspector Sidebar */}
      <aside className="border-t lg:border-t-0 lg:border-l border-[#DED8CC] bg-white flex flex-col min-h-0">
        {/* Title & Metadata Header */}
        <div className="p-5 border-b border-[#EAE6DC] flex flex-col gap-1.5">
          {isEditingTitle ? (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitTitle();
                  if (e.key === 'Escape') {
                    setTitleDraft(project.title);
                    setIsEditingTitle(false);
                  }
                }}
                autoFocus
                aria-label="Drawing title"
                className="flex-1 min-w-0 h-8 px-2.5 text-sm font-semibold text-[#1A1916] bg-[#FAF8F3] border border-[#2563EB] rounded-md focus:outline-none"
              />
              <button
                type="button"
                onClick={commitTitle}
                aria-label="Save title"
                className="h-8 w-8 rounded-md bg-[#1A1916] text-white inline-flex items-center justify-center shrink-0 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <h2
                onClick={() => setIsEditingTitle(true)}
                className="font-display text-base font-bold text-[#1A1916] truncate cursor-text"
                title="Click to rename"
              >
                {project.title}
              </h2>
              <button
                type="button"
                onClick={() => setIsEditingTitle(true)}
                aria-label="Rename drawing"
                className="p-1.5 rounded-md text-[#7A756C] hover:text-[#1A1916] hover:bg-[#F6F4EF] transition-colors shrink-0 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#5C5952] font-mono-tabular">
            <span>1080 × 1920 · 9:16</span>
            <span aria-hidden="true">·</span>
            <span>
              {plan
                ? `${plan.subjects.length} ${plan.subjects.length === 1 ? 'subject' : 'subjects'} · ${plan.layerCount} layers`
                : '2 layers'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{plan ? `${plan.totalStrokeCount.toLocaleString()} strokes` : 'Analyzing'}</span>
            {(hasUnsavedChanges || lastAutoSavedAt) && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {hasUnsavedChanges
                    ? 'Pending 30s save'
                    : `Saved ${new Date(lastAutoSavedAt!).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}`}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Quick Mode / Pro Studio Toggle + 6-Tab Inspector */}
        <div className="px-5 pt-3 pb-2 shrink-0 space-y-2.5">
          <div className="flex items-center justify-between gap-2 p-1 rounded-lg bg-[#EAE6DC] dark:bg-zinc-800/90 border border-[#DED8CC] dark:border-zinc-700/80">
            <button
              type="button"
              onClick={() => handleSetEditorMode('quick')}
              className={`flex-1 py-1.5 px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                editorMode === 'quick'
                  ? 'bg-[#2563EB] text-white shadow-xs'
                  : 'text-[#5C5952] dark:text-zinc-300 hover:text-[#1A1916] dark:hover:text-white'
              }`}
            >
              Quick Mode
            </button>
            <button
              type="button"
              onClick={() => handleSetEditorMode('pro')}
              className={`flex-1 py-1.5 px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                editorMode === 'pro'
                  ? 'bg-white dark:bg-zinc-900 text-[#1A1916] dark:text-zinc-100 shadow-xs'
                  : 'text-[#5C5952] dark:text-zinc-300 hover:text-[#1A1916] dark:hover:text-white'
              }`}
            >
              Pro Studio
            </button>
          </div>

          {editorMode === 'pro' && (
            <div className="grid grid-cols-6 gap-1 p-1 bg-[#F2EFE8] dark:bg-zinc-800 rounded-lg">
              {(
                [
                  { id: 'timing', label: 'Timing' },
                  { id: 'script', label: 'Script' },
                  { id: 'scenes', label: 'Scenes' },
                  { id: 'layers', label: 'Layers' },
                  { id: 'style', label: 'Hand' },
                  { id: 'export', label: 'Export' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInspectorTab(tab.id)}
                  className={`py-1.5 px-0.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    inspectorTab === tab.id
                      ? 'bg-white dark:bg-zinc-900 text-[#1A1916] dark:text-zinc-100 shadow-xs'
                      : 'text-[#5C5952] dark:text-zinc-400 hover:text-[#1A1916] dark:hover:text-zinc-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Scrollable Inspector Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-5">
          {editorMode === 'quick' && (
            <div className="flex flex-col gap-4">
              {/* Step 1: Story Template */}
              <section className="rounded-xl border border-[#DED8CC] dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#1A1916] dark:text-zinc-100">
                    1. Pick a Story Style
                  </span>
                  <span className="text-[10px] font-mono-tabular text-[#5C5952] dark:text-zinc-400">
                    1-click setup
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {STORYTELLING_TEMPLATES.map((tpl) => {
                    const active = project.storyTemplateId === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleApplyStoryTemplate(tpl, true)}
                        className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/35 dark:border-blue-500'
                            : 'border-[#E5E0D5] dark:border-zinc-800 bg-[#FAF8F3] dark:bg-zinc-950/50 hover:border-[#B5AFA2] dark:hover:border-zinc-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#1A1916] dark:text-zinc-100">
                            {tpl.name}
                          </span>
                          <span className="text-[10px] font-medium text-[#5C5952] dark:text-zinc-400">
                            {tpl.category}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#5C5952] dark:text-zinc-400 mt-0.5 leading-snug">
                          {tpl.tagline}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Step 2: Look & Artist */}
              <section className="rounded-xl border border-[#DED8CC] dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 space-y-3">
                <span className="text-xs font-semibold text-[#1A1916] dark:text-zinc-100 block">
                  2. Look &amp; Artist
                </span>
                <div className="space-y-1.5">
                  <span className="text-[11px] font-medium text-[#5C5952] dark:text-zinc-400">
                    Artist Hand
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'half-human', label: 'Half Human' },
                        { id: 'marker', label: 'Marker' },
                        { id: 'pencil', label: 'Pencil' },
                        { id: 'pen', label: 'Fine Pen' },
                        { id: 'brush', label: 'Brush' },
                        { id: 'none', label: 'No Hand' },
                      ] as Array<{ id: HandStyle; label: string }>
                    ).map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => updatePlayback({ handStyle: h.id })}
                        className={`py-1.5 px-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                          project.playback.handStyle === h.id
                            ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/40 text-[#1E40AF] dark:text-blue-300'
                            : 'border-[#DED8CC] dark:border-zinc-700 bg-[#FAF8F3] dark:bg-zinc-950 text-[#1A1916] dark:text-zinc-200'
                        }`}
                      >
                        {h.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-[#5C5952] dark:text-zinc-400 block">
                      Drawing Style
                    </span>
                    <select
                      value={project.settings.style}
                      onChange={(e) =>
                        updateSettings({ style: e.target.value as AnimationStyle })
                      }
                      className="w-full rounded-md border border-[#DED8CC] dark:border-zinc-700 bg-[#FAF8F3] dark:bg-zinc-950 px-2 py-1.5 text-xs text-[#1A1916] dark:text-zinc-100"
                    >
                      <option value="colour">Full Color</option>
                      <option value="line-art">Line Art</option>
                      <option value="pencil">Pencil Sketch</option>
                      <option value="wash">Watercolor Wash</option>
                      <option value="charcoal">Charcoal</option>
                      <option value="blueprint">Blueprint</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-[#5C5952] dark:text-zinc-400 block">
                      Video Theme
                    </span>
                    <select
                      value={project.playback.videoTheme || 'none'}
                      onChange={(e) =>
                        updatePlayback({ videoTheme: e.target.value as VideoTheme })
                      }
                      className="w-full rounded-md border border-[#DED8CC] dark:border-zinc-700 bg-[#FAF8F3] dark:bg-zinc-950 px-2 py-1.5 text-xs text-[#1A1916] dark:text-zinc-100"
                    >
                      {VIDEO_THEME_OPTIONS.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[11px] font-medium text-[#5C5952] dark:text-zinc-400">
                    Hand-Tracking Camera
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'off', label: 'Off' },
                        { id: 'subtle', label: 'Subtle' },
                        { id: 'cinematic', label: 'Cinematic' },
                      ] as Array<{ id: CameraMotionMode; label: string }>
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => updatePlayback({ cameraMotion: m.id })}
                        className={`py-1.5 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                          (project.playback.cameraMotion || 'off') === m.id
                            ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/40 text-[#1E40AF] dark:text-blue-300'
                            : 'border-[#DED8CC] dark:border-zinc-700 bg-[#FAF8F3] dark:bg-zinc-950 text-[#1A1916] dark:text-zinc-200'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <ObjectColorPicker
                  compact
                  paintTool={project.playback.paintTool || 'brush'}
                  colorOrder={project.settings.colorOrder}
                  drawingStyle={project.settings.style}
                  subjects={plan?.subjects || []}
                  plan={plan}
                  objectColors={project.settings.objectColors || {}}
                  highlightedObjectId={highlightedObjectId}
                  pickObjectOnCanvas={pickObjectOnCanvas}
                  onHighlightObject={setHighlightedObjectId}
                  onTogglePickObjectOnCanvas={() => setPickObjectOnCanvas((v) => !v)}
                  onPreviewObjectSpray={handlePreviewObjectSpray}
                  onAutoVaryColors={handleAutoVaryObjectColors}
                  onChangePaintTool={(tool: PaintTool) =>
                    updatePlayback({ paintTool: tool }, { label: 'Painting tool' })
                  }
                  onEnableSpraySequence={handleEnableSpraySequence}
                  onSetObjectColor={handleSetObjectColor}
                  onResetAllColors={handleResetObjectColors}
                />
              </section>

              {/* Step 3: Captions & Sound */}
              <section className="rounded-xl border border-[#DED8CC] dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 space-y-3">
                <span className="text-xs font-semibold text-[#1A1916] dark:text-zinc-100 block">
                  3. Captions &amp; Sound
                </span>
                <textarea
                  value={scriptSettings.text}
                  onChange={(e) => updateScript({ text: e.target.value, showCaptions: true })}
                  rows={2}
                  placeholder="Write your short caption script..."
                  className="w-full resize-none rounded-lg border border-[#DED8CC] dark:border-zinc-700 bg-[#FAF8F3] dark:bg-zinc-950 px-2.5 py-2 text-xs text-[#1A1916] dark:text-zinc-100 placeholder:text-[#8E8A80] focus:outline-none focus:border-[#2563EB]"
                />
                <div className="space-y-1.5">
                  <span className="text-[11px] font-medium text-[#5C5952] dark:text-zinc-400">
                    Word Highlight
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'none', label: 'Off' },
                        { id: 'word-pop', label: 'Word Pop' },
                        { id: 'karaoke-box', label: 'Karaoke Box' },
                      ] as Array<{ id: ScriptHighlightMode; label: string }>
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => updateScript({ highlightMode: m.id })}
                        className={`py-1.5 rounded-md border text-[11px] font-medium cursor-pointer ${
                          (scriptSettings.highlightMode || 'word-pop') === m.id
                            ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/40 text-[#1E40AF] dark:text-blue-300'
                            : 'border-[#DED8CC] dark:border-zinc-700 bg-[#FAF8F3] dark:bg-zinc-950 text-[#1A1916] dark:text-zinc-200'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5 pt-1">
                    {CAPTION_HIGHLIGHT_COLOR_SWATCHES.map((sw) => (
                      <button
                        key={sw.id}
                        type="button"
                        title={sw.label}
                        onClick={() => updateScript({ highlightColor: sw.value })}
                        className={`w-6 h-6 rounded-full border-2 cursor-pointer transition-transform ${
                          (scriptSettings.highlightColor || '#FACC15').toLowerCase() ===
                          sw.value.toLowerCase()
                            ? 'border-[#1A1916] dark:border-white scale-110'
                            : 'border-transparent hover:scale-105'
                        }`}
                        style={{ backgroundColor: sw.value }}
                      />
                    ))}
                  </div>
                </div>
              </section>

              {/* Step 4: Scenes, Auto-Save & Export */}
              <section className="rounded-xl border border-[#DED8CC] dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#1A1916] dark:text-zinc-100">
                    4. Scenes &amp; Export
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      handleSetEditorMode('pro');
                      setInspectorTab('scenes');
                    }}
                    className="text-[11px] font-semibold text-[#2563EB] hover:underline cursor-pointer"
                  >
                    Open Scenes ({project.scenes?.length ?? 0})
                  </button>
                </div>

                <label className="flex items-center justify-between text-[11px] text-[#5C5952] dark:text-zinc-300 cursor-pointer">
                  <span>Auto-apply last setup on uploads</span>
                  <input
                    type="checkbox"
                    checked={preferences.autoApplyLastTemplate !== false}
                    onChange={(e) =>
                      onUpdatePreferences?.({ autoApplyLastTemplate: e.target.checked })
                    }
                    className="accent-[#2563EB]"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-[#5C5952] dark:text-zinc-400 block">
                      Export Speed
                    </span>
                    <select
                      value={normalizedExportSpeed}
                      onChange={(e) => setExportSpeed(Number(e.target.value))}
                      className="w-full rounded-md border border-[#DED8CC] dark:border-zinc-700 bg-[#FAF8F3] dark:bg-zinc-950 px-2 py-1.5 text-xs font-mono-tabular text-[#1A1916] dark:text-zinc-100"
                    >
                      <option value={0.5}>0.5× Slow</option>
                      <option value={0.75}>0.75× Calm</option>
                      <option value={1}>1× Normal</option>
                      <option value={1.5}>1.5× Fast</option>
                      <option value={2}>2× Speedy</option>
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowQuickSaveTemplate((v) => !v)}
                    className="self-end py-1.5 px-2.5 rounded-md border border-[#DED8CC] dark:border-zinc-700 bg-[#FAF8F3] dark:bg-zinc-800 hover:bg-[#EAE6DC] dark:hover:bg-zinc-700 text-[11px] font-semibold text-[#1A1916] dark:text-zinc-100 cursor-pointer"
                  >
                    Save Template
                  </button>
                </div>

                {showQuickSaveTemplate && (
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={quickTemplateName}
                      onChange={(e) => setQuickTemplateName(e.target.value)}
                      placeholder="Template name..."
                      className="flex-1 min-w-0 rounded-md border border-[#DED8CC] dark:border-zinc-700 bg-[#FAF8F3] dark:bg-zinc-950 px-2 py-1 text-xs text-[#1A1916] dark:text-zinc-100"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const clean = quickTemplateName.trim();
                        if (!clean) return;
                        onSaveCustomPreset(
                          buildCurrentPresetSnapshot(
                            `preset-${Date.now().toString(36)}`,
                            clean,
                            DEFAULT_PRESET_CATEGORY,
                            false
                          )
                        );
                        setQuickTemplateName('');
                        setShowQuickSaveTemplate(false);
                        showToast({
                          variant: 'success',
                          title: `Saved template "${clean}"`,
                          description: 'Available anytime for one-click reuse.',
                        });
                      }}
                      className="px-2.5 py-1 rounded-md bg-[#1A1916] dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setYoutubeKitOpen(true)}
                  className="w-full py-2 rounded-lg border border-[#DED8CC] dark:border-zinc-700 bg-[#FAF8F3] dark:bg-zinc-800 hover:bg-[#EAE6DC] dark:hover:bg-zinc-700 text-[#1A1916] dark:text-zinc-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#2563EB] dark:text-blue-400" />
                  <span>YouTube Title &amp; Thumbnail Kit</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    handleSetEditorMode('pro');
                    setInspectorTab('export');
                    void handleExportVideo();
                  }}
                  className="w-full py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  Export {exportFormat === 'layers-zip' ? 'ZIP' : exportFormat.toUpperCase()} Video
                </button>
              </section>
            </div>
          )}

          {editorMode === 'pro' && inspectorTab === 'scenes' && (
            <MultiScenePanel
              project={project}
              allProjects={allProjects && allProjects.length > 0 ? allProjects : [project]}
              customBgHex={customBgHex}
              onUpdateScenes={handleUpdateScenes}
              onApplyStoryTemplate={handleApplyStoryTemplate}
              onUpdateCameraMotion={(mode) => updatePlayback({ cameraMotion: mode })}
              onOpenYouTubeKit={() => setYoutubeKitOpen(true)}
              onNotify={(msg) =>
                showToast({
                  variant: 'info',
                  title: msg,
                })
              }
            />
          )}

          {editorMode === 'pro' && inspectorTab === 'timing' && (
            <>
              {/* Drawing Speed & Pace Controls */}
              <div className="p-3 rounded-xl border border-[#DED8CC] bg-[#FAF8F3] flex flex-col gap-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#1A1916]">Drawing Speed (Preview)</span>
                  <span className="font-mono-tabular font-semibold text-[#2563EB]">
                    {project.playback.speed || 0.75}×
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1 p-1 bg-[#F2EFE8] rounded-lg">
                  {(
                    [
                      { value: 0.5, label: '0.5× Slow' },
                      { value: 0.75, label: '0.75× Calm' },
                      { value: 1, label: '1× Normal' },
                      { value: 1.5, label: '1.5× Fast' },
                    ] as const
                  ).map((sp) => (
                    <button
                      key={sp.value}
                      type="button"
                      onClick={() =>
                        updatePlayback({ speed: sp.value }, { label: `Playback speed ${sp.value}×` })
                      }
                      className={`py-1 px-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                        Math.abs((project.playback.speed || 1) - sp.value) < 0.04
                          ? 'bg-white text-[#1A1916] shadow-xs'
                          : 'text-[#5C5952] hover:text-[#1A1916]'
                      }`}
                    >
                      {sp.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between text-xs pt-1 border-t border-[#EAE6DC]">
                  <span className="font-semibold text-[#1A1916]">Video Drawing Pace</span>
                  <span className="font-mono-tabular text-[11px] text-[#5C5952]">
                    {Math.round(project.settings.lineDuration)}s sketch
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { label: 'Very Slow', line: 42, color: 24, pause: 0.9 },
                      { label: 'Calm', line: 28, color: 18, pause: 0.75 },
                      { label: 'Medium', line: 18, color: 12, pause: 0.55 },
                      { label: 'Brisk', line: 10, color: 7, pause: 0.35 },
                    ] as const
                  ).map((pace) => {
                    const active = Math.abs(project.settings.lineDuration - pace.line) <= 2;
                    return (
                      <button
                        key={pace.label}
                        type="button"
                        onClick={() =>
                          updateSettings(
                            {
                              lineDuration: pace.line,
                              colorDuration: pace.color,
                              stepPause: pace.pause,
                              smartSuggest: false,
                            },
                            { label: `Video pace: ${pace.label}` }
                          )
                        }
                        className={`py-1.5 px-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                          active
                            ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1E40AF]'
                            : 'border-[#DED8CC] bg-white text-[#1A1916] hover:border-[#B5AFA2]'
                        }`}
                      >
                        {pace.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Smart Suggest Timing */}
              <div className="p-3 rounded-xl border border-[#DED8CC] bg-[#FAF8F3] flex flex-col gap-2">
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1A1916]">
                    <Sparkles className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>Smart Suggest Timing</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(project.settings.smartSuggest)}
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      if (enabled && plan?.metrics) {
                        const paceScale = kidFriendlyPacing ? 1.65 : 1;
                        updateSettings(
                          {
                            smartSuggest: true,
                            lineDuration: Math.min(600, Math.round(plan.metrics.suggestedLineDuration * paceScale)),
                            colorDuration: Math.min(600, Math.round(plan.metrics.suggestedColorDuration * paceScale)),
                          },
                          { label: 'Smart suggest timing' }
                        );
                      } else {
                        updateSettings(
                          { smartSuggest: enabled },
                          { label: 'Smart suggest timing' }
                        );
                      }
                    }}
                    className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer"
                  />
                </label>
                <p className="text-[11px] text-[#5C5952] leading-relaxed">
                  Automatically tunes sketch duration and colouring speed from image detail and contrast.
                </p>
                {plan?.metrics && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#EAE6DC] text-[11px]">
                    <span className="px-2 py-0.5 rounded-md bg-white border border-[#E2DDD3] font-medium text-[#1A1916]">
                      {plan.metrics.complexityLabel} Detail
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-white border border-[#E2DDD3] font-medium text-[#1A1916]">
                      {plan.metrics.contrastLabel} Contrast
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-[#EFF6FF] border border-[#BFDBFE] font-mono-tabular text-[#1E40AF]">
                      {Math.min(600, Math.round(plan.metrics.suggestedLineDuration * (kidFriendlyPacing ? 1.65 : 1)))}s line · {Math.min(600, Math.round(plan.metrics.suggestedColorDuration * (kidFriendlyPacing ? 1.65 : 1)))}s colour
                    </span>
                  </div>
                )}
              </div>

              {/* Quick Total Duration Presets (up to 10m) */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#1A1916]">Total Clip Length</span>
                  <span className="font-mono-tabular font-semibold text-[#2563EB]">
                    {formatTimeDisplay(totalDuration)}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {DURATION_PRESETS.map((p) => {
                    const isNear = Math.abs(totalDuration - p.targetSec) < 2;
                    return (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => applyTotalTargetDuration(p.targetSec)}
                        className={`py-2 rounded-lg border font-mono-tabular text-xs font-medium transition-colors cursor-pointer ${
                          isNear
                            ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1E40AF]'
                            : 'border-[#DED8CC] bg-[#FAF8F3] text-[#1A1916] hover:border-[#B5AFA2]'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Sketch Duration (2s - 600s / 10m) */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="font-semibold text-[#1A1916]">Sketch Duration</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={2}
                      max={600}
                      step={1}
                      value={Math.round(project.settings.lineDuration)}
                      onChange={(e) => {
                        const val = Math.max(2, Math.min(600, Number(e.target.value) || 2));
                        updateSettings(
                          { lineDuration: val, smartSuggest: false },
                          { label: 'Sketch duration', coalesceKey: 'settings.lineDuration.input' }
                        );
                      }}
                      aria-label="Sketch duration in seconds"
                      className="w-16 h-7 px-2 text-right font-mono-tabular text-xs bg-[#FAF8F3] border border-[#DED8CC] rounded-md text-[#1A1916]"
                    />
                    <span className="text-[11px] text-[#5C5952] font-mono-tabular">
                      s ({formatTimeDisplay(project.settings.lineDuration)})
                    </span>
                  </div>
                </div>
                <input
                  type="range"
                  min={2}
                  max={600}
                  step={1}
                  value={project.settings.lineDuration}
                  onChange={(e) =>
                    updateSettings(
                      { lineDuration: Number(e.target.value), smartSuggest: false },
                      { label: 'Sketch duration', coalesceKey: 'settings.lineDuration' }
                    )
                  }
                  className="studio-slider"
                />
              </div>

              {(project.settings.strategy === 'step-by-step' ||
                project.settings.strategy === 'cohesion') && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#1A1916]">
                      Pause Between Objects &amp; Steps
                    </span>
                    <span className="font-mono-tabular text-[#5C5952]">
                      {(project.settings.stepPause ?? 0).toFixed(2)}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={project.settings.stepPause ?? 0}
                    onChange={(e) =>
                      updateSettings(
                        { stepPause: Number(e.target.value) },
                        { label: 'Pause between objects & steps', coalesceKey: 'settings.stepPause' }
                      )
                    }
                    className="studio-slider"
                  />
                  <span className="text-[11px] text-[#5C5952]">
                    Pauses briefly after each object and splits outlines, shapes, and details so viewers can follow along.
                  </span>
                </div>
              )}

              {/* Colour Duration (2s - 600s / 10m) */}
              {hasColorPhase && (
                <>
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-semibold text-[#1A1916]">Colour Duration</span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={2}
                          max={600}
                          step={1}
                          value={Math.round(project.settings.colorDuration)}
                          onChange={(e) => {
                            const val = Math.max(2, Math.min(600, Number(e.target.value) || 2));
                            updateSettings(
                              { colorDuration: val, smartSuggest: false },
                              { label: 'Colour duration', coalesceKey: 'settings.colorDuration.input' }
                            );
                          }}
                          aria-label="Colour duration in seconds"
                          className="w-16 h-7 px-2 text-right font-mono-tabular text-xs bg-[#FAF8F3] border border-[#DED8CC] rounded-md text-[#1A1916]"
                        />
                        <span className="text-[11px] text-[#5C5952] font-mono-tabular">
                          s ({formatTimeDisplay(project.settings.colorDuration)})
                        </span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={600}
                      step={1}
                      value={project.settings.colorDuration}
                      onChange={(e) =>
                        updateSettings(
                          { colorDuration: Number(e.target.value), smartSuggest: false },
                          { label: 'Colour duration', coalesceKey: 'settings.colorDuration' }
                        )
                      }
                      className="studio-slider"
                    />
                  </div>

                  {/* Hold */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#1A1916]">Pause Before Colour</span>
                      <span className="font-mono-tabular text-[#5C5952]">
                        {project.settings.hold.toFixed(2)}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={30}
                      step={0.1}
                      value={project.settings.hold}
                      onChange={(e) =>
                        updateSettings(
                          { hold: Number(e.target.value) },
                          { label: 'Pause before colour', coalesceKey: 'settings.hold' }
                        )
                      }
                      className="studio-slider"
                    />
                  </div>

                  {/* Brush Change Pause */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#1A1916]">Pause Before Brush Change</span>
                      <span className="font-mono-tabular text-[#5C5952]">
                        {(project.settings.colorBrushPause ?? 0).toFixed(2)}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2.0}
                      step={0.05}
                      value={project.settings.colorBrushPause ?? 0}
                      onChange={(e) =>
                        updateSettings(
                          { colorBrushPause: Number(e.target.value) },
                          { label: 'Pause before colour brush change', coalesceKey: 'settings.colorBrushPause' }
                        )
                      }
                      className="studio-slider"
                    />
                    <span className="text-[11px] text-[#5C5952]">
                      Groups subject colours and pauses briefly before switching to each new colour brush.
                    </span>
                  </div>

                  {/* Color Order */}
                  <div className="flex flex-col gap-2">
                    <label className="text-xs font-semibold text-[#1A1916]">
                      Colouring Order
                    </label>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-[#F2EFE8] rounded-lg">
                      {(
                        [
                          { id: 'subject', label: 'Subject', hint: 'Sketch all, then colour subjects before scene' },
                          { id: 'per-subject', label: 'Per Subject', hint: 'Finish sketching & colouring each subject before jumping to the next' },
                          { id: 'background', label: 'Scene', hint: 'Sketch all, then colour scene before subjects' },
                          { id: 'simultaneous', label: 'Together', hint: 'Colour subjects and scene simultaneously' },
                        ] as const
                      ).map((order) => (
                        <button
                          key={order.id}
                          type="button"
                          title={order.hint}
                          onClick={() =>
                            updateSettings(
                              { colorOrder: order.id as ColorOrder },
                              { label: 'Colouring order' }
                            )
                          }
                          className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                            project.settings.colorOrder === order.id
                              ? 'bg-white text-[#1A1916] shadow-xs'
                              : 'text-[#5C5952] hover:text-[#1A1916]'
                          }`}
                        >
                          {order.label}
                        </button>
                      ))}
                    </div>
                    {project.settings.colorOrder === 'per-subject' && (
                      <p className="text-[11px] text-[#5C5952]">
                        Completes sketch and colour for each subject before moving to the next.
                      </p>
                    )}
                  </div>
                </>
              )}

              {/* Background Music Selector & Volume Control */}
              <div className="pt-3 border-t border-[#EAE6DC] flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1A1916]">
                    <Music className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>Background Music</span>
                  </div>
                  <button
                    type="button"
                    disabled={isLoadingMusic}
                    onClick={() => musicFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Custom</span>
                  </button>
                </div>

                {/* Royalty-Free Built-In Tracks */}
                <div className="p-2.5 rounded-xl border border-[#DED8CC] bg-[#FAF8F3] flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#1A1916]">
                      Royalty-Free Music Library
                    </span>
                    <span className="text-[10px] font-medium text-[#5C5952]">
                      Safe for YouTube &amp; Shorts
                    </span>
                  </div>

                  <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto pr-0.5">
                    {ROYALTY_FREE_TRACKS.map((track) => {
                      const isActive = project.music?.presetTrackId === track.id;
                      const isPreviewing = previewingTrackId === track.id;
                      const isBusy = loadingPresetTrackId === track.id;

                      return (
                        <div
                          key={track.id}
                          className={`p-2 rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                            isActive
                              ? 'border-[#2563EB] bg-[#EFF6FF]'
                              : 'border-[#EAE6DC] bg-white hover:border-[#C5BFB2]'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handlePreviewRoyaltyFreeTrack(track)}
                              aria-label={isPreviewing ? `Stop preview of ${track.title}` : `Preview ${track.title}`}
                              title={isPreviewing ? 'Stop preview' : 'Preview track'}
                              className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 border transition-colors cursor-pointer ${
                                isPreviewing
                                  ? 'bg-[#2563EB] border-[#2563EB] text-white'
                                  : 'bg-[#FAF8F3] border-[#DED8CC] text-[#1A1916] hover:border-[#2563EB]'
                              }`}
                            >
                              {isBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : isPreviewing ? (
                                <Square className="w-2.5 h-2.5 fill-current" />
                              ) : (
                                <Play className="w-3 h-3 ml-0.5" />
                              )}
                            </button>
                            <div className="min-w-0">
                              <div className="text-[11px] font-semibold text-[#1A1916] truncate">
                                {track.title}
                              </div>
                              <div className="text-[10px] text-[#5C5952] truncate">
                                {track.genre} · {track.bpm} BPM · {track.mood}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleSelectRoyaltyFreeTrack(track)}
                            className={`px-2.5 py-1 rounded-md text-[10px] font-semibold shrink-0 cursor-pointer transition-colors ${
                              isActive
                                ? 'bg-[#2563EB] text-white'
                                : 'border border-[#DED8CC] bg-[#FAF8F3] hover:bg-[#EFECE4] text-[#1A1916]'
                            }`}
                          >
                            {isActive ? 'Selected' : 'Use'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {!project.music ? (
                  <button
                    type="button"
                    disabled={isLoadingMusic}
                    onClick={() => musicFileInputRef.current?.click()}
                    className="w-full py-2.5 px-3 rounded-lg border border-dashed border-[#D0C9BA] bg-[#FAF8F3] hover:bg-[#EFECE4] hover:border-[#2563EB]/60 text-xs text-[#5C5952] flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span className="font-medium text-[#1A1916]">
                      {isLoadingMusic ? 'Loading audio...' : 'Or upload custom track (.mp3, .wav, .m4a)'}
                    </span>
                  </button>
                ) : (
                  <div className="p-3 rounded-lg border border-[#DED8CC] bg-[#FAF8F3] flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#1A1916] truncate">
                          {project.music.name}
                        </div>
                        <div className="text-[11px] font-mono-tabular text-[#5C5952]">
                          {project.music.presetTrackId ? 'Royalty-Free · ' : 'Custom Upload · '}
                          {project.music.durationSec > 0
                            ? formatTimeDisplay(project.music.durationSec)
                            : 'Audio ready'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => updateMusic({ muted: !project.music!.muted })}
                          aria-label={project.music.muted ? 'Unmute track' : 'Mute track'}
                          title={project.music.muted ? 'Unmute' : 'Mute'}
                          className="p-1.5 rounded-md border border-[#DED8CC] bg-white hover:bg-[#EFECE4] text-[#1A1916] cursor-pointer"
                        >
                          {project.music.muted ? (
                            <VolumeX className="w-3.5 h-3.5 text-[#DC2626]" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5 text-[#2563EB]" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={handleRemoveMusic}
                          aria-label="Remove background music"
                          title="Remove music"
                          className="p-1.5 rounded-md border border-[#DED8CC] bg-white hover:bg-red-50 text-[#7A756C] hover:text-[#DC2626] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-medium text-[#5C5952]">Music Volume</span>
                        <span className="font-mono-tabular text-[#1A1916]">
                          {project.music.muted ? 'Muted' : `${Math.round(project.music.volume * 100)}%`}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.02}
                        value={project.music.volume}
                        onChange={(e) =>
                          updateMusic({ volume: Number(e.target.value), muted: false })
                        }
                        aria-label="Music volume"
                        className="studio-slider"
                      />
                    </div>

                    {project.music.durationSec > 2 && (
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-medium text-[#5C5952]">Start Track At</span>
                          <span className="font-mono-tabular text-[#1A1916]">
                            {formatTimeDisplay(project.music.startOffsetSec)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={Math.max(0, Math.floor(project.music.durationSec - 1))}
                          step={0.5}
                          value={Math.min(
                            project.music.startOffsetSec,
                            Math.max(0, Math.floor(project.music.durationSec - 1))
                          )}
                          onChange={(e) => {
                            const nextOffset = Number(e.target.value);
                            updateMusic({ startOffsetSec: nextOffset });
                          }}
                          aria-label="Music start offset"
                          className="studio-slider"
                        />
                      </div>
                    )}

                    <label className="flex items-center justify-between text-xs cursor-pointer pt-1 border-t border-[#EAE6DC]">
                      <span className="text-[#1A1916] font-medium">Loop track if shorter than drawing</span>
                      <input
                        type="checkbox"
                        checked={project.music.loop}
                        onChange={(e) => updateMusic({ loop: e.target.checked })}
                        className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer"
                      />
                    </label>
                  </div>
                )}
              </div>

              {/* Dedicated Sound Effect Library (Markers, Page Turns, Clicks) */}
              <div className="pt-3 border-t border-[#EAE6DC] flex flex-col gap-2.5">
                {renderSoundEffectsLibraryPanel()}
              </div>

              {/* Clickable Clip Breakdown */}
              <div className="pt-3 border-t border-[#EAE6DC] flex flex-col gap-2">
                <span className="text-xs font-semibold text-[#1A1916]">Clip Segments</span>
                <div className="flex flex-col border border-[#EAE6DC] rounded-lg overflow-hidden divide-y divide-[#EAE6DC]">
                  {segments.map((seg) => {
                    const isCurrent = currentTime >= seg.startTime && currentTime < seg.endTime;
                    return (
                      <button
                        key={seg.id}
                        type="button"
                        onClick={() => handleSeek(seg.startTime)}
                        className={`px-3 py-2 flex items-center justify-between gap-2 text-xs text-left transition-colors cursor-pointer ${
                          isCurrent ? 'bg-[#EFF6FF] text-[#1E40AF]' : 'bg-[#FAF8F3] hover:bg-[#F2EFE8] text-[#1A1916]'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 min-w-0 font-medium">
                          {seg.brushColor && (
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15"
                              style={{ backgroundColor: seg.brushColor }}
                              aria-hidden="true"
                            />
                          )}
                          <span className="truncate">{seg.label}</span>
                        </span>
                        <span className="font-mono-tabular text-[#5C5952] shrink-0">
                          {formatTimeDisplay(seg.duration)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {editorMode === 'pro' && inspectorTab === 'script' && (
            <>
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1A1916]">
                    <FileText className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>Animation Script</span>
                  </div>
                  <span className="text-[11px] font-mono-tabular text-[#5C5952]">
                    {scriptWordCount > 0
                      ? `${scriptWordCount}w · ~${formatTimeDisplay(scriptReadDurationSec)}`
                      : 'Empty'}
                  </span>
                </div>
                <textarea
                  rows={7}
                  value={scriptSettings.text}
                  onChange={(e) =>
                    updateScript(
                      { text: e.target.value },
                      { label: 'Script text', coalesceKey: 'script.text' }
                    )
                  }
                  placeholder={
                    'Write narration lines for your drawing...\nEach line syncs to the animation.\nTip: Prefix [0:05] for manual timestamps.'
                  }
                  aria-label="Animation narration script"
                  className="w-full p-3 rounded-lg border border-[#DED8CC] bg-[#FAF8F3] focus:bg-white focus:border-[#2563EB] focus:outline-none text-xs leading-relaxed text-[#1A1916] placeholder:text-[#8E887E] resize-y"
                />
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateScript(
                          {
                            text: buildStarterScript(
                              project.title,
                              plan ? plan.subjects.map((s) => s.label) : []
                            ),
                            showCaptions: true,
                          },
                          { label: 'Insert starter script' }
                        )
                      }
                      className="px-2.5 py-1 rounded-md border border-[#DED8CC] bg-white hover:bg-[#F6F4EF] text-[11px] font-medium text-[#1A1916] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3 text-[#2563EB]" />
                      <span>Starter Script</span>
                    </button>
                    {scriptSettings.text.trim() && (
                      <button
                        type="button"
                        onClick={() => updateScript({ text: '' }, { label: 'Clear script' })}
                        className="px-2.5 py-1 rounded-md border border-[#DED8CC] bg-white hover:bg-red-50 text-[11px] font-medium text-[#5C5952] hover:text-[#DC2626] cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  {scriptReadDurationSec > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        applyTotalTargetDuration(scriptReadDurationSec);
                        showToast({
                          variant: 'success',
                          title: 'Animation synced to script pace',
                          description: `Drawing length set to ${formatTimeDisplay(
                            scriptReadDurationSec
                          )} (~145 words/min).`,
                        });
                      }}
                      className="px-2.5 py-1 rounded-md bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] text-[11px] font-semibold text-[#1E40AF] cursor-pointer"
                    >
                      Sync Length ({formatTimeDisplay(scriptReadDurationSec)})
                    </button>
                  )}
                </div>
              </div>

              {/* AI Text-to-Speech Voiceover Generator Panel */}
              <div className="pt-3 border-t border-[#EAE6DC] flex flex-col gap-2.5">
                <div className="p-3 rounded-xl border border-[#DED8CC] bg-[#FAF8F3] flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1A1916]">
                      <Mic className="w-3.5 h-3.5 text-[#2563EB]" />
                      <span>AI Text-to-Speech Voiceover</span>
                    </div>
                    {project.voiceover ? (
                      <button
                        type="button"
                        onClick={handleRemoveVoiceover}
                        aria-label="Remove voiceover"
                        className="text-[11px] font-medium text-[#DC2626] hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    ) : (
                      <span className="text-[10px] font-medium text-[#5C5952]">
                        Narrates script above
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex flex-col gap-1">
                      <span className="text-[10px] font-semibold text-[#5C5952]">
                        AI Voice
                      </span>
                      <select
                        value={aiVoiceName}
                        onChange={(e) =>
                          setAiVoiceName(
                            e.target.value as 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir'
                          )
                        }
                        aria-label="Select AI voiceover speaker"
                        className="h-8 px-2 rounded-md border border-[#DED8CC] bg-white text-[11px] font-medium text-[#1A1916] cursor-pointer"
                      >
                        <option value="Kore">Kore (Warm Studio)</option>
                        <option value="Zephyr">Zephyr (Bright Narrator)</option>
                        <option value="Puck">Puck (Upbeat Teacher)</option>
                        <option value="Charon">Charon (Deep Calm)</option>
                        <option value="Fenrir">Fenrir (Rich Storyteller)</option>
                      </select>
                    </div>
                    <div className="flex flex-col gap-1">
                      <span className="text-[10px] font-semibold text-[#5C5952]">
                        Narration Tone
                      </span>
                      <select
                        value={aiVoiceStyle}
                        onChange={(e) => setAiVoiceStyle(e.target.value)}
                        aria-label="Select voiceover delivery style"
                        className="h-8 px-2 rounded-md border border-[#DED8CC] bg-white text-[11px] font-medium text-[#1A1916] cursor-pointer"
                      >
                        <option value="Warm Tutorial Teacher">Tutorial Teacher</option>
                        <option value="Calm Art Instructor">Art Instructor</option>
                        <option value="Energetic Shorts Host">Shorts Host</option>
                        <option value="Gentle Storyteller">Storyteller</option>
                        <option value="Clear Step-by-Step Guide">Step-by-Step Guide</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      disabled={isGeneratingVoiceover || isRecordingVoice}
                      onClick={handleGenerateAiVoiceover}
                      className="sm:col-span-3 py-2 px-3 rounded-lg bg-[#1A1916] hover:bg-[#2F2D28] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      {isGeneratingVoiceover ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Generating AI Voiceover...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5 text-[#93C5FD]" />
                          <span>Generate AI Voiceover from Script</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={isGeneratingVoiceover}
                      onClick={handleToggleMicRecording}
                      className={`sm:col-span-2 py-2 px-3 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                        isRecordingVoice
                          ? 'border-[#DC2626] bg-[#FEF2F2] text-[#DC2626]'
                          : 'border-[#DED8CC] bg-white hover:bg-[#F2EFE8] text-[#1A1916]'
                      }`}
                    >
                      {isRecordingVoice ? (
                        <>
                          <Square className="w-3 h-3 fill-current" />
                          <span>Stop Recording ({formatTimeDisplay(micRecordSeconds)})</span>
                        </>
                      ) : (
                        <>
                          <Mic className="w-3.5 h-3.5 text-[#DC2626]" />
                          <span>Record Own Voice</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={isGeneratingVoiceover || isRecordingVoice}
                      onClick={() => voiceoverFileInputRef.current?.click()}
                      className="py-2 px-3 rounded-lg border border-[#DED8CC] bg-white hover:bg-[#F2EFE8] text-xs font-semibold text-[#1A1916] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#2563EB]" />
                      <span>Upload</span>
                    </button>
                  </div>

                  {voiceoverError && (
                    <p className="text-[11px] text-[#DC2626] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-2.5 py-1.5">
                      {voiceoverError}
                    </p>
                  )}

                  {project.voiceover && (
                    <div className="p-2.5 rounded-lg border border-[#EAE6DC] bg-white flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={handleToggleVoiceAudition}
                            aria-label={isAuditioningVoice ? 'Stop voiceover preview' : 'Preview voiceover'}
                            title={isAuditioningVoice ? 'Stop preview' : 'Listen to voiceover'}
                            className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 border cursor-pointer transition-colors ${
                              isAuditioningVoice
                                ? 'bg-[#2563EB] border-[#2563EB] text-white'
                                : 'bg-[#FAF8F3] border-[#DED8CC] text-[#1A1916] hover:border-[#2563EB]'
                            }`}
                          >
                            {isAuditioningVoice ? (
                              <Pause className="w-3 h-3" />
                            ) : (
                              <Play className="w-3 h-3 ml-0.5" />
                            )}
                          </button>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#1A1916] truncate">
                              {project.voiceover.name}
                            </div>
                            <div className="text-[10px] font-mono-tabular text-[#5C5952]">
                              {project.voiceover.source.toUpperCase()}
                              {project.voiceover.durationSec > 0
                                ? ` · ${formatTimeDisplay(project.voiceover.durationSec)}`
                                : ''}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => updateVoiceover({ muted: !project.voiceover!.muted })}
                          aria-label={project.voiceover.muted ? 'Unmute voiceover' : 'Mute voiceover'}
                          className={`p-1.5 rounded-md border text-xs cursor-pointer shrink-0 ${
                            project.voiceover.muted
                              ? 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'
                              : 'border-[#DED8CC] bg-[#FAF8F3] text-[#1A1916]'
                          }`}
                        >
                          {project.voiceover.muted ? (
                            <VolumeX className="w-3.5 h-3.5" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center justify-between text-[10px] text-[#5C5952]">
                            <span>Voice Level</span>
                            <span className="font-mono-tabular">
                              {Math.round((project.voiceover.volume ?? 1) * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={project.voiceover.volume ?? 1}
                            onChange={(e) => updateVoiceover({ volume: Number(e.target.value) })}
                            aria-label="Voiceover volume"
                            className="studio-slider"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center justify-between text-[10px] text-[#5C5952]">
                            <span>Start Delay</span>
                            <span className="font-mono-tabular">
                              {(project.voiceover.startOffsetSec ?? 0).toFixed(1)}s
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={Math.max(10, Number(totalDuration.toFixed(0)))}
                            step={0.2}
                            value={project.voiceover.startOffsetSec ?? 0}
                            onChange={(e) =>
                              updateVoiceover({ startOffsetSec: Number(e.target.value) })
                            }
                            aria-label="Voiceover start delay"
                            className="studio-slider"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-[#EAE6DC] flex flex-col gap-3">
                <label className="flex items-center justify-between p-3 rounded-lg border border-[#DED8CC] bg-[#FAF8F3] cursor-pointer">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#1A1916]">
                      Show captions on drawing & video
                    </div>
                    <div className="text-[11px] text-[#5C5952]">
                      Burns timed script lines into preview and exported MP4/WebM
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={scriptSettings.showCaptions}
                    onChange={(e) =>
                      updateScript(
                        { showCaptions: e.target.checked },
                        { label: 'Toggle script captions' }
                      )
                    }
                    className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer shrink-0"
                  />
                </label>

                {scriptSettings.showCaptions && (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="flex flex-col gap-1.5">
                        <span className="text-[11px] font-semibold text-[#5C5952]">Position</span>
                        <div className="grid grid-cols-2 gap-1 p-1 bg-[#F2EFE8] rounded-lg">
                          {(
                            [
                              { id: 'bottom', label: 'Bottom' },
                              { id: 'top', label: 'Top' },
                            ] as { id: ScriptCaptionPosition; label: string }[]
                          ).map((pos) => (
                            <button
                              key={pos.id}
                              type="button"
                              onClick={() =>
                                updateScript(
                                  { captionPosition: pos.id },
                                  { label: 'Caption position' }
                                )
                              }
                              className={`py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                                scriptSettings.captionPosition === pos.id
                                  ? 'bg-white text-[#1A1916] shadow-xs'
                                  : 'text-[#5C5952] hover:text-[#1A1916]'
                              }`}
                            >
                              {pos.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <span className="text-[11px] font-semibold text-[#5C5952]">Display Style</span>
                        <div className="grid grid-cols-2 gap-1 p-1 bg-[#F2EFE8] rounded-lg">
                          {(
                            [
                              { id: 'card', label: 'Box' },
                              { id: 'pill', label: 'Pill' },
                              { id: 'banner', label: 'Banner' },
                              { id: 'minimal', label: 'Board' },
                            ] as { id: ScriptCaptionStyle; label: string }[]
                          ).map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() =>
                                updateScript({ captionStyle: st.id }, { label: 'Caption style' })
                              }
                              className={`py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                                scriptSettings.captionStyle === st.id
                                  ? 'bg-white text-[#1A1916] shadow-xs'
                                  : 'text-[#5C5952] hover:text-[#1A1916]'
                              }`}
                            >
                              {st.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Word-by-Word Shorts Caption Highlight */}
                    <div className="flex flex-col gap-2 pt-2 border-t border-[#EAE6DC] dark:border-zinc-800">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-[#5C5952] dark:text-zinc-300">
                          Word-by-Word Highlight (Shorts)
                        </span>
                        <span className="text-[10px] text-[#8E8A80] dark:text-zinc-500">
                          Synced to speech
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1 p-1 bg-[#F2EFE8] dark:bg-zinc-800 rounded-lg">
                        {(
                          [
                            { id: 'none', label: 'Off' },
                            { id: 'word-pop', label: 'Word Pop' },
                            { id: 'karaoke-box', label: 'Karaoke Box' },
                          ] as { id: ScriptHighlightMode; label: string }[]
                        ).map((hm) => (
                          <button
                            key={hm.id}
                            type="button"
                            onClick={() =>
                              updateScript(
                                { highlightMode: hm.id },
                                { label: 'Caption word highlight' }
                              )
                            }
                            className={`py-1 text-[11px] font-medium rounded-md cursor-pointer transition-colors ${
                              (scriptSettings.highlightMode || 'word-pop') === hm.id
                                ? 'bg-white dark:bg-zinc-900 text-[#1A1916] dark:text-zinc-100 shadow-xs'
                                : 'text-[#5C5952] dark:text-zinc-400 hover:text-[#1A1916] dark:hover:text-zinc-100'
                            }`}
                          >
                            {hm.label}
                          </button>
                        ))}
                      </div>
                      {(scriptSettings.highlightMode || 'word-pop') !== 'none' && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-medium text-[#5C5952] dark:text-zinc-400">
                            Active Word Color
                          </span>
                          <div className="flex items-center gap-1.5">
                            {CAPTION_HIGHLIGHT_COLOR_SWATCHES.map((sw) => (
                              <button
                                key={sw.id}
                                type="button"
                                title={sw.label}
                                onClick={() =>
                                  updateScript(
                                    { highlightColor: sw.value },
                                    { label: `Highlight color: ${sw.label}` }
                                  )
                                }
                                className={`w-5 h-5 rounded-full border-2 cursor-pointer transition-transform ${
                                  (scriptSettings.highlightColor || '#FACC15').toLowerCase() ===
                                  sw.value.toLowerCase()
                                    ? 'border-[#1A1916] dark:border-white scale-110'
                                    : 'border-transparent hover:scale-105'
                                }`}
                                style={{ backgroundColor: sw.value }}
                              />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Display Transition */}
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-[#5C5952]">
                          Display Transition
                        </span>
                        {scriptCues.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setCompletedCueIds([]);
                              lastSpokenCueRef.current = null;
                              const targetCue = activeScriptCue || scriptCues[0];
                              const startT = Math.max(0, Math.min(totalDuration - 0.1, targetCue.startTime));
                              currentTimeRef.current = startT;
                              setCurrentTime(startT);
                              syncAudioToTimelineTime(startT);
                              setViewMode('animation');
                              setIsPlaying(true);
                            }}
                            className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-white border border-[#E5E0D5] text-[#1A1916] hover:bg-[#FAF9F6] cursor-pointer"
                          >
                            <Play className="w-2.5 h-2.5" />
                            Preview
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-1 p-1 bg-[#F2EFE8] rounded-lg">
                        {(
                          [
                            { id: 'fade', label: 'Fade' },
                            { id: 'slide', label: 'Slide' },
                            { id: 'pop', label: 'Pop' },
                            { id: 'typewriter', label: 'Typewriter' },
                            { id: 'wipe', label: 'Wipe' },
                            { id: 'none', label: 'Instant' },
                          ] as { id: ScriptTransitionStyle; label: string }[]
                        ).map((tr) => (
                          <button
                            key={tr.id}
                            type="button"
                            onClick={() =>
                              updateScript(
                                { transition: tr.id },
                                { label: 'Script transition' }
                              )
                            }
                            className={`py-1 px-1.5 text-[11px] font-medium rounded-md cursor-pointer ${
                              (scriptSettings.transition || 'fade') === tr.id
                                ? 'bg-white text-[#1A1916] shadow-xs'
                                : 'text-[#5C5952] hover:text-[#1A1916]'
                            }`}
                          >
                            {tr.label}
                          </button>
                        ))}
                      </div>
                      {(scriptSettings.transition || 'fade') !== 'none' && (
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-[#5C5952]">
                              {(scriptSettings.transition || 'fade') === 'typewriter'
                                ? 'Typing Speed'
                                : 'Transition Duration'}
                            </span>
                            <span className="font-mono-tabular text-[#5C5952]">
                              {(scriptSettings.transitionDuration ?? 0.35).toFixed(2)}s
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.15}
                            max={1.2}
                            step={0.05}
                            value={scriptSettings.transitionDuration ?? 0.35}
                            onChange={(e) =>
                              updateScript(
                                { transitionDuration: Number(e.target.value) },
                                {
                                  label: 'Script transition duration',
                                  coalesceKey: 'script.transitionDuration',
                                }
                              )
                            }
                            aria-label="Script transition duration in seconds"
                            className="studio-slider"
                          />
                        </div>
                      )}
                    </div>

                    {/* After Script Is Read */}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[#5C5952]">
                          After Script Is Read
                        </span>
                        {(scriptSettings.afterReadMode || 'move') === 'hide' &&
                          completedCueIds.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setCompletedCueIds([]);
                                lastSpokenCueRef.current = null;
                              }}
                              className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E40AF] hover:bg-[#DBEAFE] cursor-pointer"
                            >
                              <RefreshCw className="w-2.5 h-2.5" />
                              Show Again ({completedCueIds.length}/{scriptCues.length})
                            </button>
                          )}
                      </div>
                      <div className="grid grid-cols-2 gap-1 p-1 bg-[#F2EFE8] rounded-lg">
                        {(
                          [
                            { id: 'move', label: 'Move After Read' },
                            { id: 'hide', label: "Don't Show Again" },
                          ] as { id: ScriptAfterReadMode; label: string }[]
                        ).map((mode) => (
                          <button
                            key={mode.id}
                            type="button"
                            onClick={() =>
                              updateScript(
                                { afterReadMode: mode.id },
                                { label: 'After-read script behavior' }
                              )
                            }
                            className={`py-1 px-2 text-[11px] font-medium rounded-md cursor-pointer ${
                              (scriptSettings.afterReadMode || 'move') === mode.id
                                ? 'bg-white text-[#1A1916] shadow-xs'
                                : 'text-[#5C5952] hover:text-[#1A1916]'
                            }`}
                          >
                            {mode.label}
                          </button>
                        ))}
                      </div>
                      <p className="text-[10px] text-[#7D786E] leading-snug">
                        {(scriptSettings.afterReadMode || 'move') === 'hide'
                          ? 'Hides each line as soon as it finishes reading and keeps it hidden on replay until reset.'
                          : 'Smoothly glides finished lines off the screen as the next line moves into view.'}
                      </p>
                    </div>

                    {/* Font Family & Weight/Style */}
                    <div className="flex flex-col gap-2">
                      <span className="text-[11px] font-semibold text-[#5C5952]">Font Style</span>
                      <div className="grid grid-cols-2 gap-1 p-1 bg-[#F2EFE8] rounded-lg">
                        {(
                          [
                            { id: 'sans', label: 'Clean Sans' },
                            { id: 'serif', label: 'Editorial Serif' },
                            { id: 'handwritten', label: 'Handwritten' },
                            { id: 'mono', label: 'Typewriter' },
                          ] as { id: ScriptFontFamily; label: string }[]
                        ).map((ff) => (
                          <button
                            key={ff.id}
                            type="button"
                            onClick={() =>
                              updateScript({ fontFamily: ff.id }, { label: 'Script font style' })
                            }
                            className={`py-1 px-2 text-[11px] font-medium rounded-md cursor-pointer ${
                              (scriptSettings.fontFamily || 'sans') === ff.id
                                ? 'bg-white text-[#1A1916] shadow-xs'
                                : 'text-[#5C5952] hover:text-[#1A1916]'
                            }`}
                          >
                            {ff.label}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-3 gap-1 p-1 bg-[#F2EFE8] rounded-lg">
                        {(
                          [
                            { id: 'bold', label: 'Bold' },
                            { id: 'regular', label: 'Regular' },
                            { id: 'italic', label: 'Italic' },
                          ] as { id: ScriptFontTone; label: string }[]
                        ).map((tone) => (
                          <button
                            key={tone.id}
                            type="button"
                            onClick={() =>
                              updateScript({ fontTone: tone.id }, { label: 'Script font weight' })
                            }
                            className={`py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                              (scriptSettings.fontTone || 'bold') === tone.id
                                ? 'bg-white text-[#1A1916] shadow-xs'
                                : 'text-[#5C5952] hover:text-[#1A1916]'
                            }`}
                          >
                            {tone.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Font Size Presets + Fine Scale Slider */}
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[#5C5952]">Font Size</span>
                        <span className="font-mono-tabular text-[#5C5952]">
                          {Math.round((scriptSettings.fontScale ?? 1) * 100)}%
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-1 p-1 bg-[#F2EFE8] rounded-lg">
                        {(
                          [
                            { id: 'sm', label: 'Small' },
                            { id: 'md', label: 'Med' },
                            { id: 'lg', label: 'Large' },
                            { id: 'xl', label: 'XL' },
                          ] as { id: ScriptFontSize; label: string }[]
                        ).map((sz) => (
                          <button
                            key={sz.id}
                            type="button"
                            onClick={() =>
                              updateScript({ fontSize: sz.id, fontScale: 1 }, { label: 'Caption size' })
                            }
                            className={`py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                              scriptSettings.fontSize === sz.id
                                ? 'bg-white text-[#1A1916] shadow-xs'
                                : 'text-[#5C5952] hover:text-[#1A1916]'
                            }`}
                          >
                            {sz.label}
                          </button>
                        ))}
                      </div>
                      <input
                        type="range"
                        min={0.75}
                        max={1.5}
                        step={0.05}
                        value={scriptSettings.fontScale ?? 1}
                        onChange={(e) =>
                          updateScript(
                            { fontScale: Number(e.target.value) },
                            { label: 'Fine font size', coalesceKey: 'script.fontScale' }
                          )
                        }
                        aria-label="Fine script font size scale"
                        className="studio-slider"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[#5C5952]">Script Text Color</span>
                        <span className="font-mono-tabular text-[#5C5952] uppercase">
                          {!scriptSettings.textColor || scriptSettings.textColor === 'auto'
                            ? 'Auto'
                            : scriptSettings.textColor}
                        </span>
                      </div>
                      <div className="flex items-center flex-wrap gap-1.5">
                        {SCRIPT_TEXT_COLOR_SWATCHES.map((swatch) => {
                          const activeVal = scriptSettings.textColor || 'auto';
                          const isSelected =
                            swatch.value === 'auto'
                              ? activeVal === 'auto'
                              : activeVal.toLowerCase() === swatch.value.toLowerCase();

                          if (swatch.value === 'auto') {
                            return (
                              <button
                                key={swatch.id}
                                type="button"
                                title={swatch.label}
                                onClick={() =>
                                  updateScript(
                                    { textColor: 'auto' },
                                    { label: 'Script text color', coalesceKey: 'script.textColor' }
                                  )
                                }
                                className={`h-7 px-2.5 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                                  isSelected
                                    ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1E40AF]'
                                    : 'border-[#DED8CC] bg-[#FAF8F3] text-[#1A1916] hover:border-[#B5AFA2]'
                                }`}
                              >
                                Auto
                              </button>
                            );
                          }

                          const isLightSwatch =
                            swatch.value.toLowerCase() === '#faf8f3' ||
                            swatch.value.toLowerCase() === '#facc15';
                          return (
                            <button
                              key={swatch.id}
                              type="button"
                              title={swatch.label}
                              aria-label={`Set script text color to ${swatch.label}`}
                              onClick={() =>
                                updateScript(
                                  { textColor: swatch.value },
                                  { label: 'Script text color', coalesceKey: 'script.textColor' }
                                )
                              }
                              className={`w-7 h-7 rounded-md border flex items-center justify-center transition-transform cursor-pointer ${
                                isSelected
                                  ? 'border-[#2563EB] ring-2 ring-[#2563EB]/25 scale-105'
                                  : 'border-[#DED8CC] hover:scale-105'
                              }`}
                              style={{ backgroundColor: swatch.value }}
                            >
                              {isSelected && (
                                <Check
                                  className={`w-3.5 h-3.5 ${
                                    isLightSwatch ? 'text-[#1A1916]' : 'text-white'
                                  }`}
                                />
                              )}
                            </button>
                          );
                        })}

                        <label
                          title="Pick custom script text color"
                          className="inline-flex items-center gap-1.5 h-7 px-2 rounded-md border border-[#DED8CC] bg-[#FAF8F3] hover:border-[#B5AFA2] text-[11px] font-medium text-[#1A1916] cursor-pointer"
                        >
                          <input
                            type="color"
                            aria-label="Custom script text color"
                            value={
                              scriptSettings.textColor &&
                              /^#[0-9a-fA-F]{6}$/.test(scriptSettings.textColor)
                                ? scriptSettings.textColor
                                : '#FAF8F3'
                            }
                            onChange={(e) =>
                              updateScript(
                                { textColor: e.target.value.toUpperCase() },
                                { label: 'Script text color', coalesceKey: 'script.textColor' }
                              )
                            }
                            className="w-4 h-4 p-0 border-0 bg-transparent rounded cursor-pointer"
                          />
                          <span>Custom</span>
                        </label>
                      </div>
                    </div>

                    {scriptSettings.captionStyle !== 'minimal' && (
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-[#5C5952]">Caption Box Color</span>
                          <span className="font-mono-tabular text-[#5C5952] uppercase">
                            {!scriptSettings.bgColor || scriptSettings.bgColor === 'auto'
                              ? 'Auto'
                              : scriptSettings.bgColor}
                          </span>
                        </div>
                        <div className="flex items-center flex-wrap gap-1.5">
                          {SCRIPT_BG_COLOR_SWATCHES.map((swatch) => {
                            const activeVal = scriptSettings.bgColor || 'auto';
                            const isSelected =
                              swatch.value === 'auto'
                                ? activeVal === 'auto'
                                : activeVal.toLowerCase() === swatch.value.toLowerCase();

                            if (swatch.value === 'auto') {
                              return (
                                <button
                                  key={swatch.id}
                                  type="button"
                                  title={swatch.label}
                                  onClick={() =>
                                    updateScript(
                                      { bgColor: 'auto' },
                                      { label: 'Caption box color', coalesceKey: 'script.bgColor' }
                                    )
                                  }
                                  className={`h-7 px-2.5 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                                    isSelected
                                      ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1E40AF]'
                                      : 'border-[#DED8CC] bg-[#FAF8F3] text-[#1A1916] hover:border-[#B5AFA2]'
                                  }`}
                                >
                                  Auto
                                </button>
                              );
                            }

                            const isLightSwatch = swatch.value.toLowerCase() === '#faf8f3';
                            return (
                              <button
                                key={swatch.id}
                                type="button"
                                title={swatch.label}
                                aria-label={`Set caption box color to ${swatch.label}`}
                                onClick={() =>
                                  updateScript(
                                    { bgColor: swatch.value },
                                    { label: 'Caption box color', coalesceKey: 'script.bgColor' }
                                  )
                                }
                                className={`w-7 h-7 rounded-md border flex items-center justify-center transition-transform cursor-pointer ${
                                  isSelected
                                    ? 'border-[#2563EB] ring-2 ring-[#2563EB]/25 scale-105'
                                    : 'border-[#DED8CC] hover:scale-105'
                                }`}
                                style={{ backgroundColor: swatch.value }}
                              >
                                {isSelected && (
                                  <Check
                                    className={`w-3.5 h-3.5 ${
                                      isLightSwatch ? 'text-[#1A1916]' : 'text-white'
                                    }`}
                                  />
                                )}
                              </button>
                            );
                          })}

                          <label
                            title="Pick custom caption box color"
                            className="inline-flex items-center gap-1.5 h-7 px-2 rounded-md border border-[#DED8CC] bg-[#FAF8F3] hover:border-[#B5AFA2] text-[11px] font-medium text-[#1A1916] cursor-pointer"
                          >
                            <input
                              type="color"
                              aria-label="Custom caption box color"
                              value={
                                scriptSettings.bgColor &&
                                /^#[0-9a-fA-F]{6}$/.test(scriptSettings.bgColor)
                                  ? scriptSettings.bgColor
                                  : '#1A1916'
                              }
                              onChange={(e) =>
                                updateScript(
                                  { bgColor: e.target.value.toUpperCase() },
                                  { label: 'Caption box color', coalesceKey: 'script.bgColor' }
                                )
                              }
                              className="w-4 h-4 p-0 border-0 bg-transparent rounded cursor-pointer"
                            />
                            <span>Custom</span>
                          </label>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {speechSupported && (
                  <div className="p-3 rounded-lg border border-[#DED8CC] bg-[#FAF8F3] flex flex-col gap-2.5">
                    <label className="flex items-center justify-between cursor-pointer">
                      <div className="flex items-center gap-2 min-w-0">
                        <Volume2 className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#1A1916]">
                            Live browser reader fallback
                          </div>
                          <div className="text-[11px] text-[#5C5952]">
                            {project.voiceover && !project.voiceover.muted
                              ? 'Paused while Human Voiceover track is active'
                              : 'Voiceover preview synced with cues'}
                          </div>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={scriptSettings.readAloud}
                        onChange={(e) =>
                          updateScript(
                            { readAloud: e.target.checked },
                            { label: 'Toggle voiceover preview' }
                          )
                        }
                        className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer shrink-0"
                      />
                    </label>

                    <div className="flex flex-col gap-1.5 pt-2 border-t border-[#EAE6DC]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[#5C5952]">
                          Reader Voice
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            speakUtteranceText(
                              activeScriptCue?.text ||
                                scriptCues[0]?.text ||
                                'Hello! This is a preview of your whiteboard script reader voice.',
                              false
                            )
                          }
                          className="px-2 py-0.5 rounded border border-[#DED8CC] bg-white hover:bg-[#EFF6FF] hover:border-[#93C5FD] text-[10px] font-semibold text-[#1E40AF] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Play className="w-2.5 h-2.5" />
                          <span>Test Voice</span>
                        </button>
                      </div>
                      <select
                        value={scriptSettings.voiceUri || 'auto'}
                        onChange={(e) => {
                          const nextUri = e.target.value;
                          updateScript({ voiceUri: nextUri }, { label: 'Reader voice' });
                        }}
                        aria-label="Reader voice"
                        className="w-full px-2.5 py-1.5 rounded-md border border-[#DED8CC] bg-white text-[11px] text-[#1A1916] focus:border-[#2563EB] focus:outline-none cursor-pointer"
                      >
                        <option value="auto">Browser Default Voice</option>
                        {speechVoices.map((v) => (
                          <option key={`${v.voiceURI}-${v.name}`} value={v.voiceURI}>
                            {v.name} ({v.lang})
                          </option>
                        ))}
                      </select>

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center justify-between text-[10px] text-[#5C5952]">
                            <span>Pace</span>
                            <span className="font-mono-tabular">
                              {(scriptSettings.voiceRate ?? 1).toFixed(2)}×
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.7}
                            max={1.5}
                            step={0.05}
                            value={scriptSettings.voiceRate ?? 1}
                            onChange={(e) =>
                              updateScript(
                                { voiceRate: Number(e.target.value) },
                                { label: 'Voice pace', coalesceKey: 'script.voiceRate' }
                              )
                            }
                            aria-label="Reader voice pace"
                            className="studio-slider"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center justify-between text-[10px] text-[#5C5952]">
                            <span>Pitch</span>
                            <span className="font-mono-tabular">
                              {(scriptSettings.voicePitch ?? 1).toFixed(2)}×
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.7}
                            max={1.3}
                            step={0.05}
                            value={scriptSettings.voicePitch ?? 1}
                            onChange={(e) =>
                              updateScript(
                                { voicePitch: Number(e.target.value) },
                                { label: 'Voice pitch', coalesceKey: 'script.voicePitch' }
                              )
                            }
                            aria-label="Reader voice pitch"
                            className="studio-slider"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Animation Time Sync & Interactive Cue Timing */}
              <div className="pt-3 border-t border-[#EAE6DC] flex flex-col gap-2.5">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-[#1A1916]">
                    <Clock className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>Animation Time Control</span>
                  </div>
                  <span className="text-[11px] font-mono-tabular text-[#5C5952]">
                    {formatTimeDisplay(scriptTimeWindow.startSec)} –{' '}
                    {formatTimeDisplay(scriptTimeWindow.endSec)}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1 p-1 bg-[#F2EFE8] rounded-lg">
                  {(
                    [
                      { id: 'full', label: 'Full Clip' },
                      { id: 'sketch', label: 'Sketch Only' },
                      { id: 'custom', label: 'Custom' },
                    ] as { id: ScriptTimingMode; label: string }[]
                  ).map((tm) => (
                    <button
                      key={tm.id}
                      type="button"
                      onClick={() =>
                        updateScript(
                          {
                            timingMode: tm.id,
                            ...(tm.id === 'custom' && typeof scriptSettings.endTimeSec !== 'number'
                              ? { endTimeSec: Number(totalDuration.toFixed(1)) }
                              : {}),
                          },
                          { label: 'Script animation timing' }
                        )
                      }
                      className={`py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                        (scriptSettings.timingMode || 'full') === tm.id
                          ? 'bg-white text-[#1A1916] shadow-xs'
                          : 'text-[#5C5952] hover:text-[#1A1916]'
                      }`}
                    >
                      {tm.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-col gap-2 p-2.5 rounded-lg border border-[#EAE6DC] bg-[#FAF8F3]">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-[#5C5952]">Script Starts At</span>
                      <span className="font-mono-tabular text-[#1A1916]">
                        {formatTimeDisplay(scriptSettings.startTimeSec ?? 0)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0.5, Number((totalDuration - 0.5).toFixed(1)))}
                      step={0.1}
                      value={Math.min(
                        scriptSettings.startTimeSec ?? 0,
                        Math.max(0.5, totalDuration - 0.5)
                      )}
                      onChange={(e) =>
                        updateScript(
                          { startTimeSec: Number(e.target.value) },
                          { label: 'Script start time', coalesceKey: 'script.startTimeSec' }
                        )
                      }
                      aria-label="Script start time in animation"
                      className="studio-slider"
                    />
                  </div>

                  {(scriptSettings.timingMode || 'full') === 'custom' && (
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-medium text-[#5C5952]">Script Ends At</span>
                        <span className="font-mono-tabular text-[#1A1916]">
                          {formatTimeDisplay(scriptTimeWindow.endSec)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={Math.min(
                          totalDuration,
                          Number(((scriptSettings.startTimeSec ?? 0) + 0.5).toFixed(1))
                        )}
                        max={Math.max(0.5, Number(totalDuration.toFixed(1)))}
                        step={0.1}
                        value={scriptTimeWindow.endSec}
                        onChange={(e) =>
                          updateScript(
                            { endTimeSec: Number(e.target.value) },
                            { label: 'Script end time', coalesceKey: 'script.endTimeSec' }
                          )
                        }
                        aria-label="Script end time in animation"
                        className="studio-slider"
                      />
                    </div>
                  )}
                </div>

                {scriptCues.length > 0 && (
                  <>
                    <div className="flex items-center justify-between text-xs pt-1">
                      <span className="font-semibold text-[#1A1916]">
                        Cues ({scriptCues.length})
                      </span>
                      <div className="flex items-center gap-1.5">
                        {scriptHasManualTimestamps && (
                          <button
                            type="button"
                            onClick={() =>
                              updateScript(
                                { text: stripScriptTimestamps(scriptSettings.text) },
                                { label: 'Auto-space script cues' }
                              )
                            }
                            title="Remove manual timestamps and space lines evenly across the animation window"
                            className="px-2 py-0.5 rounded border border-[#BFDBFE] bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[10px] font-semibold text-[#1E40AF] cursor-pointer"
                          >
                            Auto-Space
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const safeName =
                              project.title
                                .toLowerCase()
                                .replace(/[^a-z0-9]+/g, '-')
                                .replace(/^-|-$/g, '') || 'whiteboard-script';
                            downloadBlob(
                              new Blob([buildScriptSrt(scriptCues)], {
                                type: 'text/plain;charset=utf-8',
                              }),
                              `${safeName}.srt`
                            );
                          }}
                          className="px-2 py-0.5 rounded border border-[#DED8CC] bg-white hover:bg-[#F6F4EF] text-[11px] font-mono text-[#1A1916] cursor-pointer"
                        >
                          .SRT
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const safeName =
                              project.title
                                .toLowerCase()
                                .replace(/[^a-z0-9]+/g, '-')
                                .replace(/^-|-$/g, '') || 'whiteboard-script';
                            downloadBlob(
                              new Blob([scriptSettings.text], { type: 'text/plain;charset=utf-8' }),
                              `${safeName}.txt`
                            );
                          }}
                          className="px-2 py-0.5 rounded border border-[#DED8CC] bg-white hover:bg-[#F6F4EF] text-[11px] font-mono text-[#1A1916] cursor-pointer"
                        >
                          .TXT
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col border border-[#EAE6DC] rounded-lg overflow-hidden divide-y divide-[#EAE6DC] max-h-64 overflow-y-auto">
                      {scriptCues.map((cue, idx) => {
                        const isActive = activeScriptCue?.id === cue.id;
                        const updateCueTime = (targetSec: number, coalesce = false) => {
                          const updatedText = updateScriptCueTimestamp(
                            scriptSettings.text,
                            idx,
                            targetSec,
                            totalDuration,
                            { script: scriptSettings, sketchEndSec }
                          );
                          updateScript(
                            { text: updatedText },
                            {
                              label: `Cue ${idx + 1} timing`,
                              ...(coalesce ? { coalesceKey: `script.cue.${idx}` } : {}),
                            }
                          );
                        };
                        return (
                          <div
                            key={cue.id}
                            className={`px-2.5 py-2 flex flex-col gap-1.5 transition-colors ${
                              isActive
                                ? 'bg-[#EFF6FF] text-[#1E40AF]'
                                : 'bg-[#FAF8F3] text-[#1A1916]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleSeek(cue.startTime)}
                              className="flex flex-col gap-0.5 text-left cursor-pointer group"
                            >
                              <div className="flex items-center justify-between text-[10px] font-mono-tabular text-[#5C5952]">
                                <span className="font-semibold">
                                  Line {idx + 1}
                                  {isActive ? ' · Playing' : ''}
                                </span>
                                <span className="group-hover:text-[#2563EB]">
                                  {formatTimeDisplay(cue.startTime)} → {formatTimeDisplay(cue.endTime)}
                                </span>
                              </div>
                              <div className="text-xs leading-snug line-clamp-2">{cue.text}</div>
                            </button>

                            <div className="flex items-center justify-between gap-1 pt-0.5">
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => updateCueTime(cue.startTime - 0.5, true)}
                                  title="Start 0.5s earlier"
                                  className="px-1.5 py-0.5 rounded border border-[#DED8CC] bg-white hover:bg-[#F2EFE8] text-[10px] font-mono-tabular text-[#1A1916] cursor-pointer"
                                >
                                  -0.5s
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateCueTime(cue.startTime + 0.5, true)}
                                  title="Start 0.5s later"
                                  className="px-1.5 py-0.5 rounded border border-[#DED8CC] bg-white hover:bg-[#F2EFE8] text-[10px] font-mono-tabular text-[#1A1916] cursor-pointer"
                                >
                                  +0.5s
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => updateCueTime(currentTime)}
                                title="Set this cue's start time to the current animation playhead"
                                className="px-2 py-0.5 rounded border border-[#DED8CC] bg-white hover:border-[#2563EB] hover:text-[#2563EB] text-[10px] font-medium text-[#5C5952] cursor-pointer"
                              >
                                Set to {formatTimeDisplay(currentTime)}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>

              {/* Dedicated Sound Effect Library (Markers, Page Turns, Clicks) */}
              <div className="pt-3 border-t border-[#EAE6DC] dark:border-[#262B35] flex flex-col gap-2.5">
                {renderSoundEffectsLibraryPanel()}
              </div>

              {/* Result Preview, Intro Question, Subscribe Pop-up & End-of-Video CTA */}
              <div className="pt-3 border-t border-[#EAE6DC] flex flex-col gap-2.5">
                <div className="p-3 rounded-xl border border-[#DED8CC] bg-[#FAF8F3] flex flex-col gap-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1A1916]">
                    <Sparkles className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>Result Preview, Pop-up &amp; End CTA</span>
                  </div>

                  {/* Show Final Result First */}
                  <div className="flex flex-col gap-2">
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="text-xs font-semibold text-[#1A1916]">
                        Show Result First Before Drawing
                      </span>
                      <input
                        type="checkbox"
                        checked={engagementSettings.showResultFirst !== false}
                        onChange={(e) =>
                          updateEngagement(
                            { showResultFirst: e.target.checked },
                            { label: 'Toggle result preview first' }
                          )
                        }
                        className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer shrink-0"
                      />
                    </label>

                    {engagementSettings.showResultFirst !== false && (
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center justify-between text-[10px] text-[#5C5952]">
                          <span>Result Preview Duration</span>
                          <span className="font-mono-tabular">
                            {(engagementSettings.resultPreviewDurationSec ?? 2.0).toFixed(1)}s
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1.0}
                          max={4.5}
                          step={0.5}
                          value={engagementSettings.resultPreviewDurationSec ?? 2.0}
                          onChange={(e) =>
                            updateEngagement(
                              { resultPreviewDurationSec: Number(e.target.value) },
                              { label: 'Result preview duration', coalesceKey: 'engagement.resultDur' }
                            )
                          }
                          aria-label="Result preview duration"
                          className="studio-slider"
                        />
                      </div>
                    )}
                  </div>

                  {/* Pop-up Subscribe Challenge Button */}
                  <div className="pt-2.5 border-t border-[#EAE6DC] flex flex-col gap-2">
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="text-xs font-semibold text-[#1A1916]">
                        Pop-up Subscribe Button (Appears &amp; Disappears)
                      </span>
                      <input
                        type="checkbox"
                        checked={engagementSettings.subscribePopupEnabled !== false}
                        onChange={(e) =>
                          updateEngagement(
                            { subscribePopupEnabled: e.target.checked },
                            { label: 'Toggle subscribe pop-up button' }
                          )
                        }
                        className="w-4 h-4 accent-[#DC2626] rounded cursor-pointer shrink-0"
                      />
                    </label>

                    {engagementSettings.subscribePopupEnabled !== false && (
                      <>
                        <div className="grid grid-cols-3 gap-1.5">
                          <input
                            type="text"
                            maxLength={24}
                            value={engagementSettings.subscribePopupText ?? 'Subscribe'}
                            onChange={(e) =>
                              updateEngagement(
                                { subscribePopupText: e.target.value },
                                { label: 'Pop-up button text', coalesceKey: 'engagement.subBtn' }
                              )
                            }
                            placeholder="Subscribe"
                            aria-label="Subscribe pop-up button label"
                            className="col-span-1 h-8 px-2 rounded-md border border-[#DED8CC] bg-white focus:border-[#DC2626] focus:outline-none text-xs font-semibold text-[#DC2626]"
                          />
                          <input
                            type="text"
                            maxLength={90}
                            value={
                              engagementSettings.subscribePopupMessage ??
                              'If you can draw better than me let me know'
                            }
                            onChange={(e) =>
                              updateEngagement(
                                { subscribePopupMessage: e.target.value },
                                { label: 'Pop-up challenge text', coalesceKey: 'engagement.subMsg' }
                              )
                            }
                            placeholder="If you can draw better than me let me know"
                            aria-label="Subscribe pop-up challenge message"
                            className="col-span-2 h-8 px-2.5 rounded-md border border-[#DED8CC] bg-white focus:border-[#2563EB] focus:outline-none text-xs text-[#1A1916]"
                          />
                        </div>
                      </>
                    )}
                  </div>

                  {/* Pop-up "Comment for the full video" (Short Only selectable) */}
                  <div className="pt-2.5 border-t border-[#EAE6DC] flex flex-col gap-2">
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1A1916]">
                        <MessageSquare className="w-3.5 h-3.5 text-[#2563EB]" />
                        <span>&ldquo;Comment for the full video&rdquo; Pop-up</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={engagementSettings.commentFullVideoPopupEnabled !== false}
                        onChange={(e) =>
                          updateEngagement(
                            { commentFullVideoPopupEnabled: e.target.checked },
                            { label: 'Toggle comment for full video pop-up' }
                          )
                        }
                        className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer shrink-0"
                      />
                    </label>

                    {engagementSettings.commentFullVideoPopupEnabled !== false && (
                      <>
                        <input
                          type="text"
                          maxLength={60}
                          value={
                            engagementSettings.commentFullVideoPopupText ??
                            'Comment for the full video'
                          }
                          onChange={(e) =>
                            updateEngagement(
                              { commentFullVideoPopupText: e.target.value },
                              { label: 'Comment pop-up text', coalesceKey: 'engagement.commentMsg' }
                            )
                          }
                          placeholder="Comment for the full video"
                          aria-label="Comment for full video pop-up message"
                          className="w-full h-8 px-2.5 rounded-md border border-[#DED8CC] bg-white focus:border-[#2563EB] focus:outline-none text-xs font-medium text-[#1A1916]"
                        />

                        <div className="flex flex-col gap-1">
                          <div className="grid grid-cols-2 gap-1 p-1 bg-[#F2EFE8] rounded-lg">
                            <button
                              type="button"
                              onClick={() =>
                                updateEngagement(
                                  { commentFullVideoPopupShortOnly: true },
                                  { label: 'Comment pop-up: Shorts only' }
                                )
                              }
                              className={`py-1 px-2 text-[10px] font-semibold rounded-md cursor-pointer transition-colors ${
                                engagementSettings.commentFullVideoPopupShortOnly !== false
                                  ? 'bg-white text-[#1E40AF] shadow-xs'
                                  : 'text-[#5C5952] hover:text-[#1A1916]'
                              }`}
                            >
                              Short Only (9:16)
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateEngagement(
                                  { commentFullVideoPopupShortOnly: false },
                                  { label: 'Comment pop-up: All formats' }
                                )
                              }
                              className={`py-1 px-2 text-[10px] font-semibold rounded-md cursor-pointer transition-colors ${
                                engagementSettings.commentFullVideoPopupShortOnly === false
                                  ? 'bg-white text-[#1A1916] shadow-xs'
                                  : 'text-[#5C5952] hover:text-[#1A1916]'
                              }`}
                            >
                              All Video Formats
                            </button>
                          </div>
                          <span className="text-[10px] text-[#5C5952]">
                            {engagementSettings.commentFullVideoPopupShortOnly !== false
                              ? (project.settings.canvasAspect || '9:16') === '9:16'
                                ? 'Active — displaying on your 9:16 Short video.'
                                : `Hidden on ${project.settings.canvasAspect} — appears only on 9:16 Shorts.`
                              : 'Active across Shorts and full-width video formats.'}
                          </span>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Intro Question */}
                  <div className="pt-2.5 border-t border-[#EAE6DC] flex flex-col gap-2">
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="text-xs font-semibold text-[#1A1916]">
                        Ask Question Before Drawing
                      </span>
                      <input
                        type="checkbox"
                        checked={engagementSettings.introEnabled}
                        onChange={(e) =>
                          updateEngagement(
                            { introEnabled: e.target.checked },
                            { label: 'Toggle intro question' }
                          )
                        }
                        className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer shrink-0"
                      />
                    </label>

                    {engagementSettings.introEnabled && (
                      <>
                        <input
                          type="text"
                          maxLength={120}
                          value={engagementSettings.introQuestion}
                          onChange={(e) =>
                            updateEngagement(
                              { introQuestion: e.target.value },
                              { label: 'Intro question', coalesceKey: 'engagement.introQuestion' }
                            )
                          }
                          placeholder="Can you guess what I am drawing today?"
                          aria-label="Intro question before drawing"
                          className="w-full h-8 px-2.5 rounded-md border border-[#DED8CC] bg-white focus:border-[#2563EB] focus:outline-none text-xs text-[#1A1916]"
                        />
                        <div className="flex flex-wrap gap-1">
                          {INTRO_QUESTION_PRESETS.map((q) => (
                            <button
                              key={q}
                              type="button"
                              onClick={() =>
                                updateEngagement(
                                  { introQuestion: q },
                                  { label: 'Intro question preset' }
                                )
                              }
                              className={`px-2 py-1 rounded-md border text-[10px] font-medium text-left transition-colors cursor-pointer ${
                                engagementSettings.introQuestion === q
                                  ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1E40AF]'
                                  : 'border-[#DED8CC] bg-white hover:bg-[#F2EFE8] text-[#5C5952]'
                              }`}
                            >
                              {q}
                            </button>
                          ))}
                        </div>
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center justify-between text-[10px] text-[#5C5952]">
                            <span>Question Screen Duration</span>
                            <span className="font-mono-tabular">
                              {(engagementSettings.introDurationSec ?? 2.5).toFixed(1)}s
                            </span>
                          </div>
                          <input
                            type="range"
                            min={1.5}
                            max={5}
                            step={0.5}
                            value={engagementSettings.introDurationSec ?? 2.5}
                            onChange={(e) =>
                              updateEngagement(
                                { introDurationSec: Number(e.target.value) },
                                { label: 'Intro duration', coalesceKey: 'engagement.introDur' }
                              )
                            }
                            aria-label="Intro question duration"
                            className="studio-slider"
                          />
                        </div>
                      </>
                    )}
                  </div>

                  {/* End-of-Video Subscribe / Like / Comment CTA */}
                  <div className="pt-2.5 border-t border-[#EAE6DC] flex flex-col gap-2">
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="text-xs font-semibold text-[#1A1916]">
                        Subscribe, Like &amp; Comment End Card
                      </span>
                      <input
                        type="checkbox"
                        checked={engagementSettings.outroEnabled}
                        onChange={(e) =>
                          updateEngagement(
                            { outroEnabled: e.target.checked },
                            { label: 'Toggle end-of-video CTA' }
                          )
                        }
                        className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer shrink-0"
                      />
                    </label>

                    {engagementSettings.outroEnabled && (
                      <>
                        <input
                          type="text"
                          maxLength={140}
                          value={engagementSettings.outroText}
                          onChange={(e) =>
                            updateEngagement(
                              { outroText: e.target.value },
                              { label: 'Outro CTA text', coalesceKey: 'engagement.outroText' }
                            )
                          }
                          placeholder="Like, Subscribe & Comment what you want me to draw next!"
                          aria-label="End-of-video call to action"
                          className="w-full h-8 px-2.5 rounded-md border border-[#DED8CC] bg-white focus:border-[#2563EB] focus:outline-none text-xs text-[#1A1916]"
                        />
                        <div className="flex flex-wrap gap-1">
                          {OUTRO_CTA_PRESETS.map((cta) => (
                            <button
                              key={cta}
                              type="button"
                              onClick={() =>
                                updateEngagement(
                                  { outroText: cta },
                                  { label: 'Outro CTA preset' }
                                )
                              }
                              className={`px-2 py-1 rounded-md border text-[10px] font-medium text-left transition-colors cursor-pointer ${
                                engagementSettings.outroText === cta
                                  ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1E40AF]'
                                  : 'border-[#DED8CC] bg-white hover:bg-[#F2EFE8] text-[#5C5952]'
                              }`}
                            >
                              {cta}
                            </button>
                          ))}
                        </div>
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center justify-between text-[10px] text-[#5C5952]">
                            <span>End Card Duration</span>
                            <span className="font-mono-tabular">
                              {(engagementSettings.outroDurationSec ?? 3.2).toFixed(1)}s
                            </span>
                          </div>
                          <input
                            type="range"
                            min={2}
                            max={6}
                            step={0.4}
                            value={engagementSettings.outroDurationSec ?? 3.2}
                            onChange={(e) =>
                              updateEngagement(
                                { outroDurationSec: Number(e.target.value) },
                                { label: 'Outro duration', coalesceKey: 'engagement.outroDur' }
                              )
                            }
                            aria-label="End card duration"
                            className="studio-slider"
                          />
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}

          {editorMode === 'pro' && inspectorTab === 'layers' && (
            <>
              {/* HD Redraw Toggle */}
              <div className="p-3.5 rounded-xl border border-[#DED8CC] bg-[#FAF8F3] flex flex-col gap-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[#1A1916] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#2563EB]" />
                      <span>HD Redraw Resolution</span>
                    </div>
                    <p className="text-[11px] text-[#5C5952] mt-0.5">
                      Re-traces contours at 1480px for fine architectural and botanical detail.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateSettings({ hdMode: false }, { label: 'HD redraw mode' })}
                    className={`py-1.5 px-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      !project.settings.hdMode
                        ? 'border-[#2563EB] bg-white text-[#1E40AF]'
                        : 'border-[#DED8CC] text-[#5C5952]'
                    }`}
                  >
                    Standard (880px)
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSettings({ hdMode: true }, { label: 'HD redraw mode' })}
                    className={`py-1.5 px-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      project.settings.hdMode
                        ? 'border-[#2563EB] bg-white text-[#1E40AF]'
                        : 'border-[#DED8CC] text-[#5C5952]'
                    }`}
                  >
                    HD Redraw (1480px)
                  </button>
                </div>
              </div>

              {/* Layer Visibility Controls */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1A1916]">
                  <Layers className="w-3.5 h-3.5" />
                  <span>Layer Visibility</span>
                </div>
                <div className="flex flex-col border border-[#DED8CC] rounded-lg overflow-hidden divide-y divide-[#EAE6DC]">
                  {[
                    {
                      key: 'showFg' as const,
                      label: 'Subject Layer (fg-0)',
                      meta: plan ? `${plan.fgSketchStrokes.length} strokes` : '',
                    },
                    {
                      key: 'showBg' as const,
                      label: 'Scene Layer (bg-0)',
                      meta: plan ? `${plan.bgSketchStrokes.length} strokes` : '',
                    },
                    {
                      key: 'showLines' as const,
                      label: 'Ink Contours',
                      meta: 'Sketch pass',
                    },
                    {
                      key: 'showColor' as const,
                      label: 'Colour Fills',
                      meta: 'Brush pass',
                    },
                  ].map((item) => {
                    const active = visibility[item.key];
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => updateVisibility({ [item.key]: !active }, item.label)}
                        className="px-3 py-2.5 flex items-center justify-between bg-white hover:bg-[#FAF8F3] text-xs transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5">
                          {active ? (
                            <Eye className="w-3.5 h-3.5 text-[#2563EB]" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5 text-[#9C968B]" />
                          )}
                          <span className={active ? 'font-medium text-[#1A1916]' : 'text-[#8C877C]'}>
                            {item.label}
                          </span>
                        </div>
                        <span className="font-mono-tabular text-[11px] text-[#5C5952]">
                          {item.meta}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Subject Split Radius */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#1A1916]">Subject Focus Area (fg-0)</span>
                  <span className="font-mono-tabular text-[#5C5952]">
                    {Math.round(project.settings.subjectRadius * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={0.95}
                  step={0.03}
                  value={project.settings.subjectRadius}
                  onChange={(e) =>
                    updateSettings(
                      { subjectRadius: Number(e.target.value) },
                      { label: 'Subject focus area', coalesceKey: 'settings.subjectRadius' }
                    )
                  }
                  className="studio-slider"
                />
              </div>

              {/* Ink Detail Sensitivity */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#1A1916]">Ink Detail Sensitivity</span>
                  <span className="font-mono-tabular text-[#5C5952]">
                    {Math.round(project.settings.inkThreshold * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.18}
                  max={0.82}
                  step={0.02}
                  value={project.settings.inkThreshold}
                  onChange={(e) =>
                    updateSettings(
                      { inkThreshold: Number(e.target.value) },
                      { label: 'Ink sensitivity', coalesceKey: 'settings.inkThreshold' }
                    )
                  }
                  className="studio-slider"
                />
              </div>

              {/* Spray Paint Cup & Per-Object Paint Colors */}
              <ObjectColorPicker
                paintTool={project.playback.paintTool || 'brush'}
                colorOrder={project.settings.colorOrder}
                drawingStyle={project.settings.style}
                subjects={plan?.subjects || []}
                plan={plan}
                objectColors={project.settings.objectColors || {}}
                highlightedObjectId={highlightedObjectId}
                pickObjectOnCanvas={pickObjectOnCanvas}
                onHighlightObject={setHighlightedObjectId}
                onTogglePickObjectOnCanvas={() => setPickObjectOnCanvas((v) => !v)}
                onPreviewObjectSpray={handlePreviewObjectSpray}
                onAutoVaryColors={handleAutoVaryObjectColors}
                onChangePaintTool={(tool: PaintTool) =>
                  updatePlayback({ paintTool: tool }, { label: 'Painting tool' })
                }
                onEnableSpraySequence={handleEnableSpraySequence}
                onSetObjectColor={handleSetObjectColor}
                onResetAllColors={handleResetObjectColors}
              />
            </>
          )}

          {editorMode === 'pro' && inspectorTab === 'style' && (
            <>
              {/* Smart Auto-Save & Reusable Templates */}
              <div className="p-3 rounded-xl border border-[#DED8CC] dark:border-zinc-800 bg-white dark:bg-zinc-900 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[#1A1916] dark:text-zinc-100">
                      Smart Auto-Save &amp; Templates
                    </div>
                    <div className="text-[10px] text-[#5C5952] dark:text-zinc-400">
                      Remembers your last look, hand, theme, SFX &amp; captions.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPresetForm(true)}
                    className="shrink-0 px-2 py-1 rounded-md bg-[#1A1916] dark:bg-zinc-100 text-white dark:text-zinc-900 text-[10px] font-semibold cursor-pointer"
                  >
                    Save Template
                  </button>
                </div>
                <label className="flex items-center justify-between text-[11px] text-[#5C5952] dark:text-zinc-300 pt-1 border-t border-[#EAE6DC] dark:border-zinc-800 cursor-pointer">
                  <span>Auto-apply last setup on new uploads</span>
                  <input
                    type="checkbox"
                    checked={preferences.autoApplyLastTemplate !== false}
                    onChange={(e) =>
                      onUpdatePreferences?.({ autoApplyLastTemplate: e.target.checked })
                    }
                    className="accent-[#2563EB]"
                  />
                </label>
                {customPresets.some((p) => p.id === '__auto_last_used__' || p.autoSaved) && (
                  <button
                    type="button"
                    onClick={() => {
                      const auto = customPresets.find(
                        (p) => p.id === '__auto_last_used__' || p.autoSaved
                      );
                      if (auto) {
                        applyPreset(auto);
                        showToast({
                          variant: 'success',
                          title: 'Applied Last Used Setup',
                          description: 'Look, hand, theme, effects, SFX & captions restored.',
                        });
                      }
                    }}
                    className="w-full py-1.5 rounded-md border border-[#DED8CC] dark:border-zinc-700 bg-[#FAF8F3] dark:bg-zinc-800 hover:bg-[#EAE6DC] dark:hover:bg-zinc-700 text-[11px] font-medium text-[#1A1916] dark:text-zinc-100 cursor-pointer"
                  >
                    Apply Last Auto-Saved Setup
                  </button>
                )}
              </div>

              {/* Paper Width & Video Format */}
              <div className="p-3 rounded-xl border border-[#DED8CC] bg-[#FAF8F3] flex flex-col gap-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#1A1916]">Paper Width &amp; Format</span>
                  <span className="font-mono-tabular font-semibold text-[#1E40AF]">
                    {activePaperWidth} × {activePaperHeight}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {CANVAS_ASPECT_OPTIONS.map((opt) => {
                    const active =
                      (project.settings.canvasAspect || '9:16') === opt.id &&
                      !project.settings.customPaperWidth;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          updateSettings(
                            { canvasAspect: opt.id as CanvasAspectMode, customPaperWidth: undefined },
                            { label: `Paper format: ${opt.label}` }
                          )
                        }
                        className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[#2563EB] bg-[#EFF6FF]'
                            : 'border-[#DED8CC] bg-white hover:border-[#B5AFA2]'
                        }`}
                      >
                        <div className="text-xs font-semibold text-[#1A1916]">{opt.label}</div>
                        <div className="text-[10px] font-mono-tabular text-[#5C5952]">{opt.dims}</div>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-col gap-1 pt-1 border-t border-[#EAE6DC]">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-[#5C5952]">Custom Paper Width</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono-tabular font-semibold text-[#1A1916]">
                        {activePaperWidth}px
                      </span>
                      {project.settings.customPaperWidth && (
                        <button
                          type="button"
                          onClick={() =>
                            updateSettings(
                              { customPaperWidth: undefined },
                              { label: 'Reset paper width' }
                            )
                          }
                          className="text-[10px] text-[#2563EB] hover:underline cursor-pointer"
                        >
                          Auto
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    type="range"
                    min={720}
                    max={1920}
                    step={20}
                    value={activePaperWidth}
                    onChange={(e) =>
                      updateSettings(
                        { customPaperWidth: Number(e.target.value) },
                        { label: 'Paper width', coalesceKey: 'settings.customPaperWidth' }
                      )
                    }
                    aria-label="Paper width in pixels"
                    className="studio-slider"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-[#5C5952]">Drawing Width on Paper</span>
                    <span className="font-mono-tabular font-semibold text-[#1A1916]">
                      {Math.round((project.settings.artworkWidthRatio ?? 1) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.75}
                    max={1}
                    step={0.01}
                    value={project.settings.artworkWidthRatio ?? 1}
                    onChange={(e) =>
                      updateSettings(
                        { artworkWidthRatio: Number(e.target.value) },
                        { label: 'Drawing width on paper', coalesceKey: 'settings.artworkWidthRatio' }
                      )
                    }
                    aria-label="Drawing width on paper"
                    className="studio-slider"
                  />
                </div>
              </div>

              {/* Style Presets */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold text-[#1A1916]">Animation Style</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'pencil', label: 'Pencil Lesson', desc: 'Simple step-by-step sketch' },
                      { id: 'colour', label: 'Colour', desc: 'Sketch then colour' },
                      { id: 'line-art', label: 'Line Art', desc: 'Ink contours only' },
                      { id: 'wash', label: 'Colour Wash', desc: 'Soft tinted fill' },
                      { id: 'blueprint', label: 'Blueprint', desc: 'Technical drafting' },
                      { id: 'charcoal', label: 'Charcoal', desc: 'Soft graphite study' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        updateSettings(
                          { style: opt.id as AnimationStyle },
                          { label: 'Animation style' }
                        )
                      }
                      className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                        project.settings.style === opt.id
                          ? 'border-[#2563EB] bg-[#EFF6FF]'
                          : 'border-[#DED8CC] bg-[#FAF8F3] hover:border-[#B5AFA2]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#1A1916]">{opt.label}</div>
                      <div className="text-[11px] text-[#5C5952]">{opt.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Beginner Drawing Output Presets */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
                    Beginner Drawing Output
                  </label>
                  <span className="text-[11px] text-[#5C5952] dark:text-[#9CA3AF]">
                    {BEGINNER_OUTPUT_OPTIONS.find(
                      (o) => o.id === (project.settings.beginnerOutput || 'step-outline')
                    )?.label || 'Bold Easy Outline'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {BEGINNER_OUTPUT_OPTIONS.map((opt) => {
                    const active = (project.settings.beginnerOutput || 'step-outline') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        title={opt.desc}
                        onClick={() =>
                          updateSettings(
                            {
                              beginnerOutput: opt.id as BeginnerOutputMode,
                              style: opt.style,
                              difficultyMode: opt.difficultyMode,
                              drawingPattern: opt.drawingPattern,
                              strategy: opt.strategy,
                              inkThreshold: opt.inkThreshold,
                              stepPause: opt.stepPause,
                              brush: { ...project.settings.brush, size: opt.brushSize },
                            },
                            { label: `Beginner output: ${opt.label}` }
                          )
                        }
                        className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/60'
                            : 'border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#1B1F28] hover:border-[#B5AFA2] dark:hover:border-[#4B5563]'
                        }`}
                      >
                        <div className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA] truncate">
                          {opt.label}
                        </div>
                        <div className="text-[10px] text-[#5C5952] dark:text-[#9CA3AF] truncate">
                          {opt.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Drawing Simplicity */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
                  Drawing Simplicity
                </label>
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#F2EFE8] dark:bg-[#14171D] rounded-lg">
                  {(
                    [
                      { id: 'simple', label: 'Simple Shapes' },
                      { id: 'detailed', label: 'Detailed Lines' },
                    ] as const
                  ).map((mode) => {
                    const currentDiff = project.settings.difficultyMode ?? 'simple';
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() =>
                          updateSettings(
                            { difficultyMode: mode.id },
                            { label: 'Drawing simplicity' }
                          )
                        }
                        className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          currentDiff === mode.id
                            ? 'bg-white dark:bg-[#272D38] text-[#1A1916] dark:text-white shadow-xs'
                            : 'text-[#5C5952] dark:text-[#9CA3AF] hover:text-[#1A1916] dark:hover:text-white'
                        }`}
                      >
                        {mode.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-[#5C5952] dark:text-[#9CA3AF]">
                  {(project.settings.difficultyMode ?? 'simple') === 'simple'
                    ? 'Focuses on clean main outlines and distinct objects so beginners can easily follow and learn.'
                    : 'Includes finer secondary lines and interior details.'}
                </p>
              </div>

              {/* Beginner Teaching Pattern */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
                    Beginner Drawing Pattern
                  </label>
                  <span className="text-[11px] text-[#5C5952] dark:text-[#9CA3AF]">
                    {DRAWING_PATTERN_OPTIONS.find(
                      (p) => p.id === (project.settings.drawingPattern || 'step-numbers')
                    )?.label || 'Step Callouts'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {DRAWING_PATTERN_OPTIONS.map((pat) => {
                    const activePattern = project.settings.drawingPattern || 'step-numbers';
                    return (
                      <button
                        key={pat.id}
                        type="button"
                        title={pat.desc}
                        onClick={() =>
                          updateSettings(
                            { drawingPattern: pat.id as DrawingPattern },
                            { label: `Drawing pattern: ${pat.label}` }
                          )
                        }
                        className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          activePattern === pat.id
                            ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/60'
                            : 'border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#1B1F28] hover:border-[#B5AFA2] dark:hover:border-[#4B5563]'
                        }`}
                      >
                        <div className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA] truncate">
                          {pat.label}
                        </div>
                        <div className="text-[10px] text-[#5C5952] dark:text-[#9CA3AF] truncate">
                          {pat.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Numbered Drawing Hand Picker */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold text-[#1A1916]">Drawing Hand</label>
                <div className="grid grid-cols-1 gap-1.5">
                  {(
                    [
                      { id: 'marker', num: '01', label: 'Classic Marker Hand' },
                      { id: 'pen', num: '02', label: 'Drafting Fineliner Hand' },
                      { id: 'brush', num: '03', label: 'Artist Brush Hand' },
                      { id: 'pencil', num: '04', label: 'Graphite Pencil Hand' },
                      { id: 'left-marker', num: '05', label: 'Left-Handed Marker' },
                      { id: 'nib-only', num: '06', label: 'Floating Pen Only' },
                      { id: 'half-human', num: '07', label: 'Half Human + Hand (Artist)' },
                      { id: 'none', num: '00', label: 'No Hand Overlay' },
                    ] as const
                  ).map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() =>
                        updatePlayback({ handStyle: h.id as HandStyle }, { label: 'Drawing hand' })
                      }
                      className={`px-3 py-2 rounded-lg border flex items-center justify-between text-left transition-colors cursor-pointer ${
                        project.playback.handStyle === h.id
                          ? 'border-[#2563EB] bg-[#EFF6FF]'
                          : 'border-[#DED8CC] bg-[#FAF8F3] hover:border-[#B5AFA2]'
                      }`}
                    >
                      <span className="text-xs font-semibold text-[#1A1916]">{h.label}</span>
                      <span className="font-mono-tabular text-[11px] text-[#5C5952]">
                        Hand {h.num}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Video Theme & Video Effect Selection */}
              <div className="p-3 rounded-xl border border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#1B1F28] flex flex-col gap-3">
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
                      Video Theme
                    </span>
                    <span className="text-[11px] text-[#5C5952] dark:text-[#9CA3AF]">
                      {VIDEO_THEME_OPTIONS.find(
                        (t) => t.id === (project.playback.videoTheme || 'classic-studio')
                      )?.label || 'Classic Studio'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {VIDEO_THEME_OPTIONS.map((theme) => (
                      <button
                        key={theme.id}
                        type="button"
                        title={theme.desc}
                        onClick={() =>
                          updatePlayback(
                            { videoTheme: theme.id as VideoTheme },
                            { label: `Video theme: ${theme.label}` }
                          )
                        }
                        className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          (project.playback.videoTheme || 'classic-studio') === theme.id
                            ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/60'
                            : 'border-[#DED8CC] dark:border-[#2E3440] bg-white dark:bg-[#14171D] hover:border-[#B5AFA2]'
                        }`}
                      >
                        <div className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA] truncate">
                          {theme.label}
                        </div>
                        <div className="text-[10px] text-[#5C5952] dark:text-[#9CA3AF] truncate">
                          {theme.desc}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5 pt-2 border-t border-[#EAE6DC] dark:border-[#2A303B]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
                      Video Effect
                    </span>
                    <span className="text-[11px] text-[#5C5952] dark:text-[#9CA3AF]">
                      {VIDEO_EFFECT_OPTIONS.find(
                        (fx) => fx.id === (project.playback.videoEffect || 'none')
                      )?.label || 'No Effect'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {VIDEO_EFFECT_OPTIONS.map((fx) => (
                      <button
                        key={fx.id}
                        type="button"
                        title={fx.desc}
                        onClick={() =>
                          updatePlayback(
                            { videoEffect: fx.id as VideoEffect },
                            { label: `Video effect: ${fx.label}` }
                          )
                        }
                        className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          (project.playback.videoEffect || 'none') === fx.id
                            ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/60'
                            : 'border-[#DED8CC] dark:border-[#2E3440] bg-white dark:bg-[#14171D] hover:border-[#B5AFA2]'
                        }`}
                      >
                        <div className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA] truncate">
                          {fx.label}
                        </div>
                        <div className="text-[10px] text-[#5C5952] dark:text-[#9CA3AF] truncate">
                          {fx.desc}
                        </div>
                      </button>
                    ))}
                  </div>

                  {(project.playback.videoEffect || 'none') !== 'none' && (
                    <div className="flex flex-col gap-1 pt-1">
                      <div className="flex items-center justify-between text-[11px] text-[#5C5952] dark:text-[#9CA3AF]">
                        <span>Effect Intensity</span>
                        <span className="font-mono-tabular">
                          {Math.round((project.playback.videoEffectIntensity ?? 0.6) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={project.playback.videoEffectIntensity ?? 0.6}
                        onChange={(e) =>
                          updatePlayback(
                            { videoEffectIntensity: Number(e.target.value) },
                            {
                              label: 'Video effect intensity',
                              coalesceKey: 'playback.videoEffectIntensity',
                            }
                          )
                        }
                        aria-label="Video effect intensity"
                        className="studio-slider"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Hand Color Selection */}
              {project.playback.handStyle !== 'none' && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#1A1916]">Hand Color</span>
                    <span className="font-mono-tabular text-[11px] text-[#5C5952] uppercase">
                      {!project.playback.handColor || project.playback.handColor === 'original'
                        ? 'Original'
                        : project.playback.handColor}
                    </span>
                  </div>
                  <div className="flex items-center flex-wrap gap-1.5">
                    {HAND_COLOR_SWATCHES.map((swatch) => {
                      const activeVal = project.playback.handColor || 'original';
                      const isSelected =
                        swatch.value === 'original'
                          ? activeVal === 'original'
                          : activeVal.toLowerCase() === swatch.value.toLowerCase();

                      if (swatch.value === 'original') {
                        return (
                          <button
                            key={swatch.id}
                            type="button"
                            title={swatch.label}
                            onClick={() =>
                              updatePlayback(
                                { handColor: 'original' },
                                { label: 'Hand color', coalesceKey: 'playback.handColor' }
                              )
                            }
                            className={`h-7 px-2.5 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                              isSelected
                                ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1E40AF]'
                                : 'border-[#DED8CC] bg-[#FAF8F3] text-[#1A1916] hover:border-[#B5AFA2]'
                            }`}
                          >
                            Original
                          </button>
                        );
                      }

                      const isLightSwatch =
                        swatch.value.toLowerCase() === '#f6d3b8' ||
                        swatch.value.toLowerCase() === '#e4b28a';
                      return (
                        <button
                          key={swatch.id}
                          type="button"
                          title={swatch.label}
                          aria-label={`Set hand color to ${swatch.label}`}
                          onClick={() =>
                            updatePlayback(
                              { handColor: swatch.value },
                              { label: 'Hand color', coalesceKey: 'playback.handColor' }
                            )
                          }
                          className={`w-7 h-7 rounded-md border flex items-center justify-center transition-transform cursor-pointer ${
                            isSelected
                              ? 'border-[#2563EB] ring-2 ring-[#2563EB]/25 scale-105'
                              : 'border-[#DED8CC] hover:scale-105'
                          }`}
                          style={{ backgroundColor: swatch.value }}
                        >
                          {isSelected && (
                            <Check
                              className={`w-3.5 h-3.5 ${
                                isLightSwatch ? 'text-[#1A1916]' : 'text-white'
                              }`}
                            />
                          )}
                        </button>
                      );
                    })}

                    <label
                      title="Pick custom hand color"
                      className="inline-flex items-center gap-1.5 h-7 px-2 rounded-md border border-[#DED8CC] bg-[#FAF8F3] hover:border-[#B5AFA2] text-[11px] font-medium text-[#1A1916] cursor-pointer"
                    >
                      <input
                        type="color"
                        aria-label="Custom hand color"
                        value={
                          project.playback.handColor &&
                          /^#[0-9a-fA-F]{6}$/.test(project.playback.handColor)
                            ? project.playback.handColor
                            : '#E4B28A'
                        }
                        onChange={(e) =>
                          updatePlayback(
                            { handColor: e.target.value.toUpperCase() },
                            { label: 'Hand color', coalesceKey: 'playback.handColor' }
                          )
                        }
                        className="w-4 h-4 p-0 border-0 bg-transparent rounded cursor-pointer"
                      />
                      <span>Custom</span>
                    </label>
                  </div>
                </div>
              )}

              {/* Hand Length Slider */}
              {project.playback.handStyle !== 'none' && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#1A1916]">Hand Length</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular text-[#5C5952]">
                        {(project.playback.handSize ?? 1).toFixed(2)}×
                      </span>
                      {(project.playback.handSize ?? 1) !== 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            updatePlayback(
                              { handSize: 1 },
                              { label: 'Reset hand length', coalesceKey: 'playback.handSize' }
                            )
                          }
                          className="text-[11px] font-medium text-[#2563EB] hover:underline cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0.6}
                    max={2.5}
                    step={0.05}
                    value={project.playback.handSize ?? 1}
                    onChange={(e) =>
                      updatePlayback(
                        { handSize: Number(e.target.value) },
                        { label: 'Hand length', coalesceKey: 'playback.handSize' }
                      )
                    }
                    aria-label="Hand length"
                    className="studio-slider"
                  />
                  <div className="flex items-center justify-between text-[10px] text-[#7A756C]">
                    <span>Compact</span>
                    <span>Default (1.0×)</span>
                    <span>Long (2.5×)</span>
                  </div>
                </div>
              )}

              {/* Hand-Tracking Camera Zoom & Pan */}
              <div className="p-3 rounded-xl border border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#1B1F28] flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
                    Hand-Tracking Camera
                  </span>
                  <span className="text-[11px] text-[#5C5952] dark:text-[#9CA3AF]">
                    Zoom &amp; pan
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'off', label: 'Off' },
                      { id: 'subtle', label: 'Subtle' },
                      { id: 'cinematic', label: 'Cinematic' },
                    ] as Array<{ id: CameraMotionMode; label: string }>
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() =>
                        updatePlayback(
                          { cameraMotion: mode.id },
                          { label: 'Hand-tracking camera', coalesceKey: 'playback.cameraMotion' }
                        )
                      }
                      className={`py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                        (project.playback.cameraMotion || 'off') === mode.id
                          ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/40 text-[#1E40AF] dark:text-blue-300'
                          : 'border-[#DED8CC] dark:border-[#2E3440] bg-white dark:bg-[#14171D] text-[#1A1916] dark:text-zinc-200 hover:bg-[#F3F0E8] dark:hover:bg-[#232833]'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Spray Paint Cup & Per-Object Paint Colors */}
              <ObjectColorPicker
                paintTool={project.playback.paintTool || 'brush'}
                colorOrder={project.settings.colorOrder}
                drawingStyle={project.settings.style}
                subjects={plan?.subjects || []}
                plan={plan}
                objectColors={project.settings.objectColors || {}}
                highlightedObjectId={highlightedObjectId}
                pickObjectOnCanvas={pickObjectOnCanvas}
                onHighlightObject={setHighlightedObjectId}
                onTogglePickObjectOnCanvas={() => setPickObjectOnCanvas((v) => !v)}
                onPreviewObjectSpray={handlePreviewObjectSpray}
                onAutoVaryColors={handleAutoVaryObjectColors}
                onChangePaintTool={(tool: PaintTool) =>
                  updatePlayback({ paintTool: tool }, { label: 'Painting tool' })
                }
                onEnableSpraySequence={handleEnableSpraySequence}
                onSetObjectColor={handleSetObjectColor}
                onResetAllColors={handleResetObjectColors}
              />

              {/* Whiteboard Templates & Surface Textures */}
              {project.playback.surface !== 'transparent' && (
                <div className="p-3 rounded-xl border border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#1B1F28] flex flex-col gap-3">
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
                        Whiteboard &amp; Ledger Templates
                      </span>
                      <span className="text-[11px] text-[#5C5952] dark:text-[#9CA3AF]">
                        {LEDGER_BOOK_OPTIONS.find(
                          (o) => o.id === (project.playback.ledgerStyle || 'plain')
                        )?.label || 'Plain Sheet'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {LEDGER_BOOK_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          title={opt.desc}
                          onClick={() =>
                            updatePlayback(
                              { ledgerStyle: opt.id as LedgerBookStyle },
                              { label: `Template: ${opt.label}` }
                            )
                          }
                          className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                            (project.playback.ledgerStyle || 'plain') === opt.id
                              ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/60'
                              : 'border-[#DED8CC] dark:border-[#2E3440] bg-white dark:bg-[#14171D] hover:border-[#B5AFA2] dark:hover:border-[#4B5563]'
                          }`}
                        >
                          <div className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA] truncate">
                            {opt.label}
                          </div>
                          <div className="text-[10px] text-[#5C5952] dark:text-[#9CA3AF] truncate">
                            {opt.desc}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {(project.playback.ledgerStyle || 'plain') !== 'plain' && (
                    <div className="flex flex-col gap-2 pt-2 border-t border-[#EAE6DC] dark:border-[#2A303B]">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
                          Template Line Color
                        </span>
                        <span className="font-mono-tabular text-[#5C5952] dark:text-[#9CA3AF] uppercase">
                          {project.playback.templateLineColor || 'Auto'}
                        </span>
                      </div>
                      <div className="flex items-center flex-wrap gap-1.5">
                        {WHITEBOARD_TEMPLATE_COLOR_SWATCHES.map((sw) => {
                          const cur = project.playback.templateLineColor || 'auto';
                          const selected =
                            sw.value === 'auto'
                              ? cur === 'auto'
                              : cur.toLowerCase() === sw.value.toLowerCase();
                          if (sw.value === 'auto') {
                            return (
                              <button
                                key={sw.id}
                                type="button"
                                onClick={() =>
                                  updatePlayback(
                                    { templateLineColor: 'auto' },
                                    { label: 'Template line color', coalesceKey: 'playback.templateLineColor' }
                                  )
                                }
                                className={`h-6 px-2 rounded-md border text-[10px] font-medium cursor-pointer ${
                                  selected
                                    ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/60 text-[#1E40AF] dark:text-blue-300'
                                    : 'border-[#DED8CC] dark:border-[#2E3440] bg-white dark:bg-[#14171D] text-[#1A1916] dark:text-[#D1D5DB]'
                                }`}
                              >
                                Auto
                              </button>
                            );
                          }
                          return (
                            <button
                              key={sw.id}
                              type="button"
                              title={sw.label}
                              aria-label={`Template line color ${sw.label}`}
                              onClick={() =>
                                updatePlayback(
                                  { templateLineColor: sw.value },
                                  { label: 'Template line color', coalesceKey: 'playback.templateLineColor' }
                                )
                              }
                              className={`w-6 h-6 rounded-md border transition-transform cursor-pointer ${
                                selected
                                  ? 'border-[#2563EB] ring-2 ring-[#2563EB]/30 scale-105'
                                  : 'border-[#DED8CC] dark:border-[#2E3440] hover:scale-105'
                              }`}
                              style={{ backgroundColor: sw.value }}
                            />
                          );
                        })}
                        <input
                          type="color"
                          aria-label="Custom template line color"
                          value={
                            project.playback.templateLineColor &&
                            /^#[0-9a-fA-F]{6}$/.test(project.playback.templateLineColor)
                              ? project.playback.templateLineColor
                              : '#2563EB'
                          }
                          onChange={(e) =>
                            updatePlayback(
                              { templateLineColor: e.target.value.toUpperCase() },
                              { label: 'Template line color', coalesceKey: 'playback.templateLineColor' }
                            )
                          }
                          className="w-6 h-6 p-0 border border-[#DED8CC] dark:border-[#2E3440] rounded bg-transparent cursor-pointer"
                        />
                      </div>

                      <div className="flex flex-col gap-1 pt-1">
                        <div className="flex items-center justify-between text-[11px] text-[#5C5952] dark:text-[#9CA3AF]">
                          <span>Line Strength</span>
                          <span className="font-mono-tabular">
                            {Math.round((project.playback.templateLineOpacity ?? 0.75) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.2}
                          max={1}
                          step={0.05}
                          value={project.playback.templateLineOpacity ?? 0.75}
                          onChange={(e) =>
                            updatePlayback(
                              { templateLineOpacity: Number(e.target.value) },
                              { label: 'Template line opacity', coalesceKey: 'playback.templateLineOpacity' }
                            )
                          }
                          aria-label="Template line opacity"
                          className="studio-slider"
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col gap-2 pt-2 border-t border-[#EAE6DC] dark:border-[#2A303B]">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
                        Surface Texture
                      </span>
                      <span className="text-[11px] text-[#5C5952] dark:text-[#9CA3AF]">
                        {SURFACE_TEXTURE_OPTIONS.find(
                          (t) => t.id === (project.playback.surfaceTexture || 'smooth')
                        )?.label || 'Smooth Matte'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {SURFACE_TEXTURE_OPTIONS.map((tex) => (
                        <button
                          key={tex.id}
                          type="button"
                          title={tex.desc}
                          onClick={() =>
                            updatePlayback(
                              { surfaceTexture: tex.id as SurfaceTexture },
                              { label: `Surface texture: ${tex.label}` }
                            )
                          }
                          className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                            (project.playback.surfaceTexture || 'smooth') === tex.id
                              ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/60'
                              : 'border-[#DED8CC] dark:border-[#2E3440] bg-white dark:bg-[#14171D] hover:border-[#B5AFA2] dark:hover:border-[#4B5563]'
                          }`}
                        >
                          <div className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA] truncate">
                            {tex.label}
                          </div>
                          <div className="text-[10px] text-[#5C5952] dark:text-[#9CA3AF] truncate">
                            {tex.desc}
                          </div>
                        </button>
                      ))}
                    </div>

                    {(project.playback.surfaceTexture || 'smooth') !== 'smooth' && (
                      <div className="flex flex-col gap-1 pt-1">
                        <div className="flex items-center justify-between text-[11px] text-[#5C5952] dark:text-[#9CA3AF]">
                          <span>Texture Grain Depth</span>
                          <span className="font-mono-tabular">
                            {Math.round((project.playback.surfaceTextureIntensity ?? 0.55) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={1}
                          step={0.05}
                          value={project.playback.surfaceTextureIntensity ?? 0.55}
                          onChange={(e) =>
                            updatePlayback(
                              { surfaceTextureIntensity: Number(e.target.value) },
                              {
                                label: 'Surface texture intensity',
                                coalesceKey: 'playback.surfaceTextureIntensity',
                              }
                            )
                          }
                          aria-label="Surface texture intensity"
                          className="studio-slider"
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Pen Ink Color Selection */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#1A1916]">Pen Ink Color</span>
                  <span className="font-mono-tabular text-[11px] text-[#5C5952] uppercase">
                    {!project.settings.inkColor || project.settings.inkColor === 'original'
                      ? 'Original'
                      : project.settings.inkColor === 'auto'
                      ? 'Auto'
                      : project.settings.inkColor}
                  </span>
                </div>
                <div className="flex items-center flex-wrap gap-1.5">
                  {INK_COLOR_SWATCHES.map((swatch) => {
                    const activeVal = project.settings.inkColor || 'original';
                    const isSelected =
                      swatch.value === 'original' || swatch.value === 'auto'
                        ? activeVal === swatch.value
                        : activeVal.toLowerCase() === swatch.value.toLowerCase();

                    if (swatch.value === 'original' || swatch.value === 'auto') {
                      return (
                        <button
                          key={swatch.id}
                          type="button"
                          title={swatch.label}
                          onClick={() =>
                            updateSettings(
                              { inkColor: swatch.value },
                              { label: 'Pen ink color', coalesceKey: 'settings.inkColor' }
                            )
                          }
                          className={`h-7 px-2.5 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                            isSelected
                              ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1E40AF]'
                              : 'border-[#DED8CC] bg-[#FAF8F3] text-[#1A1916] hover:border-[#B5AFA2]'
                          }`}
                        >
                          {swatch.value === 'original' ? 'Original' : 'Auto'}
                        </button>
                      );
                    }

                    const isLightSwatch = swatch.value.toLowerCase() === '#f3f4f6';
                    return (
                      <button
                        key={swatch.id}
                        type="button"
                        title={swatch.label}
                        aria-label={`Set pen ink color to ${swatch.label}`}
                        onClick={() =>
                          updateSettings(
                            { inkColor: swatch.value },
                            { label: 'Pen ink color', coalesceKey: 'settings.inkColor' }
                          )
                        }
                        className={`w-7 h-7 rounded-md border flex items-center justify-center transition-transform cursor-pointer ${
                          isSelected
                            ? 'border-[#2563EB] ring-2 ring-[#2563EB]/25 scale-105'
                            : 'border-[#DED8CC] hover:scale-105'
                        }`}
                        style={{ backgroundColor: swatch.value }}
                      >
                        {isSelected && (
                          <Check
                            className={`w-3.5 h-3.5 ${
                              isLightSwatch ? 'text-[#1A1916]' : 'text-white'
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}

                  <label
                    title="Pick custom pen ink color"
                    className="inline-flex items-center gap-1.5 h-7 px-2 rounded-md border border-[#DED8CC] bg-[#FAF8F3] hover:border-[#B5AFA2] text-[11px] font-medium text-[#1A1916] cursor-pointer"
                  >
                    <input
                      type="color"
                      aria-label="Custom pen ink color"
                      value={
                        project.settings.inkColor &&
                        /^#[0-9a-fA-F]{6}$/.test(project.settings.inkColor)
                          ? project.settings.inkColor
                          : resolveStrokeColor(project.settings, project.playback.surface)
                      }
                      onChange={(e) =>
                        updateSettings(
                          { inkColor: e.target.value.toUpperCase() },
                          { label: 'Pen ink color', coalesceKey: 'settings.inkColor' }
                        )
                      }
                      className="w-4 h-4 p-0 border-0 bg-transparent rounded cursor-pointer"
                    />
                    <span>Custom</span>
                  </label>
                </div>
              </div>

              {/* Stroke Strategy */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold text-[#1A1916]">Stroke Order Strategy</label>
                {(() => {
                  const strategies: Array<{
                    id: StrokeStrategy;
                    label: string;
                    hint: string;
                  }> = [
                    {
                      id: 'step-by-step',
                      label: 'Step by Step',
                      hint: 'Draws object by object: main outlines first, then secondary contours, then fine details.',
                    },
                    {
                      id: 'cohesion',
                      label: 'By Object',
                      hint: 'Completes every stroke and detail of each object before moving to the next object.',
                    },
                    {
                      id: 'nearest-path',
                      label: 'Nearest Path',
                      hint: 'Follows the shortest continuous pen path from stroke to nearest stroke across the board.',
                    },
                    {
                      id: 'spiral',
                      label: 'Spiral',
                      hint: 'Orbits clockwise around the center from inside out in a continuous spiral sweep.',
                    },
                    {
                      id: 'sweep',
                      label: 'Top to Bottom',
                      hint: 'Sweeps cleanly top-to-bottom across horizontal bands, left to right.',
                    },
                    {
                      id: 'bottom-up',
                      label: 'Bottom Up',
                      hint: 'Builds upward from the ground/foundation toward the top of the scene.',
                    },
                    {
                      id: 'left-to-right',
                      label: 'Left to Right',
                      hint: 'Draws across vertical columns from left to right in natural reading order.',
                    },
                    {
                      id: 'right-to-left',
                      label: 'Right to Left',
                      hint: 'Draws across vertical columns from right to left across the board.',
                    },
                    {
                      id: 'center-out',
                      label: 'Center Out',
                      hint: 'Starts at the focal center of the illustration and radiates outward toward the edges.',
                    },
                    {
                      id: 'outside-in',
                      label: 'Outside In',
                      hint: 'Draws outer perimeter and framing strokes first, working inward to the center.',
                    },
                    {
                      id: 'diagonal',
                      label: 'Diagonal',
                      hint: 'Sweeps diagonally from the top-left corner toward the bottom-right corner.',
                    },
                    {
                      id: 'organic',
                      label: 'Organic Scatter',
                      hint: 'Playful seeded scatter across the board (change Brush Seed to vary order).',
                    },
                    {
                      id: 'detail',
                      label: 'Outlines First',
                      hint: 'Draws longest structural outlines across the illustration first, then fine details.',
                    },
                    {
                      id: 'fine-to-bold',
                      label: 'Details First',
                      hint: 'Draws small accents and fine details first, saving major outlines for the reveal.',
                    },
                  ];
                  const activeStrategy =
                    strategies.find((s) => s.id === project.settings.strategy) || strategies[0];
                  return (
                    <>
                      <div className="grid grid-cols-2 gap-1 p-1 bg-[#F2EFE8] rounded-lg">
                        {strategies.map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            title={st.hint}
                            onClick={() =>
                              updateSettings(
                                { strategy: st.id },
                                { label: `Stroke order: ${st.label}` }
                              )
                            }
                            className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                              project.settings.strategy === st.id
                                ? 'bg-white text-[#1A1916] shadow-xs'
                                : 'text-[#5C5952] hover:text-[#1A1916]'
                            }`}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>
                      <p className="text-[11px] text-[#5C5952] leading-relaxed">
                        {activeStrategy.hint}
                      </p>
                    </>
                  );
                })()}
              </div>

              {/* Brush Size & Swing */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#1A1916]">Stroke & Brush Size</span>
                  <span className="font-mono-tabular text-[#5C5952]">
                    {project.settings.brush.size.toFixed(2)}×
                  </span>
                </div>
                <input
                  type="range"
                  min={0.65}
                  max={1.65}
                  step={0.05}
                  value={project.settings.brush.size}
                  onChange={(e) =>
                    updateBrush(
                      { size: Number(e.target.value) },
                      { label: 'Brush size', coalesceKey: 'brush.size' }
                    )
                  }
                  className="studio-slider"
                />
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#1A1916]">Colour Sweep Swing</span>
                  <span className="font-mono-tabular text-[#5C5952]">
                    {project.settings.brush.swing.toFixed(2)}×
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.1}
                  value={project.settings.brush.swing}
                  onChange={(e) =>
                    updateBrush(
                      { swing: Number(e.target.value) },
                      { label: 'Colour sweep swing', coalesceKey: 'brush.swing' }
                    )
                  }
                  className="studio-slider"
                />
              </div>

              <button
                type="button"
                onClick={() =>
                  updateBrush(
                    { seed: Math.floor(Math.random() * 999) + 1 },
                    { label: 'Sweep pattern' }
                  )
                }
                className="w-full py-2 px-3 rounded-lg border border-[#DED8CC] bg-[#FAF8F3] hover:bg-[#EFECE4] text-xs font-medium text-[#1A1916] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Randomize Sweep Pattern</span>
              </button>

              {/* Saved Presets Organized by Named Categories */}
              <div className="pt-3 border-t border-[#EAE6DC] flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#1A1916]">Style Presets</span>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowCategoryForm((v) => !v);
                        setShowPresetForm(false);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#5C5952] hover:text-[#1A1916] cursor-pointer"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      <span>New Category</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowPresetForm((v) => !v);
                        setShowCategoryForm(false);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                      <span>Save Current</span>
                    </button>
                  </div>
                </div>

                {showCategoryForm && (
                  <div className="p-2.5 rounded-lg border border-[#DED8CC] bg-[#FAF8F3] flex items-center gap-1.5">
                    <input
                      type="text"
                      value={categoryNameDraft}
                      onChange={(e) => setCategoryNameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleCreateCategorySubmit();
                        if (e.key === 'Escape') setShowCategoryForm(false);
                      }}
                      placeholder="Category name (e.g. Client Brand)..."
                      aria-label="New preset category name"
                      className="flex-1 min-w-0 h-8 px-2.5 text-xs bg-white border border-[#DED8CC] rounded-md"
                    />
                    <button
                      type="button"
                      onClick={handleCreateCategorySubmit}
                      className="h-8 px-3 rounded-md bg-[#1A1916] text-white text-xs font-medium cursor-pointer shrink-0"
                    >
                      Add
                    </button>
                  </div>
                )}

                {showPresetForm && (
                  <div className="p-2.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF]/60 flex flex-col gap-2">
                    <input
                      type="text"
                      value={presetNameDraft}
                      onChange={(e) => setPresetNameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSavePreset();
                      }}
                      placeholder="Preset name..."
                      aria-label="New preset name"
                      className="h-8 px-2.5 text-xs bg-white border border-[#DED8CC] rounded-md"
                    />
                    <div className="flex items-center gap-1.5">
                      <select
                        value={isCreatingInlineCatInSave ? '__new__' : presetCategoryDraft}
                        onChange={(e) => {
                          if (e.target.value === '__new__') {
                            setIsCreatingInlineCatInSave(true);
                          } else {
                            setIsCreatingInlineCatInSave(false);
                            setPresetCategoryDraft(e.target.value);
                          }
                        }}
                        aria-label="Preset category"
                        className="flex-1 min-w-0 h-8 px-2 text-xs bg-white border border-[#DED8CC] rounded-md text-[#1A1916]"
                      >
                        {presetCategories.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                        <option value="__new__">+ New category...</option>
                      </select>
                      <button
                        type="button"
                        onClick={handleSavePreset}
                        className="h-8 px-3 rounded-md bg-[#1A1916] text-white text-xs font-medium cursor-pointer shrink-0"
                      >
                        Save
                      </button>
                    </div>
                    {isCreatingInlineCatInSave && (
                      <input
                        type="text"
                        value={newCategoryInlineDraft}
                        onChange={(e) => setNewCategoryInlineDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSavePreset();
                        }}
                        placeholder="New category name..."
                        aria-label="Inline new category name"
                        className="h-8 px-2.5 text-xs bg-white border border-[#DED8CC] rounded-md"
                      />
                    )}
                  </div>
                )}

                {/* Search & Category Filter */}
                <div className="grid grid-cols-[1fr_auto] gap-1.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#7A756C] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={presetSearch}
                      onChange={(e) => setPresetSearch(e.target.value)}
                      placeholder="Filter presets..."
                      aria-label="Filter presets"
                      className="w-full h-8 pl-7 pr-2.5 text-xs bg-[#FAF8F3] border border-[#DED8CC] rounded-md text-[#1A1916]"
                    />
                  </div>
                  <select
                    value={activePresetCategoryFilter}
                    onChange={(e) => setActivePresetCategoryFilter(e.target.value)}
                    aria-label="Filter by category"
                    className="h-8 px-2 text-xs bg-[#FAF8F3] border border-[#DED8CC] rounded-md text-[#1A1916] max-w-[132px]"
                  >
                    <option value="all">
                      All ({customPresets.length + BUILTIN_PRESETS.length})
                    </option>
                    {presetCategories.map((cat) => {
                      const count = customPresets.filter(
                        (p) => (p.category || DEFAULT_PRESET_CATEGORY) === cat
                      ).length;
                      return (
                        <option key={cat} value={cat}>
                          {cat} ({count})
                        </option>
                      );
                    })}
                    <option value="Built-in">Built-in ({BUILTIN_PRESETS.length})</option>
                  </select>
                </div>

                {/* Grouped Category Lists */}
                <div className="flex flex-col gap-2">
                  {groupedPresetSections.length === 0 ? (
                    <p className="text-xs text-[#5C5952] py-2 text-center border border-dashed border-[#DED8CC] rounded-lg">
                      No matching presets found.
                    </p>
                  ) : (
                    groupedPresetSections.map((section) => {
                      const isCollapsed = Boolean(collapsedCategories[section.category]);
                      const isDefaultGeneral = section.category === DEFAULT_PRESET_CATEGORY;
                      const isEditingThisCat = renamingCategory === section.category;

                      return (
                        <div
                          key={section.category}
                          className="border border-[#EAE6DC] rounded-lg overflow-hidden bg-white"
                        >
                          <div className="px-2.5 py-2 bg-[#FAF8F3] flex items-center justify-between gap-2">
                            {isEditingThisCat ? (
                              <div className="flex items-center gap-1 flex-1 min-w-0">
                                <input
                                  type="text"
                                  value={renameCategoryDraft}
                                  onChange={(e) => setRenameCategoryDraft(e.target.value)}
                                  onBlur={() => commitCategoryRename(section.category)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') commitCategoryRename(section.category);
                                    if (e.key === 'Escape') {
                                      setRenamingCategory(null);
                                      setRenameCategoryDraft('');
                                    }
                                  }}
                                  autoFocus
                                  aria-label="Rename category"
                                  className="flex-1 min-w-0 h-6 px-2 text-xs bg-white border border-[#2563EB] rounded"
                                />
                                <button
                                  type="button"
                                  onClick={() => commitCategoryRename(section.category)}
                                  aria-label="Confirm category rename"
                                  className="p-1 text-[#1A1916] cursor-pointer"
                                >
                                  <Check className="w-3 h-3" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setCollapsedCategories((prev) => ({
                                    ...prev,
                                    [section.category]: !isCollapsed,
                                  }))
                                }
                                className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer flex-1"
                              >
                                {isCollapsed ? (
                                  <ChevronRight className="w-3.5 h-3.5 text-[#7A756C] shrink-0" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5 text-[#7A756C] shrink-0" />
                                )}
                                <Folder className="w-3.5 h-3.5 text-[#5C5952] shrink-0" />
                                <span className="text-xs font-semibold text-[#1A1916] truncate">
                                  {section.category}
                                </span>
                                <span className="text-[11px] font-mono-tabular text-[#7A756C] shrink-0">
                                  · {section.presets.length}
                                </span>
                              </button>
                            )}

                            {!section.isBuiltin && !isDefaultGeneral && !isEditingThisCat && (
                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRenamingCategory(section.category);
                                    setRenameCategoryDraft(section.category);
                                  }}
                                  aria-label={`Rename category ${section.category}`}
                                  className="p-1 rounded text-[#7A756C] hover:text-[#1A1916] cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (activePresetCategoryFilter === section.category) {
                                      setActivePresetCategoryFilter('all');
                                    }
                                    onDeletePresetCategory(section.category);
                                  }}
                                  aria-label={`Delete category ${section.category}`}
                                  className="p-1 rounded text-[#7A756C] hover:text-[#DC2626] cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>

                          {!isCollapsed && (
                            <div className="p-2 flex flex-col gap-1.5 border-t border-[#EAE6DC]">
                              {section.presets.length === 0 ? (
                                <p className="text-[11px] text-[#7A756C] px-1 py-1">
                                  No presets in {section.category}. Save or move a preset here.
                                </p>
                              ) : (
                                section.presets.map((preset) => (
                                  <div
                                    key={preset.id}
                                    className="flex items-center gap-1"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => applyPreset(preset)}
                                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-md border border-[#DED8CC] bg-[#FAF8F3] hover:bg-[#EFECE4] text-left transition-colors cursor-pointer"
                                    >
                                      <div className="text-xs font-medium text-[#1A1916] truncate">
                                        {preset.name}
                                      </div>
                                      <div className="text-[10px] text-[#5C5952] truncate">
                                        {preset.settings.style} · {preset.surface}
                                      </div>
                                    </button>
                                    {!section.isBuiltin && (
                                      <>
                                        <select
                                          value={preset.category || DEFAULT_PRESET_CATEGORY}
                                          onChange={(e) =>
                                            onUpdateCustomPreset({
                                              ...preset,
                                              category: e.target.value,
                                            })
                                          }
                                          aria-label={`Move ${preset.name} to category`}
                                          title="Move to category"
                                          className="h-8 px-1.5 text-[11px] bg-white border border-[#DED8CC] rounded-md text-[#5C5952] max-w-[84px] cursor-pointer shrink-0"
                                        >
                                          {presetCategories.map((cat) => (
                                            <option key={cat} value={cat}>
                                              {cat}
                                            </option>
                                          ))}
                                        </select>
                                        <button
                                          type="button"
                                          onClick={() => onDeleteCustomPreset(preset.id)}
                                          aria-label={`Delete preset ${preset.name}`}
                                          className="p-1.5 rounded-md text-[#7A756C] hover:text-[#DC2626] cursor-pointer shrink-0"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </>
                                    )}
                                  </div>
                                ))
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </>
          )}

          {editorMode === 'pro' && inspectorTab === 'export' && (
            <>
              {exportedVideoClip && (
                <div className="p-3 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] flex flex-col gap-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#1E40AF] truncate">
                        Video Ready · {exportedVideoClip.fileName}
                      </div>
                      <div className="text-[11px] text-[#3B82F6] font-mono-tabular mt-0.5">
                        {formatBytes(exportedVideoClip.bytes)} · {exportedVideoClip.resolution} ·{' '}
                        {exportedVideoClip.fps}fps ·{' '}
                        {exportedVideoClip.speed && Math.abs(exportedVideoClip.speed - 1) >= 0.01
                          ? `${exportedVideoClip.speed}× · `
                          : ''}
                        {exportedVideoClip.quality === 'standard'
                          ? 'Standard Video'
                          : 'High Quality'}
                        {exportedVideoClip.hasMusic ? ' · Audio' : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setExportedVideoClip(null)}
                      aria-label="Dismiss exported video preview"
                      className="p-1 rounded-md text-[#3B82F6] hover:bg-white/70 cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <video
                    key={exportedVideoClip.downloadUrl}
                    src={exportedVideoClip.downloadUrl}
                    controls
                    playsInline
                    preload="metadata"
                    style={{
                      aspectRatio: `${activePaperWidth} / ${activePaperHeight}`,
                    }}
                    className="w-full max-h-[380px] rounded-lg border border-[#BFDBFE] bg-[#FAF8F3] object-cover block mx-auto"
                  />
                  <div
                    className={`grid gap-1.5 ${
                      canShareVideoFile(
                        exportedVideoClip.blob,
                        exportedVideoClip.fileName,
                        exportedVideoClip.mimeType
                      )
                        ? 'grid-cols-2'
                        : 'grid-cols-1'
                    }`}
                  >
                    {canShareVideoFile(
                      exportedVideoClip.blob,
                      exportedVideoClip.fileName,
                      exportedVideoClip.mimeType
                    ) && (
                      <button
                        type="button"
                        onClick={handleShareExportedVideo}
                        className="py-2 px-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Share Video</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        downloadBlob(exportedVideoClip.blob, exportedVideoClip.fileName)
                      }
                      className="py-2 px-2.5 rounded-lg border border-[#BFDBFE] bg-white hover:bg-[#F8FAFC] text-[#1A1916] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Save Video Copy</span>
                    </button>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setYoutubeKitOpen(true)}
                className="w-full py-2.5 px-3 rounded-xl border border-[#BFDBFE] dark:border-blue-800 bg-[#EFF6FF] dark:bg-blue-950/40 hover:bg-[#DBEAFE] dark:hover:bg-blue-950/70 text-[#1D4ED8] dark:text-blue-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>YouTube Title, Description &amp; Thumbnail Kit</span>
              </button>

              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold text-[#1A1916]">Export Format</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      {
                        id: 'mp4',
                        label: 'MP4 Video',
                        desc: mp4Supported ? 'Standard .mp4 video' : 'Browser video fallback',
                      },
                      { id: 'webm', label: 'WebM Video', desc: 'VP9 / alpha channel' },
                      { id: 'png', label: 'PNG Frames (.zip)', desc: 'Frame sequence' },
                      { id: 'layers-zip', label: 'Layered Clips (.zip)', desc: 'fg-0 + bg-0' },
                    ] as const
                  ).map((fmt) => (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() => setExportFormat(fmt.id)}
                      className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                        exportFormat === fmt.id
                          ? 'border-[#2563EB] bg-[#EFF6FF]'
                          : 'border-[#DED8CC] bg-[#FAF8F3] hover:border-[#B5AFA2]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#1A1916]">{fmt.label}</div>
                      <div className="text-[10px] text-[#5C5952]">{fmt.desc}</div>
                    </button>
                  ))}
                </div>
                {exportFormat === 'mp4' && !mp4Supported && (
                  <p className="text-[11px] text-[#7A5915] bg-[#FEF8EC] border border-[#F3DFAF] rounded-lg px-2.5 py-1.5 leading-snug">
                    This browser does not expose an MP4 video encoder, so it will fall back to{' '}
                    <span className="font-mono">.webm</span> video.
                  </p>
                )}
                {exportFormat === 'mp4' && project.playback.surface === 'transparent' && (
                  <p className="text-[11px] text-[#5C5952] bg-[#FAF8F3] border border-[#DED8CC] rounded-lg px-2.5 py-1.5 leading-snug">
                    MP4 video exports with a solid white backdrop. Choose WebM to keep alpha
                    transparency.
                  </p>
                )}
              </div>

              <div className="p-3 rounded-lg border border-[#DED8CC] bg-[#FAF8F3] flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#1A1916]">
                      Full-Width Paper Canvas
                    </div>
                    <div className="text-[11px] text-[#5C5952]">
                      100% edge-to-edge drawing paper · zero dark spaces
                    </div>
                  </div>
                  <span className="font-mono-tabular text-xs font-semibold text-[#1E40AF] shrink-0">
                    {activePaperWidth} × {activePaperHeight} · {resolvedPaperDims.aspect}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {CANVAS_ASPECT_OPTIONS.map((opt) => {
                    const active =
                      (project.settings.canvasAspect || '9:16') === opt.id &&
                      !project.settings.customPaperWidth;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          updateSettings(
                            { canvasAspect: opt.id as CanvasAspectMode, customPaperWidth: undefined },
                            { label: `Video format: ${opt.id}` }
                          )
                        }
                        className={`py-1.5 rounded-md border text-[11px] font-mono-tabular font-medium transition-colors cursor-pointer ${
                          active
                            ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1E40AF]'
                            : 'border-[#DED8CC] bg-white text-[#1A1916] hover:border-[#B5AFA2]'
                        }`}
                      >
                        {opt.id}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA]">Frame Rate</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {([15, 24, 30] as ExportFps[]).map((fps) => (
                    <button
                      key={fps}
                      type="button"
                      onClick={() => setExportFps(fps)}
                      className={`py-2 rounded-lg border text-xs font-mono-tabular font-medium transition-colors cursor-pointer ${
                        exportFps === fps
                          ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/60 text-[#1E40AF] dark:text-blue-300'
                          : 'border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#1B1F28] text-[#1A1916] dark:text-[#F1EFEA]'
                      }`}
                    >
                      {fps} fps
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3 rounded-xl border border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#1B1F28] flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Gauge className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                    <label className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
                      Video Speed
                    </label>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {Math.abs(normalizedExportSpeed - (project.playback.speed || 1)) >= 0.04 && (
                      <button
                        type="button"
                        onClick={() =>
                          setExportSpeed(normalizeExportSpeed(project.playback.speed || 1))
                        }
                        className="text-[11px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
                      >
                        Use preview ({project.playback.speed || 1}×)
                      </button>
                    )}
                    <span className="font-mono-tabular text-xs font-semibold text-[#1E40AF] dark:text-blue-300">
                      {normalizedExportSpeed}× · {formatTimeDisplay(exportDurationSec)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { value: 0.5, label: '0.5×', hint: 'Slower' },
                      { value: 0.75, label: '0.75×', hint: 'Calm' },
                      { value: 1, label: '1×', hint: 'Normal' },
                      { value: 1.25, label: '1.25×', hint: 'Crisp' },
                      { value: 1.5, label: '1.5×', hint: 'Faster' },
                      { value: 2, label: '2×', hint: 'Quick' },
                    ] as const
                  ).map((sp) => {
                    const active = Math.abs(normalizedExportSpeed - sp.value) < 0.02;
                    return (
                      <button
                        key={sp.value}
                        type="button"
                        onClick={() => setExportSpeed(sp.value)}
                        className={`py-1.5 px-2 rounded-lg border text-center transition-colors cursor-pointer ${
                          active
                            ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/60 text-[#1E40AF] dark:text-blue-300'
                            : 'border-[#DED8CC] dark:border-[#2E3440] bg-white dark:bg-[#14171D] text-[#1A1916] dark:text-[#F1EFEA] hover:border-[#B5AFA2] dark:hover:border-[#4B5563]'
                        }`}
                      >
                        <div className="text-xs font-mono-tabular font-semibold">{sp.label}</div>
                        <div className="text-[10px] text-[#5C5952] dark:text-[#9CA3AF]">
                          {sp.hint}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-col gap-1 pt-0.5">
                  <div className="flex items-center justify-between text-[11px] text-[#5C5952] dark:text-[#9CA3AF]">
                    <span>Custom export speed</span>
                    <span className="font-mono-tabular">0.25× – 4×</span>
                  </div>
                  <input
                    type="range"
                    min={0.25}
                    max={4}
                    step={0.05}
                    value={normalizedExportSpeed}
                    onChange={(e) => setExportSpeed(Number(e.target.value))}
                    aria-label="Export video speed"
                    className="studio-slider"
                  />
                </div>
              </div>

              {(exportFormat === 'webm' || exportFormat === 'mp4') && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-[#1A1916]">Video Quality</label>
                    <span className="text-[11px] font-mono-tabular text-[#5C5952]">
                      Est. ~{formatBytes(estimatedVideoBytes)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        {
                          id: 'standard',
                          label: 'Standard Video',
                          desc: 'Compact file, fast export',
                        },
                        {
                          id: 'high',
                          label: 'High Quality',
                          desc: 'Higher bitrate detail',
                        },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setExportQuality(opt.id)}
                        className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          exportQuality === opt.id
                            ? 'border-[#2563EB] bg-[#EFF6FF]'
                            : 'border-[#DED8CC] bg-[#FAF8F3] hover:border-[#B5AFA2]'
                        }`}
                      >
                        <div className="text-xs font-semibold text-[#1A1916]">{opt.label}</div>
                        <div className="text-[10px] text-[#5C5952]">{opt.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold text-[#1A1916]">Background Surface</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'paper', label: 'Warm Paper' },
                      { id: 'wood', label: 'Wood Board' },
                      { id: 'whiteboard', label: 'Whiteboard' },
                      { id: 'chalkboard', label: 'Chalkboard' },
                      { id: 'transparent', label: 'Transparent' },
                      { id: 'colour', label: 'Custom Colour' },
                    ] as const
                  ).map((surf) => (
                    <button
                      key={surf.id}
                      type="button"
                      onClick={() =>
                        updatePlayback({ surface: surf.id as SurfaceStyle }, { label: 'Canvas surface' })
                      }
                      className={`py-2 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        project.playback.surface === surf.id
                          ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1E40AF]'
                          : 'border-[#DED8CC] bg-[#FAF8F3] text-[#1A1916]'
                      }`}
                    >
                      {surf.label}
                    </button>
                  ))}
                </div>
                {project.playback.surface === 'colour' && (
                  <div className="flex items-center gap-2 pt-1 text-xs">
                    <input
                      type="color"
                      value={customBgHex}
                      onChange={(e) => setCustomBgHex(e.target.value)}
                      className="h-7 w-10 rounded border border-[#DED8CC] cursor-pointer"
                    />
                    <span className="font-mono text-[#1A1916]">{customBgHex}</span>
                  </div>
                )}
              </div>

              {project.playback.surface !== 'transparent' && (
                <div className="flex flex-col gap-3 p-3 rounded-xl border border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#1B1F28]">
                  <div className="flex flex-col gap-2">
                    <label className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
                      Whiteboard &amp; Ledger Templates
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {LEDGER_BOOK_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          title={opt.desc}
                          onClick={() =>
                            updatePlayback(
                              { ledgerStyle: opt.id as LedgerBookStyle },
                              { label: `Template: ${opt.label}` }
                            )
                          }
                          className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                            (project.playback.ledgerStyle || 'plain') === opt.id
                              ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/60'
                              : 'border-[#DED8CC] dark:border-[#2E3440] bg-white dark:bg-[#14171D] hover:border-[#B5AFA2] dark:hover:border-[#4B5563]'
                          }`}
                        >
                          <div className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA] truncate">
                            {opt.label}
                          </div>
                          <div className="text-[10px] text-[#5C5952] dark:text-[#9CA3AF] truncate">
                            {opt.desc}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {(project.playback.ledgerStyle || 'plain') !== 'plain' && (
                    <div className="flex flex-col gap-2 pt-2 border-t border-[#EAE6DC] dark:border-[#2A303B]">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
                          Template Line Color &amp; Strength
                        </span>
                        <span className="font-mono-tabular text-[#5C5952] dark:text-[#9CA3AF]">
                          {Math.round((project.playback.templateLineOpacity ?? 0.75) * 100)}%
                        </span>
                      </div>
                      <div className="flex items-center flex-wrap gap-1.5">
                        {WHITEBOARD_TEMPLATE_COLOR_SWATCHES.map((sw) => {
                          const cur = project.playback.templateLineColor || 'auto';
                          const selected =
                            sw.value === 'auto'
                              ? cur === 'auto'
                              : cur.toLowerCase() === sw.value.toLowerCase();
                          if (sw.value === 'auto') {
                            return (
                              <button
                                key={sw.id}
                                type="button"
                                onClick={() =>
                                  updatePlayback(
                                    { templateLineColor: 'auto' },
                                    { label: 'Template line color', coalesceKey: 'playback.templateLineColor' }
                                  )
                                }
                                className={`h-6 px-2 rounded-md border text-[10px] font-medium cursor-pointer ${
                                  selected
                                    ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/60 text-[#1E40AF] dark:text-blue-300'
                                    : 'border-[#DED8CC] dark:border-[#2E3440] bg-white dark:bg-[#14171D] text-[#1A1916] dark:text-[#D1D5DB]'
                                }`}
                              >
                                Auto
                              </button>
                            );
                          }
                          return (
                            <button
                              key={sw.id}
                              type="button"
                              title={sw.label}
                              aria-label={`Template line color ${sw.label}`}
                              onClick={() =>
                                updatePlayback(
                                  { templateLineColor: sw.value },
                                  { label: 'Template line color', coalesceKey: 'playback.templateLineColor' }
                                )
                              }
                              className={`w-6 h-6 rounded-md border transition-transform cursor-pointer ${
                                selected
                                  ? 'border-[#2563EB] ring-2 ring-[#2563EB]/30 scale-105'
                                  : 'border-[#DED8CC] dark:border-[#2E3440] hover:scale-105'
                              }`}
                              style={{ backgroundColor: sw.value }}
                            />
                          );
                        })}
                        <input
                          type="color"
                          aria-label="Custom template line color"
                          value={
                            project.playback.templateLineColor &&
                            /^#[0-9a-fA-F]{6}$/.test(project.playback.templateLineColor)
                              ? project.playback.templateLineColor
                              : '#2563EB'
                          }
                          onChange={(e) =>
                            updatePlayback(
                              { templateLineColor: e.target.value.toUpperCase() },
                              { label: 'Template line color', coalesceKey: 'playback.templateLineColor' }
                            )
                          }
                          className="w-6 h-6 p-0 border border-[#DED8CC] dark:border-[#2E3440] rounded bg-transparent cursor-pointer"
                        />
                      </div>
                      <input
                        type="range"
                        min={0.2}
                        max={1}
                        step={0.05}
                        value={project.playback.templateLineOpacity ?? 0.75}
                        onChange={(e) =>
                          updatePlayback(
                            { templateLineOpacity: Number(e.target.value) },
                            { label: 'Template line opacity', coalesceKey: 'playback.templateLineOpacity' }
                          )
                        }
                        aria-label="Template line opacity"
                        className="studio-slider"
                      />
                    </div>
                  )}

                  <div className="flex flex-col gap-2 pt-2 border-t border-[#EAE6DC] dark:border-[#2A303B]">
                    <label className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
                      Surface Texture
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {SURFACE_TEXTURE_OPTIONS.map((tex) => (
                        <button
                          key={tex.id}
                          type="button"
                          title={tex.desc}
                          onClick={() =>
                            updatePlayback(
                              { surfaceTexture: tex.id as SurfaceTexture },
                              { label: `Surface texture: ${tex.label}` }
                            )
                          }
                          className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                            (project.playback.surfaceTexture || 'smooth') === tex.id
                              ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/60'
                              : 'border-[#DED8CC] dark:border-[#2E3440] bg-white dark:bg-[#14171D] hover:border-[#B5AFA2] dark:hover:border-[#4B5563]'
                          }`}
                        >
                          <div className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA] truncate">
                            {tex.label}
                          </div>
                          <div className="text-[10px] text-[#5C5952] dark:text-[#9CA3AF] truncate">
                            {tex.desc}
                          </div>
                        </button>
                      ))}
                    </div>
                    {(project.playback.surfaceTexture || 'smooth') !== 'smooth' && (
                      <div className="flex flex-col gap-1 pt-1">
                        <div className="flex items-center justify-between text-[11px] text-[#5C5952] dark:text-[#9CA3AF]">
                          <span>Texture Grain Depth</span>
                          <span className="font-mono-tabular">
                            {Math.round((project.playback.surfaceTextureIntensity ?? 0.55) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={1}
                          step={0.05}
                          value={project.playback.surfaceTextureIntensity ?? 0.55}
                          onChange={(e) =>
                            updatePlayback(
                              { surfaceTextureIntensity: Number(e.target.value) },
                              {
                                label: 'Surface texture intensity',
                                coalesceKey: 'playback.surfaceTextureIntensity',
                              }
                            )
                          }
                          aria-label="Surface texture intensity"
                          className="studio-slider"
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              <label className="flex items-center justify-between p-3 rounded-lg border border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#1B1F28] cursor-pointer">
                <span className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
                  Include drawing hand
                </span>
                <input
                  type="checkbox"
                  checked={exportIncludeHand}
                  onChange={(e) => setExportIncludeHand(e.target.checked)}
                  className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer"
                />
              </label>

              {project.playback.surface !== 'transparent' && exportFormat !== 'layers-zip' && (
                <label className="flex items-center justify-between gap-2 p-3 rounded-lg border border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#1B1F28] cursor-pointer">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
                      Studio hand shadow &amp; lamp glow
                    </div>
                    <div className="text-[11px] text-[#5C5952] dark:text-[#9CA3AF] truncate mt-0.5">
                      Adds soft hand cast shadow &amp; studio lighting on the paper
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={exportIncludeTable}
                    onChange={(e) => setExportIncludeTable(e.target.checked)}
                    className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer shrink-0"
                  />
                </label>
              )}

              {exportFormat !== 'png' && exportFormat !== 'layers-zip' && (
                <label className="flex items-center justify-between gap-2 p-3 rounded-lg border border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#1B1F28] cursor-pointer">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA] flex items-center gap-1.5">
                      <Volume2 className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                      <span>Include Whiteboard Sound Effects</span>
                    </div>
                    <div className="text-[11px] text-[#5C5952] dark:text-[#9CA3AF] truncate mt-0.5">
                      Markers, page turns &amp; clicks mixed cleanly into video audio
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={exportIncludeSketchSound}
                    onChange={(e) => setExportIncludeSketchSound(e.target.checked)}
                    className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer shrink-0"
                  />
                </label>
              )}

              {project.music ? (
                <label className="flex items-center justify-between gap-2 p-3 rounded-lg border border-[#DED8CC] bg-[#FAF8F3] cursor-pointer">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#1A1916] flex items-center gap-1.5">
                      <Music className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                      <span>Include background music</span>
                    </div>
                    <div className="text-[11px] text-[#5C5952] truncate mt-0.5">
                      {project.music.name}
                      {project.music.muted ? ' (currently muted)' : ''}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={exportIncludeMusic}
                    onChange={(e) => setExportIncludeMusic(e.target.checked)}
                    className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer shrink-0"
                  />
                </label>
              ) : (
                <button
                  type="button"
                  onClick={() => musicFileInputRef.current?.click()}
                  className="w-full p-3 rounded-lg border border-dashed border-[#D0C9BA] bg-[#FAF8F3] hover:bg-[#EFECE4] text-xs font-medium text-[#5C5952] flex items-center justify-between cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 text-[#1A1916]">
                    <Music className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>Add music track to video export</span>
                  </span>
                  <span className="text-[#2563EB] font-semibold">Upload</span>
                </button>
              )}

              {project.voiceover ? (
                <label className="flex items-center justify-between gap-2 p-3 rounded-lg border border-[#DED8CC] bg-[#FAF8F3] cursor-pointer">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#1A1916] flex items-center gap-1.5">
                      <Mic className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                      <span>Include human voiceover</span>
                    </div>
                    <div className="text-[11px] text-[#5C5952] truncate mt-0.5">
                      {project.voiceover.name}
                      {project.voiceover.muted ? ' (currently muted)' : ''}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={exportIncludeVoiceover}
                    onChange={(e) => setExportIncludeVoiceover(e.target.checked)}
                    className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer shrink-0"
                  />
                </label>
              ) : (
                <button
                  type="button"
                  onClick={() => setInspectorTab('script')}
                  className="w-full p-3 rounded-lg border border-dashed border-[#D0C9BA] bg-[#FAF8F3] hover:bg-[#EFECE4] text-xs font-medium text-[#5C5952] flex items-center justify-between cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 text-[#1A1916]">
                    <Mic className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>Add human voiceover (AI / Mic)</span>
                  </span>
                  <span className="text-[#2563EB] font-semibold">Open Voice Studio</span>
                </button>
              )}

              {scriptCues.length > 0 ? (
                <label className="flex items-center justify-between gap-2 p-3 rounded-lg border border-[#DED8CC] bg-[#FAF8F3] cursor-pointer">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#1A1916] flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                      <span>Include script captions in video</span>
                    </div>
                    <div className="text-[11px] text-[#5C5952] truncate mt-0.5">
                      {scriptCues.length} timed {scriptCues.length === 1 ? 'line' : 'lines'} (
                      {scriptSettings.captionPosition})
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={scriptSettings.showCaptions}
                    onChange={(e) =>
                      updateScript(
                        { showCaptions: e.target.checked },
                        { label: 'Toggle script captions' }
                      )
                    }
                    className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer shrink-0"
                  />
                </label>
              ) : (
                <button
                  type="button"
                  onClick={() => setInspectorTab('script')}
                  className="w-full p-3 rounded-lg border border-dashed border-[#D0C9BA] bg-[#FAF8F3] hover:bg-[#EFECE4] text-xs font-medium text-[#5C5952] flex items-center justify-between cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 text-[#1A1916]">
                    <FileText className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>Add narration script &amp; captions</span>
                  </span>
                  <span className="text-[#2563EB] font-semibold">Open Script</span>
                </button>
              )}

              <div className="pt-3 border-t border-[#EAE6DC] flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#1A1916]">
                    Render Link Export (/api/v1/renders)
                  </span>
                  <div className="inline-flex p-0.5 bg-[#EAE6DC] rounded-md">
                    {(['mp4', 'webm', 'png'] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setRenderLinkFormat(fmt)}
                        className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold uppercase cursor-pointer transition-colors ${
                          renderLinkFormat === fmt
                            ? 'bg-white text-[#1A1916] shadow-xs'
                            : 'text-[#5C5952] hover:text-[#1A1916]'
                        }`}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!plan || isAnalyzing || isCreatingRenderLink}
                  onClick={() => handleCreateRenderLink(renderLinkFormat)}
                  className="w-full py-2.5 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  {isCreatingRenderLink ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>{renderLinkStatus || 'Creating render link...'}</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="w-3.5 h-3.5" />
                      <span>Create {renderLinkFormat.toUpperCase()} Render Link</span>
                    </>
                  )}
                </button>

                {renderLinkError && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    {renderLinkError}
                  </p>
                )}

                {createdRenderLink && (
                  <div className="p-3 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#1E40AF]">
                        Render Link Ready ({createdRenderLink.format.toUpperCase()})
                      </span>
                      <span className="font-mono text-[11px] text-[#3B82F6]">
                        {createdRenderLink.renderId}
                      </span>
                    </div>
                    <code className="text-[11px] font-mono text-[#1A1916] bg-white border border-[#BFDBFE] rounded px-2 py-1.5 break-all">
                      {createdRenderLink.url}
                    </code>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(createdRenderLink.url);
                            setCopiedRenderUrl(true);
                            setTimeout(() => setCopiedRenderUrl(false), 2000);
                          } catch {
                            // Ignore clipboard failure
                          }
                        }}
                        className="py-1.5 px-2.5 rounded-md border border-[#BFDBFE] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#1A1916] inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        {copiedRenderUrl ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedRenderUrl ? 'Copied' : 'Copy Link'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (onNavigatePath) {
                            onNavigatePath(createdRenderLink.pathWithHash);
                          } else {
                            window.location.assign(createdRenderLink.pathWithHash);
                          }
                        }}
                        className="py-1.5 px-2.5 rounded-md bg-[#1A1916] hover:bg-[#2F2D28] text-white text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open Export</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-[#EAE6DC] flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#1A1916]">Still Frame Assets</span>
                  <div className="inline-flex p-0.5 bg-[#EAE6DC] rounded-md">
                    {(['png', 'jpeg', 'webp'] as StillImageFormat[]).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setStillFormat(fmt)}
                        className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold uppercase cursor-pointer transition-colors ${
                          stillFormat === fmt
                            ? 'bg-white text-[#1A1916] shadow-xs'
                            : 'text-[#5C5952] hover:text-[#1A1916]'
                        }`}
                      >
                        {fmt === 'jpeg' ? 'JPG' : fmt}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!plan || isAnalyzing}
                    onClick={() => handleDownloadStill('line-art', stillFormat)}
                    className="py-2 px-3 rounded-lg border border-[#DED8CC] bg-white hover:bg-[#FAF8F3] disabled:opacity-50 text-xs font-medium text-[#1A1916] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>Line Art .{stillFormat === 'jpeg' ? 'jpg' : stillFormat}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!plan || isAnalyzing}
                    onClick={() => handleDownloadStill('final', stillFormat)}
                    className="py-2 px-3 rounded-lg border border-[#DED8CC] bg-white hover:bg-[#FAF8F3] disabled:opacity-50 text-xs font-medium text-[#1A1916] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Final .{stillFormat === 'jpeg' ? 'jpg' : stillFormat}</span>
                  </button>
                </div>
              </div>

              {exportMessage && (
                <p className="text-xs text-[#2563EB] font-medium bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg px-3 py-2">
                  {exportMessage}
                </p>
              )}
            </>
          )}
        </div>

        {/* Pinned Footer Export CTA */}
        <footer className="p-4 border-t border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#14171D] flex flex-col gap-2 shrink-0">
          {isExporting ? (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#1A1916] dark:text-[#F1EFEA]">
                  Rendering {formatTimeDisplay(exportDurationSec)} clip
                  {Math.abs(normalizedExportSpeed - 1) >= 0.01 ? ` (${normalizedExportSpeed}×)` : ''}...
                </span>
                <span className="font-mono-tabular font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                  {exportProgress}%
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-[#E2DDD3] dark:bg-[#2A303B] overflow-hidden">
                <div
                  className="h-full bg-[#2563EB] transition-all duration-150"
                  style={{ width: `${exportProgress}%` }}
                />
              </div>
              <button
                type="button"
                onClick={() => exportAbortRef.current?.abort()}
                className="w-full py-2 px-3 rounded-lg border border-[#DED8CC] dark:border-[#2E3440] bg-white dark:bg-[#1E222B] hover:bg-[#F2EFE8] dark:hover:bg-[#272C37] text-xs font-medium text-[#1A1916] dark:text-[#F1EFEA] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel Export</span>
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <label
                    htmlFor="footer-output-format"
                    className="text-[11px] font-semibold text-[#5C5952] dark:text-[#9CA3AF] whitespace-nowrap shrink-0"
                  >
                    Format
                  </label>
                  <select
                    id="footer-output-format"
                    value={exportFormat}
                    onChange={(e) =>
                      setExportFormat(e.target.value as ExportFormat | 'layers-zip')
                    }
                    className="h-8 flex-1 min-w-0 px-2 rounded-md border border-[#DED8CC] dark:border-[#2E3440] bg-white dark:bg-[#1E222B] text-xs font-medium text-[#1A1916] dark:text-[#F1EFEA] cursor-pointer"
                  >
                    <option value="mp4">MP4 (.mp4)</option>
                    <option value="webm">WebM (.webm)</option>
                    <option value="png">PNG Frames (.zip)</option>
                    <option value="layers-zip">Layered (.zip)</option>
                  </select>
                </div>
                <div className="flex items-center gap-1.5 min-w-0">
                  <label
                    htmlFor="footer-export-speed"
                    className="text-[11px] font-semibold text-[#5C5952] dark:text-[#9CA3AF] whitespace-nowrap shrink-0"
                  >
                    Speed
                  </label>
                  <select
                    id="footer-export-speed"
                    value={String(normalizedExportSpeed)}
                    onChange={(e) => setExportSpeed(Number(e.target.value))}
                    className="h-8 flex-1 min-w-0 px-2 rounded-md border border-[#DED8CC] dark:border-[#2E3440] bg-white dark:bg-[#1E222B] text-xs font-mono-tabular font-medium text-[#1A1916] dark:text-[#F1EFEA] cursor-pointer"
                  >
                    {![0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4].some(
                      (v) => Math.abs(v - normalizedExportSpeed) < 0.01
                    ) && (
                      <option value={String(normalizedExportSpeed)}>
                        {normalizedExportSpeed}× Custom
                      </option>
                    )}
                    <option value="0.25">0.25× Very Slow</option>
                    <option value="0.5">0.5× Slower</option>
                    <option value="0.75">0.75× Calm</option>
                    <option value="1">1× Normal</option>
                    <option value="1.25">1.25× Crisp</option>
                    <option value="1.5">1.5× Faster</option>
                    <option value="2">2× Quick</option>
                    <option value="3">3× Time-lapse</option>
                    <option value="4">4× Hyper</option>
                  </select>
                </div>
              </div>
              <button
                type="button"
                disabled={!plan || isAnalyzing}
                onClick={handleExportVideo}
                className="w-full h-11 px-4 rounded-lg bg-[#1A1916] hover:bg-[#2F2D28] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
              >
                <Film className="w-4 h-4" />
                <span>
                  {exportFormat === 'mp4'
                    ? exportQuality === 'high'
                      ? 'Export HD Video (.mp4)'
                      : 'Export Video (.mp4)'
                    : exportFormat === 'webm'
                    ? exportQuality === 'high'
                      ? 'Export HD Video (.webm)'
                      : 'Export Video (.webm)'
                    : exportFormat === 'png'
                    ? 'Download PNG Frames (.zip)'
                    : 'Download Layered Clips (.zip)'}{' '}
                  ({exportResolution} · 9:16 · {formatTimeDisplay(exportDurationSec)}
                  {Math.abs(normalizedExportSpeed - 1) >= 0.01 ? ` · ${normalizedExportSpeed}×` : ''})
                </span>
              </button>
              <button
                type="button"
                disabled={!plan || isAnalyzing || isCreatingRenderLink}
                onClick={() => handleCreateRenderLink()}
                className="w-full h-9 px-3 rounded-lg border border-[#DED8CC] dark:border-[#2E3440] bg-white dark:bg-[#1E222B] hover:bg-[#F2EFE8] dark:hover:bg-[#272C37] disabled:opacity-50 text-[#1A1916] dark:text-[#F1EFEA] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
              >
                {isCreatingRenderLink ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#2563EB]" />
                    <span>{renderLinkStatus || 'Creating Render Link...'}</span>
                  </>
                ) : (
                  <>
                    <Link2 className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>
                      Create Render Link (
                      {exportFormat === 'mp4' || exportFormat === 'webm' || exportFormat === 'png'
                        ? exportFormat.toUpperCase()
                        : renderLinkFormat.toUpperCase()}
                      )
                    </span>
                  </>
                )}
              </button>
              {onOpenBatchExport && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenBatchExport([project.id], {
                      format: exportFormat,
                      resolution: exportResolution,
                      aspect: exportAspect,
                      fps: exportFps,
                      quality: exportQuality,
                      speed: normalizedExportSpeed,
                      includeHand: exportIncludeHand,
                      includeTable: exportIncludeTable,
                      includeMusic: exportIncludeMusic,
                      includeVoiceover: exportIncludeVoiceover,
                      includeSketchSound: exportIncludeSketchSound,
                      includeCaptions: scriptSettings.showCaptions,
                      customBgHex,
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#1B1F28] hover:bg-[#EFECE4] dark:hover:bg-[#272C37] text-[#1A1916] dark:text-[#F1EFEA] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>Batch Export Queue...</span>
                </button>
              )}
            </>
          )}
        </footer>
      </aside>

      {/* In-Studio Prompt-to-Draw Dialog */}
      {showPromptModal && onCreateProjectFromImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="studio-prompt-title"
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const clean = studioPromptInput.trim();
              if (clean.length < 2 || isGeneratingStudioPrompt) return;
              setStudioPromptError(null);
              setIsGeneratingStudioPrompt(true);
              try {
                const generated = await generateDrawingFromPrompt({
                  prompt: clean,
                  stylePreference: studioPromptStyle,
                });
                onCreateProjectFromImage({
                  title: generated.title,
                  imageUrl: generated.imageDataUrl,
                  width: generated.width,
                  height: generated.height,
                  folderId: project.folderId,
                  surface: studioPromptSurface,
                  style: studioPromptStyle === 'colour' ? 'colour' : generated.suggestedStyle,
                  scriptText: generated.narration,
                });
                setShowPromptModal(false);
                setStudioPromptInput('');
                showToast({
                  variant: 'success',
                  title: `Drawing created: ${generated.title}`,
                  description: 'Hand animation is ready on your selected board.',
                });
              } catch (err) {
                setStudioPromptError(
                  err instanceof Error ? err.message : 'Unable to generate drawing from prompt.'
                );
              } finally {
                setIsGeneratingStudioPrompt(false);
              }
            }}
            className="w-full max-w-lg bg-white border border-[#DED8CC] rounded-xl shadow-xl overflow-hidden flex flex-col"
          >
            <div className="px-5 py-4 border-b border-[#EAE6DC] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#2563EB]" />
                <h2 id="studio-prompt-title" className="font-display text-base font-bold text-[#1A1916]">
                  Describe &amp; Draw from Prompt
                </h2>
              </div>
              <button
                type="button"
                disabled={isGeneratingStudioPrompt}
                onClick={() => setShowPromptModal(false)}
                aria-label="Close prompt dialog"
                className="p-1.5 rounded-md text-[#5C5952] hover:text-[#1A1916] hover:bg-[#F6F4EF] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="studio-prompt-textarea" className="text-xs font-semibold text-[#1A1916]">
                  What should the studio read and draw?
                </label>
                <textarea
                  id="studio-prompt-textarea"
                  rows={3}
                  maxLength={600}
                  disabled={isGeneratingStudioPrompt}
                  value={studioPromptInput}
                  onChange={(e) => {
                    setStudioPromptInput(e.target.value);
                    if (studioPromptError) setStudioPromptError(null);
                  }}
                  placeholder="Describe the scene clearly... e.g. A wooden sailboat on calm waves beneath a smiling sun and clouds"
                  className="w-full p-3 rounded-lg border border-[#D5CFC2] bg-[#FAF8F3] text-sm text-[#1A1916] placeholder:text-[#8C877C] focus:outline-none focus:border-[#2563EB] focus:bg-white resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold text-[#1A1916]">Drawing Style</span>
                  <div className="grid grid-cols-3 gap-1 p-1 bg-[#F2EFE8] rounded-lg">
                    {(
                      [
                        { id: 'pencil', label: 'Pencil' },
                        { id: 'colour', label: 'Colour' },
                        { id: 'auto', label: 'Auto' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setStudioPromptStyle(opt.id)}
                        className={`py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                          studioPromptStyle === opt.id
                            ? 'bg-white text-[#1A1916] shadow-xs'
                            : 'text-[#5C5952] hover:text-[#1A1916]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold text-[#1A1916]">Board Surface</span>
                  <select
                    value={studioPromptSurface}
                    onChange={(e) => setStudioPromptSurface(e.target.value as SurfaceStyle)}
                    className="h-9 px-2.5 rounded-lg border border-[#DED8CC] bg-[#FAF8F3] text-xs font-medium text-[#1A1916] cursor-pointer"
                  >
                    <option value="paper">Warm Paper</option>
                    <option value="wood">Wood Board</option>
                    <option value="whiteboard">Whiteboard</option>
                    <option value="chalkboard">Chalkboard</option>
                    <option value="transparent">Transparent</option>
                  </select>
                </div>
              </div>

              {studioPromptError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {studioPromptError}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-[#EAE6DC] bg-[#FAF8F3] flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isGeneratingStudioPrompt}
                onClick={() => setShowPromptModal(false)}
                className="px-4 py-2 rounded-lg border border-[#DED8CC] bg-white text-xs font-medium text-[#1A1916] hover:bg-[#F2EFE8] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isGeneratingStudioPrompt || studioPromptInput.trim().length < 2}
                className="px-4 py-2 rounded-lg bg-[#1A1916] hover:bg-[#2F2D28] disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isGeneratingStudioPrompt ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Reading &amp; Drawing...</span>
                  </>
                ) : (
                  <>
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Read Prompt &amp; Draw</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      <YouTubeKitModal
        open={youtubeKitOpen}
        onClose={() => setYoutubeKitOpen(false)}
        project={project}
        onNotify={(msg) => showToast({ variant: 'info', title: msg })}
      />
    </div>
  );
};
