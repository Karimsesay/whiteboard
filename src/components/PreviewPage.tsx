import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Download, RefreshCw } from 'lucide-react';
import {
  DrawingPlan,
  DrawingSettings,
  ExportFormat,
  HandStyle,
  StillImageFormat,
  SurfaceStyle,
} from '../types/studio';
import {
  analyzeImageToPlan,
  buildTimelineSegments,
  createScratchBuffers,
  loadImageElement,
  mapWireSettingsToDrawingSettings,
  renderAnimationFrame,
  resolveStrokeColor,
  ScratchBuffers,
  WireDrawingSettings,
} from '../engine/whiteboardEngine';
import { drawHandCursorOnCanvas, onHandAssetsReady } from '../engine/handOverlay';
import { downloadBlob, exportStillImage, renderExportChoiceBlob } from '../engine/exporter';
import { formatTimeDisplay, TimelineBar } from './TimelineBar';
import { formatBytes, useToast } from './ToastProvider';

type PreviewDownloadFormat = ExportFormat | 'still-png' | 'still-jpeg' | 'still-webp';

const PREVIEW_FORMAT_LABELS: Record<PreviewDownloadFormat, string> = {
  mp4: 'MP4 Video (.mp4)',
  webm: 'WebM Video (.webm)',
  png: 'PNG Frames (.zip)',
  'still-png': 'Final Image (.png)',
  'still-jpeg': 'Final Image (.jpg)',
  'still-webp': 'Final Image (.webp)',
};

interface PreviewPayload {
  drawing_id: string;
  title: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  stage: string;
  width: number;
  height: number;
  settings: WireDrawingSettings;
  image_url: string;
  export_options: { watermark: boolean } | null;
  expires_at: string;
}

interface PreviewPageProps {
  drawingId: string;
  ticket: string;
  onBackToStudio: () => void;
}

