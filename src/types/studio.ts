export type AnimationStyle = 'pencil' | 'colour' | 'line-art' | 'blueprint' | 'wash' | 'charcoal';
export type ColorOrder = 'subject' | 'background' | 'simultaneous' | 'per-subject';
export type StrokeStrategy =
  | 'step-by-step'
  | 'cohesion'
  | 'nearest-path'
  | 'sweep'
  | 'bottom-up'
  | 'left-to-right'
  | 'right-to-left'
  | 'diagonal'
  | 'center-out'
  | 'outside-in'
  | 'spiral'
  | 'detail'
  | 'fine-to-bold'
  | 'organic';
export type HandStyle =
  | 'marker'
  | 'pen'
  | 'brush'
  | 'pencil'
  | 'left-marker'
  | 'nib-only'
  | 'half-human'
  | 'none';
export type PaintTool = 'brush' | 'spray-cup';
export type SurfaceStyle = 'paper' | 'wood' | 'whiteboard' | 'chalkboard' | 'transparent' | 'colour';
export type VideoTheme =
  | 'classic-studio'
  | 'warm-notebook'
  | 'neon-cyber'
  | 'vintage-film'
  | 'pastel-classroom'
  | 'blueprint-pro';
export type VideoEffect =
  | 'none'
  | 'studio-spotlight'
  | 'paper-vignette'
  | 'film-grain'
  | 'warm-sunbeam'
  | 'ink-sparkle'
  | 'retro-camcorder';
export type MarkerSfxId = 'agent' | 'marker-chisel' | 'marker-fine' | 'pencil' | 'chalk' | 'brush';
export type PageTurnSfxId = 'page-crisp' | 'page-heavy' | 'page-quick' | 'none';
export type ClickSfxId = 'click-marker-cap' | 'click-pop' | 'click-mechanical' | 'none';

export interface SoundEffectSettings {
  markerEnabled: boolean;
  markerPreset: MarkerSfxId;
  markerVolume: number; // 0.0 - 1.0
  pageTurnEnabled: boolean;
  pageTurnPreset: PageTurnSfxId;
  pageTurnVolume: number; // 0.0 - 1.0
  clickEnabled: boolean;
  clickPreset: ClickSfxId;
  clickVolume: number; // 0.0 - 1.0
}

export type DrawingPattern =
  | 'step-numbers'
  | 'construction-shapes'
  | 'trace-ghost'
  | 'proportion-grid'
  | 'anchor-dots'
  | 'clean-stroke';
export type SketchSoundTimbre =
  | 'agent'
  | 'auto'
  | 'pencil'
  | 'marker'
  | 'marker-chisel'
  | 'marker-fine'
  | 'chalk'
  | 'brush';
export type SurfaceTexture =
  | 'smooth'
  | 'linen-weave'
  | 'cold-press'
  | 'recycled-speckle'
  | 'brushed-slate'
  | 'parchment';
export type BeginnerOutputMode =
  | 'step-outline'
  | 'tracing-sheet'
  | 'basic-shapes-first'
  | 'connect-the-dots'
  | 'step-by-step-color'
  | 'monochrome-pencil';
export type LedgerBookStyle =
  | 'plain'
  | 'lesson-board'
  | 'storyboard-split'
  | 'cornell-notes'
  | 'isometric-grid'
  | 'portrait-frame'
  | 'drafting-titleblock'
  | 'accounting'
  | 'columnar'
  | 'dot-grid'
  | 'square-grid'
  | 'lined-margin'
  | 'spiral-journal';
export type ExportResolution = 'original' | '720p' | '1080p';
export type ExportAspect = 'original' | '16:9' | '9:16' | '1:1';
export type CanvasAspectMode = '9:16' | '4:5' | '1:1' | '16:9';
export type ExportFormat = 'mp4' | 'webm' | 'png';
export type StillImageFormat = 'png' | 'jpeg' | 'webp';
export type ExportBackground = 'paper' | 'colour' | 'transparent' | 'layers';
export type HandDirection = 'auto' | 'right' | 'bottom';
export type LayerTiming = 'keep' | 'trim';
export type ExportFps = 15 | 24 | 30;
export type ExportQualityPreset = 'standard' | 'high';
export type ViewLayerMode = 'animation' | 'line-art' | 'original' | 'live-paint';

export interface HandRenderOptions {
  handSize?: number;
  handDirection?: HandDirection;
  handTilt?: number;
  trace?: boolean;
  inkColor?: string;
  handColor?: string;
  canvasHeight?: number;
  paintTool?: PaintTool;
  sprayTimeSec?: number;
}

