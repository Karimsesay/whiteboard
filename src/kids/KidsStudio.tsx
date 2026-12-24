import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Circle,
  Download,
  Eraser,
  Eye,
  EyeOff,
  Film,
  FolderHeart,
  Heart,
  Lightbulb,
  Moon,
  PaintBucket,
  Paintbrush,
  Pencil,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Save,
  Shapes,
  Sparkles,
  Square,
  Star,
  Sun,
  Trash2,
  Triangle,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { TablePenSpec, TablePensOverlay } from '../components/TablePens';
import { useToast } from '../components/ToastProvider';
import { DEFAULT_PREFERENCES, DEFAULT_PRESET_CATEGORY } from '../data/samples';
import { CustomStylePreset, StudioPreferences } from '../types/studio';
import { ThemeMode } from '../utils/theme';
import { KidsAnimateStudio } from './KidsAnimateStudio';
import { KidsGallery } from './KidsGallery';
import { analyzeKidsUploadedImage } from './kidsImageAnalyzer';
import {
  drawCrayonDab,
  drawShapeStamp,
  floodFillCanvas,
  loadKidsGallery,
  saveKidsGallery,
} from './kidsCanvasUtils';
import {
  soundEffectsController,
  usePenScratchVolume,
  useSoundEffectsMute,
} from './SoundEffectsController';
import { getKidsFunFactEntry } from './kidsFunFacts';
import {
  playPopSound,
  playStampSound,
  playStepSound,
  playSuccessFanfare,
  playUndoSound,
} from './kidsSounds';
import {
  KIDS_CATEGORIES,
  KIDS_PALETTE_COLORS,
  KIDS_TEMPLATES,
  renderKidsTemplateToCanvas,
} from './kidsTemplates';
import {
  KidsActivityMode,
  KidsAgeLevel,
  KidsCategory,
  KidsDrawingDifficulty,
  KidsSavedArtwork,
  KidsShapeType,
  KidsTemplate,
  KidsTool,
} from './kidsTypes';

const CANVAS_W = 960;
const CANVAS_H = 640;
const MAX_UNDO_STEPS = 30;

interface KidsStudioProps {
  onBackToAdultStudio: () => void;
  preferences?: StudioPreferences;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
  customPresets?: CustomStylePreset[];
  presetCategories?: string[];
  onSaveCustomPreset?: (preset: CustomStylePreset) => void;
  onUpdateCustomPreset?: (preset: CustomStylePreset) => void;
  onDeleteCustomPreset?: (id: string) => void;
  onCreatePresetCategory?: (name: string) => void;
  onRenamePresetCategory?: (oldName: string, newName: string) => void;
  onDeletePresetCategory?: (name: string) => void;
  onNavigatePath?: (pathWithHash: string) => void;
}

const AGE_LEVEL_STORAGE_KEY = 'whiteboardanimation_kids_age_level_v1';
const DRAWING_DIFFICULTY_STORAGE_KEY = 'whiteboardanimation_kids_difficulty_v1';

const AGE_LEVELS: Array<{
  id: KidsAgeLevel;
  label: string;
  subtitle: string;
  complexityLabel: string;
  defaultBrushIndex: number;
  traceDash: number;
}> = [
  {
    id: 'beginner',
    label: 'Ages 3–5',
    subtitle: 'Big lines & easy 1–3 step shapes',
    complexityLabel: '1–3 steps · Simple shapes',
    defaultBrushIndex: 2,
    traceDash: 16,
  },
  {
    id: 'explorer',
    label: 'Ages 6–8',
    subtitle: 'Cartoon 3–4 step drawings & colour fill',
    complexityLabel: '3–4 steps · Cartoon drawings',
    defaultBrushIndex: 1,
    traceDash: 11,
  },
  {
    id: 'artist',
    label: 'Ages 9–12',
    subtitle: 'Detailed 5–6 step scenes & custom art',
    complexityLabel: '5–6 steps · Detailed multi-step',
    defaultBrushIndex: 0,
    traceDash: 7,
  },
];

const DRAWING_DIFFICULTIES: Array<{
  id: KidsDrawingDifficulty;
  label: string;
  subtitle: string;
}> = [
  {
    id: 'simple',
    label: 'Simple',
    subtitle: 'Fewer, broader strokes for easy step-by-step drawing',
  },
  {
    id: 'detailed',
    label: 'Detailed',
    subtitle: 'Finer, more precise strokes with extra detail steps',
  },
];

function loadSavedAgeLevel(): KidsAgeLevel {
  try {
    const raw = window.localStorage.getItem(AGE_LEVEL_STORAGE_KEY);
    if (raw === 'beginner' || raw === 'explorer' || raw === 'artist') {
      return raw;
    }
  } catch {
    // Ignore storage errors
  }
  return 'beginner';
}

function loadSavedDrawingDifficulty(): KidsDrawingDifficulty {
  try {
    const raw = window.localStorage.getItem(DRAWING_DIFFICULTY_STORAGE_KEY);
    if (raw === 'simple' || raw === 'detailed') {
      return raw;
    }
  } catch {
    // Ignore storage errors
  }
  return 'simple';
}

const BRUSH_SIZES = [
  { id: 'sm', label: 'Small', px: 8, dotClass: 'w-2 h-2' },
  { id: 'md', label: 'Medium', px: 16, dotClass: 'w-3 h-3' },
  { id: 'lg', label: 'Big', px: 28, dotClass: 'w-4 h-4' },
  { id: 'xl', label: 'Jumbo', px: 44, dotClass: 'w-5 h-5' },
];

const SHAPE_OPTIONS: Array<{
  id: KidsShapeType;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'circle', label: 'Circle', icon: Circle },
  { id: 'square', label: 'Square', icon: Square },
  { id: 'triangle', label: 'Triangle', icon: Triangle },
  { id: 'oval', label: 'Oval', icon: Circle },
  { id: 'star', label: 'Star', icon: Star },
  { id: 'heart', label: 'Heart', icon: Heart },
];

const KIDS_TABLE_PENS_LEFT: TablePenSpec[] = [
  { id: 'kids-red', label: 'Cherry Red Pen', color: '#EF4444', tiltClass: 'rotate-[16deg]', kind: 'pen' },
  { id: 'kids-orange-brush', label: 'Tangerine Brush', color: '#F97316', tiltClass: 'rotate-[7deg]', kind: 'brush', functionLabel: 'Paint with brush in this color' },
  { id: 'kids-yellow', label: 'Sunny Yellow Pen', color: '#FACC15', tiltClass: '-rotate-[6deg]', kind: 'pen' },
  { id: 'kids-green-brush', label: 'Meadow Green Brush', color: '#10B981', tiltClass: '-rotate-[15deg]', kind: 'brush', functionLabel: 'Paint with brush in this color' },
];

const KIDS_TABLE_PENS_RIGHT: TablePenSpec[] = [
  { id: 'kids-blue-brush', label: 'Royal Blue Brush', color: '#2563EB', tiltClass: '-rotate-[15deg]', kind: 'brush', functionLabel: 'Paint with brush in this color' },
  { id: 'kids-purple', label: 'Grape Purple Pen', color: '#8B5CF6', tiltClass: '-rotate-[6deg]', kind: 'pen' },
  { id: 'kids-pink-brush', label: 'Bubblegum Pink Brush', color: '#EC4899', tiltClass: 'rotate-[8deg]', kind: 'brush', functionLabel: 'Paint with brush in this color' },
  { id: 'kids-charcoal', label: 'Charcoal Pen', color: '#1E293B', tiltClass: 'rotate-[16deg]', kind: 'pen' },
];

const TemplateThumb: React.FC<{ template: KidsTemplate }> = ({ template }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    renderKidsTemplateToCanvas(ctx, template, canvas.width, canvas.height, {
      mode: 'thumbnail',
    });
  }, [template]);

  return (
    <canvas
      ref={ref}
      width={160}
      height={112}
      className="w-full aspect-[10/7] rounded-lg bg-white border border-slate-200/80"
    />
  );
};

const NOOP = () => {};

