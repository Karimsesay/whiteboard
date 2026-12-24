import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, Download, RefreshCw, XCircle } from 'lucide-react';
import { ExportFormat, HeadlessExportChoice } from '../types/studio';
import {
  analyzeImageToPlan,
  buildTimelineSegments,
  loadImageElement,
  mapWireSettingsToDrawingSettings,
  WireDrawingSettings,
} from '../engine/whiteboardEngine';
import { downloadBlob, renderExportChoiceBlob } from '../engine/exporter';
import { formatBytes, useToast } from './ToastProvider';

interface RenderTicketItem {
  index: number;
  drawing_id: string;
  title: string;
  drawing_status: 'queued' | 'running' | 'succeeded' | 'failed';
  width: number;
  height: number;
  settings: WireDrawingSettings | null;
  export_options: { watermark: boolean } | null;
  image_url: string | null;
  choice: HeadlessExportChoice;
  state: 'pending' | 'rendering' | 'saved' | 'failed';
  file_name: string | null;
  bytes: number | null;
  error: string | null;
}

interface RenderTicketPayload {
  render_id: string;
  expired: boolean;
  expires_at: string;
  done: boolean;
  items: RenderTicketItem[];
}

interface RenderPageProps {
  renderId: string;
  ticket: string;
  onBackToStudio: () => void;
}

