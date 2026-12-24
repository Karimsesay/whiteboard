import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Film,
  Gauge,
  Image as ImageIcon,
  LayoutGrid,
  Lightbulb,
  Palette,
  Paintbrush,
  Pencil,
  Play,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { StudioEditor } from '../components/StudioEditor';
import { useToast } from '../components/ToastProvider';
import {
  DEFAULT_LAYER_VISIBILITY,
  DEFAULT_PLAYBACK,
  DEFAULT_SETTINGS,
} from '../data/samples';
import { DEFAULT_SCRIPT_SETTINGS } from '../engine/scriptEngine';
import {
  CustomStylePreset,
  DrawingProject,
  StudioPreferences,
  TimelineClipSegment,
} from '../types/studio';
import {
  analyzeKidsUploadedImage,
  buildKidScriptFromTemplate,
  KidsAnalyzedDrawingResult,
} from './kidsImageAnalyzer';
import { getKidsFunFactEntry } from './kidsFunFacts';
import {
  playPopSound,
  playStepSound,
  playSuccessFanfare,
  soundEffectsController,
  usePenScratchVolume,
} from './kidsSounds';
import { KIDS_TEMPLATES, renderKidsTemplateToCanvas } from './kidsTemplates';
import { KidsAgeLevel, KidsDrawingDifficulty, KidsTemplate } from './kidsTypes';

const KIDS_ANIMATE_STORAGE_KEY = 'whiteboardanimation_kids_animate_project_v1';
const KIDS_ANIMATE_GUIDE_STORAGE_KEY = 'whiteboardanimation_kids_animate_guide_v1';

const KIDS_SPEED_OPTIONS = [
  { value: 0.25, label: '0.25× Very Slow' },
  { value: 0.5, label: '0.5× Slow' },
  { value: 0.75, label: '0.75× Gentle' },
  { value: 1, label: '1× Normal' },
];

type StoredKidGuide = KidsTemplate & {
  summary?: string;
  sourceImageUrl?: string;
};

interface PlaybackSnapshot {
  currentTime: number;
  totalDuration: number;
  isPlaying: boolean;
  segments: TimelineClipSegment[];
  activeSegment?: TimelineClipSegment;
}

const StepMiniDiagram: React.FC<{
  template: KidsTemplate;
  stepIndex: number;
  difficulty?: KidsDrawingDifficulty;
}> = ({ template, stepIndex, difficulty }) => {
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
      mode: 'step-guide',
      activeStepIndex: stepIndex,
      stepAnimProgress: 1,
      difficulty,
    });
  }, [template, stepIndex, difficulty]);

  return (
    <canvas
      ref={ref}
      width={140}
      height={98}
      className="w-20 sm:w-24 aspect-[10/7] rounded-lg border border-blue-200 bg-white shrink-0"
    />
  );
};

const TemplateMiniThumb: React.FC<{ template: KidsTemplate }> = ({ template }) => {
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
      width={120}
      height={84}
      className="w-full aspect-[10/7] rounded-md border border-slate-200 bg-white"
    />
  );
};

function renderTemplateToDataUrl(
  tpl: KidsTemplate,
  difficulty: KidsDrawingDifficulty
): string {
  const out = document.createElement('canvas');
  out.width = 960;
  out.height = 640;
  const ctx = out.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, out.width, out.height);
  renderKidsTemplateToCanvas(ctx, tpl, out.width, out.height, {
    mode: 'colored',
    difficulty,
  });
  return out.toDataURL('image/png');
}

export interface KidsAnimateStudioProps {
  muted: boolean;
  ageLevel: KidsAgeLevel;
  drawingDifficulty: KidsDrawingDifficulty;
  onChangeDrawingDifficulty: (difficulty: KidsDrawingDifficulty) => void;
  preferences: StudioPreferences;
  customPresets: CustomStylePreset[];
  presetCategories: string[];
  selectedTemplate: KidsTemplate;
  onSaveCustomPreset: (preset: CustomStylePreset) => void;
  onUpdateCustomPreset: (preset: CustomStylePreset) => void;
  onDeleteCustomPreset: (id: string) => void;
  onCreatePresetCategory: (name: string) => void;
  onRenamePresetCategory: (oldName: string, newName: string) => void;
  onDeletePresetCategory: (name: string) => void;
  onNavigatePath?: (pathWithHash: string) => void;
  onCaptureCanvasImage: () => string;
  onCaptureTemplateImage: () => string;
  onPracticeTemplateInCanvas?: (template: KidsTemplate, referenceImageUrl?: string) => void;
}

