import botanicalImg from '../assets/images/sample_botanical_conservatory_1794659103377.jpg';
import bicycleImg from '../assets/images/sample_vintage_bicycle_1794659103072.jpg';
import orreryImg from '../assets/images/sample_celestial_orrery_1794659101986.jpg';
import alpineImg from '../assets/images/sample_alpine_cabin_1794659103170.jpg';
import {
  AnimationStyle,
  BeginnerOutputMode,
  CanvasAspectMode,
  CustomStylePreset,
  DrawingPattern,
  DrawingProject,
  DrawingSettings,
  EngagementSettings,
  LayerVisibility,
  LedgerBookStyle,
  PlaybackSettings,
  SoundEffectSettings,
  StrokeStrategy,
  StudioPreferences,
  SurfaceTexture,
  VideoEffect,
  VideoTheme,
} from '../types/studio';

export const DEFAULT_ENGAGEMENT: EngagementSettings = {
  showResultFirst: true,
  resultPreviewDurationSec: 2.0,
  introEnabled: true,
  introQuestion: 'Can you guess what I am drawing today?',
  introDurationSec: 2.5,
  subscribePopupEnabled: true,
  subscribePopupText: 'Subscribe',
  subscribePopupMessage: 'If you can draw better than me let me know',
  commentFullVideoPopupEnabled: true,
  commentFullVideoPopupShortOnly: true,
  commentFullVideoPopupText: 'Comment for the full video',
  outroEnabled: true,
  outroText: 'Like, Subscribe & Comment what you want me to draw next!',
  outroDurationSec: 3.2,
};

export const INTRO_QUESTION_PRESETS: string[] = [
  'Can you guess what I am drawing today?',
  'Want to learn how to draw this step by step?',
  'What should I draw next after this sketch?',
  'Can you spot the first basic shape I start with?',
];

export const OUTRO_CTA_PRESETS: string[] = [
  'Like, Subscribe & Comment what you want me to draw next!',
  'Hit Like & Subscribe! Tell me in the comments what to sketch next!',
  'Did you guess it? Like, Subscribe & Comment your next drawing idea!',
];

export const DRAWING_PATTERN_OPTIONS: Array<{
  id: DrawingPattern;
  label: string;
  desc: string;
}> = [
  {
    id: 'step-numbers',
    label: 'Step Callouts',
    desc: 'Numbered 1-2-3 guides & active stage cue',
  },
  {
    id: 'construction-shapes',
    label: 'Basic Shapes',
    desc: 'Dashed starter ovals & axis lines per object',
  },
  {
    id: 'trace-ghost',
    label: 'Tracing Guide',
    desc: 'Faint ghost outline under the pencil',
  },
  {
    id: 'proportion-grid',
    label: '3×3 Grid',
    desc: 'Rule-of-thirds & center alignment lines',
  },
  {
    id: 'anchor-dots',
    label: 'Connect Dots',
    desc: 'Landmark dots showing where lines join',
  },
  {
    id: 'clean-stroke',
    label: 'Clean Paper',
    desc: 'No pattern guides on the sheet',
  },
];