export const RenderPage: React.FC<RenderPageProps> = ({
  renderId,
  ticket,
  onBackToStudio,
}) => {
  const { showToast } = useToast();
  const [payload, setPayload] = useState<RenderTicketPayload | null>(null);
  const [exportState, setExportState] = useState<'rendering' | 'done' | 'failed' | 'expired'>('rendering');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activePct, setActivePct] = useState(0);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [reexportFormat, setReexportFormat] = useState<'default' | ExportFormat>('default');
  const [reexportSpeed, setReexportSpeed] = useState<'default' | number>('default');
  const [reexportingIdx, setReexportingIdx] = useState<number | null>(null);
  const blobsRef = useRef<Map<number, { blob: Blob; fileName: string }>>(new Map());
  const startedRef = useRef(false);

  const reportItem = useCallback(
    async (
      index: number,
      state: 'pending' | 'rendering' | 'saved' | 'failed',
      fileName: string | null,
      bytes: number | null,
      error: string | null
    ) => {
      setPayload((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((it) =>
                it.index === index
                  ? { ...it, state, file_name: fileName, bytes, error }
                  : it
              ),
            }
          : prev
      );

      await fetch(`/api/ticket/render/${encodeURIComponent(renderId)}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticket,
          index,
          state,
          file_name: fileName,
          bytes,
          error,
        }),
      }).catch(() => {});
    },
    [renderId, ticket]
  );

  const renderSingleItem = useCallback(
    async (item: RenderTicketItem): Promise<boolean> => {
      setActiveIndex(item.index);
      setActivePct(0);
      await reportItem(item.index, 'rendering', item.file_name, item.bytes, null);

      try {
        // Wait if drawing is still finishing on server
        let sourceUrl = item.image_url;
        let wireSettings = item.settings;
        let watermark = Boolean(item.export_options?.watermark);

        if (item.drawing_status === 'queued' || item.drawing_status === 'running') {
          for (let w = 0; w < 20; w++) {
            await new Promise((r) => setTimeout(r, 500));
            const refreshRes = await fetch(
              `/api/ticket/render/${encodeURIComponent(renderId)}?t=${encodeURIComponent(ticket)}`
            );
            const refreshJson = (await refreshRes.json()) as RenderTicketPayload;
            const found = refreshJson.items.find((x) => x.index === item.index);
            if (found && found.drawing_status === 'succeeded') {
              sourceUrl = found.image_url;
              wireSettings = found.settings;
              watermark = Boolean(found.export_options?.watermark);
              break;
            }
            if (found && found.drawing_status === 'failed') {
              throw new Error('Source drawing failed during analysis.');
            }
          }
        }

        if (!sourceUrl) {
          throw new Error('Drawing image source unavailable.');
        }

        const img = await loadImageElement(sourceUrl);
        const settings = mapWireSettingsToDrawingSettings(wireSettings);
        const plan = analyzeImageToPlan(img, settings);
        const { segments } = buildTimelineSegments(plan, settings);

        const result = await renderExportChoiceBlob({
          drawingId: item.drawing_id,
          title: item.title,
          plan,
          segments,
          settings,
          choice: item.choice,
          watermark,
          onProgress: setActivePct,
        });

        blobsRef.current.set(item.index, { blob: result.blob, fileName: result.fileName });
        downloadBlob(result.blob, result.fileName);
        await fetch(
          `/api/ticket/render/${encodeURIComponent(renderId)}/artifact/${item.index}?t=${encodeURIComponent(ticket)}`,
          {
            method: 'PUT',
            headers: {
              'Content-Type': result.blob.type || 'application/octet-stream',
            },
            body: result.blob,
          }
        ).catch(() => {});
        await reportItem(item.index, 'saved', result.fileName, result.bytes, null);
        const toastUrl = URL.createObjectURL(result.blob);
        showToast({
          variant: 'success',
          title: `Render finished: ${item.title}`,
          description: `${result.fileName} · ${formatBytes(result.bytes)}`,
          downloadLink: {
            label: `Download ${result.fileName}`,
            href: toastUrl,
            download: result.fileName,
          },
          durationMs: 20_000,
          onDismiss: () => URL.revokeObjectURL(toastUrl),
        });
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Browser export failed.';
        await reportItem(item.index, 'failed', null, null, msg);
        showToast({
          variant: 'error',
          title: `Render failed: ${item.title}`,
          description: msg,
        });
        return false;
      }
    },
    [renderId, ticket, reportItem, showToast]
  );

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    (async () => {
      if (!ticket) {
        setExportState('failed');
        setErrorMsg('Missing render ticket in URL fragment (#t=...).');
        return;
      }

      try {
        const res = await fetch(
          `/api/ticket/render/${encodeURIComponent(renderId)}?t=${encodeURIComponent(ticket)}`
        );
        const data = await res.json();
        if (!res.ok) {
          setExportState('failed');
          setErrorMsg(data?.error?.message || 'Unable to load render link.');
          return;
        }

        const typed = data as RenderTicketPayload;
        setPayload(typed);

        if (typed.expired) {
          setExportState('expired');
          return;
        }

        if (typed.done) {
          const anyFailed = typed.items.some((i) => i.state === 'failed');
          setExportState(anyFailed ? 'failed' : 'done');
          return;
        }

        let anyFailed = false;
        for (const item of typed.items) {
          if (item.state === 'saved') continue;
          const ok = await renderSingleItem(item);
          if (!ok) anyFailed = true;
        }
        setActiveIndex(null);
        setExportState(anyFailed ? 'failed' : 'done');
      } catch {
        setExportState('failed');
        setErrorMsg('Network error loading render job.');
      }
    })();
  }, [renderId, ticket, renderSingleItem]);

  const handleRetryFailed = async () => {
    if (!payload) return;
    setExportState('rendering');
    let anyFailed = false;
    for (const item of payload.items) {
      if (item.state !== 'failed') continue;
      const ok = await renderSingleItem(item);
      if (!ok) anyFailed = true;
    }
    setActiveIndex(null);
    setExportState(anyFailed ? 'failed' : 'done');
  };

  const handleDownloadWithFormat = async (item: RenderTicketItem) => {
    const desiredFmt =
      reexportFormat === 'default' ? item.choice.format || 'mp4' : reexportFormat;
    const desiredSpeed =
      reexportSpeed === 'default' ? item.choice.speed ?? 1 : reexportSpeed;
    const cached = blobsRef.current.get(item.index);
    const matchesInitial =
      (reexportFormat === 'default' || desiredFmt === (item.choice.format || 'mp4')) &&
      (reexportSpeed === 'default' || Math.abs(desiredSpeed - (item.choice.speed ?? 1)) < 0.01);

    if (cached && matchesInitial) {
      downloadBlob(cached.blob, cached.fileName);
      return;
    }

    if (!item.image_url || reexportingIdx !== null) return;
    setReexportingIdx(item.index);
    setActivePct(0);
    try {
      const img = await loadImageElement(item.image_url);
      const settings = mapWireSettingsToDrawingSettings(item.settings);
      const plan = analyzeImageToPlan(img, settings);
      const { segments } = buildTimelineSegments(plan, settings);
      const effectiveFmt: ExportFormat =
        item.choice.background === 'transparent' && desiredFmt === 'mp4'
          ? 'webm'
          : desiredFmt;
      const res = await renderExportChoiceBlob({
        drawingId: item.drawing_id,
        title: item.title,
        plan,
        segments,
        settings,
        choice: { ...item.choice, format: effectiveFmt, speed: desiredSpeed },
        speed: desiredSpeed,
        watermark: Boolean(item.export_options?.watermark),
        onProgress: setActivePct,
      });
      downloadBlob(res.blob, res.fileName);
      const toastUrl = URL.createObjectURL(res.blob);
      showToast({
        variant: 'success',
        title: `Render finished: ${item.title}`,
        description: `${res.fileName} · ${formatBytes(res.bytes)}`,
        downloadLink: {
          label: `Download ${res.fileName}`,
          href: toastUrl,
          download: res.fileName,
        },
        durationMs: 20_000,
        onDismiss: () => URL.revokeObjectURL(toastUrl),
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: `Download failed: ${item.title}`,
        description: err instanceof Error ? err.message : 'Unable to export in selected format.',
      });
    } finally {
      setReexportingIdx(null);
    }
  };

  const savedCount = payload?.items.filter((i) => i.state === 'saved').length || 0;
  const totalCount = payload?.items.length || 0;

  return (
    <div
      data-export-state={exportState}
      className="min-h-screen flex flex-col bg-[#F6F4EF] dark:bg-[#13120F] text-[#1A1916] dark:text-[#F4F1EA]"
    >
      <header className="h-14 shrink-0 border-b border-[#DED8CC] dark:border-[#2C2A24] bg-[#F6F4EF] dark:bg-[#181713] px-5 lg:px-7 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToStudio}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#4A4740] dark:text-[#B9B4A9] hover:text-[#1A1916] dark:hover:text-[#F4F1EA] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Studio</span>
          </button>
          <span aria-hidden="true" className="text-[#C5BFB3] dark:text-[#57544C]">·</span>
          <h1 className="font-display text-sm font-bold">Batch Render Link</h1>
        </div>

        <span className="font-mono-tabular text-xs text-[#5C5952] dark:text-[#A39E93]">
          {renderId} · {savedCount}/{totalCount} saved
        </span>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-5 py-8 flex flex-col gap-6">
        <div className="bg-white dark:bg-[#1E1D19] border border-[#DED8CC] dark:border-[#32302A] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#1A1916] dark:text-[#F4F1EA]">
              {exportState === 'rendering' && 'Rendering drawings in browser...'}
              {exportState === 'done' && 'All render files saved'}
              {exportState === 'failed' && 'Render completed with errors'}
              {exportState === 'expired' && 'Render link expired'}
            </h2>
            <p className="text-xs text-[#5C5952] dark:text-[#A39E93] mt-1">
              {errorMsg
                ? errorMsg
                : exportState === 'expired'
                ? 'Create a fresh render link via POST /api/v1/renders.'
                : 'Each file renders locally and reports its saved filename and byte size back to the workspace.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {payload && (
              <>
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="render-page-download-format"
                    className="text-xs text-[#5C5952] dark:text-[#A39E93] whitespace-nowrap"
                  >
                    Download as:
                  </label>
                  <select
                    id="render-page-download-format"
                    value={reexportFormat}
                    onChange={(e) =>
                      setReexportFormat(e.target.value as 'default' | ExportFormat)
                    }
                    className="h-9 px-2.5 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] text-xs font-medium text-[#1A1916] dark:text-[#F4F1EA] cursor-pointer"
                  >
                    <option value="default">Original job format</option>
                    <option value="mp4">MP4 (.mp4)</option>
                    <option value="webm">WebM (.webm)</option>
                    <option value="png">PNG Frames (.zip)</option>
                  </select>
                </div>
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="render-page-download-speed"
                    className="text-xs text-[#5C5952] dark:text-[#A39E93] whitespace-nowrap"
                  >
                    Speed:
                  </label>
                  <select
                    id="render-page-download-speed"
                    value={reexportSpeed === 'default' ? 'default' : String(reexportSpeed)}
                    onChange={(e) =>
                      setReexportSpeed(
                        e.target.value === 'default' ? 'default' : Number(e.target.value)
                      )
                    }
                    className="h-9 px-2.5 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] text-xs font-medium text-[#1A1916] dark:text-[#F4F1EA] cursor-pointer"
                  >
                    <option value="default">Original speed</option>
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
              </>
            )}

            {exportState === 'failed' && payload && payload.items.some((i) => i.state === 'failed') && (
              <button
                type="button"
                onClick={handleRetryFailed}
                className="h-9 px-4 rounded-lg bg-[#2563EB] text-white text-xs font-semibold shrink-0 cursor-pointer"
              >
                Retry Failed Items
              </button>
            )}
          </div>
        </div>

        {payload && (
          <div className="bg-white dark:bg-[#1E1D19] border border-[#DED8CC] dark:border-[#32302A] rounded-xl overflow-hidden divide-y divide-[#EAE6DC] dark:divide-[#2C2A24]">
            {payload.items.map((item) => {
              const cached = blobsRef.current.get(item.index);
              const isCurrent =
                (activeIndex === item.index && item.state === 'rendering') ||
                reexportingIdx === item.index;
              const canDownload = Boolean(cached || (item.state === 'saved' && item.image_url));
              const downloadFmtLabel =
                reexportFormat === 'default'
                  ? 'Save Again'
                  : `Download ${reexportFormat.toUpperCase()}`;

              return (
                <div key={item.index} className="p-4 sm:px-5 flex items-center justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    {item.state === 'saved' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    ) : item.state === 'failed' ? (
                      <XCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                    ) : (
                      <RefreshCw
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          isCurrent ? 'text-[#2563EB] dark:text-[#60A5FA] animate-spin' : 'text-[#9C968B] dark:text-[#78736A]'
                        }`}
                      />
                    )}

                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA] truncate">
                        {item.title}
                      </div>
                      <div className="text-[11px] font-mono-tabular text-[#5C5952] dark:text-[#A39E93] mt-0.5 truncate">
                        {item.file_name || `${item.drawing_id} (${item.choice.background || 'paper'} · ${item.choice.format || 'mp4'} · ${item.choice.resolution || 'original'})`}
                      </div>
                      {item.error && (
                        <p className="text-[11px] text-red-700 dark:text-red-400 mt-1">{item.error}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {isCurrent && (
                      <span className="font-mono-tabular text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                        {activePct}%
                      </span>
                    )}
                    {item.bytes !== null && (
                      <span className="font-mono-tabular text-xs text-[#5C5952] dark:text-[#A39E93]">
                        {(item.bytes / 1024).toFixed(1)} KB
                      </span>
                    )}
                    {canDownload && (
                      <button
                        type="button"
                        disabled={reexportingIdx !== null}
                        onClick={() => handleDownloadWithFormat(item)}
                        className="px-2.5 py-1.5 rounded-md border border-[#DED8CC] dark:border-[#32302A] hover:bg-[#FAF8F3] dark:hover:bg-[#262520] disabled:opacity-50 text-xs font-medium text-[#1A1916] dark:text-[#F4F1EA] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <Download className="w-3 h-3" />
                        <span>
                          {reexportingIdx === item.index ? 'Rendering...' : downloadFmtLabel}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
};