function loadSavedKidsAnimateProject(): DrawingProject | null {
  try {
    const raw = window.localStorage.getItem(KIDS_ANIMATE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DrawingProject;
    if (!parsed || typeof parsed.imageUrl !== 'string' || !parsed.imageUrl) {
      return null;
    }
    return {
      ...parsed,
      settings: {
        ...DEFAULT_SETTINGS,
        ...parsed.settings,
        brush: { ...DEFAULT_SETTINGS.brush, ...parsed.settings?.brush },
      },
      playback: {
        ...DEFAULT_PLAYBACK,
        ...parsed.playback,
      },
      layerVisibility: {
        ...DEFAULT_LAYER_VISIBILITY,
        ...parsed.layerVisibility,
      },
    };
  } catch {
    return null;
  }
}

function loadSavedKidGuide(): StoredKidGuide | null {
  try {
    const raw = window.localStorage.getItem(KIDS_ANIMATE_GUIDE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredKidGuide;
    if (!parsed || !Array.isArray(parsed.steps) || parsed.steps.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

export const KidsAnimateStudio: React.FC<KidsAnimateStudioProps> = ({
  muted,
  ageLevel,
  drawingDifficulty,
  onChangeDrawingDifficulty,
  preferences,
  customPresets,
  presetCategories,
  selectedTemplate,
  onSaveCustomPreset,
  onUpdateCustomPreset,
  onDeleteCustomPreset,
  onCreatePresetCategory,
  onRenamePresetCategory,
  onDeletePresetCategory,
  onNavigatePath,
  onCaptureCanvasImage,
  onCaptureTemplateImage,
  onPracticeTemplateInCanvas,
}) => {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const analysisTokenRef = useRef(0);
  const seekNonceRef = useRef(1);
  const autoRecoveredProjectIdRef = useRef<string | null>(null);

  const [animateProject, setAnimateProject] = useState<DrawingProject | null>(() =>
    loadSavedKidsAnimateProject()
  );
  const [kidGuide, setKidGuide] = useState<StoredKidGuide | null>(() => loadSavedKidGuide());
  const [stepsViewMode, setStepsViewMode] = useState<'grid' | 'strip' | 'collapsed'>('grid');
  const [showQuickPicturePicker, setShowQuickPicturePicker] = useState(false);
  const [isAnalyzingSteps, setIsAnalyzingSteps] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [playbackSnapshot, setPlaybackSnapshot] = useState<PlaybackSnapshot>({
    currentTime: 0,
    totalDuration: 0,
    isPlaying: false,
    segments: [],
    activeSegment: undefined,
  });
  const [seekRequest, setSeekRequest] = useState<{
    time: number;
    play?: boolean;
    nonce: number;
  } | null>(null);

  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [funFactsEnabled, setFunFactsEnabled] = useState(true);
  const [activeFunFact, setActiveFunFact] = useState<{
    encouragement: string;
    fact: string;
    subjectTitle: string;
    pauseLabel?: string;
  } | null>(null);
  const factCycleIndexRef = useRef(0);
  const [scratchVolume, setScratchVolume] = usePenScratchVolume();
  const lastNonZeroScratchVolRef = useRef<number>(scratchVolume > 0.05 ? scratchVolume : 0.7);
  const prevVirtualTipRef = useRef<{
    x: number;
    y: number;
    phase: string;
    timeSec: number;
  } | null>(null);

  useEffect(() => {
    if (scratchVolume > 0.05) {
      lastNonZeroScratchVolRef.current = scratchVolume;
    }
  }, [scratchVolume]);

  const ageSortedTemplates = useMemo(() => {
    const tierOrder: Record<KidsAgeLevel, number> = {
      beginner: 0,
      explorer: 1,
      artist: 2,
    };
    return [...KIDS_TEMPLATES].sort((a, b) => {
      if (a.ageLevel === ageLevel && b.ageLevel !== ageLevel) return -1;
      if (b.ageLevel === ageLevel && a.ageLevel !== ageLevel) return 1;
      return tierOrder[a.ageLevel] - tierOrder[b.ageLevel];
    });
  }, [ageLevel]);

  const persistProject = useCallback((proj: DrawingProject | null) => {
    try {
      if (!proj) {
        window.localStorage.removeItem(KIDS_ANIMATE_STORAGE_KEY);
      } else {
        window.localStorage.setItem(KIDS_ANIMATE_STORAGE_KEY, JSON.stringify(proj));
        setLastSavedAt(Date.now());
      }
    } catch {
      // Ignore quota errors on large uploaded images while keeping state live
    }
  }, []);

  const persistGuide = useCallback((guide: StoredKidGuide | null) => {
    try {
      if (!guide) {
        window.localStorage.removeItem(KIDS_ANIMATE_GUIDE_STORAGE_KEY);
      } else {
        window.localStorage.setItem(KIDS_ANIMATE_GUIDE_STORAGE_KEY, JSON.stringify(guide));
      }
    } catch {
      // Ignore quota errors
    }
  }, []);

  useEffect(() => {
    return () => {
      setIsDraggingOver(false);
      soundEffectsController.stopPencilScratch();
    };
  }, []);

  const buildAnimationProject = useCallback(
    (
      title: string,
      imageUrl: string,
      sourceWidth: number,
      sourceHeight: number,
      fileSizeBytes?: number,
      initialScriptText?: string
    ): DrawingProject => {
      // Comfortable slower kid-friendly defaults so kids can follow every line and shape
      const targetSec = Math.max(32, preferences.defaultTargetDuration || 36);
      const holdVal = targetSec >= 120 ? 1.5 : 0.6;
      const budget = Math.max(24, targetSec - holdVal);
      const now = Date.now();

      return {
        id: `kids-anim-${now.toString(36)}`,
        title,
        imageUrl,
        sourceWidth: sourceWidth || 960,
        sourceHeight: sourceHeight || 640,
        createdAt: now,
        updatedAt: now,
        fileSizeBytes,
        isSample: false,
        settings: {
          ...DEFAULT_SETTINGS,
          strategy: 'step-by-step',
          style: 'pencil',
          inkColor: 'auto',
          smartSuggest: true,
          stepPause: drawingDifficulty === 'simple' ? 0.85 : 0.65,
          colorBrushPause: drawingDifficulty === 'simple' ? 0.85 : 0.65,
          difficultyMode: drawingDifficulty,
          inkThreshold: drawingDifficulty === 'simple' ? 0.4 : 0.58,
          lineDuration: Math.min(600, Math.round(budget * 0.65)),
          colorDuration: Math.min(600, Math.round(budget * 0.35)),
          hold: holdVal,
          brush: {
            ...DEFAULT_SETTINGS.brush,
            size: drawingDifficulty === 'simple' ? 1.1 : 0.85,
          },
        },
        playback: {
          ...DEFAULT_PLAYBACK,
          speed: 0.5,
          handStyle: 'pencil',
          surface: preferences.defaultExportSurface || 'paper',
        },
        layerVisibility: { ...DEFAULT_LAYER_VISIBILITY },
        ...(initialScriptText
          ? {
              script: {
                ...DEFAULT_SCRIPT_SETTINGS,
                text: initialScriptText,
                showCaptions: true,
                readAloud: true,
                voiceRate: 0.9,
                fontSize: 'lg',
                captionStyle: 'card',
                afterReadMode: 'move',
              },
            }
          : {}),
      };
    },
    [
      drawingDifficulty,
      preferences.defaultExportSurface,
      preferences.defaultTargetDuration,
    ]
  );

  const runVisionStepAnalysis = useCallback(
    async (projectId: string, imageUrl: string, titleHint: string) => {
      const token = ++analysisTokenRef.current;
      setIsAnalyzingSteps(true);
      setAnalysisError(null);
      setStepsViewMode((prev) => (prev === 'collapsed' ? 'grid' : prev));

      try {
        const result: KidsAnalyzedDrawingResult = await analyzeKidsUploadedImage(
          imageUrl,
          ageLevel,
          titleHint,
          drawingDifficulty
        );
        if (analysisTokenRef.current !== token) return;

        const storedGuide: StoredKidGuide = {
          ...result,
          sourceImageUrl: imageUrl,
        };
        setKidGuide(storedGuide);
        persistGuide(storedGuide);

        const guideScript = buildKidScriptFromTemplate(result, result.summary);
        setAnimateProject((prev) => {
          if (!prev || prev.id !== projectId) return prev;
          const updated: DrawingProject = {
            ...prev,
            title: result.title || prev.title,
            updatedAt: Date.now(),
            script:
              prev.script?.text?.trim()
                ? prev.script
                : {
                    ...DEFAULT_SCRIPT_SETTINGS,
                    text: guideScript,
                    showCaptions: true,
                    readAloud: true,
                    voiceRate: 0.9,
                    fontSize: 'lg',
                    captionStyle: 'card',
                    afterReadMode: 'move',
                  },
          };
          persistProject(updated);
          return updated;
        });
      } catch (err) {
        if (analysisTokenRef.current !== token) return;
        setAnalysisError(
          err instanceof Error
            ? err.message
            : 'Could not look at this picture to make step-by-step instructions.'
        );
      } finally {
        if (analysisTokenRef.current === token) {
          setIsAnalyzingSteps(false);
        }
      }
    },
    [ageLevel, drawingDifficulty, persistGuide, persistProject]
  );

  // Recover steps automatically if an existing animated project was restored without kidGuide
  useEffect(() => {
    if (!animateProject || isAnalyzingSteps) return;
    if (kidGuide && kidGuide.steps.length > 0) return;
    if (autoRecoveredProjectIdRef.current === animateProject.id) return;
    autoRecoveredProjectIdRef.current = animateProject.id;

    const matchingTemplate = KIDS_TEMPLATES.find(
      (t) => t.title.toLowerCase() === animateProject.title.trim().toLowerCase()
    );
    if (matchingTemplate) {
      const recovered: StoredKidGuide = {
        ...matchingTemplate,
        summary: `Follow all ${matchingTemplate.steps.length} easy steps to draw ${matchingTemplate.title}!`,
        sourceImageUrl: animateProject.imageUrl,
      };
      setKidGuide(recovered);
      persistGuide(recovered);
      return;
    }

    void runVisionStepAnalysis(
      animateProject.id,
      animateProject.imageUrl,
      animateProject.title
    );
  }, [animateProject, kidGuide, isAnalyzingSteps, persistGuide, runVisionStepAnalysis]);

  const handleImageFile = useCallback(
    (file: File) => {
      setUploadError(null);
      if (file.size > 10 * 1024 * 1024) {
        setUploadError('Please choose an image smaller than 10 MB.');
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!dataUrl) {
          setUploadError('Could not read the selected image.');
          return;
        }

        const img = new Image();
        img.onload = () => {
          const cleanTitle =
            file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() ||
            'My Uploaded Picture';
          const nextProj = buildAnimationProject(
            cleanTitle,
            dataUrl,
            img.naturalWidth || 1024,
            img.naturalHeight || 576,
            file.size
          );
          autoRecoveredProjectIdRef.current = nextProj.id;
          setAnimateProject(nextProj);
          persistProject(nextProj);
          setKidGuide(null);
          persistGuide(null);
          setShowQuickPicturePicker(false);
          playSuccessFanfare(muted);
          showToast({
            variant: 'success',
            title: 'Picture loaded! Making easy steps...',
            description: `Looking at "${cleanTitle}" to write simple shape steps at a slow, kid-friendly pace.`,
          });
          void runVisionStepAnalysis(nextProj.id, dataUrl, cleanTitle);
        };
        img.onerror = () => {
          setUploadError('That file does not appear to be a valid image (PNG, JPG, WEBP, or SVG).');
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    },
    [buildAnimationProject, muted, persistGuide, persistProject, runVisionStepAnalysis, showToast]
  );

  const handleUseCanvasDrawing = () => {
    const dataUrl = onCaptureCanvasImage();
    if (!dataUrl) return;
    playPopSound(muted);
    const nextProj = buildAnimationProject('My Canvas Drawing', dataUrl, 960, 640);
    autoRecoveredProjectIdRef.current = nextProj.id;
    setAnimateProject(nextProj);
    persistProject(nextProj);
    setKidGuide(null);
    persistGuide(null);
    setShowQuickPicturePicker(false);
    showToast({
      variant: 'success',
      title: 'Canvas drawing loaded!',
      description: 'Playing slowly step-by-step and building simple shape instructions.',
    });
    void runVisionStepAnalysis(nextProj.id, dataUrl, 'My Canvas Drawing');
  };

  const handleLoadTemplateForAnimation = useCallback(
    (tpl: KidsTemplate) => {
      const dataUrl =
        tpl.id === selectedTemplate.id
          ? onCaptureTemplateImage() || renderTemplateToDataUrl(tpl, drawingDifficulty)
          : renderTemplateToDataUrl(tpl, drawingDifficulty);
      if (!dataUrl) return;
      playPopSound(muted);
      analysisTokenRef.current++;
      setIsAnalyzingSteps(false);
      setAnalysisError(null);
      const templateGuide: StoredKidGuide = {
        ...tpl,
        summary: `Follow all ${tpl.steps.length} easy steps to draw ${tpl.title}!`,
        sourceImageUrl: dataUrl,
      };
      const nextProj = buildAnimationProject(
        tpl.title,
        dataUrl,
        960,
        640,
        undefined,
        buildKidScriptFromTemplate(tpl, templateGuide.summary)
      );
      autoRecoveredProjectIdRef.current = nextProj.id;
      setAnimateProject(nextProj);
      persistProject(nextProj);
      setKidGuide(templateGuide);
      persistGuide(templateGuide);
      setStepsViewMode('grid');
      setShowQuickPicturePicker(false);
    },
    [
      buildAnimationProject,
      drawingDifficulty,
      muted,
      onCaptureTemplateImage,
      persistGuide,
      persistProject,
      selectedTemplate.id,
    ]
  );

  const handleUseTemplatePicture = () => {
    handleLoadTemplateForAnimation(selectedTemplate);
  };

  const handleUpdateProject = useCallback(
    (updated: DrawingProject) => {
      setAnimateProject(updated);
      persistProject(updated);
    },
    [persistProject]
  );

  const prevDifficultyRef = useRef<KidsDrawingDifficulty>(drawingDifficulty);
  useEffect(() => {
    if (prevDifficultyRef.current === drawingDifficulty) return;
    prevDifficultyRef.current = drawingDifficulty;

    if (animateProject) {
      const nextBrushSize = drawingDifficulty === 'simple' ? 1.28 : 0.82;
      const nextInkThreshold = drawingDifficulty === 'simple' ? 0.42 : 0.62;
      const updated: DrawingProject = {
        ...animateProject,
        updatedAt: Date.now(),
        settings: {
          ...animateProject.settings,
          difficultyMode: drawingDifficulty,
          inkThreshold: nextInkThreshold,
          stepPause: drawingDifficulty === 'simple' ? 0.95 : 0.75,
          colorBrushPause: drawingDifficulty === 'simple' ? 0.85 : 0.65,
          brush: {
            ...animateProject.settings.brush,
            size: nextBrushSize,
          },
        },
      };
      handleUpdateProject(updated);

      if (kidGuide?.id.startsWith('uploaded-') && kidGuide.sourceImageUrl) {
        void runVisionStepAnalysis(
          animateProject.id,
          kidGuide.sourceImageUrl,
          animateProject.title
        );
      }
    }
  }, [drawingDifficulty, animateProject, kidGuide, handleUpdateProject, runVisionStepAnalysis]);

  const handleSpeedPreset = (nextSpeed: number) => {
    if (!animateProject) return;
    playPopSound(muted);
    const updated: DrawingProject = {
      ...animateProject,
      updatedAt: Date.now(),
      playback: {
        ...animateProject.playback,
        speed: nextSpeed,
      },
    };
    handleUpdateProject(updated);
  };

  const showNextAnimateFunFact = useCallback(
    (pauseLabel?: string) => {
      const subjectTemplate =
        kidGuide ||
        (animateProject?.title &&
        animateProject.title.toLowerCase() === selectedTemplate.title.toLowerCase()
          ? selectedTemplate
          : {
              id: animateProject?.id || selectedTemplate.id,
              title: animateProject?.title || selectedTemplate.title,
              category: selectedTemplate.category,
            });
      const entry = getKidsFunFactEntry(
        subjectTemplate,
        'step-by-step',
        factCycleIndexRef.current++
      );
      setActiveFunFact({
        encouragement: entry.encouragement,
        fact: entry.fact,
        subjectTitle: subjectTemplate.title || 'Drawing',
        pauseLabel,
      });
    },
    [animateProject?.id, animateProject?.title, kidGuide, selectedTemplate]
  );

  const handleHoldPauseChange = useCallback(
    (isHoldPause: boolean, segmentLabel?: string) => {
      if (!funFactsEnabled || !isHoldPause) {
        setActiveFunFact(null);
        return;
      }
      showNextAnimateFunFact(segmentLabel);
    },
    [funFactsEnabled, showNextAnimateFunFact]
  );

  const handleClearProject = () => {
    playPopSound(muted);
    analysisTokenRef.current++;
    autoRecoveredProjectIdRef.current = null;
    setIsAnalyzingSteps(false);
    setAnalysisError(null);
    setAnimateProject(null);
    persistProject(null);
    setKidGuide(null);
    persistGuide(null);
    setActiveFunFact(null);
    setUploadError(null);
  };

  const seekToAnimationTime = useCallback(
    (time: number, play = true) => {
      soundEffectsController.unlockAudio();
      setSeekRequest({
        time: Math.max(0, time),
        play,
        nonce: seekNonceRef.current++,
      });
    },
    []
  );

  const handleVirtualPenDraw = useCallback(
    (evt: {
      active: boolean;
      x: number;
      y: number;
      phase: 'sketch' | 'color' | 'hold' | 'done';
      brushSwapping?: boolean;
      isPlaying: boolean;
      timeSec: number;
    }) => {
      if (
        !evt.isPlaying ||
        !evt.active ||
        evt.brushSwapping ||
        (evt.phase !== 'sketch' && evt.phase !== 'color')
      ) {
        prevVirtualTipRef.current = null;
        if (!evt.isPlaying) {
          soundEffectsController.stopPencilScratch();
        }
        return;
      }

      const prev = prevVirtualTipRef.current;
      let dist = 7;
      if (prev && prev.phase === evt.phase && evt.timeSec >= prev.timeSec) {
        const rawDist = Math.hypot(evt.x - prev.x, evt.y - prev.y);
        if (rawDist > 90) {
          dist = 7.5;
        } else if (rawDist < 0.8) {
          dist = rawDist > 0.08 ? 3.2 : 0;
        } else {
          dist = rawDist;
        }
      }
      prevVirtualTipRef.current = {
        x: evt.x,
        y: evt.y,
        phase: evt.phase,
        timeSec: evt.timeSec,
      };

      if (dist <= 0) return;

      const handStyle = animateProject?.playback.handStyle;
      const scratchTool: 'pencil' | 'pen' | 'marker' | 'brush' =
        evt.phase === 'color'
          ? 'brush'
          : handStyle === 'pencil'
          ? 'pencil'
          : handStyle === 'brush'
          ? 'brush'
          : 'pen';

      soundEffectsController.triggerPencilScratch(dist, scratchTool);
    },
    [animateProject?.playback.handStyle]
  );

  // Map timeline segments to every drawing step + colouring brushes + final reveal
  const stepTimelineMap = useMemo(() => {
    const steps = kidGuide?.steps || [];
    const stepCount = Math.max(1, steps.length);
    const { segments, currentTime, totalDuration } = playbackSnapshot;

    const sketchSegs = segments.filter((s) => s.phase === 'sketch');
    const colorSegs = segments.filter((s) => s.phase === 'color');
    const finalHoldSeg = [...segments]
      .reverse()
      .find((s) => s.phase === 'hold' && s.label.toLowerCase().includes('hold'));

    const totalSketchSpan = sketchSegs.reduce((acc, s) => acc + Math.max(0.05, s.duration), 0);

    // Compute exact start time for each kid drawing step proportionally across sketch segments
    const stepRanges: Array<{ startTime: number; endTime: number }> = [];
    if (sketchSegs.length === 0 || totalSketchSpan <= 0.01) {
      const approxSketchEnd = Math.max(1, (totalDuration || 20) * 0.55);
      const slice = approxSketchEnd / stepCount;
      for (let i = 0; i < stepCount; i++) {
        stepRanges.push({ startTime: i * slice, endTime: (i + 1) * slice });
      }
    } else {
      const mapFractionToSketchTime = (frac: number): number => {
        const target = Math.max(0, Math.min(1, frac)) * totalSketchSpan;
        let acc = 0;
        for (const seg of sketchSegs) {
          const segDur = Math.max(0.05, seg.duration);
          if (acc + segDur >= target - 0.0001) {
            const inner = Math.max(0, Math.min(segDur, target - acc));
            return seg.startTime + inner;
          }
          acc += segDur;
        }
        return sketchSegs[sketchSegs.length - 1].endTime;
      };

      for (let i = 0; i < stepCount; i++) {
        stepRanges.push({
          startTime: mapFractionToSketchTime(i / stepCount),
          endTime: mapFractionToSketchTime((i + 1) / stepCount),
        });
      }
    }

    const sketchStartTime = sketchSegs[0]?.startTime ?? 0;
    const sketchEndTime =
      sketchSegs.length > 0 ? sketchSegs[sketchSegs.length - 1].endTime : stepRanges[stepCount - 1]?.endTime ?? 0;
    const colorStartTime = colorSegs[0]?.startTime ?? null;
    const colorEndTime =
      colorSegs.length > 0 ? colorSegs[colorSegs.length - 1].endTime : sketchEndTime;
    const finishTime =
      finalHoldSeg?.startTime ??
      (totalDuration > 0.4 ? Math.max(colorEndTime, totalDuration - 0.4) : totalDuration);

    // Distinct colour brushes detected in colour segments
    const brushes: Array<{
      id: string;
      name: string;
      color: string;
      startTime: number;
      endTime: number;
    }> = [];
    for (const seg of colorSegs) {
      const name = seg.brushName || seg.label.replace(/^[^·]+·\s*/, '') || 'Colour';
      const color = seg.brushColor || '#2563EB';
      const existing = brushes.find((b) => b.name === name);
      if (!existing) {
        brushes.push({
          id: seg.id,
          name,
          color,
          startTime: seg.startTime,
          endTime: seg.endTime,
        });
      } else {
        existing.endTime = Math.max(existing.endTime, seg.endTime);
      }
    }

    // Active stage calculation
    let phase: 'sketch' | 'color' | 'done' = 'sketch';
    let activeStepIndex = 0;

    if (totalDuration > 0 && currentTime >= Math.max(finishTime - 0.08, totalDuration - 0.15)) {
      phase = 'done';
      activeStepIndex = stepCount - 1;
    } else if (colorStartTime !== null && currentTime >= colorStartTime - 0.05) {
      phase = 'color';
      activeStepIndex = stepCount - 1;
    } else {
      phase = 'sketch';
      const found = stepRanges.findIndex(
        (r, idx) =>
          currentTime < r.endTime - 0.02 || idx === stepRanges.length - 1
      );
      activeStepIndex = Math.max(0, found);
    }

    const totalStageCount = stepCount + (colorStartTime !== null ? 1 : 0);
    const completedStages =
      phase === 'done'
        ? totalStageCount
        : phase === 'color'
        ? stepCount
        : activeStepIndex;
    const progressPct =
      phase === 'done'
        ? 100
        : Math.min(100, Math.round(((completedStages + 1) / Math.max(1, totalStageCount + 0.2)) * 100));

    return {
      stepRanges,
      sketchStartTime,
      sketchEndTime,
      colorStartTime,
      finishTime,
      brushes,
      phase,
      activeStepIndex,
      progressPct,
    };
  }, [kidGuide?.steps, playbackSnapshot]);

  const handleStepNavigation = (direction: 'prev' | 'replay' | 'next') => {
    if (!kidGuide) return;
    const count = kidGuide.steps.length;
    const { stepRanges, colorStartTime, phase, activeStepIndex } = stepTimelineMap;
    playStepSound(muted);

    if (direction === 'replay') {
      if (phase === 'color' && colorStartTime !== null) {
        seekToAnimationTime(colorStartTime, true);
      } else {
        seekToAnimationTime(stepRanges[activeStepIndex]?.startTime ?? 0, true);
      }
      return;
    }

    if (direction === 'prev') {
      const targetIdx =
        phase === 'color' || phase === 'done'
          ? count - 1
          : Math.max(0, activeStepIndex - 1);
      seekToAnimationTime(stepRanges[targetIdx]?.startTime ?? 0, true);
      return;
    }

    // direction === 'next'
    if (phase === 'sketch' && activeStepIndex + 1 < count) {
      seekToAnimationTime(stepRanges[activeStepIndex + 1]?.startTime ?? 0, true);
    } else if (phase === 'sketch' && colorStartTime !== null) {
      seekToAnimationTime(colorStartTime, true);
    } else {
      seekToAnimationTime(stepTimelineMap.finishTime, true);
    }
  };

  return (
    <div
      className="flex-1 min-h-0 flex flex-col bg-[#F6F4EF] dark:bg-[#13120F] text-[#1A1916] dark:text-[#F4F1EA]"
      onPointerDownCapture={() => soundEffectsController.unlockAudio()}
      onKeyDownCapture={() => soundEffectsController.unlockAudio()}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleImageFile(file);
          e.target.value = '';
        }}
      />

      {!animateProject ? (
        <div className="flex-1 overflow-y-auto p-4 sm:p-8 flex flex-col items-center justify-start">
          <div className="w-full max-w-4xl flex flex-col gap-5">
            <div className="bg-white dark:bg-[#1E1D19] rounded-2xl border border-[#DED8CC] dark:border-[#32302A] shadow-sm p-6 sm:p-8 flex flex-col gap-5">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-[#1E3A8A]/40 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
                  <Film className="w-6 h-6" />
                </div>
                <div>
                  <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-[#F4F1EA]">
                    Upload a Picture to Learn &amp; Animate Step-by-Step
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-[#A39E93] mt-1 leading-relaxed">
                    Upload any photo, cartoon, or sketch — or choose a picture below. We break it into
                    every easy shape step (like <em>&ldquo;Draw a big oval for the fish body&rdquo;</em>)
                    and animate each step slowly with voice guide, colour brushes, and video export.
                  </p>
                </div>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingOver(true);
                }}
                onDragLeave={() => setIsDraggingOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingOver(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleImageFile(file);
                }}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`rounded-2xl border-2 border-dashed p-7 text-center transition-colors cursor-pointer flex flex-col items-center justify-center gap-3 ${
                  isDraggingOver
                    ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-[#1E3A8A]/30'
                    : 'border-[#D0C9BA] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] hover:border-[#2563EB]/70 hover:bg-[#F2EFE8] dark:hover:bg-[#32302A]'
                }`}
              >
                <div className="w-14 h-14 rounded-2xl bg-white dark:bg-[#1E1D19] border border-[#DED8CC] dark:border-[#32302A] flex items-center justify-center text-[#2563EB] dark:text-[#60A5FA] shadow-xs">
                  <Upload className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-base font-bold text-slate-900 dark:text-[#F4F1EA]">
                    Drop a picture here, or tap to upload
                  </p>
                  <p className="text-xs text-slate-500 dark:text-[#A39E93] mt-1">
                    Supports PNG, JPEG, WEBP, and SVG images up to 10 MB
                  </p>
                </div>
                <span className="mt-1 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold inline-flex items-center gap-2 shadow-xs">
                  <Upload className="w-4 h-4" />
                  <span>Upload Picture</span>
                </span>
              </div>

              {uploadError && (
                <div className="px-4 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs font-semibold text-red-700 dark:text-red-300">
                  {uploadError}
                </div>
              )}

              <div className="pt-2 border-t border-slate-200 dark:border-[#2C2A24] flex flex-col gap-2.5">
                <span className="text-xs font-semibold text-slate-600 dark:text-[#A39E93]">
                  Or animate right away with all steps:
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleUseCanvasDrawing}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-[#32302A] bg-white dark:bg-[#262520] hover:bg-slate-50 dark:hover:bg-[#32302A] text-slate-800 dark:text-[#F4F1EA] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Paintbrush className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
                    <span>Animate My Canvas Drawing</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleUseTemplatePicture}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>
                      Animate &ldquo;{selectedTemplate.title}&rdquo; ({selectedTemplate.steps.length} Steps)
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* Preview All Steps for Selected Template */}
            <div className="bg-white dark:bg-[#1E1D19] rounded-2xl border border-[#DED8CC] dark:border-[#32302A] shadow-sm p-5 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-[#F4F1EA]">
                    All {selectedTemplate.steps.length} Drawing Steps for {selectedTemplate.title}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-[#A39E93]">
                    Click Animate above or choose another picture below to watch every step drawn slowly
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleUseTemplatePicture}
                  className="px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Animate All Steps</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {selectedTemplate.steps.map((step, idx) => (
                  <div
                    key={`${selectedTemplate.id}-preview-step-${idx}`}
                    className="rounded-xl border border-blue-200/80 dark:border-blue-900/50 bg-blue-50/40 dark:bg-blue-950/20 p-2.5 flex items-start gap-2.5"
                  >
                    <StepMiniDiagram
                      template={selectedTemplate}
                      stepIndex={idx}
                      difficulty={drawingDifficulty}
                    />
                    <div className="min-w-0 flex-1">
                      <span className="text-[10px] font-bold uppercase tracking-wide text-[#2563EB] dark:text-[#60A5FA]">
                        Step {idx + 1} of {selectedTemplate.steps.length}
                      </span>
                      <p className="text-xs font-bold text-slate-900 dark:text-[#F4F1EA] leading-snug mt-0.5">
                        {step.instruction}
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-[#A39E93] leading-snug mt-1">
                        {step.hint}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Quick Picture Gallery for 1-Tap Step Animation */}
            <div className="bg-white dark:bg-[#1E1D19] rounded-2xl border border-[#DED8CC] dark:border-[#32302A] shadow-sm p-5 flex flex-col gap-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-[#F4F1EA]">
                Or Pick Any Picture to Animate ({ageSortedTemplates.length} Pictures)
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                {ageSortedTemplates.slice(0, 12).map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleLoadTemplateForAnimation(tpl)}
                    className="p-2 rounded-xl border border-slate-200 dark:border-[#32302A] bg-white dark:bg-[#262520] hover:border-[#2563EB] hover:bg-blue-50/40 dark:hover:bg-[#1E3A8A]/30 text-left transition-colors cursor-pointer"
                  >
                    <TemplateMiniThumb template={tpl} />
                    <div className="mt-1.5 text-xs font-bold text-slate-900 dark:text-[#F4F1EA] truncate">
                      {tpl.title}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-[#A39E93]">
                      {tpl.steps.length} {tpl.steps.length === 1 ? 'step' : 'steps'}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Source & Kids Drawing Speed Sub-bar above full StudioEditor */}
          <div className="bg-white dark:bg-[#181713] border-b border-[#DED8CC] dark:border-[#2C2A24] px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={animateProject.imageUrl}
                alt={animateProject.title}
                className="w-8 h-8 rounded-md object-cover border border-[#DED8CC] dark:border-[#32302A] bg-[#FAF8F3] shrink-0"
              />
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#1A1916] dark:text-[#F4F1EA] truncate">
                  {animateProject.title}
                </div>
                <div className="text-[11px] text-[#5C5952] dark:text-[#A39E93] truncate">
                  Kid-paced step-by-step animation · Shape guide, voice reader &amp; video export
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {/* Kid-Friendly Drawing Speed Selector */}
              <div
                className="inline-flex items-center gap-1 bg-[#FAF8F3] dark:bg-[#262520] border border-[#DED8CC] dark:border-[#32302A] rounded-lg p-1"
                role="group"
                aria-label="Kids drawing speed"
              >
                <span className="inline-flex items-center gap-1 px-1.5 text-[11px] font-semibold text-[#5C5952] dark:text-[#A39E93]">
                  <Gauge className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                  <span className="hidden xl:inline">Speed:</span>
                </span>
                {KIDS_SPEED_OPTIONS.map((opt) => {
                  const active = Math.abs((animateProject.playback.speed || 1) - opt.value) < 0.05;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => handleSpeedPreset(opt.value)}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#2563EB] text-white'
                          : 'text-[#1A1916] dark:text-[#F4F1EA] hover:bg-[#EFECE4] dark:hover:bg-[#32302A]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {/* Drawing Difficulty Selector (Simple vs Detailed strokes) */}
              <div
                className="inline-flex items-center gap-1 bg-[#FAF8F3] dark:bg-[#262520] border border-[#DED8CC] dark:border-[#32302A] rounded-lg p-1"
                role="group"
                aria-label="Drawing difficulty"
              >
                <span className="px-1.5 text-[11px] font-semibold text-[#5C5952] dark:text-[#A39E93] hidden xl:inline">
                  Difficulty:
                </span>
                {(
                  [
                    {
                      id: 'simple',
                      label: 'Simple',
                      title: 'Fewer, broader strokes for easy following',
                    },
                    {
                      id: 'detailed',
                      label: 'Detailed',
                      title: 'Finer, more precise strokes for extra detail',
                    },
                  ] as const
                ).map((opt) => {
                  const active = drawingDifficulty === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.title}
                      onClick={() => {
                        if (drawingDifficulty !== opt.id) {
                          playPopSound(muted);
                          onChangeDrawingDifficulty(opt.id);
                        }
                      }}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#10B981] text-white'
                          : 'text-[#1A1916] dark:text-[#F4F1EA] hover:bg-[#EFECE4] dark:hover:bg-[#32302A]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {/* Pen Scratch Sound Volume Control */}
              <div
                className="inline-flex items-center gap-1.5 bg-[#FAF8F3] dark:bg-[#262520] border border-[#DED8CC] dark:border-[#32302A] rounded-lg px-2 py-1"
                role="group"
                aria-label="Pen scratch volume"
              >
                <button
                  type="button"
                  onClick={() => {
                    soundEffectsController.unlockAudio();
                    if (muted || scratchVolume <= 0.01) {
                      const restore = lastNonZeroScratchVolRef.current || 0.7;
                      if (muted) {
                        soundEffectsController.setMuted(false);
                      }
                      setScratchVolume(restore);
                      soundEffectsController.playScratchPreview('pen');
                    } else {
                      setScratchVolume(0);
                    }
                  }}
                  title={
                    muted
                      ? 'Unmute sounds to hear Pen Scratch'
                      : scratchVolume <= 0.01
                      ? 'Turn Pen Scratch sound on'
                      : 'Mute Pen Scratch sound'
                  }
                  aria-label={
                    muted || scratchVolume <= 0.01
                      ? 'Turn pen scratch sound on'
                      : 'Mute pen scratch sound'
                  }
                  className="p-1 rounded-md hover:bg-[#EFECE4] dark:hover:bg-[#32302A] text-[#2563EB] dark:text-[#60A5FA] cursor-pointer shrink-0"
                >
                  {muted || scratchVolume <= 0.01 ? (
                    <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                  )}
                </button>
                <span className="text-[11px] font-semibold text-[#5C5952] dark:text-[#A39E93] whitespace-nowrap hidden xl:inline">
                  Pen Scratch:
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={muted ? 0 : Math.round(scratchVolume * 100)}
                  onChange={(e) => {
                    const pct = Number(e.target.value);
                    soundEffectsController.unlockAudio();
                    if (muted && pct > 0) {
                      soundEffectsController.setMuted(false);
                    }
                    setScratchVolume(pct / 100);
                    if (pct > 0) {
                      soundEffectsController.playScratchPreview('pen');
                    }
                  }}
                  aria-label="Pen scratch volume"
                  className="w-16 sm:w-20 accent-[#2563EB] cursor-pointer"
                />
                <span className="text-[11px] font-bold text-[#1A1916] dark:text-[#F4F1EA] w-8 text-right tabular-nums">
                  {muted || scratchVolume <= 0.01
                    ? 'Off'
                    : `${Math.round(scratchVolume * 100)}%`}
                </span>
              </div>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Picture</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  playPopSound(muted);
                  setShowQuickPicturePicker((v) => !v);
                }}
                aria-expanded={showQuickPicturePicker}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  showQuickPicturePicker
                    ? 'bg-[#2563EB] border-[#2563EB] text-white'
                    : 'border-[#DED8CC] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] hover:bg-[#EFECE4] dark:hover:bg-[#32302A] text-[#1A1916] dark:text-[#F4F1EA]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Pictures</span>
              </button>
              <button
                type="button"
                onClick={handleUseCanvasDrawing}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] hover:bg-[#EFECE4] dark:hover:bg-[#32302A] text-[#1A1916] dark:text-[#F4F1EA] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Canvas Art</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  playPopSound(muted);
                  setFunFactsEnabled((prev) => {
                    const next = !prev;
                    if (!next) {
                      setActiveFunFact(null);
                    } else {
                      showNextAnimateFunFact('Fun Fact');
                    }
                    return next;
                  });
                }}
                aria-pressed={funFactsEnabled}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  funFactsEnabled
                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800/60 text-amber-900 dark:text-amber-300 hover:bg-amber-100/80 dark:hover:bg-amber-900/40'
                    : 'bg-white dark:bg-[#262520] border-[#DED8CC] dark:border-[#32302A] text-[#5C5952] dark:text-[#A39E93] hover:bg-[#FAF8F3] dark:hover:bg-[#32302A]'
                }`}
              >
                <Lightbulb className={`w-3.5 h-3.5 ${funFactsEnabled ? 'text-amber-500' : 'text-slate-400'}`} />
                <span>Fun Facts</span>
              </button>
              <button
                type="button"
                onClick={handleClearProject}
                aria-label="Choose a different picture"
                className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] hover:bg-red-50 dark:hover:bg-red-950/40 text-[#5C5952] dark:text-[#A39E93] hover:text-red-600 dark:hover:text-red-400 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Change</span>
              </button>
            </div>
          </div>

          {/* Optional Quick Picture Switcher Strip inside Animate Picture */}
          {showQuickPicturePicker && (
            <div className="bg-white dark:bg-[#1E1D19] border-b border-[#DED8CC] dark:border-[#32302A] px-4 sm:px-6 py-3 shrink-0">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-bold text-slate-800 dark:text-[#F4F1EA]">
                  Switch Picture to Animate All Its Steps:
                </span>
                <button
                  type="button"
                  onClick={() => setShowQuickPicturePicker(false)}
                  className="text-xs font-semibold text-slate-500 dark:text-[#A39E93] hover:text-slate-900 dark:hover:text-[#F4F1EA] cursor-pointer"
                >
                  Close
                </button>
              </div>
              <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1">
                {ageSortedTemplates.map((tpl) => {
                  const active = animateProject.title.toLowerCase() === tpl.title.toLowerCase();
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handleLoadTemplateForAnimation(tpl)}
                      className={`w-28 shrink-0 p-1.5 rounded-xl border text-left cursor-pointer transition-colors ${
                        active
                          ? 'border-[#2563EB] bg-blue-50/70 dark:bg-[#1E3A8A]/40 ring-1 ring-[#2563EB]/30'
                          : 'border-slate-200 dark:border-[#32302A] hover:border-slate-300 dark:hover:border-[#4A473E] bg-white dark:bg-[#262520]'
                      }`}
                    >
                      <TemplateMiniThumb template={tpl} />
                      <div className="mt-1 text-[11px] font-bold text-slate-900 dark:text-[#F4F1EA] truncate">
                        {tpl.title}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-[#A39E93]">
                        {tpl.steps.length} steps
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Complete Interactive All-Steps Guide Panel */}
          {(isAnalyzingSteps || analysisError || kidGuide) && (
            <div className="bg-blue-50/80 dark:bg-blue-950/25 border-b border-blue-200/90 dark:border-blue-500/30 px-4 sm:px-6 py-2.5 shrink-0">
              {isAnalyzingSteps && (
                <div className="flex items-center gap-2.5 text-xs font-semibold text-blue-900 dark:text-blue-200">
                  <RefreshCw className="w-4 h-4 text-[#2563EB] animate-spin shrink-0" />
                  <span>
                    Looking closely at your picture to build all step-by-step instructions with easy shapes...
                  </span>
                </div>
              )}

              {!isAnalyzingSteps && analysisError && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-red-800 dark:text-red-300">
                  <span className="font-medium">{analysisError}</span>
                  <button
                    type="button"
                    onClick={() =>
                      void runVisionStepAnalysis(
                        animateProject.id,
                        animateProject.imageUrl,
                        animateProject.title
                      )
                    }
                    className="px-3 py-1 rounded-lg bg-white dark:bg-[#1E1D19] border border-red-200 dark:border-red-500/40 text-red-700 dark:text-red-300 font-semibold hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Try Looking Again</span>
                  </button>
                </div>
              )}

              {!isAnalyzingSteps && kidGuide && (
                <div className="flex flex-col gap-2">
                  {/* Top Step Header + Interactive Step Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <Sparkles className="w-4 h-4 text-[#2563EB] shrink-0" />
                      <span className="text-xs font-bold text-slate-900 dark:text-[#F4F1EA]">
                        All Steps to Draw {kidGuide.title}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-white dark:bg-[#1E1D19] border border-blue-200 dark:border-blue-500/30 text-[11px] font-bold text-[#2563EB] dark:text-blue-300">
                        {stepTimelineMap.phase === 'done'
                          ? 'Completed!'
                          : stepTimelineMap.phase === 'color'
                          ? 'Colouring Step'
                          : `Step ${stepTimelineMap.activeStepIndex + 1} of ${kidGuide.steps.length}`}
                      </span>
                      {kidGuide.summary && (
                        <span className="text-xs text-slate-600 dark:text-[#A39E93] hidden lg:inline truncate max-w-md">
                          {kidGuide.summary}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                      <button
                        type="button"
                        onClick={() => handleStepNavigation('prev')}
                        disabled={
                          stepTimelineMap.phase === 'sketch' &&
                          stepTimelineMap.activeStepIndex === 0
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1E1D19] border border-blue-200 dark:border-[#32302A] text-slate-700 dark:text-[#E5E0D5] hover:bg-blue-100/50 dark:hover:bg-[#262520] disabled:opacity-40 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Back</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleStepNavigation('replay')}
                        className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1E1D19] border border-blue-200 dark:border-[#32302A] text-[#2563EB] dark:text-blue-300 hover:bg-blue-100/50 dark:hover:bg-[#262520] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Replay Step</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleStepNavigation('next')}
                        disabled={stepTimelineMap.phase === 'done'}
                        className="px-2.5 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>Next Step</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          playStepSound(muted);
                          seekToAnimationTime(0, true);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1E1D19] border border-blue-200 dark:border-[#32302A] text-slate-800 dark:text-[#E5E0D5] hover:bg-blue-100/50 dark:hover:bg-[#262520] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 text-[#10B981]" />
                        <span className="hidden sm:inline">Play All Steps</span>
                      </button>

                      {onPracticeTemplateInCanvas && (
                        <button
                          type="button"
                          onClick={() =>
                            onPracticeTemplateInCanvas(kidGuide, kidGuide.sourceImageUrl)
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-[#10B981] hover:bg-[#059669] text-white text-xs font-semibold inline-flex items-center gap-1 shadow-xs cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Practice on Canvas</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setStepsViewMode((prev) =>
                            prev === 'grid' ? 'strip' : prev === 'strip' ? 'collapsed' : 'grid'
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1E1D19] border border-blue-200 dark:border-[#32302A] text-slate-700 dark:text-[#E5E0D5] hover:bg-blue-100/50 dark:hover:bg-[#262520] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {stepsViewMode === 'collapsed' ? (
                          <>
                            <ChevronDown className="w-3.5 h-3.5" />
                            <span>Show All {kidGuide.steps.length} Steps</span>
                          </>
                        ) : stepsViewMode === 'grid' ? (
                          <>
                            <ChevronUp className="w-3.5 h-3.5" />
                            <span>Compact Row</span>
                          </>
                        ) : (
                          <>
                            <ChevronUp className="w-3.5 h-3.5" />
                            <span>Hide Steps</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Step Progress Bar */}
                  <div className="h-1.5 rounded-full bg-blue-200/80 dark:bg-blue-950/60 overflow-hidden">
                    <div
                      className="h-full bg-[#2563EB] transition-all duration-200"
                      style={{ width: `${stepTimelineMap.progressPct}%` }}
                    />
                  </div>

                  {/* All Steps Cards (Grid showing all steps at once, or Horizontal Strip) */}
                  {stepsViewMode !== 'collapsed' && (
                    <div
                      className={
                        stepsViewMode === 'grid'
                          ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2 max-h-60 overflow-y-auto pr-0.5'
                          : 'flex items-stretch gap-2.5 overflow-x-auto pb-1'
                      }
                    >
                      {kidGuide.steps.map((step, idx) => {
                        const isActiveStep =
                          stepTimelineMap.phase === 'sketch' &&
                          stepTimelineMap.activeStepIndex === idx;
                        const isDoneStep =
                          stepTimelineMap.phase === 'color' ||
                          stepTimelineMap.phase === 'done' ||
                          (stepTimelineMap.phase === 'sketch' &&
                            idx < stepTimelineMap.activeStepIndex);
                        const startT = stepTimelineMap.stepRanges[idx]?.startTime ?? 0;

                        return (
                          <button
                            key={`${kidGuide.id}-step-${idx}`}
                            type="button"
                            onClick={() => {
                              playStepSound(muted);
                              seekToAnimationTime(startT, true);
                            }}
                            className={`text-left rounded-xl border p-2.5 flex items-start gap-2.5 transition-all cursor-pointer ${
                              stepsViewMode === 'strip'
                                ? 'min-w-[260px] max-w-[300px] shrink-0'
                                : ''
                            } ${
                              isActiveStep
                                ? 'bg-white dark:bg-[#1E1D19] border-[#2563EB] dark:border-blue-400 ring-2 ring-[#2563EB]/25 shadow-sm'
                                : isDoneStep
                                ? 'bg-emerald-50/60 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-500/40 hover:border-emerald-300 dark:hover:border-emerald-400'
                                : 'bg-white dark:bg-[#1E1D19] border-blue-200/80 dark:border-[#32302A] hover:border-[#2563EB]/60 dark:hover:border-blue-400/60'
                            }`}
                          >
                            <StepMiniDiagram
                              template={kidGuide}
                              stepIndex={idx}
                              difficulty={drawingDifficulty}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1">
                                <span
                                  className={`text-[10px] font-bold uppercase tracking-wide ${
                                    isActiveStep
                                      ? 'text-[#2563EB] dark:text-blue-400'
                                      : isDoneStep
                                      ? 'text-emerald-700 dark:text-emerald-300'
                                      : 'text-slate-500 dark:text-[#A39E93]'
                                  }`}
                                >
                                  Step {idx + 1}
                                </span>
                                {isActiveStep ? (
                                  <span className="text-[10px] font-bold text-[#2563EB] dark:text-blue-400">
                                    Drawing Now
                                  </span>
                                ) : isDoneStep ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                ) : null}
                              </div>
                              <p className="text-xs font-bold text-slate-900 dark:text-[#F4F1EA] leading-snug mt-0.5">
                                {step.instruction}
                              </p>
                              <p className="text-[11px] text-slate-600 dark:text-[#B8B2A6] leading-snug mt-1">
                                {step.hint}
                              </p>
                            </div>
                          </button>
                        );
                      })}

                      {/* Colouring Step Card (with Brush Colours) */}
                      {(stepTimelineMap.colorStartTime !== null ||
                        kidGuide.suggestedColors.length > 0) && (
                        <div
                          onClick={() => {
                            if (stepTimelineMap.colorStartTime !== null) {
                              playPopSound(muted);
                              seekToAnimationTime(stepTimelineMap.colorStartTime, true);
                            }
                          }}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (
                              (e.key === 'Enter' || e.key === ' ') &&
                              stepTimelineMap.colorStartTime !== null
                            ) {
                              e.preventDefault();
                              playPopSound(muted);
                              seekToAnimationTime(stepTimelineMap.colorStartTime, true);
                            }
                          }}
                          className={`rounded-xl border p-2.5 flex flex-col justify-between gap-2 transition-all cursor-pointer ${
                            stepsViewMode === 'strip'
                              ? 'min-w-[240px] max-w-[280px] shrink-0'
                              : ''
                          } ${
                            stepTimelineMap.phase === 'color'
                              ? 'bg-white dark:bg-[#1E1D19] border-amber-500 dark:border-amber-400 ring-2 ring-amber-400/30 shadow-sm'
                              : stepTimelineMap.phase === 'done'
                              ? 'bg-emerald-50/60 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-500/40'
                              : 'bg-white dark:bg-[#1E1D19] border-blue-200/80 dark:border-[#32302A] hover:border-amber-400 dark:hover:border-amber-400/70'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300 inline-flex items-center gap-1">
                              <Palette className="w-3.5 h-3.5" />
                              <span>Step {kidGuide.steps.length + 1} · Colour It</span>
                            </span>
                            {stepTimelineMap.phase === 'color' && (
                              <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300">
                                Painting Now
                              </span>
                            )}
                            {stepTimelineMap.phase === 'done' && (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            )}
                          </div>
                          <p className="text-xs font-bold text-slate-900 dark:text-[#F4F1EA] leading-snug">
                            Fill in bright colours one brush at a time!
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {stepTimelineMap.brushes.length > 0
                              ? stepTimelineMap.brushes.map((b) => (
                                  <button
                                    key={b.id}
                                    type="button"
                                    onClick={(ev) => {
                                      ev.stopPropagation();
                                      playPopSound(muted);
                                      seekToAnimationTime(b.startTime, true);
                                    }}
                                    className="px-2 py-0.5 rounded-md border border-slate-200 dark:border-[#32302A] bg-slate-50 dark:bg-[#262520] hover:bg-slate-100 dark:hover:bg-[#32302A] text-[10px] font-semibold text-slate-700 dark:text-[#E5E0D5] inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <span
                                      className="w-2.5 h-2.5 rounded-full border border-black/15 shrink-0"
                                      style={{ backgroundColor: b.color }}
                                    />
                                    <span>{b.name}</span>
                                  </button>
                                ))
                              : kidGuide.suggestedColors.slice(0, 5).map((hex, i) => (
                                  <span
                                    key={`${hex}-${i}`}
                                    className="w-4 h-4 rounded-full border border-slate-300 dark:border-[#444138]"
                                    style={{ backgroundColor: hex }}
                                    title={hex}
                                  />
                                ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {uploadError && (
            <div className="bg-red-50 dark:bg-red-950/40 border-b border-red-200 dark:border-red-500/30 px-6 py-2 text-xs font-semibold text-red-700 dark:text-red-300 flex items-center justify-between shrink-0">
              <span>{uploadError}</span>
              <button
                type="button"
                onClick={() => setUploadError(null)}
                className="underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          <div className="relative flex-1 min-h-0 flex flex-col">
            <StudioEditor
              key={animateProject.id}
              project={animateProject}
              preferences={preferences}
              customPresets={customPresets}
              presetCategories={presetCategories}
              lastAutoSavedAt={lastSavedAt}
              hasUnsavedChanges={false}
              onSaveCustomPreset={onSaveCustomPreset}
              onUpdateCustomPreset={onUpdateCustomPreset}
              onDeleteCustomPreset={onDeleteCustomPreset}
              onCreatePresetCategory={onCreatePresetCategory}
              onRenamePresetCategory={onRenamePresetCategory}
              onDeletePresetCategory={onDeletePresetCategory}
              onUpdateProject={handleUpdateProject}
              onNavigatePath={onNavigatePath}
              kidFriendlyPacing={true}
              onHoldPauseChange={handleHoldPauseChange}
              onPlaybackSnapshot={setPlaybackSnapshot}
              seekRequest={seekRequest}
              onVirtualPenDraw={handleVirtualPenDraw}
            />

            {activeFunFact && (
              <div
                role="status"
                aria-live="polite"
                className="fixed sm:absolute bottom-20 sm:bottom-24 left-3 right-3 sm:left-auto sm:right-6 sm:w-[380px] z-30 rounded-2xl bg-gradient-to-br from-amber-50 via-white to-sky-50 dark:from-[#26231B] dark:via-[#1E1D19] dark:to-[#18222C] border-2 border-amber-300 dark:border-amber-500/50 shadow-lg p-3.5"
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
                        onClick={() => setActiveFunFact(null)}
                        aria-label="Close fun fact"
                        className="w-6 h-6 rounded-lg text-slate-400 hover:text-slate-700 dark:text-[#A39E93] dark:hover:text-white hover:bg-amber-100/70 dark:hover:bg-amber-900/40 flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300 mt-0.5">
                      {activeFunFact.encouragement}
                    </p>
                    <p className="text-xs text-slate-800 dark:text-[#E5E0D5] leading-relaxed mt-1">
                      {activeFunFact.fact}
                    </p>
                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <span className="text-[10px] font-medium text-slate-500 dark:text-[#A39E93] truncate">
                        {activeFunFact.pauseLabel || 'Drawing Pause'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          playPopSound(muted);
                          showNextAnimateFunFact(activeFunFact.pauseLabel);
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
        </>
      )}
    </div>
  );
};