export const BEGINNER_OUTPUT_OPTIONS: Array<{
  id: BeginnerOutputMode;
  label: string;
  desc: string;
  style: AnimationStyle;
  difficultyMode: 'simple' | 'detailed';
  drawingPattern: DrawingPattern;
  strategy: StrokeStrategy;
  inkThreshold: number;
  stepPause: number;
  brushSize: number;
}> = [
  {
    id: 'step-outline',
    label: 'Bold Easy Outline',
    desc: 'Thick main lines & numbered steps',
    style: 'line-art',
    difficultyMode: 'simple',
    drawingPattern: 'step-numbers',
    strategy: 'step-by-step',
    inkThreshold: 0.36,
    stepPause: 0.85,
    brushSize: 1.25,
  },
  {
    id: 'tracing-sheet',
    label: 'Tracing Worksheet',
    desc: 'Faint trace underlay + slow ink reveal',
    style: 'line-art',
    difficultyMode: 'simple',
    drawingPattern: 'trace-ghost',
    strategy: 'step-by-step',
    inkThreshold: 0.4,
    stepPause: 0.9,
    brushSize: 1.15,
  },
  {
    id: 'basic-shapes-first',
    label: 'Basic Shapes First',
    desc: 'Starter ovals & center axes before ink',
    style: 'pencil',
    difficultyMode: 'simple',
    drawingPattern: 'construction-shapes',
    strategy: 'cohesion',
    inkThreshold: 0.38,
    stepPause: 0.9,
    brushSize: 1.18,
  },
  {
    id: 'connect-the-dots',
    label: 'Connect the Dots',
    desc: 'Numbered corner dots to guide beginners',
    style: 'line-art',
    difficultyMode: 'simple',
    drawingPattern: 'anchor-dots',
    strategy: 'nearest-path',
    inkThreshold: 0.36,
    stepPause: 0.8,
    brushSize: 1.2,
  },
  {
    id: 'step-by-step-color',
    label: 'Sketch + Easy Color',
    desc: 'Simple contours then flat paint zones',
    style: 'colour',
    difficultyMode: 'simple',
    drawingPattern: 'step-numbers',
    strategy: 'step-by-step',
    inkThreshold: 0.42,
    stepPause: 0.75,
    brushSize: 1.1,
  },
  {
    id: 'monochrome-pencil',
    label: 'Pencil Workbook',
    desc: 'Soft graphite sketch with clean paper',
    style: 'pencil',
    difficultyMode: 'simple',
    drawingPattern: 'clean-stroke',
    strategy: 'step-by-step',
    inkThreshold: 0.42,
    stepPause: 0.75,
    brushSize: 1.0,
  },
];

export const SURFACE_TEXTURE_OPTIONS: Array<{
  id: SurfaceTexture;
  label: string;
  desc: string;
}> = [
  { id: 'smooth', label: 'Smooth Matte', desc: 'Clean dry-erase & satin paper' },
  { id: 'linen-weave', label: 'Linen Weave', desc: 'Crisp woven cotton canvas' },
  { id: 'cold-press', label: 'Cold-Press Grain', desc: 'Textured watercolor tooth' },
  { id: 'recycled-speckle', label: 'Recycled Fiber', desc: 'Organic studio pulp flecks' },
  { id: 'brushed-slate', label: 'Brushed Enamel', desc: 'Directional matte studio sheen' },
  { id: 'parchment', label: 'Aged Parchment', desc: 'Warm antique cloud shading' },
];

export const WHITEBOARD_TEMPLATE_COLOR_SWATCHES: Array<{
  id: string;
  label: string;
  value: string;
}> = [
  { id: 'auto', label: 'Auto (Match Surface)', value: 'auto' },
  { id: 'cobalt', label: 'Studio Blue', value: '#2563EB' },
  { id: 'emerald', label: 'Ledger Green', value: '#15803D' },
  { id: 'crimson', label: 'Margin Red', value: '#DC2626' },
  { id: 'slate', label: 'Neutral Slate', value: '#475569' },
  { id: 'amber', label: 'Warm Sepia', value: '#92400E' },
  { id: 'chalk', label: 'Soft White', value: '#E2E8F0' },
];

export const CANVAS_ASPECT_OPTIONS: Array<{
  id: CanvasAspectMode;
  label: string;
  dims: string;
  desc: string;
}> = [
  { id: '9:16', label: '9:16 Shorts', dims: '1080 × 1920', desc: 'Vertical full-height' },
  { id: '4:5', label: '4:5 Portrait', dims: '1080 × 1350', desc: 'Tall feed format' },
  { id: '1:1', label: '1:1 Square', dims: '1080 × 1080', desc: 'Balanced full width' },
  { id: '16:9', label: '16:9 Wide', dims: '1920 × 1080', desc: 'Full widescreen video' },
];

