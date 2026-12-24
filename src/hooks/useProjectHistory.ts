import { useCallback, useRef, useState } from 'react';
import {
  DrawingSettings,
  EngagementSettings,
  LayerVisibility,
  PlaybackSettings,
  ScriptSettings,
} from '../types/studio';

export interface ProjectHistorySnapshot {
  settings: DrawingSettings;
  playback: PlaybackSettings;
  layerVisibility: LayerVisibility;
  script?: ScriptSettings;
  engagement?: EngagementSettings;
  label?: string;
}

interface HistoryInternalState {
  past: ProjectHistorySnapshot[];
  present: ProjectHistorySnapshot;
  future: ProjectHistorySnapshot[];
  lastCoalesceKey: string | null;
  lastCoalesceAt: number;
}

interface HistoryStatus {
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  redoCount: number;
  nextUndoLabel?: string;
  nextRedoLabel?: string;
}

const MAX_HISTORY_ENTRIES = 50;
const COALESCE_WINDOW_MS = 650;

function cloneSnapshot(snapshot: ProjectHistorySnapshot): ProjectHistorySnapshot {
  return {
    settings: {
      ...snapshot.settings,
      brush: { ...snapshot.settings.brush },
    },
    playback: {
      ...snapshot.playback,
      sfx: snapshot.playback.sfx ? { ...snapshot.playback.sfx } : undefined,
    },
    layerVisibility: { ...snapshot.layerVisibility },
    script: snapshot.script ? { ...snapshot.script } : undefined,
    engagement: snapshot.engagement ? { ...snapshot.engagement } : undefined,
    label: snapshot.label,
  };
}