export const PreviewPage: React.FC<PreviewPageProps> = ({
  drawingId,
  ticket,
  onBackToStudio,
}) => {
  const { showToast } = useToast();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const buffersRef = useRef<ScratchBuffers | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameTsRef = useRef<number | null>(null);
  const currentTimeRef = useRef(0);

  const [payload, setPayload] = useState<PreviewPayload | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [plan, setPlan] = useState<DrawingPlan | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [surface, setSurface] = useState<SurfaceStyle>('paper');
  const [handStyle, setHandStyle] = useState<HandStyle>('marker');
  const [downloadFormat, setDownloadFormat] = useState<PreviewDownloadFormat>('mp4');
  const [downloading, setDownloading] = useState(false);
  const [downloadPct, setDownloadPct] = useState(0);

  const settings: DrawingSettings = useMemo(
    () => mapWireSettingsToDrawingSettings(payload?.settings),
    [payload?.settings]
  );

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const poll = async () => {
      if (!ticket) {
        setErrorMsg('Missing preview ticket in URL fragment (#t=...).');
        return;
      }
      try {
        const res = await fetch(
          `/api/ticket/preview/${encodeURIComponent(drawingId)}?t=${encodeURIComponent(ticket)}`
        );
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setErrorMsg(data?.error?.message || 'Unable to load drawing preview.');
          return;
        }
        setPayload(data);
        if (data.status === 'queued' || data.status === 'running') {
          timer = setTimeout(poll, 450);
        }
      } catch {
        if (!cancelled) setErrorMsg('Network error loading preview.');
      }
    };

    poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [drawingId, ticket]);

  useEffect(() => {
    if (!payload || payload.status !== 'succeeded' || !payload.image_url) return;
    let cancelled = false;

    (async () => {
      try {
        const img = await loadImageElement(payload.image_url);
        if (cancelled) return;
        const computedPlan = analyzeImageToPlan(img, settings);
        if (cancelled) return;
        buffersRef.current = createScratchBuffers(computedPlan.width, computedPlan.height);
        setPlan(computedPlan);
        currentTimeRef.current = 0;
        setCurrentTime(0);
        setIsPlaying(true);
      } catch {
        if (!cancelled) setErrorMsg('Failed to decode source illustration.');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [payload?.status, payload?.image_url, settings]);

  const { segments, totalDuration } = useMemo(() => {
    if (!plan) return { segments: [], totalDuration: 1 };
    return buildTimelineSegments(plan, settings);
  }, [plan, settings]);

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

      const cursor = renderAnimationFrame(
        ctx,
        plan,
        segments,
        settings,
        surface,
        'animation',
        timeSec,
        buffersRef.current,
        { showFg: true, showBg: true, showLines: true, showColor: true },
        { watermark: Boolean(payload?.export_options?.watermark) }
      );
      drawHandCursorOnCanvas(ctx, cursor, handStyle, plan.width, {
        inkColor: cursor.inkColor || resolveStrokeColor(settings, surface),
        canvasHeight: plan.height,
      });
    },
    [plan, segments, settings, surface, handStyle, payload?.export_options?.watermark]
  );

  useEffect(() => {
    if (!isPlaying && plan) {
      paintFrame(currentTimeRef.current);
    }
  }, [isPlaying, plan, paintFrame, currentTime]);

  useEffect(() => {
    return onHandAssetsReady(() => {
      if (!isPlaying && plan) {
        paintFrame(currentTimeRef.current);
      }
    });
  }, [isPlaying, plan, paintFrame]);

  useEffect(() => {
    if (!isPlaying || !plan) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      lastFrameTsRef.current = null;
      return;
    }

    const tick = (now: number) => {
      if (lastFrameTsRef.current === null) lastFrameTsRef.current = now;
      const dt = Math.min(0.1, (now - lastFrameTsRef.current) / 1000) * speed;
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
      setCurrentTime(nextTime);
      paintFrame(nextTime);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      lastFrameTsRef.current = null;
    };
  }, [isPlaying, plan, totalDuration, speed, paintFrame]);

  const handleDownloadOutput = async () => {
    if (!plan || !payload || downloading) return;
    setIsPlaying(false);

    if (downloadFormat.startsWith('still-')) {
      const stillFmt = downloadFormat.replace('still-', '') as StillImageFormat;
      const safeName =
        payload.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'whiteboard-animation';
      const res = exportStillImage(
        plan,
        segments,
        settings,
        surface,
        'final',
        `${safeName}-final`,
        stillFmt
      );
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
      return;
    }

    const animFormat = downloadFormat as ExportFormat;
    const effectiveFormat: ExportFormat =
      surface === 'transparent' && animFormat === 'mp4' ? 'webm' : animFormat;

    setDownloading(true);
    setDownloadPct(0);
    try {
      const res = await renderExportChoiceBlob({
        drawingId: payload.drawing_id,
        title: payload.title,
        plan,
        segments,
        settings,
        choice: {
          format: effectiveFormat,
          background: surface === 'transparent' ? 'transparent' : 'paper',
          resolution: 'original',
          aspect: 'original',
          hand: handStyle,
        },
        watermark: Boolean(payload.export_options?.watermark),
        onProgress: setDownloadPct,
      });
      downloadBlob(res.blob, res.fileName);
      const toastUrl = URL.createObjectURL(res.blob);
      showToast({
        variant: 'success',
        title: 'Animation render finished',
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
        title: 'Animation render failed',
        description: err instanceof Error ? err.message : 'Unable to export animation.',
      });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F4EF] dark:bg-[#13120F] text-[#1A1916] dark:text-[#F4F1EA]">
      <header className="h-14 shrink-0 border-b border-[#DED8CC] dark:border-[#2C2A24] bg-[#F6F4EF] dark:bg-[#181713] px-5 lg:px-7 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToStudio}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#4A4740] dark:text-[#B9B4A9] hover:text-[#1A1916] dark:hover:text-[#F4F1EA] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Studio</span>
          </button>
          <span aria-hidden="true" className="text-[#C5BFB3] dark:text-[#57544C]">·</span>
          <h1 className="font-display text-sm font-bold truncate">
            {payload?.title || 'Drawing Preview'}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {payload && (
            <span className="hidden md:inline text-xs font-mono-tabular text-[#5C5952] dark:text-[#A39E93] mr-1">
              {payload.drawing_id} · {payload.width}×{payload.height}
            </span>
          )}
          <select
            aria-label="Downloaded output format"
            value={downloadFormat}
            disabled={!plan || downloading}
            onChange={(e) => setDownloadFormat(e.target.value as PreviewDownloadFormat)}
            className="h-9 px-2.5 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] text-xs font-medium text-[#1A1916] dark:text-[#F4F1EA] disabled:opacity-50 cursor-pointer"
          >
            {(Object.keys(PREVIEW_FORMAT_LABELS) as PreviewDownloadFormat[]).map((fmt) => (
              <option
                key={fmt}
                value={fmt}
                disabled={surface === 'transparent' && (fmt === 'mp4' || fmt === 'still-jpeg')}
              >
                {PREVIEW_FORMAT_LABELS[fmt]}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!plan || downloading}
            onClick={handleDownloadOutput}
            className="h-9 px-3.5 rounded-lg bg-[#1A1916] hover:bg-[#2F2D28] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>
              {downloading
                ? `Rendering ${downloadPct}%`
                : `Download ${PREVIEW_FORMAT_LABELS[downloadFormat].split(' ')[0]}`}
            </span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center p-5 lg:p-8 gap-4">
        {errorMsg ? (
          <div className="max-w-md w-full bg-white dark:bg-[#1E1D19] border border-red-200 dark:border-red-800 rounded-xl p-6 text-center">
            <p className="font-display text-base font-bold text-[#DC2626] dark:text-[#F87171]">Preview Unavailable</p>
            <p className="text-xs text-[#5C5952] dark:text-[#A39E93] mt-1.5">{errorMsg}</p>
          </div>
        ) : !payload || payload.status !== 'succeeded' || !plan ? (
          <div className="max-w-md w-full bg-white dark:bg-[#1E1D19] border border-[#DED8CC] dark:border-[#32302A] rounded-xl p-6 flex flex-col items-center gap-3 text-center">
            <RefreshCw className="w-5 h-5 text-[#2563EB] dark:text-[#60A5FA] animate-spin" />
            <p className="font-display text-sm font-bold text-[#1A1916] dark:text-[#F4F1EA]">
              {payload ? `Processing stage: ${payload.stage}` : 'Verifying preview ticket...'}
            </p>
            <p className="text-xs text-[#5C5952] dark:text-[#A39E93]">
              Preparing contours, foreground masks, and stroke schedule.
            </p>
          </div>
        ) : (
          <div className="w-full max-w-4xl flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#5C5952] dark:text-[#A39E93]">
              <div className="flex items-center gap-1">
                {(['paper', 'wood', 'whiteboard', 'chalkboard', 'transparent'] as SurfaceStyle[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSurface(s)}
                    className={`px-2.5 py-1 rounded-md capitalize font-medium cursor-pointer ${
                      surface === s
                        ? 'bg-[#1A1916] text-white dark:bg-[#2563EB]'
                        : 'hover:bg-[#EAE6DC] dark:hover:bg-[#262520] text-[#5C5952] dark:text-[#A39E93]'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <span>Hand:</span>
                <select
                  value={handStyle}
                  onChange={(e) => setHandStyle(e.target.value as HandStyle)}
                  className="h-7 px-2 rounded-md border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] text-xs text-[#1A1916] dark:text-[#F4F1EA]"
                >
                  <option value="marker">Marker</option>
                  <option value="pen">Fineliner</option>
                  <option value="brush">Brush</option>
                  <option value="pencil">Pencil</option>
                  <option value="left-marker">Left-Handed</option>
                  <option value="half-human">Half Human + Hand</option>
                  <option value="nib-only">Nib Only</option>
                  <option value="none">None</option>
                </select>
                <span aria-hidden="true" className="text-[#C5BFB3] dark:text-[#57544C]">·</span>
                <span className="font-mono-tabular">{formatTimeDisplay(totalDuration)}</span>
              </div>
            </div>

            <div
              onClick={() => {
                if (!isPlaying && currentTimeRef.current >= totalDuration - 0.05) {
                  currentTimeRef.current = 0;
                  setCurrentTime(0);
                }
                setIsPlaying((p) => !p);
              }}
              className={`mx-auto rounded-xl border border-[#D8D3C8] dark:border-[#32302A] shadow-sm overflow-hidden cursor-pointer ${
                surface === 'transparent' ? 'checkerboard-bg' : 'bg-[#FAF8F3]'
              }`}
              style={{
                aspectRatio: `${plan.width} / ${plan.height}`,
                maxHeight: '68vh',
                maxWidth: '100%',
                width: `min(100%, calc(68vh * ${plan.width / Math.max(1, plan.height)}))`,
              }}
            >
              <canvas ref={canvasRef} className="w-full h-full block object-contain" />
            </div>

            <TimelineBar
              segments={segments}
              totalDuration={totalDuration}
              currentTime={currentTime}
              isPlaying={isPlaying}
              speed={speed}
              onTogglePlay={() => {
                if (!isPlaying && currentTimeRef.current >= totalDuration - 0.05) {
                  currentTimeRef.current = 0;
                  setCurrentTime(0);
                }
                setIsPlaying((p) => !p);
              }}
              onRestart={() => {
                currentTimeRef.current = 0;
                setCurrentTime(0);
                setIsPlaying(true);
              }}
              onSeek={(t) => {
                const c = Math.max(0, Math.min(totalDuration, t));
                currentTimeRef.current = c;
                setCurrentTime(c);
                setIsPlaying(false);
                paintFrame(c);
              }}
              onSpeedChange={setSpeed}
            />
          </div>
        )}
      </main>
    </div>
  );
};
