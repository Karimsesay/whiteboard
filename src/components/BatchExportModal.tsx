import React, { useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  Check,
  CheckSquare,
  Download,
  Film,
  Loader2,
  Play,
  RotateCcw,
  Square,
  X,
} from 'lucide-react';
import {
  DrawingProject,
  ExportAspect,
  ExportFormat,
  ExportFps,
  ExportQualityPreset,
  ExportResolution,
} from '../types/studio';
import {
  BatchExportItemResult,
  BatchExportOptions,
  BatchItemStatus,
  computeEstimatedProjectDurationSec,
  exportProjectHeadless,
} from '../engine/batchExporter';
import {
  downloadBlob,
  downloadDataUrl,
  estimateVideoSizeBytes,
  isMp4RecordingSupported,
} from '../engine/exporter';
import { formatTimeDisplay } from './TimelineBar';
import { formatBytes, useToast } from './ToastProvider';

interface BatchExportModalProps {
  projects: DrawingProject[];
  initialSelectedIds?: string[];
  activeProjectId?: string;
  defaultOptions?: Partial<BatchExportOptions>;
  onClose: () => void;
}

interface QueueEntryState {
  status: BatchItemStatus;
  progress: number;
  error?: string;
  result?: BatchExportItemResult;
}

type DownloadMode = 'sequential' | 'zip';