function snapshotsEqual(a: ProjectHistorySnapshot, b: ProjectHistorySnapshot): boolean {
  const sa = a.settings;
  const sb = b.settings;
  if (
    sa.style !== sb.style ||
    sa.colorOrder !== sb.colorOrder ||
    sa.lineDuration !== sb.lineDuration ||
    sa.colorDuration !== sb.colorDuration ||
    sa.hold !== sb.hold ||
    sa.strategy !== sb.strategy ||
    sa.inkThreshold !== sb.inkThreshold ||
    (sa.inkColor || 'original') !== (sb.inkColor || 'original') ||
    sa.subjectRadius !== sb.subjectRadius ||
    sa.hdMode !== sb.hdMode ||
    (sa.difficultyMode || 'simple') !== (sb.difficultyMode || 'simple') ||
    (sa.drawingPattern || 'step-numbers') !== (sb.drawingPattern || 'step-numbers') ||
    (sa.beginnerOutput || 'step-outline') !== (sb.beginnerOutput || 'step-outline') ||
    (sa.canvasAspect || '9:16') !== (sb.canvasAspect || '9:16') ||
    (sa.customPaperWidth ?? 0) !== (sb.customPaperWidth ?? 0) ||
    (sa.artworkWidthRatio ?? 1) !== (sb.artworkWidthRatio ?? 1) ||
    sa.brush.seed !== sb.brush.seed ||
    sa.brush.size !== sb.brush.size ||
    sa.brush.swing !== sb.brush.swing
  ) {
    return false;
  }

  const pa = a.playback;
  const pb = b.playback;
  if (
    pa.handStyle !== pb.handStyle ||
    (pa.handColor || 'original') !== (pb.handColor || 'original') ||
    (pa.handSize ?? 1) !== (pb.handSize ?? 1) ||
    pa.surface !== pb.surface ||
    (pa.ledgerStyle || 'plain') !== (pb.ledgerStyle || 'plain') ||
    (pa.surfaceTexture || 'smooth') !== (pb.surfaceTexture || 'smooth') ||
    (pa.surfaceTextureIntensity ?? 0.55) !== (pb.surfaceTextureIntensity ?? 0.55) ||
    (pa.templateLineColor || 'auto') !== (pb.templateLineColor || 'auto') ||
    (pa.templateLineOpacity ?? 0.75) !== (pb.templateLineOpacity ?? 0.75) ||
    pa.speed !== pb.speed ||
    (pa.sketchSoundEnabled ?? true) !== (pb.sketchSoundEnabled ?? true) ||
    (pa.sketchSoundVolume ?? 0.65) !== (pb.sketchSoundVolume ?? 0.65) ||
    (pa.sketchSoundTimbre || 'marker-chisel') !== (pb.sketchSoundTimbre || 'marker-chisel') ||
    (pa.videoTheme || 'classic-studio') !== (pb.videoTheme || 'classic-studio') ||
    (pa.videoEffect || 'studio-spotlight') !== (pb.videoEffect || 'studio-spotlight') ||
    (pa.videoEffectIntensity ?? 0.6) !== (pb.videoEffectIntensity ?? 0.6) ||
    (pa.sfx?.markerEnabled ?? true) !== (pb.sfx?.markerEnabled ?? true) ||
    (pa.sfx?.markerPreset || 'marker-chisel') !== (pb.sfx?.markerPreset || 'marker-chisel') ||
    (pa.sfx?.markerVolume ?? 0.65) !== (pb.sfx?.markerVolume ?? 0.65) ||
    (pa.sfx?.pageTurnEnabled ?? true) !== (pb.sfx?.pageTurnEnabled ?? true) ||
    (pa.sfx?.pageTurnPreset || 'page-crisp') !== (pb.sfx?.pageTurnPreset || 'page-crisp') ||
    (pa.sfx?.pageTurnVolume ?? 0.72) !== (pb.sfx?.pageTurnVolume ?? 0.72) ||
    (pa.sfx?.clickEnabled ?? true) !== (pb.sfx?.clickEnabled ?? true) ||
    (pa.sfx?.clickPreset || 'click-marker-cap') !== (pb.sfx?.clickPreset || 'click-marker-cap') ||
    (pa.sfx?.clickVolume ?? 0.65) !== (pb.sfx?.clickVolume ?? 0.65)
  ) {
    return false;
  }

  const va = a.layerVisibility;
  const vb = b.layerVisibility;
  if (
    va.showFg !== vb.showFg ||
    va.showBg !== vb.showBg ||
    va.showLines !== vb.showLines ||
    va.showColor !== vb.showColor
  ) {
    return false;
  }

  const sca = a.script;
  const scb = b.script;
  if (Boolean(sca) !== Boolean(scb)) return false;
  if (sca && scb) {
    if (
      sca.text !== scb.text ||
      sca.showCaptions !== scb.showCaptions ||
      sca.captionPosition !== scb.captionPosition ||
      sca.captionStyle !== scb.captionStyle ||
      sca.fontSize !== scb.fontSize ||
      (sca.fontScale ?? 1) !== (scb.fontScale ?? 1) ||
      (sca.fontFamily || 'sans') !== (scb.fontFamily || 'sans') ||
      (sca.fontTone || 'bold') !== (scb.fontTone || 'bold') ||
      (sca.textColor || 'auto') !== (scb.textColor || 'auto') ||
      (sca.bgColor || 'auto') !== (scb.bgColor || 'auto') ||
      (sca.transition || 'fade') !== (scb.transition || 'fade') ||
      (sca.transitionDuration ?? 0.35) !== (scb.transitionDuration ?? 0.35) ||
      (sca.afterReadMode || 'move') !== (scb.afterReadMode || 'move') ||
      (sca.timingMode || 'full') !== (scb.timingMode || 'full') ||
      (sca.startTimeSec ?? 0) !== (scb.startTimeSec ?? 0) ||
      (sca.endTimeSec ?? -1) !== (scb.endTimeSec ?? -1) ||
      sca.readAloud !== scb.readAloud ||
      (sca.voiceUri || 'auto') !== (scb.voiceUri || 'auto') ||
      (sca.voiceRate ?? 1) !== (scb.voiceRate ?? 1) ||
      (sca.voicePitch ?? 1) !== (scb.voicePitch ?? 1)
    ) {
      return false;
    }
  }

  const ea = a.engagement;
  const eb = b.engagement;
  if (Boolean(ea) !== Boolean(eb)) return false;
  if (ea && eb) {
    if (
      (ea.showResultFirst ?? true) !== (eb.showResultFirst ?? true) ||
      (ea.resultPreviewDurationSec ?? 2.0) !== (eb.resultPreviewDurationSec ?? 2.0) ||
      ea.introEnabled !== eb.introEnabled ||
      ea.introQuestion !== eb.introQuestion ||
      ea.introDurationSec !== eb.introDurationSec ||
      (ea.subscribePopupEnabled ?? true) !== (eb.subscribePopupEnabled ?? true) ||
      (ea.subscribePopupText ?? 'Subscribe') !== (eb.subscribePopupText ?? 'Subscribe') ||
      (ea.subscribePopupMessage ?? 'If you can draw better than me let me know') !==
        (eb.subscribePopupMessage ?? 'If you can draw better than me let me know') ||
      (ea.commentFullVideoPopupEnabled ?? true) !== (eb.commentFullVideoPopupEnabled ?? true) ||
      (ea.commentFullVideoPopupShortOnly ?? true) !== (eb.commentFullVideoPopupShortOnly ?? true) ||
      (ea.commentFullVideoPopupText ?? 'Comment for the full video') !==
        (eb.commentFullVideoPopupText ?? 'Comment for the full video') ||
      ea.outroEnabled !== eb.outroEnabled ||
      ea.outroText !== eb.outroText ||
      ea.outroDurationSec !== eb.outroDurationSec
    ) {
      return false;
    }
  }

  return true;
}