export const DEFAULT_SETTINGS: DrawingSettings = {
  style: 'pencil',
  colorOrder: 'subject',
  lineDuration: 28,
  colorDuration: 18,
  hold: 0.4,
  strategy: 'step-by-step',
  inkThreshold: 0.42,
  inkColor: 'auto',
  subjectRadius: 0.52,
  hdMode: false,
  stepPause: 0.75,
  difficultyMode: 'simple',
  drawingPattern: 'step-numbers',
  beginnerOutput: 'step-outline',
  canvasAspect: '9:16',
  artworkWidthRatio: 1,
  brush: {
    seed: 17,
    size: 1.0,
    swing: 1.0,
  },
};

export const INK_COLOR_SWATCHES: Array<{ id: string; label: string; value: string }> = [
  { id: 'original', label: 'Original Ink (From Artwork)', value: 'original' },
  { id: 'auto', label: 'Auto (Match Surface)', value: 'auto' },
  { id: 'black', label: 'Classic Black', value: '#1B1A17' },
  { id: 'navy', label: 'Fountain Navy', value: '#1E3A8A' },
  { id: 'cobalt', label: 'Cobalt Blue', value: '#2563EB' },
  { id: 'crimson', label: 'Crimson Ink', value: '#B91C1C' },
  { id: 'forest', label: 'Forest Green', value: '#166534' },
  { id: 'sepia', label: 'Sepia Brown', value: '#78350F' },
  { id: 'plum', label: 'Plum Violet', value: '#6D28D9' },
  { id: 'chalk', label: 'Chalk White', value: '#F3F4F6' },
];

export const HAND_COLOR_SWATCHES: Array<{ id: string; label: string; value: string }> = [
  { id: 'original', label: 'Original Hand', value: 'original' },
  { id: 'fair', label: 'Fair Skin', value: '#F6D3B8' },
  { id: 'warm-light', label: 'Warm Light', value: '#E4B28A' },
  { id: 'tan', label: 'Tan Skin', value: '#C58A58' },
  { id: 'brown', label: 'Medium Brown', value: '#8D5524' },
  { id: 'deep', label: 'Deep Brown', value: '#4F2D17' },
  { id: 'charcoal', label: 'Charcoal', value: '#27272A' },
  { id: 'cobalt', label: 'Cobalt Blue', value: '#2563EB' },
];

export const SCRIPT_TEXT_COLOR_SWATCHES: Array<{ id: string; label: string; value: string }> = [
  { id: 'auto', label: 'Auto (Contrast)', value: 'auto' },
  { id: 'ivory', label: 'Ivory White', value: '#FAF8F3' },
  { id: 'charcoal', label: 'Classic Charcoal', value: '#1A1916' },
  { id: 'gold', label: 'Golden Yellow', value: '#FACC15' },
  { id: 'cobalt', label: 'Cobalt Blue', value: '#2563EB' },
  { id: 'crimson', label: 'Crimson Red', value: '#DC2626' },
  { id: 'forest', label: 'Forest Green', value: '#16A34A' },
  { id: 'violet', label: 'Royal Violet', value: '#7C3AED' },
];

export const SCRIPT_BG_COLOR_SWATCHES: Array<{ id: string; label: string; value: string }> = [
  { id: 'auto', label: 'Auto (Surface Match)', value: 'auto' },
  { id: 'charcoal', label: 'Charcoal Box', value: '#1A1916' },
  { id: 'paper', label: 'Warm Paper', value: '#FAF8F3' },
  { id: 'navy', label: 'Deep Navy', value: '#1E3A8A' },
  { id: 'forest', label: 'Forest Slate', value: '#14532D' },
  { id: 'crimson', label: 'Deep Crimson', value: '#7F1D1D' },
  { id: 'plum', label: 'Deep Plum', value: '#4C1D95' },
];