export interface HeadlessExportChoice {
  format?: ExportFormat;
  resolution?: ExportResolution;
  aspect?: ExportAspect;
  background?: ExportBackground;
  colour?: string;
  skip?: string[];
  timing?: LayerTiming;
  hand?: string;
  hand_size?: number;
  hand_direction?: HandDirection;
  hand_tilt?: number;
  trace?: boolean;
  include_table?: boolean;
  speed?: number;
}

export interface BrushSettings {
  seed: number;
  size: number;   // 0.65 - 1.65
  swing: number;  // 0.0 - 2.0
}

export interface LayerVisibility {
  showFg: boolean;
  showBg: boolean;
  showLines: boolean;
  showColor: boolean;
}

export interface DrawingSettings {
  style: AnimationStyle;
  colorOrder: ColorOrder;
  lineDuration: number;   // seconds (up to 600s = 10m)
  colorDuration: number;  // seconds (up to 600s = 10m)
  hold: number;           // seconds (0 - 30s)
  strategy: StrokeStrategy;
  inkThreshold: number;   // 0.15 - 0.85 sensitivity
  inkColor?: string;      // 'original' | 'auto' | '#RRGGBB' pen ink color
  subjectRadius: number;  // 0.25 - 0.90 foreground split threshold
  hdMode: boolean;        // false = 880px standard, true = 1600px HD Redraw
  smartSuggest?: boolean; // auto-tune line & color speed from complexity/contrast
  stepPause?: number;     // pause between step-by-step sketch stages (0 - 1.5s)
  colorBrushPause?: number; // pause before switching to each different color brush (0 - 2.0s)
  difficultyMode?: 'simple' | 'detailed'; // Kids Drawing Difficulty: fewer/broader vs finer/precise strokes
  drawingPattern?: DrawingPattern;        // Visual beginner teaching pattern overlay on canvas
  beginnerOutput?: BeginnerOutputMode;    // Structured beginner drawing output mode
  canvasAspect?: CanvasAspectMode;        // User-selectable video/paper ratio
  customPaperWidth?: number;              // Optional custom paper pixel width (720 - 1920)
  artworkWidthRatio?: number;             // 0.75 - 1.0 drawing span across full paper width
  objectColors?: Record<string, string>;  // Per-object spray/paint color overrides (subjectId -> '#RRGGBB')
  brush: BrushSettings;
}

export interface PlaybackSettings {
  handStyle: HandStyle;
  handColor?: string;     // 'original' | '#RRGGBB'
  handSize?: number;      // 0.6 - 2.5 hand length scale
  paintTool?: PaintTool;  // 'brush' | 'spray-cup' for coloring after sketching
  surface: SurfaceStyle;
  ledgerStyle?: LedgerBookStyle;
  surfaceTexture?: SurfaceTexture;
  surfaceTextureIntensity?: number; // 0.15 - 1.0
  templateLineColor?: string;       // 'auto' | '#RRGGBB'
  templateLineOpacity?: number;     // 0.2 - 1.0
  speed: number;          // 0.5 | 1 | 1.5 | 2 | 4
  sketchSoundEnabled?: boolean;
  sketchSoundVolume?: number; // 0.0 - 1.0
  sketchSoundTimbre?: SketchSoundTimbre;
  videoTheme?: VideoTheme;
  videoEffect?: VideoEffect;
  videoEffectIntensity?: number; // 0.1 - 1.0
  cameraMotion?: CameraMotionMode;
  sfx?: SoundEffectSettings;
}

export type CameraMotionMode = 'off' | 'subtle' | 'cinematic';
export type MultiSceneAspect = '9:16' | '16:9' | '1:1';

export interface EngagementSettings {
  showResultFirst?: boolean;
  resultPreviewDurationSec?: number;
  introEnabled: boolean;
  introQuestion: string;
  introDurationSec: number;
  subscribePopupEnabled?: boolean;
  subscribePopupText?: string;
  subscribePopupMessage?: string;
  commentFullVideoPopupEnabled?: boolean;
  commentFullVideoPopupShortOnly?: boolean;
  commentFullVideoPopupText?: string;
  outroEnabled: boolean;
  outroText: string;
  outroDurationSec: number;
}

export interface StudioPreferences {
  defaultExportResolution: ExportResolution;
  defaultExportFormat: ExportFormat | 'layers-zip';
  defaultExportSurface: SurfaceStyle;
  defaultExportFps: ExportFps;
  defaultExportSpeed?: number;
  defaultIncludeHand: boolean;
  defaultTargetDuration: number; // seconds (up to 600s = 10m)
  autoApplyLastTemplate?: boolean;
  editorMode?: 'quick' | 'pro';
}