function computeStatus(state: HistoryInternalState): HistoryStatus {
  const lastPast = state.past[state.past.length - 1];
  const nextFuture = state.future[0];
  return {
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    undoCount: state.past.length,
    redoCount: state.future.length,
    nextUndoLabel: state.present.label || lastPast?.label,
    nextRedoLabel: nextFuture?.label,
  };
}

export function useProjectHistory(initialSnapshot: ProjectHistorySnapshot) {
  const historyRef = useRef<HistoryInternalState | null>(null);
  if (!historyRef.current) {
    historyRef.current = {
      past: [],
      present: cloneSnapshot(initialSnapshot),
      future: [],
      lastCoalesceKey: null,
      lastCoalesceAt: 0,
    };
  }

  const [status, setStatus] = useState<HistoryStatus>(() => computeStatus(historyRef.current!));

  const syncStatus = useCallback(() => {
    if (historyRef.current) {
      setStatus(computeStatus(historyRef.current));
    }
  }, []);

  const recordChange = useCallback(
    (nextSnapshot: ProjectHistorySnapshot, coalesceKey?: string) => {
      const state = historyRef.current!;
      const clonedNext = cloneSnapshot(nextSnapshot);

      if (snapshotsEqual(state.present, clonedNext)) {
        return;
      }

      const now = Date.now();
      const canCoalesce =
        Boolean(coalesceKey) &&
        state.lastCoalesceKey === coalesceKey &&
        now - state.lastCoalesceAt <= COALESCE_WINDOW_MS &&
        state.past.length > 0;

      if (canCoalesce) {
        state.present = clonedNext;
        state.future = [];
        state.lastCoalesceAt = now;
        syncStatus();
        return;
      }

      const nextPast = [...state.past, cloneSnapshot(state.present)];
      if (nextPast.length > MAX_HISTORY_ENTRIES) {
        nextPast.shift();
      }

      state.past = nextPast;
      state.present = clonedNext;
      state.future = [];
      state.lastCoalesceKey = coalesceKey ?? null;
      state.lastCoalesceAt = coalesceKey ? now : 0;
      syncStatus();
    },
    [syncStatus]
  );

  const undo = useCallback((): ProjectHistorySnapshot | null => {
    const state = historyRef.current!;
    if (state.past.length === 0) return null;

    const previous = state.past[state.past.length - 1];
    const nextPast = state.past.slice(0, -1);
    const currentForFuture = cloneSnapshot(state.present);

    state.past = nextPast;
    state.present = cloneSnapshot(previous);
    state.future = [currentForFuture, ...state.future].slice(0, MAX_HISTORY_ENTRIES);
    state.lastCoalesceKey = null;
    state.lastCoalesceAt = 0;
    syncStatus();

    return cloneSnapshot(previous);
  }, [syncStatus]);

  const redo = useCallback((): ProjectHistorySnapshot | null => {
    const state = historyRef.current!;
    if (state.future.length === 0) return null;

    const next = state.future[0];
    const nextFuture = state.future.slice(1);
    const nextPast = [...state.past, cloneSnapshot(state.present)];
    if (nextPast.length > MAX_HISTORY_ENTRIES) {
      nextPast.shift();
    }

    state.past = nextPast;
    state.present = cloneSnapshot(next);
    state.future = nextFuture;
    state.lastCoalesceKey = null;
    state.lastCoalesceAt = 0;
    syncStatus();

    return cloneSnapshot(next);
  }, [syncStatus]);

  const resetHistory = useCallback(
    (snapshot: ProjectHistorySnapshot) => {
      historyRef.current = {
        past: [],
        present: cloneSnapshot(snapshot),
        future: [],
        lastCoalesceKey: null,
        lastCoalesceAt: 0,
      };
      syncStatus();
    },
    [syncStatus]
  );

  return {
    ...status,
    recordChange,
    undo,
    redo,
    resetHistory,
  };
}