export const LEDGER_BOOK_OPTIONS: Array<{
  id: LedgerBookStyle;
  label: string;
  desc: string;
}> = [
  { id: 'plain', label: 'Clean Blank Sheet', desc: 'Unruled smooth surface' },
  { id: 'lesson-board', label: 'Lesson Whiteboard', desc: 'Title header & marker tray bar' },
  { id: 'storyboard-split', label: 'Storyboard Panels', desc: 'Multi-frame teaching panels' },
  { id: 'cornell-notes', label: 'Cornell Study Board', desc: 'Cue rail & summary footer' },
  { id: 'isometric-grid', label: 'Isometric 3D Grid', desc: '30° diagonal perspective guide' },
  { id: 'portrait-frame', label: 'Portrait Studio Frame', desc: 'Double border & center ticks' },
  { id: 'drafting-titleblock', label: 'Drafting Title Block', desc: 'Ruler ticks & spec corner' },
  { id: 'accounting', label: 'Accounting Ledger', desc: 'Green tint & balance columns' },
  { id: 'columnar', label: 'Columnar Journal', desc: 'Cream sheet & debit/credit rules' },
  { id: 'lined-margin', label: 'Ruled Legal Pad', desc: 'Horizontal lines & red margin' },
  { id: 'dot-grid', label: 'Dot Grid Ledger', desc: 'Calibrated bullet matrix' },
  { id: 'square-grid', label: 'Graph Ledger', desc: 'Engineering square grid' },
  { id: 'spiral-journal', label: 'Spiral Sketchbook', desc: 'Bound spine & framed folio' },
];

export const VIDEO_THEME_OPTIONS: Array<{
  id: VideoTheme;
  label: string;
  desc: string;
  swatch: string;
  accent: string;
}> = [
  {
    id: 'classic-studio',
    label: 'Classic Studio',
    desc: 'Crisp balanced whiteboard & paper look',
    swatch: '#FAF8F3',
    accent: '#2563EB',
  },
  {
    id: 'warm-notebook',
    label: 'Warm Notebook',
    desc: 'Cozy amber daylight & sketch journal feel',
    swatch: '#F7EFE0',
    accent: '#D97706',
  },
  {
    id: 'neon-cyber',
    label: 'Neon Studio',
    desc: 'Glowing cyan & violet corner framing',
    swatch: '#0F172A',
    accent: '#06B6D4',
  },
  {
    id: 'vintage-film',
    label: 'Vintage Film',
    desc: 'Warm sepia cinema grade & frame notches',
    swatch: '#EDE0C8',
    accent: '#92400E',
  },
  {
    id: 'pastel-classroom',
    label: 'Pastel Classroom',
    desc: 'Soft cheerful mint & sky border accents',
    swatch: '#F0F9FF',
    accent: '#EC4899',
  },
  {
    id: 'blueprint-pro',
    label: 'Technical Draft',
    desc: 'Precision CAD ticks & cobalt framing',
    swatch: '#1E3A8A',
    accent: '#60A5FA',
  },
];

export const VIDEO_EFFECT_OPTIONS: Array<{
  id: VideoEffect;
  label: string;
  desc: string;
}> = [
  { id: 'none', label: 'Clean (None)', desc: 'Pure unstyled drawing paper' },
  { id: 'studio-spotlight', label: 'Studio Spotlight', desc: 'Soft lamp glow follows the pen' },
  { id: 'paper-vignette', label: 'Soft Vignette', desc: 'Subtle edge focus on artwork' },
  { id: 'film-grain', label: 'Film Grain', desc: 'Organic 35mm analog texture' },
  { id: 'warm-sunbeam', label: 'Warm Sunbeam', desc: 'Golden daylight ray across board' },
  { id: 'ink-sparkle', label: 'Pen Sparkles', desc: 'Subtle sparks drift from the nib' },
  { id: 'retro-camcorder', label: 'Retro REC Frame', desc: 'Viewfinder brackets & subtle scanlines' },
];

export const DEFAULT_SFX_SETTINGS: SoundEffectSettings = {
  markerEnabled: true,
  markerPreset: 'marker-chisel',
  markerVolume: 0.65,
  pageTurnEnabled: true,
  pageTurnPreset: 'page-crisp',
  pageTurnVolume: 0.72,
  clickEnabled: true,
  clickPreset: 'click-marker-cap',
  clickVolume: 0.65,
};