export interface CustomStylePreset {
  id: string;
  name: string;
  category?: string;
  settings: Pick<
    DrawingSettings,
    'style' | 'colorOrder' | 'strategy' | 'inkThreshold' | 'inkColor' | 'subjectRadius' | 'brush'
  > &
    Partial<
      Pick<
        DrawingSettings,
        'lineDuration' | 'colorDuration' | 'drawingPattern' | 'beginnerOutput' | 'canvasAspect' | 'stepPause'
      >
    >;
  handStyle: HandStyle;
  handColor?: string;
  handSize?: number;
  paintTool?: PaintTool;
  surface: SurfaceStyle;
  ledgerStyle?: LedgerBookStyle;
  surfaceTexture?: SurfaceTexture;
  surfaceTextureIntensity?: number;
  templateLineColor?: string;
  templateLineOpacity?: number;
  videoTheme?: VideoTheme;
  videoEffect?: VideoEffect;
  videoEffectIntensity?: number;
  sfx?: SoundEffectSettings;
  engagement?: EngagementSettings;
  captionStyle?: ScriptCaptionStyle;
  highlightMode?: ScriptHighlightMode;
  highlightColor?: string;
  autoSaved?: boolean;
  updatedAt?: number;
}

export interface StrokePoint {
  x: number;
  y: number;
}

export interface InkStroke {
  points: StrokePoint[];
  cumLengths: number[];
  totalLength: number;
  layerId: 'fg-0' | 'bg-0';
  thickness: number;
  originalColor?: string;
  subjectId?: number;
  stepStage?: 1 | 2 | 3; // 1 = main outline, 2 = secondary parts, 3 = fine details
}

export interface ColorStroke {
  points: StrokePoint[];
  cumLengths: number[];
  totalLength: number;
  radius: number;
  layerId: 'fg-0' | 'bg-0';
  subjectId?: number;
  brushColor?: string;   // quantized hex color '#RRGGBB' for this color brush
  brushName?: string;    // friendly paint color label e.g. 'Orange', 'Blue'
  brushGroupId?: number; // brush color cluster index within its layer/subject
}

export interface SubjectGroup {
  id: number;
  label: string;
  layerId: 'fg-0' | 'bg-0';
  bbox: { minX: number; minY: number; maxX: number; maxY: number };
  sketchTotalLen: number;
  colorTotalLen: number;
  strokeCount: number;
}

export interface TimelineClipSegment {
  id: string;
  label: string;
  layerId: 'fg-0' | 'bg-0' | 'hold';
  phase: 'intro' | 'sketch' | 'hold' | 'color' | 'outro';
  startTime: number;
  endTime: number;
  duration: number;
  subjectId?: number;
  stepStage?: 1 | 2 | 3;
  brushGroupId?: number;
  brushColor?: string;
  brushName?: string;
}

export interface ImageComplexityMetrics {
  complexityScore: number;        // 0..1
  complexityLabel: 'Simple' | 'Moderate' | 'Detailed';
  contrastScore: number;          // 0..1
  contrastLabel: 'Low' | 'Medium' | 'High';
  inkDensity: number;             // 0..1
  colorVarietyCount: number;      // distinct paint brush colors detected
  suggestedLineDuration: number;  // recommended sketch seconds
  suggestedColorDuration: number; // recommended color seconds
  suggestedBrushPause: number;    // recommended pause between color brushes
  summary: string;
}

export interface DrawingPlan {
  width: number;
  height: number;
  fgSketchStrokes: InkStroke[];
  bgSketchStrokes: InkStroke[];
  fgColorStrokes: ColorStroke[];
  bgColorStrokes: ColorStroke[];
  fgSketchTotalLen: number;
  bgSketchTotalLen: number;
  fgColorTotalLen: number;
  bgColorTotalLen: number;
  subjects: SubjectGroup[];
  metrics?: ImageComplexityMetrics;
  sourceCanvas: HTMLCanvasElement;
  referenceCanvas?: HTMLCanvasElement;
  sourceNaturalWidth?: number;
  sourceNaturalHeight?: number;
  sourceFitRect?: { x: number; y: number; width: number; height: number };
  isLowResSource?: boolean;
  lineCanvas: HTMLCanvasElement;
  fgSketchCanvas?: HTMLCanvasElement;
  bgSketchCanvas?: HTMLCanvasElement;
  fgColorCanvas: HTMLCanvasElement;
  bgColorCanvas: HTMLCanvasElement;
  totalStrokeCount: number;
  layerCount: number;
}

export interface MusicSettings {
  id: string;
  name: string;
  mimeType: string;
  durationSec: number;
  volume: number;         // 0.0 - 1.0
  startOffsetSec: number; // start point within track (seconds)
  loop: boolean;
  muted: boolean;
  presetTrackId?: string;
}