export const KidsStudio: React.FC<KidsStudioProps> = ({
  onBackToAdultStudio,
  preferences = DEFAULT_PREFERENCES,
  theme = 'light',
  onToggleTheme,
  customPresets = [],
  presetCategories = [DEFAULT_PRESET_CATEGORY],
  onSaveCustomPreset = NOOP,
  onUpdateCustomPreset = NOOP,
  onDeleteCustomPreset = NOOP,
  onCreatePresetCategory = NOOP,
  onRenamePresetCategory = NOOP,
  onDeletePresetCategory = NOOP,
  onNavigatePath,
}) => {
  const { showToast } = useToast();

  // Workspace view & settings
  const [view, setView] = useState<'canvas' | 'animate' | 'gallery'>('canvas');
  const [mode, setMode] = useState<KidsActivityMode>('step-by-step');
  const [ageLevel, setAgeLevel] = useState<KidsAgeLevel>(() => loadSavedAgeLevel());
  const [drawingDifficulty, setDrawingDifficulty] = useState<KidsDrawingDifficulty>(() =>
    loadSavedDrawingDifficulty()
  );
  const [showAllAgeTemplates, setShowAllAgeTemplates] = useState<boolean>(false);
  const [selectedCategory, setSelectedCategory] = useState<KidsCategory | 'all'>('animals');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(() => {
    const initialAge = loadSavedAgeLevel();
    const match =
      KIDS_TEMPLATES.find((t) => t.category === 'animals' && t.ageLevel === initialAge) ||
      KIDS_TEMPLATES.find((t) => t.ageLevel === initialAge) ||
      KIDS_TEMPLATES[0];
    return match?.id || 'little-fish';
  });
  const [muted, setMuted] = useSoundEffectsMute();
  const [scratchVolume, setScratchVolume] = usePenScratchVolume();
  const hasUserInteractedRef = useRef<boolean>(false);

  // Step-by-step & Trace states
  const [activeStepIndex, setActiveStepIndex] = useState<number>(0);
  const [stepAnimProgress, setStepAnimProgress] = useState<number>(1);
  const [guideSpeed, setGuideSpeed] = useState<'slow' | 'normal'>('slow');
  const [previewNextStroke, setPreviewNextStroke] = useState<boolean>(true);
  const [showTraceGuide, setShowTraceGuide] = useState<boolean>(true);
  const [showTraceGhost, setShowTraceGhost] = useState<boolean>(true);
  const [traceGhostOpacity, setTraceGhostOpacity] = useState<number>(0.22);
  const [showRefPhoto, setShowRefPhoto] = useState<boolean>(true);
  const [replayNonce, setReplayNonce] = useState<number>(0);

  // Uploaded picture-to-steps templates
  const [uploadedTemplates, setUploadedTemplates] = useState<KidsTemplate[]>([]);
  const [uploadedRefImages, setUploadedRefImages] = useState<Record<string, string>>({});
  const [loadedRefImgEl, setLoadedRefImgEl] = useState<HTMLImageElement | null>(null);
  const [isAnalyzingUpload, setIsAnalyzingUpload] = useState<boolean>(false);
  const [uploadAnalyzeError, setUploadAnalyzeError] = useState<string | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  // Drawing tools
  const [tool, setTool] = useState<KidsTool>('brush');
  const [selectedColor, setSelectedColor] = useState<string>('#2563EB');
  const [brushSizeIdx, setBrushSizeIdx] = useState<number>(2);
  const [selectedShape, setSelectedShape] = useState<KidsShapeType>('circle');
  const [shapeFilled, setShapeFilled] = useState<boolean>(true);
  const [confirmClear, setConfirmClear] = useState<boolean>(false);

  // Save & Gallery states
  const [gallery, setGallery] = useState<KidsSavedArtwork[]>(() => loadKidsGallery());
  const [showSaveModal, setShowSaveModal] = useState<boolean>(false);
  const [saveTitleDraft, setSaveTitleDraft] = useState<string>('My Happy Drawing');

  // Canvas & history refs
  const paintCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const guideCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const ghostCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stepPreviewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const undoStackRef = useRef<ImageData[]>([]);
  const redoStackRef = useRef<ImageData[]>([]);
  const [historyMeta, setHistoryMeta] = useState({ canUndo: false, canRedo: false });

  // Pointer drawing state refs
  const isDrawingRef = useRef<boolean>(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const shapeDragStartRef = useRef<{ x: number; y: number } | null>(null);
  const rainbowHueRef = useRef<number>(0);

  // "Did you know?" fun facts during drawing pauses
  const [funFactsEnabled, setFunFactsEnabled] = useState<boolean>(true);
  const [activeFunFact, setActiveFunFact] = useState<{
    encouragement: string;
    fact: string;
    subjectTitle: string;
    pauseLabel?: string;
  } | null>(null);
  const factCycleIndexRef = useRef<number>(0);
  const pauseFactTimerRef = useRef<number | null>(null);
  const autoHideFactTimerRef = useRef<number | null>(null);

  const selectedTemplate = useMemo(
    () =>
      [...uploadedTemplates, ...KIDS_TEMPLATES].find((t) => t.id === selectedTemplateId) ||
      KIDS_TEMPLATES[0],
    [uploadedTemplates, selectedTemplateId]
  );

  const activeReferenceImageUrl = uploadedRefImages[selectedTemplate.id] || null;

  useEffect(() => {
    if (!activeReferenceImageUrl) {
      setLoadedRefImgEl(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled) setLoadedRefImgEl(img);
    };
    img.onerror = () => {
      if (!cancelled) setLoadedRefImgEl(null);
    };
    img.src = activeReferenceImageUrl;
    return () => {
      cancelled = true;
    };
  }, [activeReferenceImageUrl]);

  const ageProfile = useMemo(
    () => AGE_LEVELS.find((a) => a.id === ageLevel) || AGE_LEVELS[0],
    [ageLevel]
  );

  const filteredTemplates = useMemo(() => {
    const byCat =
      selectedCategory === 'all'
        ? KIDS_TEMPLATES
        : KIDS_TEMPLATES.filter((t) => t.category === selectedCategory);

    const scoped = showAllAgeTemplates
      ? byCat
      : byCat.filter((t) => t.ageLevel === ageLevel);

    // Always surface the child's uploaded picture guides at the top when category matches
    const matchingUploaded = uploadedTemplates.filter(
      (t) => selectedCategory === 'all' || t.category === selectedCategory
    );

    // Order by step count ascending so single-shape tasks appear first, with matching age prioritized when showing all
    const tierWeight: Record<KidsAgeLevel, number> = {
      beginner: 0,
      explorer: 1,
      artist: 2,
    };
    const sortedBuiltins = [...scoped].sort((a, b) => {
      if (showAllAgeTemplates && a.ageLevel !== b.ageLevel) {
        if (a.ageLevel === ageLevel) return -1;
        if (b.ageLevel === ageLevel) return 1;
        return tierWeight[a.ageLevel] - tierWeight[b.ageLevel];
      }
      return a.steps.length - b.steps.length;
    });
    return [...matchingUploaded, ...sortedBuiltins];
  }, [selectedCategory, ageLevel, showAllAgeTemplates, uploadedTemplates]);

  const syncHistoryMeta = useCallback(() => {
    setHistoryMeta({
      canUndo: undoStackRef.current.length > 0,
      canRedo: redoStackRef.current.length > 0,
    });
  }, []);

  const pushUndoSnapshot = useCallback(() => {
    const canvas = paintCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const snap = ctx.getImageData(0, 0, canvas.width, canvas.height);
    undoStackRef.current.push(snap);
    if (undoStackRef.current.length > MAX_UNDO_STEPS) {
      undoStackRef.current.shift();
    }
    redoStackRef.current = [];
    syncHistoryMeta();
  }, [syncHistoryMeta]);

  const resetPaintCanvasWhite = useCallback(() => {
    const canvas = paintCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    undoStackRef.current = [];
    redoStackRef.current = [];
    syncHistoryMeta();
  }, [syncHistoryMeta]);

  const clearFunFactTimers = useCallback(() => {
    if (pauseFactTimerRef.current !== null) {
      window.clearTimeout(pauseFactTimerRef.current);
      pauseFactTimerRef.current = null;
    }
    if (autoHideFactTimerRef.current !== null) {
      window.clearTimeout(autoHideFactTimerRef.current);
      autoHideFactTimerRef.current = null;
    }
  }, []);

  const showFunFactPopup = useCallback(
    (pauseLabel?: string) => {
      clearFunFactTimers();
      const entry = getKidsFunFactEntry(
        selectedTemplate,
        mode,
        factCycleIndexRef.current++
      );
      setActiveFunFact({
        encouragement: entry.encouragement,
        fact: entry.fact,
        subjectTitle: mode === 'free-draw' ? 'Creative Studio' : selectedTemplate.title,
        pauseLabel,
      });
      autoHideFactTimerRef.current = window.setTimeout(() => {
        setActiveFunFact(null);
        autoHideFactTimerRef.current = null;
      }, 11000);
    },
    [clearFunFactTimers, mode, selectedTemplate]
  );

  const schedulePauseFunFact = useCallback(
    (delayMs = 2000, pauseLabel?: string) => {
      clearFunFactTimers();
      if (!funFactsEnabled || view !== 'canvas') return;
      pauseFactTimerRef.current = window.setTimeout(() => {
        pauseFactTimerRef.current = null;
        showFunFactPopup(pauseLabel);
      }, delayMs);
    },
    [clearFunFactTimers, funFactsEnabled, showFunFactPopup, view]
  );

  // Initialize white canvas once on mount & clean up audio/timers on unmount
  useEffect(() => {
    resetPaintCanvasWhite();
    return () => {
      soundEffectsController.stopPencilScratch();
      clearFunFactTimers();
    };
  }, [clearFunFactTimers, resetPaintCanvasWhite]);

  // Clear any pending or visible fact popup when switching outside canvas, disabling, or changing template
  useEffect(() => {
    if (view !== 'canvas' || !funFactsEnabled) {
      clearFunFactTimers();
      setActiveFunFact(null);
    }
  }, [view, funFactsEnabled, clearFunFactTimers]);

  useEffect(() => {
    clearFunFactTimers();
    setActiveFunFact(null);
    factCycleIndexRef.current = 0;
  }, [selectedTemplate.id, mode, clearFunFactTimers]);

  // Persist age level & adjust default brush size softly when age level changes
  useEffect(() => {
    try {
      window.localStorage.setItem(AGE_LEVEL_STORAGE_KEY, ageLevel);
    } catch {
      // Ignore storage errors
    }
    setBrushSizeIdx(ageProfile.defaultBrushIndex);
  }, [ageLevel, ageProfile.defaultBrushIndex]);

  useEffect(() => {
    try {
      window.localStorage.setItem(DRAWING_DIFFICULTY_STORAGE_KEY, drawingDifficulty);
    } catch {
      // Ignore storage errors
    }
  }, [drawingDifficulty]);

  // Keep active template synced with the filtered complexity list when switching category or age level
  useEffect(() => {
    if (showAllAgeTemplates || filteredTemplates.length === 0) return;
    if (uploadedTemplates.some((t) => t.id === selectedTemplateId)) return;
    const stillVisible = filteredTemplates.some((t) => t.id === selectedTemplateId);
    if (!stillVisible) {
      const nextTpl = filteredTemplates[0];
      setSelectedTemplateId(nextTpl.id);
      setActiveStepIndex(0);
      setShowTraceGuide(true);
      setConfirmClear(false);
      resetPaintCanvasWhite();
      if (nextTpl.suggestedColors[0]) {
        setSelectedColor(nextTpl.suggestedColors[0]);
      }
    }
  }, [filteredTemplates, selectedTemplateId, showAllAgeTemplates, uploadedTemplates, resetPaintCanvasWhite]);

  // Animate active step strokes slowly for kids when step or replayNonce changes in step-by-step mode
  useEffect(() => {
    if (view !== 'canvas' || mode !== 'step-by-step') {
      setStepAnimProgress(1);
      return;
    }
    let rafId = 0;
    const startTs = performance.now();
    const durationMs =
      guideSpeed === 'slow'
        ? ageLevel === 'beginner'
          ? 2800
          : ageLevel === 'explorer'
          ? 2400
          : 2000
        : 1150;
    setStepAnimProgress(0.03);

    const tick = (now: number) => {
      const elapsed = now - startTs;
      const t = Math.min(1, elapsed / durationMs);
      setStepAnimProgress(t);
      if (t < 1) {
        if (hasUserInteractedRef.current) {
          soundEffectsController.triggerPencilScratch(
            guideSpeed === 'slow' ? 5.5 : 10,
            'pen'
          );
        }
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [view, mode, activeStepIndex, selectedTemplateId, replayNonce, guideSpeed, ageLevel]);

  // Paint top overlay guide canvas (faint ghosted subject image + step-by-step / dotted trace / solid colouring lines)
  const renderGuideLayer = useCallback(
    (shapePreview?: { x: number; y: number }) => {
      const guideCanvas = guideCanvasRef.current;
      if (!guideCanvas) return;
      const ctx = guideCanvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, guideCanvas.width, guideCanvas.height);

      if (mode === 'trace' && showTraceGhost) {
        if (loadedRefImgEl) {
          ctx.save();
          ctx.globalAlpha = traceGhostOpacity;
          const scale = Math.min(
            guideCanvas.width / Math.max(1, loadedRefImgEl.naturalWidth),
            guideCanvas.height / Math.max(1, loadedRefImgEl.naturalHeight)
          );
          const dw = loadedRefImgEl.naturalWidth * scale * 0.86;
          const dh = loadedRefImgEl.naturalHeight * scale * 0.86;
          const dx = (guideCanvas.width - dw) / 2;
          const dy = (guideCanvas.height - dh) / 2;
          ctx.drawImage(loadedRefImgEl, dx, dy, dw, dh);
          ctx.restore();
        } else {
          if (!ghostCanvasRef.current) {
            ghostCanvasRef.current = document.createElement('canvas');
          }
          const ghostCanvas = ghostCanvasRef.current;
          if (
            ghostCanvas.width !== guideCanvas.width ||
            ghostCanvas.height !== guideCanvas.height
          ) {
            ghostCanvas.width = guideCanvas.width;
            ghostCanvas.height = guideCanvas.height;
          }
          const gCtx = ghostCanvas.getContext('2d');
          if (gCtx) {
            gCtx.clearRect(0, 0, ghostCanvas.width, ghostCanvas.height);
            renderKidsTemplateToCanvas(
              gCtx,
              selectedTemplate,
              ghostCanvas.width,
              ghostCanvas.height,
              {
                mode: 'ghost',
                difficulty: drawingDifficulty,
              }
            );
            ctx.save();
            ctx.globalAlpha = traceGhostOpacity;
            ctx.drawImage(ghostCanvas, 0, 0);
            ctx.restore();
          }
        }
      } else if (loadedRefImgEl && showRefPhoto && mode === 'step-by-step') {
        ctx.save();
        ctx.globalAlpha = 0.2;
        const scale = Math.min(
          guideCanvas.width / Math.max(1, loadedRefImgEl.naturalWidth),
          guideCanvas.height / Math.max(1, loadedRefImgEl.naturalHeight)
        );
        const dw = loadedRefImgEl.naturalWidth * scale * 0.86;
        const dh = loadedRefImgEl.naturalHeight * scale * 0.86;
        const dx = (guideCanvas.width - dw) / 2;
        const dy = (guideCanvas.height - dh) / 2;
        ctx.drawImage(loadedRefImgEl, dx, dy, dw, dh);
        ctx.restore();
      }

      if (mode === 'step-by-step') {
        renderKidsTemplateToCanvas(ctx, selectedTemplate, guideCanvas.width, guideCanvas.height, {
          mode: 'step-guide',
          activeStepIndex,
          stepAnimProgress,
          previewNextStep: previewNextStroke,
          difficulty: drawingDifficulty,
        });
      } else if (mode === 'trace' && showTraceGuide) {
        renderKidsTemplateToCanvas(ctx, selectedTemplate, guideCanvas.width, guideCanvas.height, {
          mode: 'trace',
          dashSize: ageProfile.traceDash,
          difficulty: drawingDifficulty,
        });
      } else if (mode === 'colouring') {
        renderKidsTemplateToCanvas(ctx, selectedTemplate, guideCanvas.width, guideCanvas.height, {
          mode: 'colouring',
          difficulty: drawingDifficulty,
        });
      }

      // Live drag preview for basic shape stamping
      if (shapePreview && shapeDragStartRef.current && tool === 'shape') {
        const start = shapeDragStartRef.current;
        const cx = (start.x + shapePreview.x) / 2;
        const cy = (start.y + shapePreview.y) / 2;
        const size = Math.max(48, Math.hypot(shapePreview.x - start.x, shapePreview.y - start.y));
        ctx.save();
        ctx.globalAlpha = 0.72;
        drawShapeStamp(ctx, selectedShape, cx, cy, size, selectedColor, shapeFilled);
        ctx.restore();
      }
    },
    [
      loadedRefImgEl,
      showRefPhoto,
      mode,
      selectedTemplate,
      activeStepIndex,
      stepAnimProgress,
      previewNextStroke,
      showTraceGuide,
      showTraceGhost,
      traceGhostOpacity,
      ageProfile.traceDash,
      drawingDifficulty,
      tool,
      selectedShape,
      selectedColor,
      shapeFilled,
    ]
  );

  useEffect(() => {
    renderGuideLayer();
  }, [renderGuideLayer]);

  // Paint step example mini-canvas
  useEffect(() => {
    if (mode !== 'step-by-step') return;
    const preview = stepPreviewCanvasRef.current;
    if (!preview) return;
    const ctx = preview.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, preview.width, preview.height);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, preview.width, preview.height);
    renderKidsTemplateToCanvas(ctx, selectedTemplate, preview.width, preview.height, {
      mode: 'step-guide',
      activeStepIndex,
      stepAnimProgress,
      previewNextStep: previewNextStroke,
      difficulty: drawingDifficulty,
    });
  }, [mode, selectedTemplate, activeStepIndex, stepAnimProgress, previewNextStroke, drawingDifficulty]);

  const handleSelectMode = (nextMode: KidsActivityMode) => {
    playPopSound(muted);
    setView('canvas');
    setMode(nextMode);
    setConfirmClear(false);

    if (nextMode === 'colouring') {
      resetPaintCanvasWhite();
      setTool('fill');
      setSelectedColor(selectedTemplate.suggestedColors[0] || '#EF4444');
    } else if (nextMode === 'trace') {
      resetPaintCanvasWhite();
      setShowTraceGuide(true);
      if (tool === 'fill') setTool('brush');
    } else if (nextMode === 'step-by-step') {
      resetPaintCanvasWhite();
      setActiveStepIndex(0);
      if (tool === 'fill') setTool('brush');
    } else if (nextMode === 'free-draw') {
      if (tool === 'fill') setTool('brush');
    }
  };

  const handleSelectAgeLevel = (nextAge: KidsAgeLevel) => {
    playPopSound(muted);
    setAgeLevel(nextAge);
    const nextProfile = AGE_LEVELS.find((a) => a.id === nextAge) || AGE_LEVELS[0];
    showToast({
      variant: 'info',
      title: `Switched to ${nextProfile.label}`,
      description: `Showing ${nextProfile.complexityLabel.toLowerCase()}.`,
    });
  };

  const handleSelectDrawingDifficulty = useCallback(
    (nextDifficulty: KidsDrawingDifficulty) => {
      playPopSound(muted);
      setDrawingDifficulty(nextDifficulty);
      const info =
        DRAWING_DIFFICULTIES.find((d) => d.id === nextDifficulty) || DRAWING_DIFFICULTIES[0];
      showToast({
        variant: 'info',
        title: `Drawing Difficulty: ${info.label}`,
        description: info.subtitle,
      });
    },
    [muted, showToast]
  );

  const handleSelectTemplate = (tpl: KidsTemplate) => {
    playPopSound(muted);
    setSelectedTemplateId(tpl.id);
    setActiveStepIndex(0);
    setShowTraceGuide(true);
    setConfirmClear(false);
    resetPaintCanvasWhite();
    if (mode === 'free-draw') {
      setMode('step-by-step');
    }
    if (tpl.suggestedColors[0]) {
      setSelectedColor(tpl.suggestedColors[0]);
    }
  };

  const handlePracticeTemplateInCanvas = useCallback(
    (tpl: KidsTemplate, referenceImageUrl?: string) => {
      playPopSound(muted);
      setUploadedTemplates((prev) => [tpl, ...prev.filter((item) => item.id !== tpl.id)].slice(0, 6));
      if (referenceImageUrl) {
        setUploadedRefImages((prev) => ({ ...prev, [tpl.id]: referenceImageUrl }));
        setShowRefPhoto(true);
      }
      setSelectedCategory('all');
      setSelectedTemplateId(tpl.id);
      setActiveStepIndex(0);
      setShowTraceGuide(true);
      setConfirmClear(false);
      resetPaintCanvasWhite();
      setMode('step-by-step');
      if (tool === 'fill') setTool('brush');
      if (tpl.suggestedColors[0]) {
        setSelectedColor(tpl.suggestedColors[0]);
      }
      setView('canvas');
    },
    [muted, resetPaintCanvasWhite, tool]
  );

  const handleUploadPictureForSteps = useCallback(
    (file: File) => {
      setUploadAnalyzeError(null);
      if (file.size > 10 * 1024 * 1024) {
        setUploadAnalyzeError('Please pick an image smaller than 10 MB.');
        return;
      }
      const reader = new FileReader();
      reader.onload = async () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!dataUrl) {
          setUploadAnalyzeError('Could not read the selected picture.');
          return;
        }
        const cleanHint = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
        setIsAnalyzingUpload(true);
        try {
          const analyzed = await analyzeKidsUploadedImage(
            dataUrl,
            ageLevel,
            cleanHint,
            drawingDifficulty
          );
          handlePracticeTemplateInCanvas(analyzed, dataUrl);
          playSuccessFanfare(muted);
          showToast({
            variant: 'success',
            title: `Ready to draw ${analyzed.title}!`,
            description: analyzed.summary,
          });
        } catch (err) {
          setUploadAnalyzeError(
            err instanceof Error ? err.message : 'Could not inspect this picture right now.'
          );
        } finally {
          setIsAnalyzingUpload(false);
        }
      };
      reader.readAsDataURL(file);
    },
    [ageLevel, drawingDifficulty, handlePracticeTemplateInCanvas, muted, showToast]
  );

  const handleUndo = () => {
    const canvas = paintCanvasRef.current;
    if (!canvas || undoStackRef.current.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const currentSnap = ctx.getImageData(0, 0, canvas.width, canvas.height);
    redoStackRef.current.push(currentSnap);
    const prevSnap = undoStackRef.current.pop()!;
    ctx.putImageData(prevSnap, 0, 0);
    syncHistoryMeta();
    playUndoSound(muted);
  };

  const handleRedo = () => {
    const canvas = paintCanvasRef.current;
    if (!canvas || redoStackRef.current.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const currentSnap = ctx.getImageData(0, 0, canvas.width, canvas.height);
    undoStackRef.current.push(currentSnap);
    const nextSnap = redoStackRef.current.pop()!;
    ctx.putImageData(nextSnap, 0, 0);
    syncHistoryMeta();
    playPopSound(muted);
  };

  const handleClearCanvas = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      window.setTimeout(() => setConfirmClear(false), 3000);
      return;
    }
    pushUndoSnapshot();
    const canvas = paintCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
    }
    setConfirmClear(false);
    playUndoSound(muted);
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const canvas = paintCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const strokeSegment = (
    ctx: CanvasRenderingContext2D,
    from: { x: number; y: number },
    to: { x: number; y: number }
  ) => {
    const brushPx = BRUSH_SIZES[brushSizeIdx]?.px || 16;

    if (tool === 'crayon') {
      const dist = Math.hypot(to.x - from.x, to.y - from.y);
      const steps = Math.max(1, Math.ceil(dist / Math.max(2, brushPx * 0.25)));
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        drawCrayonDab(
          ctx,
          from.x + (to.x - from.x) * t,
          from.y + (to.y - from.y) * t,
          brushPx * 0.58,
          selectedColor
        );
      }
      return;
    }

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = tool === 'eraser' ? brushPx * 1.4 : brushPx;

    if (tool === 'eraser') {
      ctx.strokeStyle = '#FFFFFF';
    } else if (tool === 'rainbow') {
      rainbowHueRef.current = (rainbowHueRef.current + 6) % 360;
      ctx.strokeStyle = `hsl(${rainbowHueRef.current}, 88%, 54%)`;
    } else {
      ctx.strokeStyle = selectedColor;
    }

    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.restore();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const canvas = paintCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pt = getCanvasPoint(e);
    setConfirmClear(false);
    clearFunFactTimers();
    setActiveFunFact(null);

    if (tool === 'fill') {
      pushUndoSnapshot();
      let outlineMask: ImageData | null = null;
      if (mode === 'colouring' && guideCanvasRef.current) {
        const gCtx = guideCanvasRef.current.getContext('2d');
        if (gCtx) {
          outlineMask = gCtx.getImageData(0, 0, CANVAS_W, CANVAS_H);
        }
      }
      const changed = floodFillCanvas(ctx, pt.x, pt.y, selectedColor, outlineMask);
      if (changed) {
        soundEffectsController.playColorFillPop();
        schedulePauseFunFact(1900, 'Colouring Pause');
      } else {
        undoStackRef.current.pop();
        syncHistoryMeta();
      }
      return;
    }

    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors on synthetic pointers
    }

    if (tool === 'shape') {
      shapeDragStartRef.current = pt;
      isDrawingRef.current = true;
      renderGuideLayer(pt);
      return;
    }

    pushUndoSnapshot();
    isDrawingRef.current = true;
    lastPointRef.current = pt;
    strokeSegment(ctx, pt, { x: pt.x + 0.01, y: pt.y + 0.01 });
    if (tool === 'brush' || tool === 'crayon' || tool === 'rainbow' || tool === 'eraser') {
      soundEffectsController.triggerPencilScratch(6, tool);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = paintCanvasRef.current;
    if (!canvas) return;
    const pt = getCanvasPoint(e);

    if (tool === 'shape') {
      renderGuideLayer(pt);
      return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx || !lastPointRef.current) return;

    const dist = Math.hypot(pt.x - lastPointRef.current.x, pt.y - lastPointRef.current.y);
    strokeSegment(ctx, lastPointRef.current, pt);
    if (tool === 'brush' || tool === 'crayon' || tool === 'rainbow' || tool === 'eraser') {
      soundEffectsController.triggerPencilScratch(dist, tool);
    }
    lastPointRef.current = pt;
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = paintCanvasRef.current;
    if (canvas) {
      try {
        if (canvas.hasPointerCapture(e.pointerId)) {
          canvas.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
    }

    if (tool === 'shape' && shapeDragStartRef.current && canvas) {
      const ctx = canvas.getContext('2d');
      const endPt = getCanvasPoint(e);
      const startPt = shapeDragStartRef.current;
      const dist = Math.hypot(endPt.x - startPt.x, endPt.y - startPt.y);

      if (ctx) {
        pushUndoSnapshot();
        if (dist < 14) {
          // Single tap stamps a cheerful default shape at tapped spot
          const stampSize = 72 + brushSizeIdx * 24;
          drawShapeStamp(ctx, selectedShape, startPt.x, startPt.y, stampSize, selectedColor, shapeFilled);
        } else {
          const cx = (startPt.x + endPt.x) / 2;
          const cy = (startPt.y + endPt.y) / 2;
          const stampSize = Math.max(44, Math.min(420, dist));
          drawShapeStamp(ctx, selectedShape, cx, cy, stampSize, selectedColor, shapeFilled);
        }
        playStampSound(muted);
      }
      shapeDragStartRef.current = null;
      isDrawingRef.current = false;
      renderGuideLayer();
      schedulePauseFunFact(1800, 'Shape Pause');
      return;
    }

    isDrawingRef.current = false;
    lastPointRef.current = null;
    soundEffectsController.stopPencilScratch();
    schedulePauseFunFact(2000, 'Drawing Pause');
  };

  /** Composite paint + cartoon outlines (when in colouring mode) to PNG data URL */
  const renderCompositeDataUrl = useCallback((): string => {
    const paint = paintCanvasRef.current;
    if (!paint) return '';
    const out = document.createElement('canvas');
    out.width = CANVAS_W;
    out.height = CANVAS_H;
    const ctx = out.getContext('2d');
    if (!ctx) return '';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.drawImage(paint, 0, 0);

    // Burn colouring book outlines on top so saved art keeps its crisp cartoon lines
    if (mode === 'colouring' && guideCanvasRef.current) {
      ctx.drawImage(guideCanvasRef.current, 0, 0);
    }
    return out.toDataURL('image/png');
  }, [mode]);

  const captureTemplateDataUrl = useCallback((): string => {
    const out = document.createElement('canvas');
    out.width = CANVAS_W;
    out.height = CANVAS_H;
    const ctx = out.getContext('2d');
    if (!ctx) return '';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    renderKidsTemplateToCanvas(ctx, selectedTemplate, CANVAS_W, CANVAS_H, {
      mode: 'colored',
      difficulty: drawingDifficulty,
    });
    return out.toDataURL('image/png');
  }, [selectedTemplate, drawingDifficulty]);

  const handleOpenSaveModal = () => {
    const defaultName =
      mode === 'free-draw'
        ? 'My Free Drawing'
        : `${selectedTemplate.title} Art`;
    setSaveTitleDraft(defaultName);
    setShowSaveModal(true);
  };

  const handleConfirmSaveArtwork = (e: React.FormEvent) => {
    e.preventDefault();
    const dataUrl = renderCompositeDataUrl();
    if (!dataUrl) return;
    const cleanTitle = saveTitleDraft.trim() || 'My Artwork';
    const nextItem: KidsSavedArtwork = {
      id: `kid-art-${Date.now().toString(36)}`,
      title: cleanTitle,
      templateId: mode === 'free-draw' ? undefined : selectedTemplate.id,
      category: mode === 'free-draw' ? 'freestyle' : selectedTemplate.category,
      mode,
      ageLevel,
      imageDataUrl: dataUrl,
      createdAt: Date.now(),
    };
    const nextGallery = [nextItem, ...gallery].slice(0, 36);
    const saved = saveKidsGallery(nextGallery);
    if (!saved) {
      showToast({
        variant: 'error',
        title: 'Gallery storage is full',
        description: 'Delete an old artwork or download this picture directly.',
      });
      return;
    }
    setGallery(nextGallery);
    setShowSaveModal(false);
    playSuccessFanfare(muted);
    showToast({
      variant: 'success',
      title: 'Saved to My Art Gallery!',
      description: `"${cleanTitle}" is safely stored on this device.`,
    });
  };

  const handleDownloadArtwork = (dataUrl?: string, name?: string) => {
    const url = dataUrl || renderCompositeDataUrl();
    if (!url) return;
    const safeName =
      (name || (mode === 'free-draw' ? 'kids-drawing' : selectedTemplate.title))
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'kids-artwork';
    const link = document.createElement('a');
    link.href = url;
    link.download = `${safeName}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    playSuccessFanfare(muted);
    showToast({
      variant: 'success',
      title: 'Picture downloaded!',
      description: `${safeName}.png saved to your downloads.`,
    });
  };

  const handleOpenArtworkInCanvas = (art: KidsSavedArtwork) => {
    const img = new Image();
    img.onload = () => {
      setView('canvas');
      setMode('free-draw');
      if (tool === 'fill') setTool('brush');
      window.setTimeout(() => {
        const canvas = paintCanvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        undoStackRef.current = [];
        redoStackRef.current = [];
        syncHistoryMeta();
      }, 40);
      playPopSound(muted);
    };
    img.src = art.imageDataUrl;
  };

  const handleDeleteGalleryItem = (id: string) => {
    const next = gallery.filter((g) => g.id !== id);
    setGallery(next);
    saveKidsGallery(next);
    playUndoSound(muted);
  };

  const currentStep = selectedTemplate.steps[activeStepIndex] || selectedTemplate.steps[0];
  const nextStep =
    activeStepIndex + 1 < selectedTemplate.steps.length
      ? selectedTemplate.steps[activeStepIndex + 1]
      : null;
  const isFinalStep = activeStepIndex >= selectedTemplate.steps.length - 1;

  const handleNextStep = () => {
    if (!isFinalStep) {
      setActiveStepIndex((prev) => Math.min(selectedTemplate.steps.length - 1, prev + 1));
      playStepSound(muted);
      schedulePauseFunFact(1200, 'Next Step Break');
    } else {
      // Celebration & switch to fill bucket so kids can colour in their masterpiece!
      playSuccessFanfare(muted);
      setTool('fill');
      setSelectedColor(selectedTemplate.suggestedColors[0] || '#EF4444');
      schedulePauseFunFact(1400, 'Colouring Time');
      showToast({
        variant: 'success',
        title: `Awesome job drawing ${selectedTemplate.title}!`,
        description: 'Tap any colour and fill your drawing, or save it to your gallery.',
      });
    }
  };

  return (
    <div
      className="flex-1 min-h-0 flex flex-col bg-[#F4F7FB] dark:bg-[#0E131A] text-[#1E293B] dark:text-slate-100"
      onPointerDownCapture={() => {
        hasUserInteractedRef.current = true;
        soundEffectsController.unlockAudio();
      }}
      onKeyDownCapture={() => {
        hasUserInteractedRef.current = true;
        soundEffectsController.unlockAudio();
      }}
    >
      {/* Kid-Friendly Workspace Bar */}
      <div className="bg-white dark:bg-[#14171D] border-b border-slate-200 dark:border-[#252932] px-3 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        {/* Left: Kids Activity Modes */}
        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-0.5 sm:pb-0">
          {(
            [
              { id: 'step-by-step', label: 'Step-by-Step', icon: Pencil },
              { id: 'trace', label: 'Tracing Mode', icon: Sparkles },
              { id: 'colouring', label: 'Colouring Book', icon: BookOpen },
              { id: 'free-draw', label: 'Free Draw', icon: Paintbrush },
            ] as Array<{ id: KidsActivityMode; label: string; icon: React.FC<{ className?: string }> }>
          ).map((item) => {
            const Icon = item.icon;
            const active = view === 'canvas' && mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectMode(item.id)}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#2563EB] text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-[#1E222B] text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-[#272C37]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => {
              playPopSound(muted);
              soundEffectsController.stopPencilScratch();
              setView(view === 'animate' ? 'canvas' : 'animate');
            }}
            className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              view === 'animate'
                ? 'bg-[#7C3AED] text-white shadow-sm'
                : 'bg-violet-50 dark:bg-violet-950/40 text-violet-800 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/50 border border-violet-200 dark:border-violet-800/60'
            }`}
          >
            <Film className="w-4 h-4 shrink-0" />
            <span>Animate Picture</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playPopSound(muted);
              soundEffectsController.stopPencilScratch();
              setView(view === 'gallery' ? 'canvas' : 'gallery');
            }}
            className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              view === 'gallery'
                ? 'bg-[#10B981] text-white shadow-sm'
                : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-200 dark:border-emerald-800/60'
            }`}
          >
            <FolderHeart className="w-4 h-4 shrink-0" />
            <span>My Gallery ({gallery.length})</span>
          </button>
        </div>

        {/* Right: Drawing Difficulty, Age Level, Sound Mute, Theme Toggle & Back to Adult Studio */}
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <div
            className="flex items-center bg-slate-100 dark:bg-[#1E222B] p-1 rounded-xl"
            role="group"
            aria-label="Drawing difficulty"
          >
            <span className="px-2 text-[11px] font-bold text-slate-500 dark:text-slate-400 hidden xl:inline">
              Difficulty:
            </span>
            {DRAWING_DIFFICULTIES.map((diff) => (
              <button
                key={diff.id}
                type="button"
                title={diff.subtitle}
                onClick={() => handleSelectDrawingDifficulty(diff.id)}
                className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  drawingDifficulty === diff.id
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {diff.label}
              </button>
            ))}
          </div>

          <div className="flex items-center bg-slate-100 dark:bg-[#1E222B] p-1 rounded-xl" role="group" aria-label="Age level complexity">
            {AGE_LEVELS.map((lvl) => (
              <button
                key={lvl.id}
                type="button"
                title={lvl.subtitle}
                onClick={() => handleSelectAgeLevel(lvl.id)}
                className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  ageLevel === lvl.id
                    ? 'bg-white dark:bg-[#2B313D] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {lvl.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-[#1E222B] px-2 py-1 rounded-xl shrink-0">
            <button
              type="button"
              onClick={() => {
                hasUserInteractedRef.current = true;
                soundEffectsController.unlockAudio();
                setMuted();
              }}
              aria-pressed={muted}
              aria-label={muted ? 'Turn sound effects on' : 'Mute all sound effects'}
              className={`min-h-[36px] px-2.5 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                muted
                  ? 'bg-white dark:bg-[#272C37] border-slate-200 dark:border-[#323846] text-slate-600 dark:text-slate-300'
                  : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-300'
              }`}
            >
              {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              <span className="hidden md:inline">{muted ? 'Muted' : 'Sounds On'}</span>
            </button>

            <div
              className="inline-flex items-center gap-1.5 px-1.5"
              role="group"
              aria-label="Pen scratch volume"
            >
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap hidden xl:inline">
                Pen Scratch
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={muted ? 0 : Math.round(scratchVolume * 100)}
                onChange={(e) => {
                  hasUserInteractedRef.current = true;
                  soundEffectsController.unlockAudio();
                  const pct = Number(e.target.value);
                  if (muted && pct > 0) {
                    setMuted(false);
                  }
                  setScratchVolume(pct / 100);
                  if (pct > 0) {
                    soundEffectsController.playScratchPreview('pen');
                  }
                }}
                aria-label="Pen scratch volume"
                title="Adjust Pen Scratch sound volume"
                className="w-16 sm:w-20 accent-[#2563EB] cursor-pointer"
              />
              <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 w-7 text-right tabular-nums">
                {muted || scratchVolume <= 0.01 ? 'Off' : `${Math.round(scratchVolume * 100)}%`}
              </span>
            </div>
          </div>

          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="min-h-[44px] px-2.5 py-2 rounded-xl border border-slate-200 dark:border-[#2E3440] bg-white dark:bg-[#1E222B] hover:bg-slate-50 dark:hover:bg-[#272C37] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden md:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-slate-600" />
                  <span className="hidden md:inline">Dark</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onBackToAdultStudio}
            className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-[#2E3440] bg-white dark:bg-[#1E222B] hover:bg-slate-50 dark:hover:bg-[#272C37] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Adult Studio</span>
          </button>
        </div>
      </div>

      {/* Main Content */}
      {view === 'gallery' && (
        <KidsGallery
          artworks={gallery}
          muted={muted}
          onBackToDrawing={() => setView('canvas')}
          onOpenArtwork={handleOpenArtworkInCanvas}
          onDownloadArtwork={(url, name) => handleDownloadArtwork(url, name)}
          onDeleteArtwork={handleDeleteGalleryItem}
        />
      )}

      {view === 'animate' && (
        <KidsAnimateStudio
          muted={muted}
          ageLevel={ageLevel}
          drawingDifficulty={drawingDifficulty}
          onChangeDrawingDifficulty={handleSelectDrawingDifficulty}
          preferences={preferences}
          customPresets={customPresets}
          presetCategories={presetCategories}
          selectedTemplate={selectedTemplate}
          onSaveCustomPreset={onSaveCustomPreset}
          onUpdateCustomPreset={onUpdateCustomPreset}
          onDeleteCustomPreset={onDeleteCustomPreset}
          onCreatePresetCategory={onCreatePresetCategory}
          onRenamePresetCategory={onRenamePresetCategory}
          onDeletePresetCategory={onDeletePresetCategory}
          onNavigatePath={onNavigatePath}
          onCaptureCanvasImage={renderCompositeDataUrl}
          onCaptureTemplateImage={captureTemplateDataUrl}
          onPracticeTemplateInCanvas={handlePracticeTemplateInCanvas}
        />
      )}

      <div
        className={
          view === 'canvas'
            ? 'flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden'
            : 'hidden'
        }
      >
          {/* Left / Top Zone: Template & Guide Sidebar (or Shape Builder in Free Draw) */}
          <aside className="w-full lg:w-80 xl:w-88 shrink-0 bg-white dark:bg-[#14171D] border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-[#252932] flex flex-col lg:h-full lg:overflow-y-auto">
            {/* Step-by-Step Guided Card */}
            {mode === 'step-by-step' && (
              <div className="p-4 border-b border-slate-200 dark:border-[#252932] bg-blue-50/50 dark:bg-blue-950/20">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-bold text-[#2563EB] dark:text-[#60A5FA]">
                    Step {activeStepIndex + 1} of {selectedTemplate.steps.length}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <div className="inline-flex items-center bg-white dark:bg-[#1E222B] border border-blue-200 dark:border-[#2E3440] rounded-lg p-0.5 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => {
                          playPopSound(muted);
                          setGuideSpeed('slow');
                          setReplayNonce((n) => n + 1);
                        }}
                        className={`px-2 py-0.5 rounded-md cursor-pointer ${
                          guideSpeed === 'slow'
                            ? 'bg-[#2563EB] text-white'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        Slow
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          playPopSound(muted);
                          setGuideSpeed('normal');
                          setReplayNonce((n) => n + 1);
                        }}
                        className={`px-2 py-0.5 rounded-md cursor-pointer ${
                          guideSpeed === 'normal'
                            ? 'bg-[#2563EB] text-white'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        Normal
                      </button>
                    </div>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="h-2 rounded-full bg-slate-200 dark:bg-[#252932] overflow-hidden mb-3">
                  <div
                    className="h-full bg-[#2563EB] transition-all duration-300"
                    style={{
                      width: `${((activeStepIndex + 1) / selectedTemplate.steps.length) * 100}%`,
                    }}
                  />
                </div>

                <div className="flex items-start gap-3">
                  <canvas
                    ref={stepPreviewCanvasRef}
                    width={160}
                    height={112}
                    className="w-28 sm:w-32 shrink-0 aspect-[10/7] rounded-xl border border-blue-200 dark:border-[#2E3440] bg-white shadow-xs"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5 truncate">
                      {selectedTemplate.title}
                    </div>
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                      {currentStep.instruction}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                      {currentStep.hint}
                    </p>
                  </div>
                </div>

                {activeReferenceImageUrl && (
                  <div className="mt-2.5 pt-2.5 border-t border-blue-200/70 dark:border-blue-900/50 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={activeReferenceImageUrl}
                        alt={selectedTemplate.title}
                        className="w-8 h-8 rounded-md object-cover border border-blue-200 dark:border-[#2E3440] bg-white shrink-0"
                      />
                      <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">
                        Uploaded picture guide
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        playPopSound(muted);
                        setShowRefPhoto((v) => !v);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#1E222B] border border-blue-200 dark:border-[#2E3440] text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-[#272C37] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      {showRefPhoto ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      <span>{showRefPhoto ? 'Hide Photo' : 'Show Photo'}</span>
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 mt-3">
                  <button
                    type="button"
                    disabled={activeStepIndex === 0}
                    onClick={() => {
                      playPopSound(muted);
                      setActiveStepIndex((i) => Math.max(0, i - 1));
                    }}
                    className="min-h-[44px] px-2 py-2 rounded-xl border border-slate-200 dark:border-[#2E3440] bg-white dark:bg-[#1E222B] hover:bg-slate-50 dark:hover:bg-[#272C37] disabled:opacity-40 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      playStepSound(muted);
                      setReplayNonce((n) => n + 1);
                    }}
                    className="min-h-[44px] px-2 py-2 rounded-xl border border-blue-200 dark:border-blue-800/60 bg-white dark:bg-[#1E222B] hover:bg-blue-50 dark:hover:bg-blue-950/40 text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA] inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Replay</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleNextStep}
                    className={`min-h-[44px] px-2 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center justify-center gap-1 cursor-pointer ${
                      isFinalStep
                        ? 'bg-[#10B981] hover:bg-[#059669]'
                        : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
                    }`}
                  >
                    <span>{isFinalStep ? 'Colour It!' : 'Next Step'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {nextStep && (
                  <button
                    type="button"
                    aria-pressed={previewNextStroke}
                    onClick={() => {
                      playPopSound(muted);
                      setPreviewNextStroke((v) => !v);
                    }}
                    className={`mt-2.5 w-full min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      previewNextStroke
                        ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800/60 text-amber-900 dark:text-amber-300'
                        : 'bg-white dark:bg-[#1E222B] border-slate-200 dark:border-[#2E3440] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#272C37]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                          previewNextStroke ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-600'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">Preview Next Stroke</span>
                    </span>
                    <span className="text-[11px] font-bold shrink-0">
                      {previewNextStroke ? 'On' : 'Off'}
                    </span>
                  </button>
                )}
              </div>
            )}

            {/* Tracing Mode Controls Card */}
            {mode === 'trace' && (
              <div className="p-4 border-b border-slate-200 dark:border-[#252932] bg-emerald-50/60 dark:bg-emerald-950/20">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      Tracing Mode · {selectedTemplate.title}
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      Follow the dotted lines right over the faint ghost picture!
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-col gap-2">
                  <button
                    type="button"
                    aria-pressed={showTraceGhost}
                    onClick={() => {
                      playPopSound(muted);
                      setShowTraceGhost((v) => !v);
                    }}
                    className={`w-full min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      showTraceGhost
                        ? 'bg-white dark:bg-[#1E222B] border-emerald-300 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                        : 'bg-slate-100 dark:bg-[#1E222B] border-slate-200 dark:border-[#2E3440] text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-[#272C37]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      {showTraceGhost ? (
                        <Eye className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <EyeOff className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                      )}
                      <span>Ghost Subject Overlay</span>
                    </span>
                    <span className="text-[11px] font-bold">
                      {showTraceGhost ? 'On' : 'Off'}
                    </span>
                  </button>

                  {showTraceGhost && (
                    <div
                      className="flex items-center gap-1 bg-white dark:bg-[#1E222B] border border-emerald-200/90 dark:border-emerald-900/50 p-1 rounded-xl"
                      role="group"
                      aria-label="Ghost overlay strength"
                    >
                      <span className="px-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                        Ghost:
                      </span>
                      {(
                        [
                          { label: 'Light', value: 0.14 },
                          { label: 'Medium', value: 0.22 },
                          { label: 'Clear', value: 0.36 },
                        ] as const
                      ).map((preset) => {
                        const active = Math.abs(traceGhostOpacity - preset.value) < 0.03;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => {
                              playPopSound(muted);
                              setTraceGhostOpacity(preset.value);
                            }}
                            className={`flex-1 min-h-[32px] px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                              active
                                ? 'bg-[#10B981] text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-[#272C37]'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <button
                    type="button"
                    aria-pressed={showTraceGuide}
                    onClick={() => {
                      playPopSound(muted);
                      setShowTraceGuide((v) => !v);
                    }}
                    className={`w-full min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer ${
                      showTraceGuide
                        ? 'bg-white dark:bg-[#1E222B] border-emerald-200 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                        : 'bg-[#10B981] border-[#10B981] text-white'
                    }`}
                  >
                    {showTraceGuide ? (
                      <>
                        <EyeOff className="w-4 h-4" />
                        <span>Hide Dotted Lines</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-4 h-4" />
                        <span>Show Dotted Lines</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Colouring Book Info Card */}
            {mode === 'colouring' && (
              <div className="p-4 border-b border-slate-200 dark:border-[#252932] bg-amber-50/50 dark:bg-amber-950/20">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Colouring: {selectedTemplate.title}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Pick any bright colour below, then tap inside any shape to fill it!
                </p>
                <div className="flex items-center gap-1.5 mt-2.5 flex-wrap">
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 mr-1">Try:</span>
                  {selectedTemplate.suggestedColors.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => {
                        playPopSound(muted);
                        setSelectedColor(hex);
                        setTool('fill');
                      }}
                      aria-label={`Select suggested colour ${hex}`}
                      className={`w-8 h-8 rounded-full border-2 transition-transform cursor-pointer ${
                        selectedColor.toLowerCase() === hex.toLowerCase()
                          ? 'border-slate-900 dark:border-white scale-110'
                          : 'border-white dark:border-slate-700 shadow-xs'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Free Draw / Shape Stamps Panel */}
            {mode === 'free-draw' && (
              <div className="p-4 border-b border-slate-200 dark:border-[#252932]">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Combine Easy Shapes</h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Pick a shape, then tap or drag on the paper to build pictures!
                </p>

                <div className="grid grid-cols-3 gap-2 mt-3">
                  {SHAPE_OPTIONS.map((sh) => {
                    const Icon = sh.icon;
                    const active = tool === 'shape' && selectedShape === sh.id;
                    return (
                      <button
                        key={sh.id}
                        type="button"
                        onClick={() => {
                          playPopSound(muted);
                          setTool('shape');
                          setSelectedShape(sh.id);
                        }}
                        className={`min-h-[48px] px-2 py-2 rounded-xl border text-xs font-semibold flex flex-col items-center justify-center gap-1 cursor-pointer ${
                          active
                            ? 'bg-[#2563EB] border-[#2563EB] text-white'
                            : 'bg-slate-50 dark:bg-[#1E222B] border-slate-200 dark:border-[#2E3440] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#272C37]'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        <span>{sh.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 mt-3">
                  <button
                    type="button"
                    onClick={() => {
                      playPopSound(muted);
                      setShapeFilled(true);
                      setTool('shape');
                    }}
                    className={`flex-1 min-h-[40px] px-3 rounded-xl text-xs font-semibold cursor-pointer ${
                      shapeFilled
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                        : 'bg-slate-100 dark:bg-[#1E222B] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#272C37]'
                    }`}
                  >
                    Filled Shape
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playPopSound(muted);
                      setShapeFilled(false);
                      setTool('shape');
                    }}
                    className={`flex-1 min-h-[40px] px-3 rounded-xl text-xs font-semibold cursor-pointer ${
                      !shapeFilled
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                        : 'bg-slate-100 dark:bg-[#1E222B] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#272C37]'
                    }`}
                  >
                    Outline Only
                  </button>
                </div>
              </div>
            )}

            {/* Category & Picture Library (plus Upload a Picture to Learn Step-by-Step) */}
            <div className="p-4 flex flex-col gap-3">
              <input
                ref={uploadInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleUploadPictureForSteps(file);
                  e.target.value = '';
                }}
              />

              <div className="p-3 rounded-xl border border-blue-200 dark:border-blue-500/30 bg-gradient-to-br from-blue-50 to-emerald-50/60 dark:from-blue-950/30 dark:to-emerald-950/25 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    Learn From Your Own Picture
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                  Upload any photo or cartoon and we&apos;ll show easy shapes &amp; steps to draw it!
                </p>
                <button
                  type="button"
                  disabled={isAnalyzingUpload}
                  onClick={() => uploadInputRef.current?.click()}
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shadow-xs cursor-pointer"
                >
                  {isAnalyzingUpload ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Looking at Picture...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4" />
                      <span>Upload Picture for Steps</span>
                    </>
                  )}
                </button>
                {uploadAnalyzeError && (
                  <p className="text-[11px] font-semibold text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-500/30 rounded-lg px-2.5 py-1.5">
                    {uploadAnalyzeError}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-bold text-slate-700 dark:text-slate-200">Pick a Picture Category</h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {showAllAgeTemplates
                      ? `All levels · ${filteredTemplates.length} pictures`
                      : `${ageProfile.label} · ${ageProfile.complexityLabel}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    playPopSound(muted);
                    setShowAllAgeTemplates((prev) => !prev);
                  }}
                  className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    showAllAgeTemplates
                      ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                      : 'bg-slate-50 dark:bg-[#1E222B] border-slate-200 dark:border-[#2E3440] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#272C37]'
                  }`}
                >
                  {showAllAgeTemplates ? 'Showing All' : `${filteredTemplates.length} Shown · All Ages`}
                </button>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:flex-wrap lg:overflow-visible">
                <button
                  type="button"
                  onClick={() => {
                    playPopSound(muted);
                    setSelectedCategory('all');
                  }}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedCategory === 'all'
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'bg-slate-100 dark:bg-[#1E222B] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#272C37]'
                  }`}
                >
                  All
                </button>
                {KIDS_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      playPopSound(muted);
                      setSelectedCategory(cat.id);
                    }}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedCategory === cat.id
                        ? 'bg-[#2563EB] text-white'
                        : 'bg-slate-100 dark:bg-[#1E222B] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#272C37]'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2.5">
                {filteredTemplates.map((tpl) => {
                  const isActive = tpl.id === selectedTemplate.id && mode !== 'free-draw';
                  const ageText =
                    tpl.ageLevel === 'beginner'
                      ? 'Ages 3–5'
                      : tpl.ageLevel === 'explorer'
                      ? 'Ages 6–8'
                      : 'Ages 9–12';
                  const stepLabel =
                    tpl.steps.length === 1 ? '1 step' : `${tpl.steps.length} steps`;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handleSelectTemplate(tpl)}
                      className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                        isActive
                          ? 'border-[#2563EB] bg-blue-50/70 dark:bg-blue-950/35 ring-2 ring-[#2563EB]/20'
                          : 'border-slate-200 dark:border-[#2E3440] bg-white dark:bg-[#1A1D24] hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      <TemplateThumb template={tpl} />
                      <div className="mt-1.5 px-0.5">
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {tpl.title}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {stepLabel} · {ageText}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>

          {/* Right / Main Zone: Interactive Drawing Board + Tactile Tools & Colours */}
          <main className="flex-1 min-w-0 flex flex-col justify-between p-3 sm:p-5 gap-3 lg:overflow-y-auto">
            {/* Top Action Strip: Undo, Redo, Clear, Save, Download */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={!historyMeta.canUndo}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#2E3440] bg-white dark:bg-[#1E222B] hover:bg-slate-50 dark:hover:bg-[#272C37] disabled:opacity-40 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Undo</span>
                </button>
                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={!historyMeta.canRedo}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#2E3440] bg-white dark:bg-[#1E222B] hover:bg-slate-50 dark:hover:bg-[#272C37] disabled:opacity-40 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCw className="w-4 h-4" />
                  <span>Redo</span>
                </button>
                <button
                  type="button"
                  onClick={handleClearCanvas}
                  className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    confirmClear
                      ? 'bg-red-600 border-red-600 text-white'
                      : 'bg-white dark:bg-[#1E222B] border-slate-200 dark:border-[#2E3440] hover:bg-red-50 dark:hover:bg-red-950/40 text-slate-700 dark:text-slate-300 hover:text-red-700 dark:hover:text-red-300'
                  }`}
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{confirmClear ? 'Tap Again to Clear' : 'Clear'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playPopSound(muted);
                    setFunFactsEnabled((prev) => {
                      const next = !prev;
                      if (next) {
                        showFunFactPopup('Fun Fact');
                      } else {
                        clearFunFactTimers();
                        setActiveFunFact(null);
                      }
                      return next;
                    });
                  }}
                  aria-pressed={funFactsEnabled}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    funFactsEnabled
                      ? 'bg-amber-50 dark:bg-amber-950/35 border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200 hover:bg-amber-100/80 dark:hover:bg-amber-950/50'
                      : 'bg-white dark:bg-[#1E222B] border-slate-200 dark:border-[#2E3440] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#272C37]'
                  }`}
                >
                  <Lightbulb className={`w-4 h-4 ${funFactsEnabled ? 'text-amber-500' : 'text-slate-400'}`} />
                  <span className="hidden sm:inline">Fun Facts</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleOpenSaveModal}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Save Artwork</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadArtwork()}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download</span>
                </button>
              </div>
            </div>

            {/* Central Drawing Stage on Wooden Table with Colored Pens & Paint Brushes */}
            <div className="flex-1 min-h-[300px] studio-wood-table rounded-2xl border border-[#B08959]/70 relative flex items-center justify-center p-2.5 pb-14 sm:px-11 sm:py-3 lg:px-13 lg:py-3.5 overflow-hidden">
              <TablePensOverlay
                leftPens={KIDS_TABLE_PENS_LEFT}
                rightPens={KIDS_TABLE_PENS_RIGHT}
                activeColor={
                  tool !== 'eraser' && tool !== 'rainbow' ? selectedColor : undefined
                }
                activeKind={tool === 'brush' ? 'brush' : tool === 'crayon' ? 'pen' : undefined}
                onSelectPen={(pen) => {
                  playPopSound(muted);
                  setSelectedColor(pen.color);
                  if (pen.kind === 'brush') {
                    setTool('brush');
                  } else if (tool === 'eraser' || tool === 'rainbow') {
                    setTool(mode === 'colouring' ? 'fill' : 'brush');
                  }
                }}
                actionHint={
                  tool === 'fill'
                    ? 'Pick fill bucket color'
                    : tool === 'shape'
                    ? 'Pick shape color'
                    : 'Pick pen & crayon color'
                }
                activeActionHint="Active drawing color"
                brushActionHint="Paint with brush in this color"
                activeBrushActionHint="Active paint brush color"
              />

              <div className="relative z-10 w-full max-w-[980px] aspect-[3/2]">
                <div
                  aria-hidden="true"
                  className="absolute inset-0 rounded-2xl bg-[#EFECE3] border border-[#D4CBB9] translate-x-1.5 translate-y-2 rotate-[0.6deg] shadow-md pointer-events-none"
                />
                <div className="relative w-full h-full bg-white rounded-2xl border border-[#D8D1C2] studio-paper-desk-shadow overflow-hidden select-none">
                <canvas
                  ref={paintCanvasRef}
                  width={CANVAS_W}
                  height={CANVAS_H}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={finishStroke}
                  onPointerCancel={finishStroke}
                  className="w-full h-full block touch-none cursor-crosshair"
                  aria-label="Kids drawing canvas"
                />
                <canvas
                  ref={guideCanvasRef}
                  width={CANVAS_W}
                  height={CANVAS_H}
                  className="absolute inset-0 w-full h-full pointer-events-none"
                />

                {/* Preview Next Stroke Overlay */}
                {mode === 'step-by-step' && nextStep && (
                  <div className="absolute top-3 left-3 right-3 flex items-start justify-between gap-2 pointer-events-none">
                    {previewNextStroke ? (
                      <div className="max-w-md bg-amber-50/92 dark:bg-[#1E222B]/95 backdrop-blur-xs border border-amber-300/90 dark:border-amber-500/50 rounded-xl px-3 py-2 shadow-xs flex items-center gap-2.5">
                        <span
                          className="w-3 h-3 rounded-full bg-amber-500 ring-2 ring-amber-200 dark:ring-amber-500/30 shrink-0"
                          aria-hidden="true"
                        />
                        <div className="min-w-0 text-xs leading-snug">
                          <span className="font-bold text-amber-900 dark:text-amber-300">Next Stroke Preview: </span>
                          <span className="text-amber-950 dark:text-slate-100 font-medium">{nextStep.instruction}</span>
                        </div>
                      </div>
                    ) : (
                      <div />
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        playPopSound(muted);
                        setPreviewNextStroke((v) => !v);
                      }}
                      aria-pressed={previewNextStroke}
                      className={`pointer-events-auto min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors ${
                        previewNextStroke
                          ? 'bg-white/95 dark:bg-[#1E222B]/95 border-amber-300 dark:border-amber-500/50 text-amber-900 dark:text-amber-200 hover:bg-amber-50 dark:hover:bg-[#272C37]'
                          : 'bg-white/90 dark:bg-[#1E222B]/90 border-slate-200 dark:border-[#2E3440] text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-[#272C37]'
                      }`}
                    >
                      {previewNextStroke ? (
                        <EyeOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      ) : (
                        <Eye className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                      )}
                      <span>{previewNextStroke ? 'Hide Next Preview' : 'Preview Next Stroke'}</span>
                    </button>
                  </div>
                )}

                {/* Encouraging "Did You Know?" Fun Fact Popup During Drawing Pauses */}
                {activeFunFact && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="absolute bottom-3 left-3 right-3 sm:left-auto sm:right-3 sm:w-[390px] z-20 rounded-2xl bg-gradient-to-br from-amber-50 via-white to-sky-50 dark:from-[#26231B] dark:via-[#1E222B] dark:to-[#18222C] border-2 border-amber-300/90 dark:border-amber-500/50 shadow-lg p-3.5 pointer-events-auto"
                  >
                    <div className="flex items-start gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-amber-400 text-white flex items-center justify-center shrink-0 shadow-xs">
                        <Lightbulb className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold uppercase tracking-wide text-amber-800 dark:text-amber-300 truncate">
                            {activeFunFact.subjectTitle} · Did you know?
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              clearFunFactTimers();
                              setActiveFunFact(null);
                            }}
                            aria-label="Close fun fact"
                            className="w-6 h-6 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-amber-100/70 dark:hover:bg-amber-900/40 flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                        <p className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300 mt-0.5">
                          {activeFunFact.encouragement}
                        </p>
                        <p className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed mt-1">
                          {activeFunFact.fact}
                        </p>
                        <div className="mt-2.5 flex items-center justify-between gap-2">
                          <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                            Touch the canvas anytime to keep drawing
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              playPopSound(muted);
                              showFunFactPopup('Fun Fact');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-900/50 hover:bg-amber-200/80 dark:hover:bg-amber-900/70 text-amber-950 dark:text-amber-200 text-[11px] font-bold shrink-0 cursor-pointer"
                          >
                            Another Fact
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
                </div>
              </div>
            </div>

            {/* Bottom Tool & Large Colour Dock */}
            <div className="bg-white dark:bg-[#14171D] rounded-2xl border border-slate-200 dark:border-[#252932] p-3 flex flex-col gap-3 shrink-0">
              {/* Row 1: Drawing Tools + Brush Size */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(
                    [
                      { id: 'brush', label: 'Brush', icon: Paintbrush },
                      { id: 'crayon', label: 'Crayon', icon: Pencil },
                      { id: 'rainbow', label: 'Rainbow', icon: Sparkles },
                      { id: 'fill', label: 'Fill', icon: PaintBucket },
                      { id: 'shape', label: 'Shapes', icon: Shapes },
                      { id: 'eraser', label: 'Eraser', icon: Eraser },
                    ] as Array<{
                      id: KidsTool;
                      label: string;
                      icon: React.FC<{ className?: string }>;
                    }>
                  ).map((t) => {
                    const Icon = t.icon;
                    const active = tool === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          playPopSound(muted);
                          setTool(t.id);
                        }}
                        className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#2563EB] text-white shadow-xs'
                            : 'bg-slate-100 dark:bg-[#1E222B] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#272C37]'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Inline Shape Selector whenever Shapes tool is active outside free-draw */}
                {tool === 'shape' && mode !== 'free-draw' && (
                  <div className="flex items-center gap-1 bg-blue-50 dark:bg-blue-950/35 p-1 rounded-xl border border-blue-100 dark:border-blue-500/30">
                    {SHAPE_OPTIONS.map((sh) => {
                      const Icon = sh.icon;
                      return (
                        <button
                          key={sh.id}
                          type="button"
                          title={sh.label}
                          aria-label={`Select ${sh.label} shape`}
                          onClick={() => {
                            playPopSound(muted);
                            setSelectedShape(sh.id);
                          }}
                          className={`min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center cursor-pointer ${
                            selectedShape === sh.id
                              ? 'bg-[#2563EB] text-white'
                              : 'text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-[#272C37]'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Visual Brush Sizes */}
                <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-[#1E222B] p-1 rounded-xl">
                  {BRUSH_SIZES.map((sz, idx) => (
                    <button
                      key={sz.id}
                      type="button"
                      aria-label={`${sz.label} brush size`}
                      title={`${sz.label} size`}
                      onClick={() => {
                        playPopSound(muted);
                        setBrushSizeIdx(idx);
                      }}
                      className={`min-w-[44px] min-h-[40px] px-2 rounded-lg flex items-center justify-center cursor-pointer ${
                        brushSizeIdx === idx
                          ? 'bg-white dark:bg-[#2B313D] shadow-xs ring-2 ring-[#2563EB]/30'
                          : 'hover:bg-white/60 dark:hover:bg-[#272C37]'
                      }`}
                    >
                      <span className={`${sz.dotClass} rounded-full bg-slate-900 dark:bg-slate-100 block`} />
                    </button>
                  ))}
                </div>
              </div>

              {/* Row 2: Large Joyful Colour Buttons */}
              <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                {KIDS_PALETTE_COLORS.map((c) => {
                  const isSelected =
                    selectedColor.toLowerCase() === c.hex.toLowerCase() &&
                    tool !== 'eraser' &&
                    tool !== 'rainbow';
                  const isLight = c.hex === '#FFFFFF' || c.hex === '#FACC15';
                  return (
                    <button
                      key={c.hex}
                      type="button"
                      title={c.name}
                      aria-label={`Pick ${c.name} colour`}
                      onClick={() => {
                        playPopSound(muted);
                        setSelectedColor(c.hex);
                        if (tool === 'eraser' || tool === 'rainbow') {
                          setTool(mode === 'colouring' ? 'fill' : 'brush');
                        }
                      }}
                      className={`min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl border-2 flex items-center justify-center shrink-0 transition-transform cursor-pointer ${
                        isSelected
                          ? 'border-slate-900 dark:border-white scale-110 shadow-sm'
                          : 'border-slate-200 dark:border-[#2E3440] hover:scale-105'
                      }`}
                      style={{ backgroundColor: c.hex }}
                    >
                      {isSelected && (
                        <Check
                          className={`w-5 h-5 ${isLight ? 'text-slate-900' : 'text-white'}`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </main>
        </div>

      {/* Save Artwork Modal */}
      {showSaveModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 dark:bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmSaveArtwork}
            className="w-full max-w-md bg-white dark:bg-[#14171D] rounded-2xl border border-slate-200 dark:border-[#252932] shadow-xl p-6 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                Save Your Artwork
              </h2>
              <button
                type="button"
                onClick={() => setShowSaveModal(false)}
                aria-label="Close save dialog"
                className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1E222B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">Picture Name</span>
              <input
                type="text"
                value={saveTitleDraft}
                onChange={(e) => setSaveTitleDraft(e.target.value)}
                maxLength={50}
                autoFocus
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 dark:border-[#2E3440] bg-white dark:bg-[#1E222B] text-sm text-slate-900 dark:text-slate-100 focus:border-[#2563EB] focus:outline-none"
                placeholder="My Happy Drawing"
              />
            </label>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowSaveModal(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-[#2E3440] text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1E222B] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>Save to Gallery</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