export const OBJECT_PAINT_COLOR_SWATCHES: Array<{ id: string; label: string; value: string }> = [
  { id: 'orig', label: 'Original Color', value: 'original' },
  { id: 'crimson', label: 'Crimson Red', value: '#EF4444' },
  { id: 'orange', label: 'Sunset Orange', value: '#F97316' },
  { id: 'yellow', label: 'Sunshine Yellow', value: '#FACC15' },
  { id: 'emerald', label: 'Emerald Green', value: '#10B981' },
  { id: 'teal', label: 'Ocean Teal', value: '#14B8A6' },
  { id: 'cyan', label: 'Sky Cyan', value: '#06B6D4' },
  { id: 'blue', label: 'Electric Blue', value: '#3B82F6' },
  { id: 'indigo', label: 'Deep Indigo', value: '#6366F1' },
  { id: 'purple', label: 'Royal Purple', value: '#A855F7' },
  { id: 'pink', label: 'Hot Pink', value: '#EC4899' },
  { id: 'gold', label: 'Warm Gold', value: '#EAB308' },
  { id: 'slate', label: 'Slate Charcoal', value: '#334155' },
];

export const DEFAULT_PLAYBACK: PlaybackSettings = {
  handStyle: 'pencil',
  handColor: 'original',
  handSize: 1,
  paintTool: 'brush',
  surface: 'paper',
  ledgerStyle: 'plain',
  surfaceTexture: 'smooth',
  surfaceTextureIntensity: 0.55,
  templateLineColor: 'auto',
  templateLineOpacity: 0.75,
  speed: 0.75,
  sketchSoundEnabled: true,
  sketchSoundVolume: 0.65,
  sketchSoundTimbre: 'marker-chisel',
  videoTheme: 'classic-studio',
  videoEffect: 'studio-spotlight',
  videoEffectIntensity: 0.6,
  sfx: { ...DEFAULT_SFX_SETTINGS },
};

export const DEFAULT_LAYER_VISIBILITY: LayerVisibility = {
  showFg: true,
  showBg: true,
  showLines: true,
  showColor: true,
};

export const DEFAULT_PREFERENCES: StudioPreferences = {
  defaultExportResolution: '1080p',
  defaultExportFormat: 'mp4',
  defaultExportSurface: 'paper',
  defaultExportFps: 24,
  defaultExportSpeed: 1,
  defaultIncludeHand: true,
  defaultTargetDuration: 22,
};

export const DEFAULT_PRESET_CATEGORY = 'General';

export const BUILTIN_PRESETS: CustomStylePreset[] = [
  {
    id: 'preset-pencil-lesson',
    name: 'Simple Pencil Lesson',
    category: 'Built-in',
    settings: {
      style: 'pencil',
      colorOrder: 'subject',
      strategy: 'step-by-step',
      inkThreshold: 0.42,
      inkColor: 'auto',
      subjectRadius: 0.52,
      brush: { seed: 17, size: 1.0, swing: 1.0 },
    },
    handStyle: 'pencil',
    surface: 'paper',
  },
  {
    id: 'preset-classic-story',
    name: 'Classic Storyboard',
    category: 'Built-in',
    settings: {
      style: 'colour',
      colorOrder: 'subject',
      strategy: 'step-by-step',
      inkThreshold: 0.48,
      inkColor: 'original',
      subjectRadius: 0.52,
      brush: { seed: 17, size: 1.0, swing: 1.0 },
    },
    handStyle: 'marker',
    surface: 'paper',
  },
  {
    id: 'preset-technical-draft',
    name: 'Technical Blueprint',
    category: 'Built-in',
    settings: {
      style: 'blueprint',
      colorOrder: 'subject',
      strategy: 'detail',
      inkThreshold: 0.58,
      inkColor: 'auto',
      subjectRadius: 0.55,
      brush: { seed: 42, size: 0.85, swing: 0.7 },
    },
    handStyle: 'pen',
    surface: 'paper',
  },
  {
    id: 'preset-charcoal-study',
    name: 'Charcoal Study',
    category: 'Built-in',
    settings: {
      style: 'charcoal',
      colorOrder: 'subject',
      strategy: 'cohesion',
      inkThreshold: 0.54,
      inkColor: 'auto',
      subjectRadius: 0.5,
      brush: { seed: 9, size: 1.25, swing: 1.3 },
    },
    handStyle: 'pencil',
    surface: 'paper',
  },
  {
    id: 'preset-chalkboard-lecture',
    name: 'Chalkboard Lecture',
    category: 'Built-in',
    settings: {
      style: 'line-art',
      colorOrder: 'subject',
      strategy: 'sweep',
      inkThreshold: 0.5,
      inkColor: 'auto',
      subjectRadius: 0.52,
      brush: { seed: 31, size: 1.15, swing: 1.1 },
    },
    handStyle: 'nib-only',
    surface: 'chalkboard',
  },
];