export interface VoiceoverSettings {
  id: string;
  name: string;
  source: 'ai' | 'mic' | 'upload';
  voiceName?: string;     // e.g. 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir'
  mimeType: string;
  durationSec: number;
  volume: number;         // 0.0 - 1.0
  startOffsetSec: number; // delay in timeline before voiceover begins (seconds)
  muted: boolean;
}

export type ScriptCaptionPosition = 'bottom' | 'top';
export type ScriptCaptionStyle = 'card' | 'pill' | 'banner' | 'minimal';
export type ScriptFontSize = 'sm' | 'md' | 'lg' | 'xl';
export type ScriptFontFamily = 'sans' | 'serif' | 'handwritten' | 'mono';
export type ScriptFontTone = 'bold' | 'regular' | 'italic';
export type ScriptTimingMode = 'full' | 'sketch' | 'custom';
export type ScriptTransitionStyle = 'none' | 'fade' | 'slide' | 'pop' | 'typewriter' | 'wipe';
export type ScriptAfterReadMode = 'move' | 'hide';
export type ScriptHighlightMode = 'none' | 'word-pop' | 'karaoke-box';

export interface ScriptCue {
  id: string;
  text: string;
  startTime: number;
  endTime: number;
}

export interface ScriptSettings {
  text: string;
  showCaptions: boolean;
  captionPosition: ScriptCaptionPosition;
  captionStyle: ScriptCaptionStyle;
  fontSize: ScriptFontSize;
  fontScale?: number;     // 0.75 - 1.5 fine multiplier
  fontFamily?: ScriptFontFamily;
  fontTone?: ScriptFontTone;
  textColor?: string;     // 'auto' | '#RRGGBB'
  bgColor?: string;       // 'auto' | '#RRGGBB'
  highlightMode?: ScriptHighlightMode;
  highlightColor?: string; // '#RRGGBB' active word highlight accent
  transition?: ScriptTransitionStyle;
  transitionDuration?: number; // 0.15 - 1.2 seconds
  afterReadMode?: ScriptAfterReadMode; // 'move' = glide/move after read, 'hide' = don't show again
  timingMode?: ScriptTimingMode;
  startTimeSec?: number;
  endTimeSec?: number;
  readAloud: boolean;
  voiceUri?: string;      // 'auto' | SpeechSynthesisVoice.voiceURI
  voiceRate?: number;     // 0.7 - 1.5
  voicePitch?: number;    // 0.7 - 1.3
}

export type BookmarkColor = 'blue' | 'amber' | 'emerald' | 'rose';

export interface TimelineBookmark {
  id: string;
  timeSec: number;
  label: string;
  color?: BookmarkColor;
}

export interface LibraryFolder {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}

export type SceneTransitionType = 'cut' | 'fade' | 'wipe';

export interface StoryScene {
  id: string;
  title: string;
  imageUrl: string;
  durationSec: number;
  style: AnimationStyle;
  captionText: string;
  transition: SceneTransitionType;
  sourceProjectId?: string;
  voiceoverAudioId?: string;
  voiceoverDurationSec?: number;
  voiceoverName?: string;
  voiceoverVoice?: string;
}

export interface StoryTemplate {
  id: string;
  name: string;
  tagline: string;
  category: 'Shorts' | 'Tutorial' | 'Story' | 'Reveal';
  recommendedAspect: CanvasAspectMode;
  settings: Partial<DrawingSettings>;
  playback: Partial<PlaybackSettings>;
  engagement: Partial<EngagementSettings>;
  captionDefaults: {
    captionStyle: ScriptCaptionStyle;
    highlightMode: ScriptHighlightMode;
    highlightColor: string;
    captionPosition: ScriptCaptionPosition;
    fontSize: ScriptFontSize;
    transition: ScriptTransitionStyle;
  };
  starterLines: string[];
  sceneBlueprints: Array<{
    title: string;
    captionText: string;
    durationSec: number;
    style: AnimationStyle;
    transition: SceneTransitionType;
  }>;
}

export interface DrawingProject {
  id: string;
  title: string;
  imageUrl: string;
  sourceWidth: number;
  sourceHeight: number;
  createdAt?: number;
  updatedAt: number;
  fileSizeBytes?: number;
  isSample?: boolean;
  folderId?: string;
  settings: DrawingSettings;
  playback: PlaybackSettings;
  layerVisibility?: LayerVisibility;
  music?: MusicSettings;
  voiceover?: VoiceoverSettings;
  script?: ScriptSettings;
  engagement?: EngagementSettings;
  bookmarks?: TimelineBookmark[];
  scenes?: StoryScene[];
  storyTemplateId?: string;
}

export interface TipCursor {
  x: number;
  y: number;
  angle: number;
  phase: 'sketch' | 'color' | 'hold' | 'done';
  active: boolean;
  inkColor?: string;
  brushSwapping?: boolean;
  subjectId?: number;
}
