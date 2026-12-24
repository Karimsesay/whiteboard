import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_ENGAGEMENT,
  DEFAULT_LAYER_VISIBILITY,
  DEFAULT_PLAYBACK,
  DEFAULT_PREFERENCES,
  DEFAULT_PRESET_CATEGORY,
  DEFAULT_SETTINGS,
  DEFAULT_SFX_SETTINGS,
  SAMPLE_PROJECTS,
} from './data/samples';
import {
  AnimationStyle,
  BookmarkColor,
  CameraMotionMode,
  CustomStylePreset,
  DrawingProject,
  LibraryFolder,
  PaintTool,
  ScriptHighlightMode,
  StoryScene,
  StudioPreferences,
  SurfaceStyle,
  TimelineBookmark,
} from './types/studio';
import { DEFAULT_SCRIPT_SETTINGS } from './engine/scriptEngine';
import { Header, StudioNavRoute } from './components/Header';
import { StudioEditor } from './components/StudioEditor';
import { LibraryView } from './components/LibraryView';
import { PreferencesDialog } from './components/PreferencesDialog';
import { HeadlessApiView } from './components/HeadlessApiView';
import { PreviewPage } from './components/PreviewPage';
import { RenderPage } from './components/RenderPage';
import { BatchExportModal } from './components/BatchExportModal';
import { BatchExportOptions } from './engine/batchExporter';
import { ToastProvider, useToast } from './components/ToastProvider';
import { CloudSyncProvider, useCloudSync } from './context/CloudSyncContext';
import { KidsStudio } from './kids/KidsStudio';
import { deleteAudioBlob } from './utils/audioStore';
import { autoRenameUploadedFile } from './utils/autoRename';
import {
  ThemeMode,
  applyThemeToDocument,
  getStoredTheme,
  persistTheme,
} from './utils/theme';

const STORAGE_KEY = 'whiteboardanimation_studio_projects_v2';
const ACTIVE_PROJECT_AUTOSAVE_KEY = 'whiteboardanimation_active_project_autosave_v1';
const FOLDERS_STORAGE_KEY = 'whiteboardanimation_library_folders_v1';
const PREFS_KEY = 'whiteboardanimation_studio_prefs_v1';
const PRESETS_KEY = 'whiteboardanimation_studio_presets_v1';
const PRESET_CATEGORIES_KEY = 'whiteboardanimation_studio_preset_categories_v1';
const AUTOSAVE_INTERVAL_MS = 30_000;

type ParsedLocation =
  | { kind: 'studio'; nav: StudioNavRoute }
  | { kind: 'preview'; id: string; ticket: string }
  | { kind: 'render'; id: string; ticket: string };