export const BatchExportModal: React.FC<BatchExportModalProps> = ({
  projects,
  initialSelectedIds,
  activeProjectId,
  defaultOptions,
  onClose,
}) => {
  const { showToast } = useToast();
  const mp4Supported = useMemo(() => isMp4RecordingSupported(), []);

  // Ordered project IDs inside the batch queue view
  const [orderedIds, setOrderedIds] = useState<string[]>(() => {
    if (initialSelectedIds && initialSelectedIds.length > 0) {
      const selectedSet = new Set(initialSelectedIds);
      const picked = projects.filter((p) => selectedSet.has(p.id)).map((p) => p.id);
      const rest = projects.filter((p) => !selectedSet.has(p.id)).map((p) => p.id);
      return [...picked, ...rest];
    }
    if (activeProjectId && projects.some((p) => p.id === activeProjectId)) {
      return [
        activeProjectId,
        ...projects.filter((p) => p.id !== activeProjectId).map((p) => p.id),
      ];
    }
    return projects.map((p) => p.id);
  });

  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => {
    if (initialSelectedIds && initialSelectedIds.length > 0) {
      return new Set(initialSelectedIds);
    }
    return new Set(projects.map((p) => p.id));
  });

  const [format, setFormat] = useState<ExportFormat | 'layers-zip'>(
    defaultOptions?.format ?? (mp4Supported ? 'mp4' : 'webm')
  );
  const [resolution] = useState<ExportResolution>('1080p');
  const [aspect] = useState<ExportAspect>('9:16');
  const [fps, setFps] = useState<ExportFps>(defaultOptions?.fps ?? 24);
  const [quality, setQuality] = useState<ExportQualityPreset>(
    defaultOptions?.quality ?? 'standard'
  );
  const [videoSpeed, setVideoSpeed] = useState<number | 'project'>(
    defaultOptions?.speed ?? 1
  );
  const [includeHand, setIncludeHand] = useState<boolean>(
    defaultOptions?.includeHand ?? true
  );
  const [includeTable, setIncludeTable] = useState<boolean>(
    defaultOptions?.includeTable ?? true
  );
  const [includeMusic, setIncludeMusic] = useState<boolean>(
    defaultOptions?.includeMusic ?? true
  );
  const [includeVoiceover, setIncludeVoiceover] = useState<boolean>(
    defaultOptions?.includeVoiceover ?? true
  );
  const [includeSketchSound, setIncludeSketchSound] = useState<boolean>(
    defaultOptions?.includeSketchSound ?? true
  );
  const [includeCaptions, setIncludeCaptions] = useState<boolean>(
    defaultOptions?.includeCaptions ?? true
  );
  const [downloadMode, setDownloadMode] = useState<DownloadMode>('sequential');

  const [isRunning, setIsRunning] = useState(false);
  const [isPackagingZip, setIsPackagingZip] = useState(false);
  const [itemStates, setItemStates] = useState<Record<string, QueueEntryState>>({});
  const abortControllerRef = useRef<AbortController | null>(null);
  const createdUrlsRef = useRef<Set<string>>(new Set());

  const projectMap = useMemo(() => {
    const map = new Map<string, DrawingProject>();
    for (const p of projects) map.set(p.id, p);
    return map;
  }, [projects]);

  const orderedProjects = useMemo(
    () => orderedIds.map((id) => projectMap.get(id)).filter((p): p is DrawingProject => Boolean(p)),
    [orderedIds, projectMap]
  );

  const queuedProjects = useMemo(
    () => orderedProjects.filter((p) => checkedIds.has(p.id)),
    [orderedProjects, checkedIds]
  );

  // Sync if project list changes
  useEffect(() => {
    setOrderedIds((prev) => {
      const validSet = new Set(projects.map((p) => p.id));
      const kept = prev.filter((id) => validSet.has(id));
      const keptSet = new Set(kept);
      const missing = projects.filter((p) => !keptSet.has(p.id)).map((p) => p.id);
      return [...kept, ...missing];
    });
  }, [projects]);

  // Revoke any generated object URLs on unmount
  useEffect(() => {
    const urls = createdUrlsRef.current;
    return () => {
      abortControllerRef.current?.abort();
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.clear();
    };
  }, []);

  const totalEstimatedSec = useMemo(
    () =>
      queuedProjects.reduce(
        (acc, p) => acc + computeEstimatedProjectDurationSec(p, videoSpeed),
        0
      ),
    [queuedProjects, videoSpeed]
  );

  const estimatedTotalBytes = useMemo(
    () =>
      format === 'mp4' || format === 'webm'
        ? queuedProjects.reduce(
            (acc, p) =>
              acc +
              estimateVideoSizeBytes(
                computeEstimatedProjectDurationSec(p, videoSpeed),
                resolution,
                quality,
                (includeMusic && Boolean(p.music)) ||
                  (includeVoiceover && Boolean(p.voiceover)) ||
                  includeSketchSound
              ),
            0
          )
        : 0,
    [
      queuedProjects,
      videoSpeed,
      format,
      resolution,
      quality,
      includeMusic,
      includeVoiceover,
      includeSketchSound,
    ]
  );

  const completedEntries = useMemo(
    () =>
      orderedProjects
        .map((p) => ({ project: p, state: itemStates[p.id] }))
        .filter((entry) => entry.state?.status === 'completed' && entry.state.result),
    [orderedProjects, itemStates]
  );

  const overallProgress = useMemo(() => {
    if (queuedProjects.length === 0) return 0;
    const sum = queuedProjects.reduce((acc, p) => {
      const st = itemStates[p.id];
      if (!st) return acc;
      if (st.status === 'completed') return acc + 100;
      if (st.status === 'rendering' || st.status === 'analyzing') return acc + st.progress;
      return acc;
    }, 0);
    return Math.round(sum / queuedProjects.length);
  }, [queuedProjects, itemStates]);

  const completedCountInRun = useMemo(
    () => queuedProjects.filter((p) => itemStates[p.id]?.status === 'completed').length,
    [queuedProjects, itemStates]
  );

  const toggleCheck = (id: string) => {
    if (isRunning) return;
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const moveItem = (id: string, delta: -1 | 1) => {
    if (isRunning) return;
    setOrderedIds((prev) => {
      const idx = prev.indexOf(id);
      if (idx === -1) return prev;
      const target = idx + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const buildBatchOptions = (): BatchExportOptions => ({
    format,
    resolution,
    aspect,
    fps,
    quality,
    speed: videoSpeed,
    includeHand,
    includeTable,
    includeMusic,
    includeVoiceover,
    includeSketchSound,
    includeCaptions,
    customBgHex: defaultOptions?.customBgHex,
  });

  const bundleResultsAsZip = async (
    entries: Array<{ project: DrawingProject; result: BatchExportItemResult }>
  ) => {
    if (entries.length === 0) return;
    setIsPackagingZip(true);
    try {
      const zip = new JSZip();
      const usedNames = new Map<string, number>();
      for (const { result } of entries) {
        let name = result.fileName;
        const count = usedNames.get(name) ?? 0;
        usedNames.set(name, count + 1);
        if (count > 0) {
          const dot = name.lastIndexOf('.');
          name =
            dot > 0
              ? `${name.slice(0, dot)}-${count + 1}${name.slice(dot)}`
              : `${name}-${count + 1}`;
        }
        zip.file(name, result.blob);
      }
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(zipBlob, `whiteboard-batch-${entries.length}-clips.zip`);
      showToast({
        variant: 'success',
        title: `Downloaded ${entries.length} exported clips`,
        description: `Bundled cleanly into whiteboard-batch-${entries.length}-clips.zip.`,
      });
    } catch {
      showToast({
        variant: 'error',
        title: 'ZIP bundle failed',
        description: 'You can still download each finished animation individually below.',
      });
    } finally {
      setIsPackagingZip(false);
    }
  };

  const runQueue = async (targetProjects: DrawingProject[]) => {
    if (targetProjects.length === 0 || isRunning) return;
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsRunning(true);

    // Initialize queued state for targets
    setItemStates((prev) => {
      const next = { ...prev };
      for (const p of targetProjects) {
        if (next[p.id]?.result?.downloadUrl) {
          URL.revokeObjectURL(next[p.id]!.result!.downloadUrl);
          createdUrlsRef.current.delete(next[p.id]!.result!.downloadUrl);
        }
        next[p.id] = { status: 'queued', progress: 0 };
      }
      return next;
    });

    const options = buildBatchOptions();
    const finishedInRun: Array<{ project: DrawingProject; result: BatchExportItemResult }> = [];
    let failedCount = 0;
    let wasAborted = false;

    for (let i = 0; i < targetProjects.length; i++) {
      const proj = targetProjects[i];
      if (controller.signal.aborted) {
        wasAborted = true;
        setItemStates((prev) => ({
          ...prev,
          [proj.id]: { status: 'cancelled', progress: 0 },
        }));
        continue;
      }

      try {
        const result = await exportProjectHeadless(proj, options, {
          autoDownload: downloadMode === 'sequential',
          signal: controller.signal,
          onStage: (stage) => {
            setItemStates((prev) => ({
              ...prev,
              [proj.id]: {
                status: stage,
                progress: stage === 'analyzing' ? 5 : prev[proj.id]?.progress || 5,
              },
            }));
          },
          onProgress: (pct) => {
            setItemStates((prev) => ({
              ...prev,
              [proj.id]: {
                status: 'rendering',
                progress: pct,
              },
            }));
          },
        });

        createdUrlsRef.current.add(result.downloadUrl);
        finishedInRun.push({ project: proj, result });
        setItemStates((prev) => ({
          ...prev,
          [proj.id]: {
            status: 'completed',
            progress: 100,
            result,
          },
        }));
      } catch (err) {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          wasAborted = true;
          setItemStates((prev) => ({
            ...prev,
            [proj.id]: { status: 'cancelled', progress: 0 },
          }));
          // Mark remaining items cancelled
          for (let j = i + 1; j < targetProjects.length; j++) {
            const rem = targetProjects[j];
            setItemStates((prev) => ({
              ...prev,
              [rem.id]: { status: 'cancelled', progress: 0 },
            }));
          }
          break;
        }
        failedCount += 1;
        setItemStates((prev) => ({
          ...prev,
          [proj.id]: {
            status: 'error',
            progress: 0,
            error: err instanceof Error ? err.message : 'Export failed for this drawing.',
          },
        }));
      }
    }

    abortControllerRef.current = null;
    setIsRunning(false);

    if (downloadMode === 'zip' && finishedInRun.length > 0 && !wasAborted) {
      await bundleResultsAsZip(finishedInRun);
    } else if (wasAborted) {
      showToast({
        variant: 'info',
        title: 'Batch export cancelled',
        description:
          finishedInRun.length > 0
            ? `${finishedInRun.length} completed clip${finishedInRun.length === 1 ? '' : 's'} remain available to download.`
            : 'No exports were completed.',
      });
    } else if (failedCount > 0) {
      showToast({
        variant: 'info',
        title: `Finished ${finishedInRun.length} of ${targetProjects.length} exports`,
        description: `${failedCount} item${failedCount === 1 ? '' : 's'} failed and can be retried individually.`,
      });
    } else if (finishedInRun.length > 0) {
      showToast({
        variant: 'success',
        title: `Batch export complete (${finishedInRun.length} clips)`,
        description:
          downloadMode === 'sequential'
            ? 'All queued animations rendered and downloaded sequentially.'
            : 'All queued animations rendered successfully.',
      });
    }
  };

  const handleClose = () => {
    if (isRunning) {
      abortControllerRef.current?.abort();
    }
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="batch-export-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isRunning) {
          handleClose();
        }
      }}
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div className="w-full max-w-4xl max-h-[92vh] bg-white dark:bg-[#1E1D19] border border-[#DED8CC] dark:border-[#32302A] rounded-xl shadow-xl overflow-hidden flex flex-col">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-[#EAE6DC] dark:border-[#2C2A24] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#EFF6FF] dark:bg-[#1E3A8A]/40 border border-[#BFDBFE] dark:border-[#3B82F6]/40 flex items-center justify-center shrink-0">
              <Film className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
            </div>
            <div className="min-w-0">
              <h2
                id="batch-export-title"
                className="font-display text-base font-bold text-[#1A1916] dark:text-[#F4F1EA]"
              >
                Batch Export Queue
              </h2>
              <p className="text-xs text-[#5C5952] dark:text-[#A39E93] font-mono-tabular mt-0.5 truncate">
                {queuedProjects.length} {queuedProjects.length === 1 ? 'project' : 'projects'} queued
                <span aria-hidden="true"> · </span>~{formatTimeDisplay(totalEstimatedSec)} total
                {estimatedTotalBytes > 0 && (
                  <>
                    <span aria-hidden="true"> · </span>~{formatBytes(estimatedTotalBytes)}
                  </>
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close batch export dialog"
            className="p-1.5 rounded-md text-[#5C5952] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA] hover:bg-[#F6F4EF] dark:hover:bg-[#262520] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body: Queue List + Shared Export Options */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1.25fr_0.95fr] overflow-hidden">
          {/* Left Pane: Project Queue */}
          <div className="flex flex-col min-h-0 border-b lg:border-b-0 lg:border-r border-[#EAE6DC] dark:border-[#2C2A24]">
            <div className="px-4 py-2.5 bg-[#FAF8F3] dark:bg-[#191814] border-b border-[#EAE6DC] dark:border-[#2C2A24] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <span className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]">
                Render Order ({queuedProjects.length}/{orderedProjects.length})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => setCheckedIds(new Set(orderedProjects.map((p) => p.id)))}
                  className="px-2 py-1 rounded border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] hover:bg-[#F2EFE8] dark:hover:bg-[#32302A] disabled:opacity-50 text-[11px] font-medium text-[#1A1916] dark:text-[#F4F1EA] cursor-pointer whitespace-nowrap"
                >
                  Select All
                </button>
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => setCheckedIds(new Set())}
                  className="px-2 py-1 rounded border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] hover:bg-[#F2EFE8] dark:hover:bg-[#32302A] disabled:opacity-50 text-[11px] font-medium text-[#5C5952] dark:text-[#A39E93] cursor-pointer whitespace-nowrap"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2">
              {orderedProjects.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#5C5952] dark:text-[#A39E93]">
                  No drawing projects available to export.
                </div>
              ) : (
                orderedProjects.map((project, index) => {
                  const isChecked = checkedIds.has(project.id);
                  const st = itemStates[project.id];
                  const estSec = computeEstimatedProjectDurationSec(project, videoSpeed);

                  return (
                    <div
                      key={project.id}
                      className={`rounded-lg border p-2.5 transition-colors flex flex-col gap-2 ${
                        st?.status === 'completed'
                          ? 'border-[#A7F3D0] dark:border-[#059669]/50 bg-[#ECFDF5]/60 dark:bg-[#064E3B]/30'
                          : st?.status === 'rendering' || st?.status === 'analyzing'
                          ? 'border-[#2563EB] bg-[#EFF6FF]/60 dark:bg-[#1E3A8A]/30'
                          : st?.status === 'error'
                          ? 'border-red-200 dark:border-red-800 bg-red-50/60 dark:bg-red-950/30'
                          : isChecked
                          ? 'border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520]'
                          : 'border-[#EAE6DC] dark:border-[#2C2A24] bg-[#FAF8F3] dark:bg-[#191814] opacity-70'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          disabled={isRunning}
                          onClick={() => toggleCheck(project.id)}
                          aria-label={isChecked ? `Exclude ${project.title}` : `Include ${project.title}`}
                          className="text-[#2563EB] dark:text-[#60A5FA] disabled:opacity-50 cursor-pointer shrink-0"
                        >
                          {isChecked ? (
                            <CheckSquare className="w-4 h-4" />
                          ) : (
                            <Square className="w-4 h-4 text-[#8C877C] dark:text-[#78736A]" />
                          )}
                        </button>

                        <span className="w-5 text-[11px] font-mono-tabular text-[#8C877C] dark:text-[#78736A] text-center shrink-0">
                          {String(index + 1).padStart(2, '0')}
                        </span>

                        <img
                          src={project.imageUrl}
                          alt={project.title}
                          className="w-11 h-9 object-contain rounded border border-[#E6E1D6] dark:border-[#32302A] bg-[#FAF8F3] shrink-0"
                        />

                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA] truncate">
                            {project.title}
                          </div>
                          <div className="text-[11px] text-[#5C5952] dark:text-[#A39E93] font-mono-tabular flex flex-wrap items-center gap-1 mt-0.5">
                            <span className="capitalize">{project.settings.style}</span>
                            <span aria-hidden="true">·</span>
                            <span className="capitalize">{project.playback.surface}</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatTimeDisplay(estSec)}</span>
                          </div>
                        </div>

                        {/* Actions: Reorder or Status CTA */}
                        <div className="flex items-center gap-1 shrink-0">
                          {st?.status === 'completed' && st.result && (
                            <button
                              type="button"
                              onClick={() =>
                                downloadDataUrl(st.result!.downloadUrl, st.result!.fileName)
                              }
                              title={`Download ${st.result.fileName}`}
                              className="h-7 px-2 rounded-md border border-[#10B981]/40 bg-white dark:bg-[#1E1D19] hover:bg-[#ECFDF5] dark:hover:bg-[#064E3B]/40 text-[#047857] dark:text-[#34D399] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <Download className="w-3 h-3" />
                              <span>{formatBytes(st.result.bytes)}</span>
                            </button>
                          )}

                          {st?.status === 'error' && !isRunning && (
                            <button
                              type="button"
                              onClick={() => runQueue([project])}
                              className="h-7 px-2 rounded-md border border-red-200 dark:border-red-800 bg-white dark:bg-[#1E1D19] hover:bg-red-50 dark:hover:bg-red-950/40 text-[#DC2626] dark:text-[#F87171] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Retry</span>
                            </button>
                          )}

                          {!isRunning && (
                            <>
                              <button
                                type="button"
                                disabled={index === 0}
                                onClick={() => moveItem(project.id, -1)}
                                aria-label={`Move ${project.title} up`}
                                className="p-1 rounded border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#1E1D19] hover:bg-[#F2EFE8] dark:hover:bg-[#32302A] disabled:opacity-35 text-[#5C5952] dark:text-[#A39E93] cursor-pointer"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={index === orderedProjects.length - 1}
                                onClick={() => moveItem(project.id, 1)}
                                aria-label={`Move ${project.title} down`}
                                className="p-1 rounded border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#1E1D19] hover:bg-[#F2EFE8] dark:hover:bg-[#32302A] disabled:opacity-35 text-[#5C5952] dark:text-[#A39E93] cursor-pointer"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Item Progress / Status Line */}
                      {st && (
                        <div className="pl-7 flex flex-col gap-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span
                              className={`inline-flex items-center gap-1 font-medium ${
                                st.status === 'completed'
                                  ? 'text-[#047857] dark:text-[#34D399]'
                                  : st.status === 'error'
                                  ? 'text-[#DC2626] dark:text-[#F87171]'
                                  : st.status === 'cancelled'
                                  ? 'text-[#7A756C] dark:text-[#A39E93]'
                                  : 'text-[#2563EB] dark:text-[#60A5FA]'
                              }`}
                            >
                              {st.status === 'analyzing' && (
                                <>
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                  <span>Analyzing drawing strokes...</span>
                                </>
                              )}
                              {st.status === 'rendering' && (
                                <>
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                  <span>Rendering animation...</span>
                                </>
                              )}
                              {st.status === 'queued' && (
                                <span className="text-[#5C5952] dark:text-[#A39E93]">Waiting in queue...</span>
                              )}
                              {st.status === 'completed' && (
                                <>
                                  <Check className="w-3 h-3" />
                                  <span>Exported · {st.result?.fileName}</span>
                                </>
                              )}
                              {st.status === 'error' && (
                                <>
                                  <AlertTriangle className="w-3 h-3" />
                                  <span>{st.error || 'Export failed'}</span>
                                </>
                              )}
                              {st.status === 'cancelled' && <span>Cancelled</span>}
                            </span>

                            {(st.status === 'rendering' || st.status === 'analyzing') && (
                              <span className="font-mono-tabular font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                                {st.progress}%
                              </span>
                            )}
                          </div>

                          {(st.status === 'rendering' || st.status === 'analyzing') && (
                            <div className="h-1.5 w-full rounded-full bg-[#DBEAFE] dark:bg-[#1E3A8A]/50 overflow-hidden">
                              <div
                                className="h-full bg-[#2563EB] transition-all duration-150"
                                style={{ width: `${st.progress}%` }}
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Pane: Shared Batch Settings */}
          <div className="overflow-y-auto p-4 bg-[#FAF8F3]/60 dark:bg-[#191814]/80 flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]">Output Format</span>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'mp4', label: 'MP4 Video', desc: mp4Supported ? '.mp4' : 'Browser fallback' },
                    { id: 'webm', label: 'WebM Video', desc: 'VP9 / alpha' },
                    { id: 'png', label: 'PNG Frames', desc: '.zip per clip' },
                    { id: 'layers-zip', label: 'Layered Clips', desc: 'fg-0 + bg-0' },
                  ] as const
                ).map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    disabled={isRunning}
                    onClick={() => setFormat(fmt.id)}
                    className={`p-2 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-60 ${
                      format === fmt.id
                        ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-[#1E3A8A]/40'
                        : 'border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] hover:border-[#B5AFA2] dark:hover:border-[#4A473E]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]">{fmt.label}</div>
                    <div className="text-[10px] text-[#5C5952] dark:text-[#A39E93]">{fmt.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]">Canvas &amp; Output Size</span>
                <div className="px-2.5 py-2 rounded-lg border border-[#BFDBFE] dark:border-[#3B82F6]/40 bg-[#EFF6FF] dark:bg-[#1E3A8A]/30 text-[11px] font-mono-tabular font-semibold text-[#1E40AF] dark:text-[#93C5FD]">
                  Full-width paper · Match project
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]">Frame Rate</label>
                <div className="grid grid-cols-3 gap-1">
                  {([15, 24, 30] as ExportFps[]).map((f) => (
                    <button
                      key={f}
                      type="button"
                      disabled={isRunning}
                      onClick={() => setFps(f)}
                      className={`py-1.5 rounded-md border text-[11px] font-mono-tabular font-medium cursor-pointer disabled:opacity-60 ${
                        fps === f
                          ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-[#1E3A8A]/40 text-[#1E40AF] dark:text-[#93C5FD]'
                          : 'border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] text-[#1A1916] dark:text-[#F4F1EA]'
                      }`}
                    >
                      {f} fps
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]">
                  Video Speed
                </label>
                <span className="text-[11px] font-mono-tabular text-[#5C5952] dark:text-[#A39E93]">
                  {videoSpeed === 'project' ? 'Each project pace' : `${videoSpeed}× speed`}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    { value: 'project', label: 'Match' },
                    { value: 0.5, label: '0.5×' },
                    { value: 0.75, label: '0.75×' },
                    { value: 1, label: '1×' },
                    { value: 1.25, label: '1.25×' },
                    { value: 1.5, label: '1.5×' },
                    { value: 2, label: '2×' },
                    { value: 3, label: '3×' },
                  ] as const
                ).map((opt) => {
                  const active =
                    opt.value === 'project'
                      ? videoSpeed === 'project'
                      : typeof videoSpeed === 'number' && Math.abs(videoSpeed - opt.value) < 0.04;
                  return (
                    <button
                      key={String(opt.value)}
                      type="button"
                      disabled={isRunning}
                      onClick={() => setVideoSpeed(opt.value)}
                      className={`py-1.5 rounded-md border text-[11px] font-mono-tabular font-medium cursor-pointer disabled:opacity-60 ${
                        active
                          ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-[#1E3A8A]/40 text-[#1E40AF] dark:text-[#93C5FD]'
                          : 'border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] text-[#1A1916] dark:text-[#F4F1EA]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {(format === 'mp4' || format === 'webm') && (
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]">Video Quality</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'standard', label: 'Standard', desc: 'Fast batch encode' },
                      { id: 'high', label: 'High Quality', desc: 'Crisper detail' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isRunning}
                      onClick={() => setQuality(opt.id)}
                      className={`p-2 rounded-lg border text-left cursor-pointer disabled:opacity-60 ${
                        quality === opt.id
                          ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-[#1E3A8A]/40'
                          : 'border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] hover:border-[#B5AFA2] dark:hover:border-[#4A473E]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]">{opt.label}</div>
                      <div className="text-[10px] text-[#5C5952] dark:text-[#A39E93]">{opt.desc}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]">Delivery Behavior</span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => setDownloadMode('sequential')}
                  className={`p-2 rounded-lg border text-left cursor-pointer disabled:opacity-60 ${
                    downloadMode === 'sequential'
                      ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-[#1E3A8A]/40'
                      : 'border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] hover:border-[#B5AFA2] dark:hover:border-[#4A473E]'
                  }`}
                >
                  <div className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]">Auto-download each</div>
                  <div className="text-[10px] text-[#5C5952] dark:text-[#A39E93]">Saves each clip on completion</div>
                </button>
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => setDownloadMode('zip')}
                  className={`p-2 rounded-lg border text-left cursor-pointer disabled:opacity-60 ${
                    downloadMode === 'zip'
                      ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-[#1E3A8A]/40'
                      : 'border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] hover:border-[#B5AFA2] dark:hover:border-[#4A473E]'
                  }`}
                >
                  <div className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]">Single ZIP bundle</div>
                  <div className="text-[10px] text-[#5C5952] dark:text-[#A39E93]">Collects all into one archive</div>
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]">Included Layers & Audio</span>
              <div className="flex flex-col gap-1.5 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] p-2.5 text-xs">
                <label className="flex items-center justify-between gap-2 cursor-pointer py-0.5">
                  <span className="text-[#1A1916] dark:text-[#F4F1EA]">Include drawing hand</span>
                  <input
                    type="checkbox"
                    disabled={isRunning}
                    checked={includeHand}
                    onChange={(e) => setIncludeHand(e.target.checked)}
                    className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 cursor-pointer py-0.5 border-t border-[#F2EFE8] dark:border-[#32302A] pt-1.5">
                  <span className="text-[#1A1916] dark:text-[#F4F1EA]">Studio hand shadow &amp; lamp glow</span>
                  <input
                    type="checkbox"
                    disabled={isRunning}
                    checked={includeTable}
                    onChange={(e) => setIncludeTable(e.target.checked)}
                    className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 cursor-pointer py-0.5 border-t border-[#F2EFE8] dark:border-[#32302A] pt-1.5">
                  <span className="text-[#1A1916] dark:text-[#F4F1EA]">Include Agent Movie sound</span>
                  <input
                    type="checkbox"
                    disabled={isRunning}
                    checked={includeSketchSound}
                    onChange={(e) => setIncludeSketchSound(e.target.checked)}
                    className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 cursor-pointer py-0.5 border-t border-[#F2EFE8] dark:border-[#32302A] pt-1.5">
                  <span className="text-[#1A1916] dark:text-[#F4F1EA]">Include project background music</span>
                  <input
                    type="checkbox"
                    disabled={isRunning}
                    checked={includeMusic}
                    onChange={(e) => setIncludeMusic(e.target.checked)}
                    className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 cursor-pointer py-0.5 border-t border-[#F2EFE8] dark:border-[#32302A] pt-1.5">
                  <span className="text-[#1A1916] dark:text-[#F4F1EA]">Include human voiceover</span>
                  <input
                    type="checkbox"
                    disabled={isRunning}
                    checked={includeVoiceover}
                    onChange={(e) => setIncludeVoiceover(e.target.checked)}
                    className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 cursor-pointer py-0.5 border-t border-[#F2EFE8] dark:border-[#32302A] pt-1.5">
                  <span className="text-[#1A1916] dark:text-[#F4F1EA]">Include script captions</span>
                  <input
                    type="checkbox"
                    disabled={isRunning}
                    checked={includeCaptions}
                    onChange={(e) => setIncludeCaptions(e.target.checked)}
                    className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="px-5 py-3.5 border-t border-[#EAE6DC] dark:border-[#2C2A24] bg-[#FAF8F3] dark:bg-[#191814] flex flex-col gap-2.5 shrink-0">
          {isRunning && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#1A1916] dark:text-[#F4F1EA] font-mono-tabular">
                  Rendering batch queue ({completedCountInRun} of {queuedProjects.length} complete)
                </span>
                <span className="font-mono-tabular font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                  {overallProgress}%
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-[#E2DDD3] dark:bg-[#32302A] overflow-hidden">
                <div
                  className="h-full bg-[#2563EB] transition-all duration-150"
                  style={{ width: `${overallProgress}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-[#5C5952] dark:text-[#A39E93]">
              {completedEntries.length > 0 && !isRunning
                ? `${completedEntries.length} rendered ${
                    completedEntries.length === 1 ? 'clip' : 'clips'
                  } ready`
                : 'Each project uses its own saved drawing style, surface, music, and script.'}
            </div>

            <div className="flex items-center gap-2 ml-auto">
              {completedEntries.length > 0 && !isRunning && (
                <button
                  type="button"
                  disabled={isPackagingZip}
                  onClick={() =>
                    bundleResultsAsZip(
                      completedEntries.map((e) => ({
                        project: e.project,
                        result: e.state.result!,
                      }))
                    )
                  }
                  className="h-10 px-3.5 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] hover:bg-[#F2EFE8] dark:hover:bg-[#32302A] disabled:opacity-50 text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isPackagingZip ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2563EB] dark:text-[#60A5FA]" />
                  ) : (
                    <Archive className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                  )}
                  <span>
                    {isPackagingZip
                      ? 'Bundling ZIP...'
                      : `Download All (${completedEntries.length}) .zip`}
                  </span>
                </button>
              )}

              {isRunning ? (
                <button
                  type="button"
                  onClick={() => abortControllerRef.current?.abort()}
                  className="h-10 px-4 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Cancel Batch</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="h-10 px-4 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] hover:bg-[#F2EFE8] dark:hover:bg-[#32302A] text-xs font-medium text-[#1A1916] dark:text-[#F4F1EA] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    disabled={queuedProjects.length === 0}
                    onClick={() => runQueue(queuedProjects)}
                    className="h-10 px-4 rounded-lg bg-[#1A1916] hover:bg-[#2F2D28] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] disabled:opacity-45 disabled:pointer-events-none text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>
                      Export {queuedProjects.length}{' '}
                      {queuedProjects.length === 1 ? 'Project' : 'Projects'}
                    </span>
                  </button>
                </>
              )}
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
};