export const SAMPLE_PROJECTS: DrawingProject[] = [
  {
    id: 'jd77dcm5s99x3484sgmv64eyah8j4vy5',
    title: 'Victorian Botanical Conservatory',
    imageUrl: botanicalImg,
    sourceWidth: 1408,
    sourceHeight: 792,
    createdAt: Date.now() - 1000 * 60 * 14,
    updatedAt: Date.now() - 1000 * 60 * 14,
    fileSizeBytes: 548_200,
    isSample: true,
    settings: { ...DEFAULT_SETTINGS, brush: { ...DEFAULT_SETTINGS.brush } },
    playback: { ...DEFAULT_PLAYBACK },
    layerVisibility: { ...DEFAULT_LAYER_VISIBILITY },
  },
  {
    id: 'sample-vintage-bicycle',
    title: 'Café du Coin — Wildflower Bicycle',
    imageUrl: bicycleImg,
    sourceWidth: 1408,
    sourceHeight: 792,
    createdAt: Date.now() - 1000 * 60 * 60 * 3,
    updatedAt: Date.now() - 1000 * 60 * 60 * 3,
    fileSizeBytes: 412_600,
    isSample: true,
    settings: {
      ...DEFAULT_SETTINGS,
      lineDuration: 14,
      brush: { seed: 23, size: 1.0, swing: 1.0 },
    },
    playback: { ...DEFAULT_PLAYBACK },
    layerVisibility: { ...DEFAULT_LAYER_VISIBILITY },
  },
  {
    id: 'sample-celestial-orrery',
    title: 'Antique Astronomical Orrery (1790)',
    imageUrl: orreryImg,
    sourceWidth: 1408,
    sourceHeight: 792,
    createdAt: Date.now() - 1000 * 60 * 60 * 24,
    updatedAt: Date.now() - 1000 * 60 * 60 * 24,
    fileSizeBytes: 634_900,
    isSample: true,
    settings: {
      ...DEFAULT_SETTINGS,
      lineDuration: 16,
      brush: { seed: 42, size: 0.95, swing: 0.85 },
    },
    playback: { ...DEFAULT_PLAYBACK, surface: 'paper' },
    layerVisibility: { ...DEFAULT_LAYER_VISIBILITY },
  },
  {
    id: 'sample-alpine-cabin',
    title: 'Alpine Timber Cabin & Trail',
    imageUrl: alpineImg,
    sourceWidth: 1408,
    sourceHeight: 792,
    createdAt: Date.now() - 1000 * 60 * 60 * 48,
    updatedAt: Date.now() - 1000 * 60 * 60 * 48,
    fileSizeBytes: 486_400,
    isSample: true,
    settings: {
      ...DEFAULT_SETTINGS,
      lineDuration: 14,
      brush: { seed: 11, size: 1.05, swing: 1.0 },
    },
    playback: { ...DEFAULT_PLAYBACK },
    layerVisibility: { ...DEFAULT_LAYER_VISIBILITY },
  },
];