function parseTicketFromHash(hash: string): string {
  const clean = hash.replace(/^#/, '');
  const params = new URLSearchParams(clean);
  return params.get('t') || '';
}

function parseLocation(pathname: string, hash: string): ParsedLocation {
  const previewMatch = /^\/preview\/([^/]+)\/?$/.exec(pathname);
  if (previewMatch) {
    return {
      kind: 'preview',
      id: decodeURIComponent(previewMatch[1]),
      ticket: parseTicketFromHash(hash),
    };
  }
  const renderMatch = /^\/render\/([^/]+)\/?$/.exec(pathname);
  if (renderMatch) {
    return {
      kind: 'render',
      id: decodeURIComponent(renderMatch[1]),
      ticket: parseTicketFromHash(hash),
    };
  }
  if (/^\/studio\/api\/?$/.test(pathname)) {
    return { kind: 'studio', nav: 'api' };
  }
  if (/^\/library\/?$/.test(pathname)) {
    return { kind: 'studio', nav: 'library' };
  }
  if (/^\/kids\/?$/.test(pathname)) {
    return { kind: 'studio', nav: 'kids' };
  }
  return { kind: 'studio', nav: 'studio' };
}

interface ActiveProjectAutosaveSnapshot {
  activeProjectId: string;
  project: DrawingProject;
  savedAt: number;
}

function normalizeProject(
  p: DrawingProject,
  sampleMap: Map<string, { imageUrl: string; createdAt?: number; fileSizeBytes?: number }>
): DrawingProject {
  const sampleInfo = p.isSample ? sampleMap.get(p.id) : undefined;
  return {
    ...p,
    createdAt: p.createdAt ?? sampleInfo?.createdAt ?? p.updatedAt,
    fileSizeBytes: p.fileSizeBytes ?? sampleInfo?.fileSizeBytes,
    folderId:
      typeof p.folderId === 'string' && p.folderId.trim() ? p.folderId.trim() : undefined,
    settings: {
      ...DEFAULT_SETTINGS,
      ...p.settings,
      drawingPattern: p.settings?.drawingPattern || DEFAULT_SETTINGS.drawingPattern,
      beginnerOutput: p.settings?.beginnerOutput || DEFAULT_SETTINGS.beginnerOutput,
      canvasAspect: p.settings?.canvasAspect || DEFAULT_SETTINGS.canvasAspect,
      customPaperWidth:
        typeof p.settings?.customPaperWidth === 'number' && p.settings.customPaperWidth >= 720
          ? p.settings.customPaperWidth
          : undefined,
      artworkWidthRatio:
        typeof p.settings?.artworkWidthRatio === 'number'
          ? Math.max(0.75, Math.min(1, p.settings.artworkWidthRatio))
          : DEFAULT_SETTINGS.artworkWidthRatio,
      objectColors:
        p.settings?.objectColors && typeof p.settings.objectColors === 'object'
          ? Object.fromEntries(
              Object.entries(p.settings.objectColors).filter(
                ([, val]) => typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val)
              )
            )
          : undefined,
      brush: { ...DEFAULT_SETTINGS.brush, ...p.settings?.brush },
    },
    playback: {
      ...DEFAULT_PLAYBACK,
      ...p.playback,
      ledgerStyle: p.playback?.ledgerStyle || 'plain',
      surfaceTexture: p.playback?.surfaceTexture || DEFAULT_PLAYBACK.surfaceTexture,
      surfaceTextureIntensity:
        typeof p.playback?.surfaceTextureIntensity === 'number'
          ? Math.max(0.1, Math.min(1, p.playback.surfaceTextureIntensity))
          : DEFAULT_PLAYBACK.surfaceTextureIntensity,
      templateLineColor: p.playback?.templateLineColor || DEFAULT_PLAYBACK.templateLineColor,
      templateLineOpacity:
        typeof p.playback?.templateLineOpacity === 'number'
          ? Math.max(0.2, Math.min(1, p.playback.templateLineOpacity))
          : DEFAULT_PLAYBACK.templateLineOpacity,
      handColor: p.playback?.handColor || DEFAULT_PLAYBACK.handColor,
      handSize:
        typeof p.playback?.handSize === 'number'
          ? Math.max(0.5, Math.min(2.5, p.playback.handSize))
          : DEFAULT_PLAYBACK.handSize,
      paintTool: (p.playback?.paintTool === 'spray-cup' ? 'spray-cup' : 'brush') as PaintTool,
      sketchSoundEnabled:
        p.playback?.sketchSoundEnabled !== undefined
          ? Boolean(p.playback.sketchSoundEnabled)
          : DEFAULT_PLAYBACK.sketchSoundEnabled,
      sketchSoundVolume:
        typeof p.playback?.sketchSoundVolume === 'number'
          ? Math.max(0, Math.min(1, p.playback.sketchSoundVolume))
          : DEFAULT_PLAYBACK.sketchSoundVolume,
      sketchSoundTimbre:
        !p.playback?.sketchSoundTimbre || p.playback.sketchSoundTimbre === 'auto'
          ? DEFAULT_PLAYBACK.sketchSoundTimbre
          : p.playback.sketchSoundTimbre,
      videoTheme: p.playback?.videoTheme || DEFAULT_PLAYBACK.videoTheme,
      videoEffect: p.playback?.videoEffect || DEFAULT_PLAYBACK.videoEffect,
      videoEffectIntensity:
        typeof p.playback?.videoEffectIntensity === 'number'
          ? Math.max(0.1, Math.min(1, p.playback.videoEffectIntensity))
          : DEFAULT_PLAYBACK.videoEffectIntensity,
      cameraMotion:
        p.playback?.cameraMotion === 'subtle' || p.playback?.cameraMotion === 'cinematic'
          ? (p.playback.cameraMotion as CameraMotionMode)
          : 'off',
      sfx: {
        ...DEFAULT_SFX_SETTINGS,
        ...(p.playback?.sfx || {}),
        markerEnabled:
          p.playback?.sfx?.markerEnabled !== undefined
            ? Boolean(p.playback.sfx.markerEnabled)
            : p.playback?.sketchSoundEnabled !== undefined
            ? Boolean(p.playback.sketchSoundEnabled)
            : DEFAULT_SFX_SETTINGS.markerEnabled,
        markerVolume:
          typeof p.playback?.sfx?.markerVolume === 'number'
            ? Math.max(0, Math.min(1, p.playback.sfx.markerVolume))
            : typeof p.playback?.sketchSoundVolume === 'number'
            ? Math.max(0, Math.min(1, p.playback.sketchSoundVolume))
            : DEFAULT_SFX_SETTINGS.markerVolume,
      },
    },
    layerVisibility: { ...DEFAULT_LAYER_VISIBILITY, ...p.layerVisibility },
    engagement: {
      showResultFirst:
        p.engagement?.showResultFirst !== undefined
          ? Boolean(p.engagement.showResultFirst)
          : DEFAULT_ENGAGEMENT.showResultFirst,
      resultPreviewDurationSec:
        typeof p.engagement?.resultPreviewDurationSec === 'number'
          ? Math.max(1, Math.min(5, p.engagement.resultPreviewDurationSec))
          : DEFAULT_ENGAGEMENT.resultPreviewDurationSec,
      introEnabled:
        p.engagement?.introEnabled !== undefined
          ? Boolean(p.engagement.introEnabled)
          : DEFAULT_ENGAGEMENT.introEnabled,
      introQuestion:
        typeof p.engagement?.introQuestion === 'string' && p.engagement.introQuestion.trim()
          ? p.engagement.introQuestion
          : DEFAULT_ENGAGEMENT.introQuestion,
      introDurationSec:
        typeof p.engagement?.introDurationSec === 'number'
          ? Math.max(1, Math.min(6, p.engagement.introDurationSec))
          : DEFAULT_ENGAGEMENT.introDurationSec,
      subscribePopupEnabled:
        p.engagement?.subscribePopupEnabled !== undefined
          ? Boolean(p.engagement.subscribePopupEnabled)
          : DEFAULT_ENGAGEMENT.subscribePopupEnabled,
      subscribePopupText:
        typeof p.engagement?.subscribePopupText === 'string' && p.engagement.subscribePopupText.trim()
          ? p.engagement.subscribePopupText
          : DEFAULT_ENGAGEMENT.subscribePopupText,
      subscribePopupMessage:
        typeof p.engagement?.subscribePopupMessage === 'string' && p.engagement.subscribePopupMessage.trim()
          ? p.engagement.subscribePopupMessage
          : DEFAULT_ENGAGEMENT.subscribePopupMessage,
      commentFullVideoPopupEnabled:
        p.engagement?.commentFullVideoPopupEnabled !== undefined
          ? Boolean(p.engagement.commentFullVideoPopupEnabled)
          : DEFAULT_ENGAGEMENT.commentFullVideoPopupEnabled,
      commentFullVideoPopupShortOnly:
        p.engagement?.commentFullVideoPopupShortOnly !== undefined
          ? Boolean(p.engagement.commentFullVideoPopupShortOnly)
          : DEFAULT_ENGAGEMENT.commentFullVideoPopupShortOnly,
      commentFullVideoPopupText:
        typeof p.engagement?.commentFullVideoPopupText === 'string' &&
        p.engagement.commentFullVideoPopupText.trim()
          ? p.engagement.commentFullVideoPopupText
          : DEFAULT_ENGAGEMENT.commentFullVideoPopupText,
      outroEnabled:
        p.engagement?.outroEnabled !== undefined
          ? Boolean(p.engagement.outroEnabled)
          : DEFAULT_ENGAGEMENT.outroEnabled,
      outroText:
        typeof p.engagement?.outroText === 'string' && p.engagement.outroText.trim()
          ? p.engagement.outroText
          : DEFAULT_ENGAGEMENT.outroText,
      outroDurationSec:
        typeof p.engagement?.outroDurationSec === 'number'
          ? Math.max(1.5, Math.min(8, p.engagement.outroDurationSec))
          : DEFAULT_ENGAGEMENT.outroDurationSec,
    },
    imageUrl: sampleInfo ? sampleInfo.imageUrl : p.imageUrl,
    music: p.music
      ? {
          id: p.music.id,
          name: p.music.name || 'Background Music',
          mimeType: p.music.mimeType || 'audio/mpeg',
          durationSec: Number(p.music.durationSec) || 0,
          volume: typeof p.music.volume === 'number' ? p.music.volume : 0.8,
          startOffsetSec: Number(p.music.startOffsetSec) || 0,
          loop: p.music.loop !== undefined ? Boolean(p.music.loop) : true,
          muted: Boolean(p.music.muted),
          presetTrackId: p.music.presetTrackId,
        }
      : undefined,
    voiceover: p.voiceover
      ? {
          id: p.voiceover.id,
          name: p.voiceover.name || 'Human Voiceover',
          source:
            p.voiceover.source === 'mic' || p.voiceover.source === 'upload'
              ? p.voiceover.source
              : 'ai',
          voiceName: p.voiceover.voiceName,
          mimeType: p.voiceover.mimeType || 'audio/wav',
          durationSec: Number(p.voiceover.durationSec) || 0,
          volume: typeof p.voiceover.volume === 'number' ? p.voiceover.volume : 1,
          startOffsetSec: Number(p.voiceover.startOffsetSec) || 0,
          muted: Boolean(p.voiceover.muted),
        }
      : undefined,
    script: p.script
      ? {
          text: typeof p.script.text === 'string' ? p.script.text : '',
          showCaptions: p.script.showCaptions !== undefined ? Boolean(p.script.showCaptions) : true,
          captionPosition: p.script.captionPosition === 'top' ? 'top' : 'bottom',
          captionStyle:
            p.script.captionStyle === 'minimal' ||
            p.script.captionStyle === 'pill' ||
            p.script.captionStyle === 'banner'
              ? p.script.captionStyle
              : 'card',
          fontSize:
            p.script.fontSize === 'sm' ||
            p.script.fontSize === 'lg' ||
            p.script.fontSize === 'xl'
              ? p.script.fontSize
              : 'md',
          fontScale:
            typeof p.script.fontScale === 'number'
              ? Math.max(0.75, Math.min(1.5, p.script.fontScale))
              : 1,
          fontFamily:
            p.script.fontFamily === 'serif' ||
            p.script.fontFamily === 'handwritten' ||
            p.script.fontFamily === 'mono'
              ? p.script.fontFamily
              : 'sans',
          fontTone:
            p.script.fontTone === 'regular' || p.script.fontTone === 'italic'
              ? p.script.fontTone
              : 'bold',
          textColor:
            typeof p.script.textColor === 'string' && p.script.textColor ? p.script.textColor : 'auto',
          bgColor:
            typeof p.script.bgColor === 'string' && p.script.bgColor ? p.script.bgColor : 'auto',
          transition:
            p.script.transition === 'none' ||
            p.script.transition === 'slide' ||
            p.script.transition === 'pop' ||
            p.script.transition === 'typewriter' ||
            p.script.transition === 'wipe'
              ? p.script.transition
              : 'fade',
          transitionDuration:
            typeof p.script.transitionDuration === 'number'
              ? Math.max(0.15, Math.min(1.2, p.script.transitionDuration))
              : 0.35,
          afterReadMode: p.script.afterReadMode === 'hide' ? 'hide' : 'move',
          timingMode:
            p.script.timingMode === 'sketch' || p.script.timingMode === 'custom'
              ? p.script.timingMode
              : 'full',
          startTimeSec:
            typeof p.script.startTimeSec === 'number' ? Math.max(0, p.script.startTimeSec) : 0,
          endTimeSec:
            typeof p.script.endTimeSec === 'number' ? Math.max(0.5, p.script.endTimeSec) : undefined,
          readAloud: Boolean(p.script.readAloud),
          voiceUri: typeof p.script.voiceUri === 'string' ? p.script.voiceUri : 'auto',
          voiceRate:
            typeof p.script.voiceRate === 'number'
              ? Math.max(0.7, Math.min(1.5, p.script.voiceRate))
              : 1,
          voicePitch:
            typeof p.script.voicePitch === 'number'
              ? Math.max(0.7, Math.min(1.3, p.script.voicePitch))
              : 1,
          highlightMode:
            p.script.highlightMode === 'none' ||
            p.script.highlightMode === 'karaoke-box' ||
            p.script.highlightMode === 'word-pop'
              ? (p.script.highlightMode as ScriptHighlightMode)
              : 'word-pop',
          highlightColor:
            typeof p.script.highlightColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.script.highlightColor)
              ? p.script.highlightColor
              : '#FACC15',
        }
      : undefined,
    bookmarks: Array.isArray(p.bookmarks)
      ? p.bookmarks
          .filter(
            (b): b is TimelineBookmark =>
              Boolean(b) &&
              typeof b.id === 'string' &&
              typeof b.timeSec === 'number' &&
              Number.isFinite(b.timeSec)
          )
          .map((b) => {
            const validColor: BookmarkColor =
              b.color === 'amber' || b.color === 'emerald' || b.color === 'rose'
                ? b.color
                : 'blue';
            return {
              id: b.id,
              timeSec: Math.max(0, Number(b.timeSec.toFixed(2))),
              label:
                typeof b.label === 'string' && b.label.trim()
                  ? b.label.trim().slice(0, 48)
                  : 'Bookmark',
              color: validColor,
            };
          })
          .sort((a, b) => a.timeSec - b.timeSec)
      : undefined,
    scenes: Array.isArray(p.scenes)
      ? p.scenes.filter(
          (s): s is StoryScene =>
            Boolean(s) && typeof s.id === 'string' && typeof s.imageUrl === 'string'
        )
      : undefined,
    storyTemplateId:
      typeof p.storyTemplateId === 'string' && p.storyTemplateId.trim()
        ? p.storyTemplateId
        : undefined,
  };
}

function readAutosaveSnapshot(): ActiveProjectAutosaveSnapshot | null {
  try {
    const raw = localStorage.getItem(ACTIVE_PROJECT_AUTOSAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveProjectAutosaveSnapshot;
    if (!parsed || !parsed.project || typeof parsed.project.id !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

const SAMPLE_PENCIL_MIGRATION_KEY = 'whiteboardanimation_pencil_lesson_migrated_v1';

function loadInitialProjects(): DrawingProject[] {
  const sampleLookup = new Map(SAMPLE_PROJECTS.map((s) => [s.id, s]));
  const sampleMap = new Map(
    SAMPLE_PROJECTS.map((s) => [
      s.id,
      { imageUrl: s.imageUrl, createdAt: s.createdAt, fileSizeBytes: s.fileSizeBytes },
    ])
  );
  let baseList: DrawingProject[] = SAMPLE_PROJECTS;
  let shouldMigrateSamples = false;

  try {
    shouldMigrateSamples = !localStorage.getItem(SAMPLE_PENCIL_MIGRATION_KEY);
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DrawingProject[];
      if (Array.isArray(parsed)) {
        baseList = parsed.map((p) => {
          const norm = normalizeProject(p, sampleMap);
          if (shouldMigrateSamples && norm.isSample) {
            const freshSample = sampleLookup.get(norm.id);
            if (freshSample) {
              return {
                ...norm,
                settings: { ...freshSample.settings, brush: { ...freshSample.settings.brush } },
                playback: { ...freshSample.playback, surface: norm.playback.surface || freshSample.playback.surface },
              };
            }
          }
          return norm;
        });
      }
    }
    if (shouldMigrateSamples) {
      localStorage.setItem(SAMPLE_PENCIL_MIGRATION_KEY, '1');
      localStorage.setItem(STORAGE_KEY, JSON.stringify(baseList));
    }
  } catch {
    baseList = SAMPLE_PROJECTS;
  }

  const snapshot = readAutosaveSnapshot();
  if (snapshot) {
    let normalizedSnap = normalizeProject(snapshot.project, sampleMap);
    if (shouldMigrateSamples && normalizedSnap.isSample) {
      const freshSample = sampleLookup.get(normalizedSnap.id);
      if (freshSample) {
        normalizedSnap = {
          ...normalizedSnap,
          settings: { ...freshSample.settings, brush: { ...freshSample.settings.brush } },
          playback: { ...freshSample.playback, surface: normalizedSnap.playback.surface || freshSample.playback.surface },
        };
      }
    }
    const idx = baseList.findIndex((p) => p.id === normalizedSnap.id);
    if (idx >= 0) {
      if ((normalizedSnap.updatedAt || 0) >= (baseList[idx].updatedAt || 0)) {
        baseList = baseList.map((p, i) => (i === idx ? normalizedSnap : p));
      }
    } else if (baseList.length > 0) {
      baseList = [normalizedSnap, ...baseList];
    }
  }

  return baseList;
}

function loadInitialActiveProjectId(initialProjects: DrawingProject[]): string {
  const snapshot = readAutosaveSnapshot();
  if (snapshot && initialProjects.some((p) => p.id === snapshot.activeProjectId)) {
    return snapshot.activeProjectId;
  }
  return initialProjects[0]?.id || '';
}

const PREFS_V2_KEY = 'whiteboardanimation_studio_prefs_v2';

function loadPreferences(): StudioPreferences {
  try {
    const rawV2 = localStorage.getItem(PREFS_V2_KEY);
    if (rawV2) {
      return {
        ...DEFAULT_PREFERENCES,
        ...JSON.parse(rawV2),
        defaultExportResolution: '1080p',
      };
    }
    const rawV1 = localStorage.getItem(PREFS_KEY);
    if (rawV1) {
      const parsed = JSON.parse(rawV1) as Partial<StudioPreferences>;
      const migrated: StudioPreferences = {
        ...DEFAULT_PREFERENCES,
        ...parsed,
        defaultExportResolution: '1080p',
        defaultExportFormat:
          parsed.defaultExportFormat === 'png' || parsed.defaultExportFormat === 'layers-zip'
            ? parsed.defaultExportFormat
            : 'mp4',
      };
      localStorage.setItem(PREFS_V2_KEY, JSON.stringify(migrated));
      return migrated;
    }
    return DEFAULT_PREFERENCES;
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function normalizePresetCategory(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed.toLowerCase() === 'built-in') return DEFAULT_PRESET_CATEGORY;
  return trimmed;
}

function loadCustomPresets(): CustomStylePreset[] {
  try {
    const raw = localStorage.getItem(PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((p: CustomStylePreset) => ({
      ...p,
      category: normalizePresetCategory(p.category),
    }));
  } catch {
    return [];
  }
}

function loadPresetCategories(initialPresets: CustomStylePreset[]): string[] {
  const seen = new Set<string>([DEFAULT_PRESET_CATEGORY]);
  const ordered: string[] = [DEFAULT_PRESET_CATEGORY];
  const pushUnique = (cat: string) => {
    const norm = normalizePresetCategory(cat);
    if (!seen.has(norm)) {
      seen.add(norm);
      ordered.push(norm);
    }
  };

  try {
    const raw = localStorage.getItem(PRESET_CATEGORIES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        parsed.forEach((c) => {
          if (typeof c === 'string') pushUnique(c);
        });
      }
    }
  } catch {
    // Ignore storage errors
  }

  initialPresets.forEach((p) => {
    if (p.category) pushUnique(p.category);
  });

  return ordered;
}

function loadLibraryFolders(): LibraryFolder[] {
  try {
    const raw = localStorage.getItem(FOLDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (f): f is LibraryFolder =>
          Boolean(f) &&
          typeof f.id === 'string' &&
          f.id.trim().length > 0 &&
          typeof f.name === 'string' &&
          f.name.trim().length > 0
      )
      .map((f) => ({
        id: f.id.trim(),
        name: f.name.trim(),
        createdAt: typeof f.createdAt === 'number' ? f.createdAt : Date.now(),
        updatedAt: typeof f.updatedAt === 'number' ? f.updatedAt : Date.now(),
      }));
  } catch {
    return [];
  }
}

function AppShell() {
  const { showToast } = useToast();
  const {
    user: cloudUser,
    syncProject,
    removeCloudProject,
    fetchCloudProjects,
    syncPreset,
    removeCloudPreset,
    fetchCloudPresets,
    syncPreferences,
  } = useCloudSync();
  const [theme, setTheme] = useState<ThemeMode>(getStoredTheme);
  const [projects, setProjects] = useState<DrawingProject[]>(loadInitialProjects);
  const [folders, setFolders] = useState<LibraryFolder[]>(loadLibraryFolders);
  const [activeProjectId, setActiveProjectId] = useState<string>(() =>
    loadInitialActiveProjectId(loadInitialProjects())
  );
  const [locationState, setLocationState] = useState<ParsedLocation>(() =>
    parseLocation(window.location.pathname, window.location.hash)
  );
  const [preferences, setPreferences] = useState<StudioPreferences>(loadPreferences);
  const [customPresets, setCustomPresets] = useState<CustomStylePreset[]>(loadCustomPresets);
  const [presetCategories, setPresetCategories] = useState<string[]>(() =>
    loadPresetCategories(loadCustomPresets())
  );
  const [showPreferences, setShowPreferences] = useState(false);
  const [batchExportState, setBatchExportState] = useState<{
    initialSelectedIds?: string[];
    defaultOptions?: Partial<BatchExportOptions>;
  } | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [lastAutoSavedAt, setLastAutoSavedAt] = useState<number | null>(
    () => readAutosaveSnapshot()?.savedAt ?? null
  );
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const projectsRef = useRef(projects);
  projectsRef.current = projects;
  const activeProjectIdRef = useRef(activeProjectId);
  activeProjectIdRef.current = activeProjectId;
  const dirtyRef = useRef(false);
  const lastFetchedUidRef = useRef<string | null>(null);
  const syncTimerRef = useRef<number | null>(null);
  const prefsSyncTimerRef = useRef<number | null>(null);

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  const handleSetTheme = useCallback((nextTheme: ThemeMode) => {
    setTheme(nextTheme);
    persistTheme(nextTheme);
  }, []);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      persistTheme(next);
      return next;
    });
  }, []);

  const persistActiveProjectToStorage = useCallback(
    (
      nextProjects: DrawingProject[] = projectsRef.current,
      nextActiveId: string = activeProjectIdRef.current
    ) => {
      const target =
        nextProjects.find((p) => p.id === nextActiveId) || nextProjects[0];
      const now = Date.now();
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nextProjects));
        if (target) {
          localStorage.setItem(
            ACTIVE_PROJECT_AUTOSAVE_KEY,
            JSON.stringify({
              activeProjectId: target.id,
              project: target,
              savedAt: now,
            } satisfies ActiveProjectAutosaveSnapshot)
          );
        } else {
          localStorage.removeItem(ACTIVE_PROJECT_AUTOSAVE_KEY);
        }
        dirtyRef.current = false;
        setHasUnsavedChanges(false);
        setLastAutoSavedAt(now);
      } catch {
        // Ignore quota errors on large image uploads
      }
    },
    []
  );

  useEffect(() => {
    const syncLocation = () => {
      setLocationState(parseLocation(window.location.pathname, window.location.hash));
    };
    window.addEventListener('popstate', syncLocation);
    window.addEventListener('hashchange', syncLocation);
    return () => {
      window.removeEventListener('popstate', syncLocation);
      window.removeEventListener('hashchange', syncLocation);
    };
  }, []);

  const navigatePath = useCallback((pathWithHash: string) => {
    window.history.pushState({}, '', pathWithHash);
    setLocationState(parseLocation(window.location.pathname, window.location.hash));
  }, []);

  const navigateRoute = useCallback(
    (route: StudioNavRoute) => {
      if (route === 'api') navigatePath('/studio/api');
      else if (route === 'library') navigatePath('/library');
      else if (route === 'kids') navigatePath('/kids');
      else navigatePath('/studio');
    },
    [navigatePath]
  );

  // Auto-save active project changes to localStorage every 30 seconds
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (dirtyRef.current) {
        persistActiveProjectToStorage();
      }
    }, AUTOSAVE_INTERVAL_MS);

    const flushIfDirty = () => {
      if (dirtyRef.current) {
        persistActiveProjectToStorage();
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushIfDirty();
      }
    };

    window.addEventListener('beforeunload', flushIfDirty);
    window.addEventListener('pagehide', flushIfDirty);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('beforeunload', flushIfDirty);
      window.removeEventListener('pagehide', flushIfDirty);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [persistActiveProjectToStorage]);

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_V2_KEY, JSON.stringify(preferences));
    } catch {
      // Ignore
    }
    if (!cloudUser) return;
    if (prefsSyncTimerRef.current) window.clearTimeout(prefsSyncTimerRef.current);
    prefsSyncTimerRef.current = window.setTimeout(() => {
      syncPreferences(preferences).catch(() => {});
    }, 2800);
    return () => {
      if (prefsSyncTimerRef.current) window.clearTimeout(prefsSyncTimerRef.current);
    };
  }, [preferences, cloudUser, syncPreferences]);

  useEffect(() => {
    try {
      localStorage.setItem(PRESETS_KEY, JSON.stringify(customPresets));
    } catch {
      // Ignore
    }
  }, [customPresets]);

  // Pull & merge cloud projects and presets once per Google sign-in session
  useEffect(() => {
    if (!cloudUser) {
      lastFetchedUidRef.current = null;
      return;
    }
    if (lastFetchedUidRef.current === cloudUser.uid) return;
    lastFetchedUidRef.current = cloudUser.uid;

    const sampleMap = new Map(
      SAMPLE_PROJECTS.map((s) => [
        s.id,
        { imageUrl: s.imageUrl, createdAt: s.createdAt, fileSizeBytes: s.fileSizeBytes },
      ])
    );

    let cancelled = false;
    (async () => {
      try {
        const [cloudProjects, cloudPresets] = await Promise.all([
          fetchCloudProjects(),
          fetchCloudPresets(),
        ]);
        if (cancelled) return;

        if (cloudProjects.length > 0) {
          setProjects((prev) => {
            const existingIds = new Set(prev.map((p) => p.id));
            const additions: DrawingProject[] = [];
            for (const cp of cloudProjects) {
              if (!cp.id || !cp.imageUrl || existingIds.has(cp.id)) continue;
              additions.push(
                normalizeProject(
                  {
                    id: cp.id,
                    title: cp.title || 'Cloud Drawing',
                    imageUrl: cp.imageUrl,
                    sourceWidth: cp.sourceWidth || 1080,
                    sourceHeight: cp.sourceHeight || 1920,
                    updatedAt: cp.updatedAt || Date.now(),
                    settings: cp.settings || { ...DEFAULT_SETTINGS, brush: { ...DEFAULT_SETTINGS.brush } },
                    playback: cp.playback || { ...DEFAULT_PLAYBACK },
                    layerVisibility: cp.layerVisibility || { ...DEFAULT_LAYER_VISIBILITY },
                    engagement: cp.engagement || { ...DEFAULT_ENGAGEMENT },
                    script: cp.script,
                    bookmarks: cp.bookmarks,
                    scenes: cp.scenes,
                    storyTemplateId: cp.storyTemplateId,
                    folderId: cp.folderId,
                  },
                  sampleMap
                )
              );
            }
            if (additions.length === 0) return prev;
            const merged = [...additions, ...prev];
            projectsRef.current = merged;
            showToast({
              variant: 'info',
              title: `Synced ${additions.length} cloud project${additions.length === 1 ? '' : 's'}`,
              description: 'Your saved drawings are ready across devices.',
            });
            return merged;
          });
        }

        if (cloudPresets.length > 0) {
          setCustomPresets((prev) => {
            const existingIds = new Set(prev.map((p) => p.id));
            const extra = cloudPresets
              .filter((cp) => cp && cp.id && !existingIds.has(cp.id))
              .map((cp) => ({ ...cp, category: normalizePresetCategory(cp.category) }));
            return extra.length > 0 ? [...extra, ...prev] : prev;
          });
        }
      } catch {
        // Error surfaced cleanly by CloudSyncContext
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [cloudUser, fetchCloudProjects, fetchCloudPresets, showToast]);

  useEffect(() => {
    try {
      localStorage.setItem(PRESET_CATEGORIES_KEY, JSON.stringify(presetCategories));
    } catch {
      // Ignore
    }
  }, [presetCategories]);

  useEffect(() => {
    try {
      localStorage.setItem(FOLDERS_STORAGE_KEY, JSON.stringify(folders));
    } catch {
      // Ignore
    }
  }, [folders]);

  const handleCreatePresetCategory = useCallback((rawName: string) => {
    const name = normalizePresetCategory(rawName);
    setPresetCategories((prev) =>
      prev.some((c) => c.toLowerCase() === name.toLowerCase()) ? prev : [...prev, name]
    );
  }, []);

  const handleSaveCustomPreset = useCallback(
    (preset: CustomStylePreset) => {
      const category = normalizePresetCategory(preset.category);
      const normalized: CustomStylePreset = { ...preset, category };
      setCustomPresets((prev) => [normalized, ...prev]);
      setPresetCategories((prev) =>
        prev.some((c) => c.toLowerCase() === category.toLowerCase()) ? prev : [...prev, category]
      );
      if (cloudUser) {
        syncPreset(normalized).catch(() => {});
      }
    },
    [cloudUser, syncPreset]
  );

  const handleUpdateCustomPreset = useCallback(
    (updated: CustomStylePreset) => {
      const category = normalizePresetCategory(updated.category);
      const normalized: CustomStylePreset = { ...updated, category };
      setCustomPresets((prev) => {
        const exists = prev.some((p) => p.id === normalized.id);
        if (exists) {
          return prev.map((p) => (p.id === normalized.id ? normalized : p));
        }
        return [normalized, ...prev];
      });
      if (!updated.autoSaved) {
        setPresetCategories((prev) =>
          prev.some((c) => c.toLowerCase() === category.toLowerCase()) ? prev : [...prev, category]
        );
      }
      if (cloudUser) {
        syncPreset(normalized).catch(() => {});
      }
    },
    [cloudUser, syncPreset]
  );

  const handleDeleteCustomPreset = useCallback(
    (id: string) => {
      setCustomPresets((prev) => prev.filter((p) => p.id !== id));
      if (cloudUser) {
        removeCloudPreset(id).catch(() => {});
      }
    },
    [cloudUser, removeCloudPreset]
  );

  const handleUpdatePreferences = useCallback((patch: Partial<StudioPreferences>) => {
    setPreferences((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleRenamePresetCategory = useCallback((oldName: string, rawNewName: string) => {
    if (oldName === DEFAULT_PRESET_CATEGORY) return;
    const newName = normalizePresetCategory(rawNewName);
    if (!newName || newName === oldName) return;

    setPresetCategories((prev) => {
      const mapped = prev.map((c) => (c === oldName ? newName : c));
      return Array.from(new Set(mapped));
    });
    setCustomPresets((prev) =>
      prev.map((p) =>
        normalizePresetCategory(p.category) === oldName ? { ...p, category: newName } : p
      )
    );
  }, []);

  const handleDeletePresetCategory = useCallback((name: string) => {
    if (name === DEFAULT_PRESET_CATEGORY) return;
    setPresetCategories((prev) => prev.filter((c) => c !== name));
    setCustomPresets((prev) =>
      prev.map((p) =>
        normalizePresetCategory(p.category) === name
          ? { ...p, category: DEFAULT_PRESET_CATEGORY }
          : p
      )
    );
  }, []);

  const activeProject =
    projects.find((p) => p.id === activeProjectId) || projects[0] || SAMPLE_PROJECTS[0];

  const handleUpdateProject = (updated: DrawingProject) => {
    dirtyRef.current = true;
    setHasUnsavedChanges(true);
    const nextProjects = projectsRef.current.map((p) => (p.id === updated.id ? updated : p));
    projectsRef.current = nextProjects;
    setProjects(nextProjects);

    if (cloudUser && !updated.isSample) {
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = window.setTimeout(() => {
        syncProject(updated).catch(() => {});
      }, 2800);
    }
  };

  const handleManualSync = useCallback(() => {
    if (!cloudUser) return;
    persistActiveProjectToStorage();
    const target =
      projectsRef.current.find((p) => p.id === activeProjectIdRef.current) ||
      projectsRef.current[0];
    Promise.all([
      target && !target.isSample ? syncProject(target) : Promise.resolve(),
      syncPreferences(preferences),
      ...customPresets.slice(0, 12).map((pr) => syncPreset(pr)),
    ])
      .then(() => {
        showToast({
          variant: 'success',
          title: 'Cloud sync complete',
          description: 'Your active project, presets, and preferences are backed up.',
        });
      })
      .catch(() => {
        showToast({
          variant: 'error',
          title: 'Cloud sync hit a snag',
          description: 'Please check your connection and try again.',
        });
      });
  }, [cloudUser, persistActiveProjectToStorage, syncProject, syncPreferences, syncPreset, preferences, customPresets, showToast]);

  const handleUploadFile = (
    filesOrFile: File | File[],
    folderId?: string,
    surface?: SurfaceStyle
  ) => {
    setUploadError(null);
    const files = Array.isArray(filesOrFile) ? filesOrFile : [filesOrFile];
    if (files.length === 0) return;

    const cleanFolderId =
      typeof folderId === 'string' && folderId.trim() ? folderId.trim() : undefined;
    const targetSec = preferences.defaultTargetDuration || 22;
    const holdVal = targetSec >= 120 ? 1.5 : targetSec >= 60 ? 1.0 : 0.4;
    const budget = Math.max(4, targetSec - holdVal);

    const processNext = (index: number, createdIds: string[], renamedPairs: Array<{ raw: string; next: string }>) => {
      if (index >= files.length) {
        if (createdIds.length > 0) {
          const newestId = createdIds[createdIds.length - 1];
          setActiveProjectId(newestId);
          persistActiveProjectToStorage(projectsRef.current, newestId);
          navigateRoute('studio');
          if (renamedPairs.length === 1) {
            showToast({
              variant: 'info',
              title: `Auto-renamed upload to "${renamedPairs[0].next}"`,
              description: `Cleaned from original filename: ${renamedPairs[0].raw}`,
            });
          } else if (renamedPairs.length > 1) {
            showToast({
              variant: 'info',
              title: `Uploaded & auto-renamed ${renamedPairs.length} drawings`,
              description: renamedPairs.map((r) => r.next).join(', '),
            });
          }
        }
        return;
      }

      const file = files[index];
      if (file.size > 10 * 1024 * 1024) {
        setUploadError(`"${file.name}" is larger than 10 MB and was skipped.`);
        processNext(index + 1, createdIds, renamedPairs);
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!dataUrl) {
          setUploadError(`Could not read "${file.name}".`);
          processNext(index + 1, createdIds, renamedPairs);
          return;
        }

        const img = new Image();
        img.onload = () => {
          const existingTitles = projectsRef.current.map((p) => p.title);
          const cleanTitle = autoRenameUploadedFile(
            file.name,
            existingTitles,
            'Drawing Sketch'
          );

          const autoTemplate =
            preferences.autoApplyLastTemplate !== false
              ? customPresets.find((p) => p.id === '__auto_last_used__' || p.autoSaved)
              : undefined;

          const now = Date.now() + index;
          const newProject: DrawingProject = {
            id: `draw-${now.toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
            title: cleanTitle,
            imageUrl: dataUrl,
            sourceWidth: img.naturalWidth || 1024,
            sourceHeight: img.naturalHeight || 576,
            createdAt: now,
            updatedAt: now,
            fileSizeBytes: file.size,
            isSample: false,
            ...(cleanFolderId ? { folderId: cleanFolderId } : {}),
            settings: {
              ...DEFAULT_SETTINGS,
              ...(autoTemplate ? autoTemplate.settings : {}),
              lineDuration:
                autoTemplate?.settings.lineDuration ??
                Math.min(600, Math.max(8, Math.round(targetSec * 0.72))),
              colorDuration:
                autoTemplate?.settings.colorDuration ??
                Math.min(600, Number((budget * 0.45).toFixed(1))),
              hold: holdVal,
              brush: { ...(autoTemplate?.settings.brush ?? DEFAULT_SETTINGS.brush) },
            },
            playback: {
              ...DEFAULT_PLAYBACK,
              ...(autoTemplate
                ? {
                    handStyle: autoTemplate.handStyle,
                    handColor: autoTemplate.handColor ?? DEFAULT_PLAYBACK.handColor,
                    handSize: autoTemplate.handSize ?? DEFAULT_PLAYBACK.handSize,
                    ledgerStyle: autoTemplate.ledgerStyle ?? DEFAULT_PLAYBACK.ledgerStyle,
                    surfaceTexture: autoTemplate.surfaceTexture ?? DEFAULT_PLAYBACK.surfaceTexture,
                    surfaceTextureIntensity:
                      autoTemplate.surfaceTextureIntensity ?? DEFAULT_PLAYBACK.surfaceTextureIntensity,
                    templateLineColor: autoTemplate.templateLineColor ?? DEFAULT_PLAYBACK.templateLineColor,
                    templateLineOpacity:
                      autoTemplate.templateLineOpacity ?? DEFAULT_PLAYBACK.templateLineOpacity,
                    videoTheme: autoTemplate.videoTheme ?? DEFAULT_PLAYBACK.videoTheme,
                    videoEffect: autoTemplate.videoEffect ?? DEFAULT_PLAYBACK.videoEffect,
                    videoEffectIntensity:
                      autoTemplate.videoEffectIntensity ?? DEFAULT_PLAYBACK.videoEffectIntensity,
                    sfx: autoTemplate.sfx ? { ...DEFAULT_SFX_SETTINGS, ...autoTemplate.sfx } : DEFAULT_PLAYBACK.sfx,
                  }
                : {}),
              surface: surface || autoTemplate?.surface || preferences.defaultExportSurface,
            },
            layerVisibility: { ...DEFAULT_LAYER_VISIBILITY },
            engagement: {
              ...DEFAULT_ENGAGEMENT,
              ...(autoTemplate?.engagement || {}),
            },
            ...(autoTemplate?.captionStyle || autoTemplate?.highlightMode
              ? {
                  script: {
                    ...DEFAULT_SCRIPT_SETTINGS,
                    ...(autoTemplate.captionStyle ? { captionStyle: autoTemplate.captionStyle } : {}),
                    ...(autoTemplate.highlightMode ? { highlightMode: autoTemplate.highlightMode } : {}),
                    ...(autoTemplate.highlightColor ? { highlightColor: autoTemplate.highlightColor } : {}),
                  },
                }
              : {}),
          };

          const nextProjects = [newProject, ...projectsRef.current];
          projectsRef.current = nextProjects;
          setProjects(nextProjects);

          const rawStem = file.name.replace(/\.[^.]+$/, '');
          const updatedPairs =
            rawStem !== cleanTitle
              ? [...renamedPairs, { raw: file.name, next: cleanTitle }]
              : renamedPairs;

          processNext(index + 1, [...createdIds, newProject.id], updatedPairs);
        };
        img.onerror = () => {
          setUploadError(`"${file.name}" does not appear to be a valid image.`);
          processNext(index + 1, createdIds, renamedPairs);
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    };

    processNext(0, [], []);
  };

  const handleCreateProjectFromImage = useCallback(
    (opts: {
      title: string;
      imageUrl: string;
      width?: number;
      height?: number;
      folderId?: string;
      surface?: SurfaceStyle;
      style?: AnimationStyle;
      scriptText?: string;
    }) => {
      const targetSec = preferences.defaultTargetDuration || 22;
      const holdVal = targetSec >= 120 ? 1.5 : targetSec >= 60 ? 1.0 : 0.4;
      const budget = Math.max(4, targetSec - holdVal);
      const now = Date.now();
      const cleanFolderId =
        typeof opts.folderId === 'string' && opts.folderId.trim()
          ? opts.folderId.trim()
          : undefined;
      const chosenStyle: AnimationStyle = opts.style || DEFAULT_SETTINGS.style;
      const chosenSurface: SurfaceStyle = opts.surface || preferences.defaultExportSurface;

      const newProject: DrawingProject = {
        id: `draw-${now.toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        title: opts.title.trim() || 'Generated Drawing',
        imageUrl: opts.imageUrl,
        sourceWidth: opts.width || 1024,
        sourceHeight: opts.height || 576,
        createdAt: now,
        updatedAt: now,
        fileSizeBytes: Math.round((opts.imageUrl.length * 3) / 4),
        isSample: false,
        ...(cleanFolderId ? { folderId: cleanFolderId } : {}),
        settings: {
          ...DEFAULT_SETTINGS,
          style: chosenStyle,
          lineDuration: Math.min(600, Math.max(8, Math.round(targetSec * 0.72))),
          colorDuration: Math.min(600, Number((budget * 0.45).toFixed(1))),
          hold: holdVal,
          brush: { ...DEFAULT_SETTINGS.brush },
        },
        playback: {
          ...DEFAULT_PLAYBACK,
          surface: chosenSurface,
          handStyle: chosenStyle === 'pencil' ? 'pencil' : DEFAULT_PLAYBACK.handStyle,
        },
        layerVisibility: { ...DEFAULT_LAYER_VISIBILITY },
        engagement: { ...DEFAULT_ENGAGEMENT },
        ...(opts.scriptText && opts.scriptText.trim()
          ? {
              script: {
                ...DEFAULT_SCRIPT_SETTINGS,
                text: opts.scriptText.trim(),
              },
            }
          : {}),
      };

      const nextProjects = [newProject, ...projectsRef.current];
      projectsRef.current = nextProjects;
      activeProjectIdRef.current = newProject.id;
      setProjects(nextProjects);
      setActiveProjectId(newProject.id);
      persistActiveProjectToStorage(nextProjects, newProject.id);
      navigateRoute('studio');
    },
    [preferences.defaultTargetDuration, preferences.defaultExportSurface, persistActiveProjectToStorage, navigateRoute]
  );

  const handleDuplicateProject = (id: string) => {
    const src = projects.find((p) => p.id === id);
    if (!src) return;
    const now = Date.now();
    const copy: DrawingProject = {
      ...src,
      id: `draw-${now.toString(36)}`,
      title: `${src.title} (Copy)`,
      createdAt: now,
      updatedAt: now,
      fileSizeBytes: src.fileSizeBytes,
      isSample: false,
      settings: { ...src.settings, brush: { ...src.settings.brush } },
      playback: { ...src.playback },
      layerVisibility: { ...(src.layerVisibility || DEFAULT_LAYER_VISIBILITY) },
      engagement: src.engagement ? { ...src.engagement } : { ...DEFAULT_ENGAGEMENT },
      music: src.music ? { ...src.music } : undefined,
      bookmarks: src.bookmarks ? src.bookmarks.map((b) => ({ ...b })) : undefined,
    };
    const nextProjects = [copy, ...projectsRef.current];
    setProjects(nextProjects);
    setActiveProjectId(copy.id);
    persistActiveProjectToStorage(nextProjects, copy.id);
    navigateRoute('studio');
  };

  const handleBulkDeleteProjects = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const deleteSet = new Set(ids);
      const removedProjects = projectsRef.current.filter((p) => deleteSet.has(p.id));
      const nextProjects = projectsRef.current.filter((p) => !deleteSet.has(p.id));
      const activeStillExists = nextProjects.some((p) => p.id === activeProjectIdRef.current);
      const nextActiveId = activeStillExists
        ? activeProjectIdRef.current
        : nextProjects[0]?.id || '';

      const remainingMusicIds = new Set(
        nextProjects.map((p) => p.music?.id).filter((id): id is string => Boolean(id))
      );
      const remainingVoiceIds = new Set(
        nextProjects.map((p) => p.voiceover?.id).filter((id): id is string => Boolean(id))
      );
      for (const removed of removedProjects) {
        if (removed.music?.id && !remainingMusicIds.has(removed.music.id)) {
          deleteAudioBlob(removed.music.id).catch(() => {});
        }
        if (removed.voiceover?.id && !remainingVoiceIds.has(removed.voiceover.id)) {
          deleteAudioBlob(removed.voiceover.id).catch(() => {});
        }
        if (cloudUser && !removed.isSample) {
          removeCloudProject(removed.id).catch(() => {});
        }
      }

      projectsRef.current = nextProjects;
      activeProjectIdRef.current = nextActiveId;
      setProjects(nextProjects);
      setActiveProjectId(nextActiveId);
      persistActiveProjectToStorage(nextProjects, nextActiveId);
    },
    [persistActiveProjectToStorage, cloudUser, removeCloudProject]
  );

  const handleDeleteProject = useCallback(
    (id: string) => {
      handleBulkDeleteProjects([id]);
    },
    [handleBulkDeleteProjects]
  );

  const handleRestoreSamples = useCallback(() => {
    const existingIds = new Set(projectsRef.current.map((p) => p.id));
    const missingSamples = SAMPLE_PROJECTS.filter((s) => !existingIds.has(s.id));
    const nextProjects = [...projectsRef.current, ...missingSamples];
    const nextActiveId = activeProjectIdRef.current || nextProjects[0]?.id || '';
    projectsRef.current = nextProjects;
    activeProjectIdRef.current = nextActiveId;
    setProjects(nextProjects);
    setActiveProjectId(nextActiveId);
    persistActiveProjectToStorage(nextProjects, nextActiveId);
  }, [persistActiveProjectToStorage]);

  const handleBulkRenameProjects = useCallback(
    (updates: Array<{ id: string; title: string }>) => {
      if (updates.length === 0) return;
      const renameMap = new Map<string, string>();
      for (const item of updates) {
        const cleanTitle = item.title.trim();
        if (cleanTitle) {
          renameMap.set(item.id, cleanTitle);
        }
      }
      if (renameMap.size === 0) return;

      const now = Date.now();
      const nextProjects = projectsRef.current.map((p) => {
        const nextTitle = renameMap.get(p.id);
        if (!nextTitle || nextTitle === p.title) return p;
        return {
          ...p,
          title: nextTitle,
          updatedAt: now,
        };
      });

      projectsRef.current = nextProjects;
      setProjects(nextProjects);
      persistActiveProjectToStorage(nextProjects, activeProjectIdRef.current);
    },
    [persistActiveProjectToStorage]
  );

  const handleCreateFolder = useCallback((rawName: string): LibraryFolder | null => {
    const cleanName = rawName.trim().slice(0, 60);
    if (!cleanName) return null;
    const now = Date.now();
    const newFolder: LibraryFolder = {
      id: `fld-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      createdAt: now,
      updatedAt: now,
    };
    setFolders((prev) => [newFolder, ...prev]);
    return newFolder;
  }, []);

  const handleRenameFolder = useCallback((folderId: string, rawName: string) => {
    const cleanName = rawName.trim().slice(0, 60);
    if (!cleanName) return;
    const now = Date.now();
    setFolders((prev) =>
      prev.map((f) => (f.id === folderId ? { ...f, name: cleanName, updatedAt: now } : f))
    );
  }, []);

  const handleDeleteFolder = useCallback(
    (folderId: string) => {
      setFolders((prev) => prev.filter((f) => f.id !== folderId));
      const now = Date.now();
      const hasAffected = projectsRef.current.some((p) => p.folderId === folderId);
      if (hasAffected) {
        const nextProjects = projectsRef.current.map((p) => {
          if (p.folderId !== folderId) return p;
          const rest = { ...p, updatedAt: now };
          delete rest.folderId;
          return rest;
        });
        projectsRef.current = nextProjects;
        setProjects(nextProjects);
        persistActiveProjectToStorage(nextProjects, activeProjectIdRef.current);
      }
    },
    [persistActiveProjectToStorage]
  );

  const handleMoveProjectsToFolder = useCallback(
    (projectIds: string[], targetFolderId: string | undefined) => {
      if (projectIds.length === 0) return;
      const moveSet = new Set(projectIds);
      const cleanFolderId =
        typeof targetFolderId === 'string' && targetFolderId.trim()
          ? targetFolderId.trim()
          : undefined;
      const now = Date.now();
      const nextProjects = projectsRef.current.map((p) => {
        if (!moveSet.has(p.id)) return p;
        if ((p.folderId || undefined) === cleanFolderId) return p;
        const updated: DrawingProject = { ...p, updatedAt: now };
        if (cleanFolderId) {
          updated.folderId = cleanFolderId;
        } else {
          delete updated.folderId;
        }
        return updated;
      });
      projectsRef.current = nextProjects;
      setProjects(nextProjects);
      persistActiveProjectToStorage(nextProjects, activeProjectIdRef.current);
    },
    [persistActiveProjectToStorage]
  );

  const handleUpdateProjectsSurface = useCallback(
    (projectIds: string[], surface: SurfaceStyle) => {
      if (projectIds.length === 0) return;
      const targetSet = new Set(projectIds);
      const now = Date.now();
      const nextProjects = projectsRef.current.map((p) => {
        if (!targetSet.has(p.id)) return p;
        if (p.playback.surface === surface) return p;
        return {
          ...p,
          updatedAt: now,
          playback: {
            ...p.playback,
            surface,
          },
        };
      });
      projectsRef.current = nextProjects;
      setProjects(nextProjects);
      persistActiveProjectToStorage(nextProjects, activeProjectIdRef.current);
    },
    [persistActiveProjectToStorage]
  );

  const renderAppContent = () => {
    if (locationState.kind === 'preview') {
      return (
        <PreviewPage
          drawingId={locationState.id}
          ticket={locationState.ticket}
          onBackToStudio={() => navigatePath('/studio/api')}
        />
      );
    }

    if (locationState.kind === 'render') {
      return (
        <RenderPage
          renderId={locationState.id}
          ticket={locationState.ticket}
          onBackToStudio={() => navigatePath('/studio/api')}
        />
      );
    }

    const activeRoute = locationState.nav;

    if (activeRoute === 'kids') {
      return (
        <div className="min-h-screen lg:h-screen flex flex-col bg-[#F4F7FB] dark:bg-[#0E131A] text-[#1E293B] dark:text-slate-100">
          <KidsStudio
            onBackToAdultStudio={() => navigateRoute('studio')}
            preferences={preferences}
            theme={theme}
            onToggleTheme={handleToggleTheme}
            customPresets={customPresets}
            presetCategories={presetCategories}
            onSaveCustomPreset={handleSaveCustomPreset}
            onUpdateCustomPreset={handleUpdateCustomPreset}
            onDeleteCustomPreset={handleDeleteCustomPreset}
            onCreatePresetCategory={handleCreatePresetCategory}
            onRenamePresetCategory={handleRenamePresetCategory}
            onDeletePresetCategory={handleDeletePresetCategory}
            onNavigatePath={navigatePath}
          />
        </div>
      );
    }

    return (
      <div className="min-h-screen lg:h-screen flex flex-col bg-[#F6F4EF] dark:bg-[#0F1115] text-[#1A1916] dark:text-[#F1EFEA]">
        <Header
          activeRoute={activeRoute}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onNavigate={navigateRoute}
          onTriggerUpload={() => fileInputRef.current?.click()}
          onOpenPreferences={() => setShowPreferences(true)}
          onManualSync={handleManualSync}
        />

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          className="sr-only"
          onChange={(e) => {
            const list = e.target.files ? Array.from(e.target.files) : [];
            if (list.length > 0) handleUploadFile(list);
            e.target.value = '';
          }}
        />

        {uploadError && (
          <div className="bg-red-50 dark:bg-red-950/60 border-b border-red-200 dark:border-red-900 px-6 py-2.5 text-xs text-red-700 dark:text-red-300 flex items-center justify-between">
            <span>{uploadError}</span>
            <button
              type="button"
              onClick={() => setUploadError(null)}
              className="font-semibold underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {activeRoute === 'studio' ? (
          <StudioEditor
            key={activeProject.id}
            project={activeProject}
            allProjects={projects}
            preferences={preferences}
            onUpdatePreferences={handleUpdatePreferences}
            customPresets={customPresets}
            presetCategories={presetCategories}
            lastAutoSavedAt={lastAutoSavedAt}
            hasUnsavedChanges={hasUnsavedChanges}
            onSaveCustomPreset={handleSaveCustomPreset}
            onUpdateCustomPreset={handleUpdateCustomPreset}
            onDeleteCustomPreset={handleDeleteCustomPreset}
            onCreatePresetCategory={handleCreatePresetCategory}
            onRenamePresetCategory={handleRenamePresetCategory}
            onDeletePresetCategory={handleDeletePresetCategory}
            onUpdateProject={handleUpdateProject}
            onCreateProjectFromImage={handleCreateProjectFromImage}
            onNavigatePath={navigatePath}
            onOpenBatchExport={(initialIds, defaultOptions) =>
              setBatchExportState({
                initialSelectedIds: initialIds ?? [activeProject.id],
                defaultOptions,
              })
            }
          />
        ) : activeRoute === 'api' ? (
          <HeadlessApiView
            projects={projects}
            onNavigatePath={navigatePath}
          />
        ) : (
          <LibraryView
            projects={projects}
            folders={folders}
            activeProjectId={activeProject.id}
            defaultSurface={preferences.defaultExportSurface}
            onSelectProject={(id) => {
              if (dirtyRef.current) {
                persistActiveProjectToStorage();
              }
              setActiveProjectId(id);
              persistActiveProjectToStorage(projectsRef.current, id);
              navigateRoute('studio');
            }}
            onUploadFile={handleUploadFile}
            onCreateProjectFromImage={handleCreateProjectFromImage}
            onDuplicateProject={handleDuplicateProject}
            onDeleteProject={handleDeleteProject}
            onBulkDeleteProjects={handleBulkDeleteProjects}
            onBulkRenameProjects={handleBulkRenameProjects}
            onCreateFolder={handleCreateFolder}
            onRenameFolder={handleRenameFolder}
            onDeleteFolder={handleDeleteFolder}
            onMoveProjectsToFolder={handleMoveProjectsToFolder}
            onUpdateProjectsSurface={handleUpdateProjectsSurface}
            onRestoreSamples={handleRestoreSamples}
            onOpenBatchExport={(initialIds) =>
              setBatchExportState({
                initialSelectedIds: initialIds,
                defaultOptions: {
                  aspect: '16:9',
                  resolution: preferences.defaultExportResolution === 'original' ? '720p' : preferences.defaultExportResolution,
                },
              })
            }
          />
        )}

        {showPreferences && (
          <PreferencesDialog
            preferences={preferences}
            theme={theme}
            onChangeTheme={handleSetTheme}
            onSave={setPreferences}
            onClose={() => setShowPreferences(false)}
          />
        )}

        {batchExportState && (
          <BatchExportModal
            projects={projects}
            initialSelectedIds={batchExportState.initialSelectedIds}
            activeProjectId={activeProject.id}
            defaultOptions={batchExportState.defaultOptions}
            onClose={() => setBatchExportState(null)}
          />
        )}
      </div>
    );
  };

  return renderAppContent();
}

export default function App() {
  return (
    <ToastProvider>
      <CloudSyncProvider>
        <AppShell />
      </CloudSyncProvider>
    </ToastProvider>
  );
}
