import React, { useCallback, useEffect, useMemo, useState } from 'react';
import JSZip from 'jszip';
import {
  Check,
  CheckSquare,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Layers,
  Play,
  RefreshCw,
  ShieldAlert,
  Square,
  Trash2,
} from 'lucide-react';
import {
  DrawingProject,
  ExportAspect,
  ExportBackground,
  ExportFormat,
  ExportResolution,
  HeadlessExportChoice,
} from '../types/studio';
import {
  analyzeImageToPlan,
  buildTimelineSegments,
  loadImageElement,
  mapWireSettingsToDrawingSettings,
  WireDrawingSettings,
} from '../engine/whiteboardEngine';
import {
  buildHeadlessFilename,
  downloadBlob,
  renderExportChoiceBlob,
} from '../engine/exporter';
import { formatBytes, useToast } from './ToastProvider';

interface ApiKeySummary {
  id: string;
  name: string;
  prefix: string;
  permissions: string[];
  createdAt: number;
  expiresAt: number | null;
  revokedAt: number | null;
  lastUsedAt: number | null;
}

interface ServerDrawingSummary {
  drawing_id: string;
  work_id: string;
  title: string;
  status: string;
  width: number;
  height: number;
  created_at: number;
  preview_path: string;
  expires_at: string;
}

interface ServerRenderSummary {
  render_id: string;
  url_path: string;
  expires_at: string;
  expired: boolean;
  done: boolean;
  items: Array<{
    drawing_id: string;
    state: string;
    file_name: string | null;
    bytes: number | null;
    error: string | null;
  }>;
}

interface StudioConfigPayload {
  plan: 'free' | 'starter' | 'pro';
  keys: ApiKeySummary[];
  drawings: ServerDrawingSummary[];
  renders: ServerRenderSummary[];
}

interface StepLog {
  step: string;
  method: string;
  endpoint: string;
  status: number;
  ok: boolean;
  body: unknown;
}

interface HeadlessApiViewProps {
  projects: DrawingProject[];
  onNavigatePath: (pathWithHash: string) => void;
}

const ALL_PERMS = ['uploads:write', 'drawings:create', 'drawings:read'] as const;
const STUDIO_KEY_STORAGE = 'whiteboardanimation_studio_render_key_v1';
const MAX_BULK_RENDER_ITEMS = 20;

export const HeadlessApiView: React.FC<HeadlessApiViewProps> = ({
  projects,
  onNavigatePath,
}) => {
  const { showToast } = useToast();
  const [config, setConfig] = useState<StudioConfigPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [bannerError, setBannerError] = useState<string | null>(null);

  // Key creation form
  const [keyName, setKeyName] = useState('CI Pipeline Key');
  const [expiryDays, setExpiryDays] = useState<30 | 90 | 365 | 'none'>(90);
  const [perms, setPerms] = useState<string[]>([...ALL_PERMS]);
  const [creatingKey, setCreatingKey] = useState(false);
  const [mintedRawKey, setMintedRawKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  // Interactive Headless API Runner
  const [runnerToken, setRunnerToken] = useState(() => {
    try {
      const saved = localStorage.getItem(STUDIO_KEY_STORAGE);
      return saved && saved.startsWith('lede_') ? saved : '';
    } catch {
      return '';
    }
  });
  const [selectedProjectId, setSelectedProjectId] = useState(projects[0]?.id || '');
  const [runnerLineDur, setRunnerLineDur] = useState(8);
  const [runnerColorDur, setRunnerColorDur] = useState(10);
  const [runnerHold, setRunnerHold] = useState<0 | 0.08 | 0.16 | 0.32>(0.32);
  const [runnerFormat, setRunnerFormat] = useState<ExportFormat>('webm');
  const [runnerResolution, setRunnerResolution] = useState<ExportResolution>('1080p');
  const [runnerAspect, setRunnerAspect] = useState<ExportAspect>('9:16');
  const [runnerBackground, setRunnerBackground] = useState<ExportBackground>('paper');
  const [runnerColour, setRunnerColour] = useState('#F3EFE6');
  const [runnerHand, setRunnerHand] = useState('marker');
  const [runnerTrace, setRunnerTrace] = useState(false);
  const [isRunningFlow, setIsRunningFlow] = useState(false);
  const [stepLogs, setStepLogs] = useState<StepLog[]>([]);
  const [lastPreviewUrl, setLastPreviewUrl] = useState<string | null>(null);
  const [lastRenderUrl, setLastRenderUrl] = useState<string | null>(null);

  // Bulk Render Selection & Shared Job Settings
  const [selectedDrawingIds, setSelectedDrawingIds] = useState<string[]>([]);
  const [bulkFormat, setBulkFormat] = useState<ExportFormat>('mp4');
  const [bulkResolution, setBulkResolution] = useState<ExportResolution>('1080p');
  const [bulkAspect, setBulkAspect] = useState<ExportAspect>('9:16');
  const [bulkBackground, setBulkBackground] = useState<ExportBackground>('paper');
  const [bulkColour, setBulkColour] = useState('#F3EFE6');
  const [bulkHand, setBulkHand] = useState('marker');
  const [bulkTrace, setBulkTrace] = useState(false);
  const [isCreatingBulkRender, setIsCreatingBulkRender] = useState(false);
  const [isRefreshingDrawings, setIsRefreshingDrawings] = useState(false);
  const [bulkRenderResult, setBulkRenderResult] = useState<{
    renderId: string;
    pathWithHash: string;
    fullUrl: string;
    itemCount: number;
    expiresAt: string;
  } | null>(null);
  const [copiedBulkUrl, setCopiedBulkUrl] = useState(false);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  const [isDownloadingAllZip, setIsDownloadingAllZip] = useState(false);
  const [downloadAllProgress, setDownloadAllProgress] = useState<{
    completed: number;
    total: number;
  } | null>(null);

  const fetchConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/studio/config');
      if (!res.ok) throw new Error('Failed to load Studio API config');
      const data = (await res.json()) as StudioConfigPayload;
      setConfig(data);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to reach API server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchConfig();
  }, [fetchConfig]);

  // Auto-poll while any server drawing or active render batch is pending so status updates live
  useEffect(() => {
    const hasPendingDrawing = config?.drawings.some(
      (d) => d.status === 'queued' || d.status === 'running'
    );
    const hasPendingRender = config?.renders.some((r) => !r.done && !r.expired);
    if (!hasPendingDrawing && !hasPendingRender) return;
    const timer = window.setInterval(() => {
      fetchConfig();
    }, 1500);
    return () => window.clearInterval(timer);
  }, [config?.drawings, config?.renders, fetchConfig]);

  const currentBatch = useMemo(() => {
    const list = config?.renders || [];
    if (list.length === 0) return null;
    if (activeBatchId) {
      const matched = list.find((r) => r.render_id === activeBatchId);
      if (matched) return matched;
    }
    return list[0];
  }, [config?.renders, activeBatchId]);

  const currentBatchSavedCount = useMemo(
    () => (currentBatch ? currentBatch.items.filter((i) => i.state === 'saved').length : 0),
    [currentBatch]
  );

  const finishedDrawings = useMemo(
    () => (config?.drawings || []).filter((d) => d.status === 'succeeded'),
    [config?.drawings]
  );

  // Keep selectedDrawingIds pruned to valid, finished drawings
  useEffect(() => {
    const finishedSet = new Set(finishedDrawings.map((d) => d.drawing_id));
    setSelectedDrawingIds((prev) => {
      const next = prev.filter((id) => finishedSet.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [finishedDrawings]);

  const handlePlanChange = async (plan: 'free' | 'starter' | 'pro') => {
    setBannerError(null);
    const res = await fetch('/api/studio/plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plan }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setBannerError(err?.error?.message || 'Could not update plan.');
      return;
    }
    await fetchConfig();
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyName.trim()) return;
    setCreatingKey(true);
    setBannerError(null);
    try {
      const res = await fetch('/api/studio/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: keyName.trim(),
          expiryDays,
          permissions: perms,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBannerError(data?.error?.message || 'Failed to create API key.');
        return;
      }
      setMintedRawKey(data.raw_key);
      setRunnerToken(data.raw_key);
      setCopiedKey(false);
      await fetchConfig();
    } finally {
      setCreatingKey(false);
    }
  };

  const handleRevokeKey = async (id: string) => {
    setBannerError(null);
    await fetch(`/api/studio/keys/${id}/revoke`, { method: 'POST' });
    await fetchConfig();
  };

  const togglePerm = (perm: string) => {
    setPerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const ensureWorkspaceApiKey = async (forceRefresh = false): Promise<string> => {
    if (!forceRefresh && runnerToken.trim().startsWith('lede_')) {
      return runnerToken.trim();
    }
    if (!forceRefresh) {
      try {
        const cached = localStorage.getItem(STUDIO_KEY_STORAGE);
        if (cached && cached.startsWith('lede_')) {
          if (!runnerToken.trim()) setRunnerToken(cached);
          return cached;
        }
      } catch {
        // Ignore storage errors
      }
    }

    const res = await fetch('/api/studio/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Studio Bulk Render Key',
        expiryDays: 30,
        permissions: [...ALL_PERMS],
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || 'Unable to provision a workspace API key.');
    }
    const rawKey = data.raw_key as string;
    try {
      localStorage.setItem(STUDIO_KEY_STORAGE, rawKey);
    } catch {
      // Ignore storage errors
    }
    setRunnerToken(rawKey);
    return rawKey;
  };

  const toggleDrawingSelection = (drawingId: string) => {
    setSelectedDrawingIds((prev) => {
      if (prev.includes(drawingId)) {
        return prev.filter((id) => id !== drawingId);
      }
      if (prev.length >= MAX_BULK_RENDER_ITEMS) {
        return prev;
      }
      return [...prev, drawingId];
    });
  };

  const selectableCap = Math.min(MAX_BULK_RENDER_ITEMS, finishedDrawings.length);
  const allSelectableChosen =
    selectableCap > 0 && selectedDrawingIds.length >= selectableCap;

  const handleToggleSelectAllFinished = () => {
    if (allSelectableChosen) {
      setSelectedDrawingIds([]);
      return;
    }
    setSelectedDrawingIds(
      finishedDrawings.slice(0, MAX_BULK_RENDER_ITEMS).map((d) => d.drawing_id)
    );
  };

  const handleBulkBackgroundChange = (nextBg: ExportBackground) => {
    setBulkBackground(nextBg);
    if (nextBg === 'transparent' && bulkFormat === 'mp4') {
      setBulkFormat('webm');
    } else if (nextBg === 'layers' && bulkFormat === 'png') {
      setBulkFormat('webm');
    }
  };

  const handleBulkFormatChange = (nextFmt: ExportFormat) => {
    setBulkFormat(nextFmt);
    if (nextFmt === 'mp4' && bulkBackground === 'transparent') {
      setBulkBackground('paper');
    } else if (nextFmt === 'png' && bulkBackground === 'layers') {
      setBulkBackground('paper');
    }
  };

  const handleRefreshDrawings = async () => {
    setIsRefreshingDrawings(true);
    try {
      await fetchConfig();
    } finally {
      setIsRefreshingDrawings(false);
    }
  };

  const handleStartBulkRender = async () => {
    if (selectedDrawingIds.length === 0 || isCreatingBulkRender) return;

    setIsCreatingBulkRender(true);
    setBannerError(null);
    setBulkRenderResult(null);
    setCopiedBulkUrl(false);

    try {
      let token = await ensureWorkspaceApiKey(false);

      const resolvedFormat: ExportFormat =
        bulkBackground === 'transparent' && bulkFormat === 'mp4'
          ? 'webm'
          : bulkBackground === 'layers' && bulkFormat === 'png'
          ? 'webm'
          : bulkFormat;

      const drawingMap = new Map(
        (config?.drawings || []).map((d) => [d.drawing_id, d])
      );

      const itemsPayload = selectedDrawingIds.map((drawingId) => {
        const meta = drawingMap.get(drawingId);
        const shortSide = meta ? Math.min(meta.width, meta.height) : 1080;
        let itemResolution: ExportResolution = bulkResolution;
        if (itemResolution === '1080p' && shortSide < 1080) {
          itemResolution = shortSide >= 720 ? '720p' : 'original';
        } else if (itemResolution === '720p' && shortSide < 720) {
          itemResolution = 'original';
        }

        return {
          drawing_id: drawingId,
          format: resolvedFormat,
          resolution: itemResolution,
          aspect: bulkAspect,
          background: bulkBackground,
          ...(bulkBackground === 'colour' ? { colour: bulkColour } : {}),
          hand: bulkHand,
          trace: bulkTrace,
        };
      });

      const postRender = async (bearer: string) =>
        fetch('/api/v1/renders', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${bearer}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ drawings: itemsPayload }),
        });

      let rndRes = await postRender(token);
      if (rndRes.status === 401) {
        token = await ensureWorkspaceApiKey(true);
        rndRes = await postRender(token);
      }
      const rndJson = await rndRes.json().catch(() => ({}));

      setStepLogs((prev) => [
        ...prev,
        {
          step: `Bulk Render (${itemsPayload.length} drawings)`,
          method: 'POST',
          endpoint: '/api/v1/renders',
          status: rndRes.status,
          ok: rndRes.ok,
          body: rndJson,
        },
      ]);

      if (!rndRes.ok) {
        setBannerError(
          rndJson?.error?.message || `Bulk render request failed (${rndRes.status}).`
        );
        return;
      }

      if (typeof rndJson?.url === 'string') {
        const parsed = new URL(rndJson.url, window.location.origin);
        const pathWithHash = parsed.pathname + parsed.hash;
        setLastRenderUrl(pathWithHash);
        setActiveBatchId(rndJson.render_id);
        setBulkRenderResult({
          renderId: rndJson.render_id,
          pathWithHash,
          fullUrl: rndJson.url,
          itemCount: itemsPayload.length,
          expiresAt: rndJson.expires_at,
        });
      }

      await fetchConfig();
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Unable to initiate bulk rendering job.'
      );
    } finally {
      setIsCreatingBulkRender(false);
    }
  };

  const handleDownloadAllBatchZip = async (batchOverride?: ServerRenderSummary) => {
    const targetBatch = batchOverride || currentBatch;
    if (!targetBatch || isDownloadingAllZip) return;

    const hashPart = targetBatch.url_path.split('#')[1] || '';
    const ticket = new URLSearchParams(hashPart).get('t') || '';
    if (!ticket) {
      setBannerError('Missing render ticket for the selected batch.');
      return;
    }

    setIsDownloadingAllZip(true);
    setBannerError(null);
    setDownloadAllProgress(null);

    try {
      const ticketRes = await fetch(
        `/api/ticket/render/${encodeURIComponent(targetBatch.render_id)}?t=${encodeURIComponent(ticket)}`
      );
      const ticketJson = await ticketRes.json().catch(() => ({}));
      if (!ticketRes.ok) {
        throw new Error(ticketJson?.error?.message || 'Unable to load batch details.');
      }

      interface TicketItem {
        index: number;
        drawing_id: string;
        title: string;
        width: number;
        height: number;
        settings: WireDrawingSettings | null;
        export_options: { watermark: boolean } | null;
        image_url: string | null;
        choice: HeadlessExportChoice;
        state: 'pending' | 'rendering' | 'saved' | 'failed';
        file_name: string | null;
        bytes: number | null;
      }

      const items = (Array.isArray(ticketJson.items) ? ticketJson.items : []) as TicketItem[];
      const savedItems = items.filter((it) => it.state === 'saved');

      if (savedItems.length === 0) {
        throw new Error(
          'No successfully rendered projects in this batch yet. Open the render link first to finish rendering.'
        );
      }

      setDownloadAllProgress({ completed: 0, total: savedItems.length });
      const zip = new JSZip();
      const usedNames = new Set<string>();
      const manifestEntries: Array<{
        drawing_id: string;
        title: string;
        file_name: string;
        bytes: number;
      }> = [];

      const uniqueFileName = (rawName: string): string => {
        if (!usedNames.has(rawName)) {
          usedNames.add(rawName);
          return rawName;
        }
        const dotIdx = rawName.lastIndexOf('.');
        const base = dotIdx > 0 ? rawName.slice(0, dotIdx) : rawName;
        const ext = dotIdx > 0 ? rawName.slice(dotIdx) : '';
        let suffix = 2;
        while (usedNames.has(`${base}-${suffix}${ext}`)) suffix += 1;
        const candidate = `${base}-${suffix}${ext}`;
        usedNames.add(candidate);
        return candidate;
      };

      for (let i = 0; i < savedItems.length; i++) {
        const item = savedItems[i];
        let fileBlob: Blob | null = null;
        let fileName =
          item.file_name ||
          buildHeadlessFilename({
            title: item.title,
            drawingId: item.drawing_id,
            background: item.choice.background ?? 'paper',
            format:
              item.choice.format ??
              (item.choice.background === 'transparent' ? 'webm' : 'mp4'),
            aspect: item.choice.aspect ?? 'original',
            resolution: item.choice.resolution ?? 'original',
          });

        // 1. Prefer cached artifact uploaded when the batch was rendered
        const artRes = await fetch(
          `/api/ticket/render/${encodeURIComponent(targetBatch.render_id)}/artifact/${item.index}?t=${encodeURIComponent(ticket)}`
        ).catch(() => null);

        if (artRes && artRes.ok) {
          fileBlob = await artRes.blob();
        } else if (item.image_url) {
          // 2. Fallback: re-render deterministically in-browser from source illustration
          const img = await loadImageElement(item.image_url);
          const settings = mapWireSettingsToDrawingSettings(item.settings);
          const plan = analyzeImageToPlan(img, settings);
          const { segments } = buildTimelineSegments(plan, settings);
          const rendered = await renderExportChoiceBlob({
            drawingId: item.drawing_id,
            title: item.title,
            plan,
            segments,
            settings,
            choice: item.choice,
            watermark: Boolean(item.export_options?.watermark),
          });
          fileBlob = rendered.blob;
          fileName = rendered.fileName;
        }

        if (!fileBlob) continue;
        const entryName = uniqueFileName(fileName);
        zip.file(entryName, fileBlob);
        manifestEntries.push({
          drawing_id: item.drawing_id,
          title: item.title,
          file_name: entryName,
          bytes: fileBlob.size,
        });
        setDownloadAllProgress({ completed: i + 1, total: savedItems.length });
      }

      if (manifestEntries.length === 0) {
        throw new Error('Unable to gather rendered files for this batch.');
      }

      zip.file(
        'batch-manifest.json',
        JSON.stringify(
          {
            render_id: targetBatch.render_id,
            exported_at: new Date().toISOString(),
            files: manifestEntries,
          },
          null,
          2
        )
      );

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const zipFileName = `whiteboard-batch-${targetBatch.render_id}.zip`;
      downloadBlob(zipBlob, zipFileName);

      const toastUrl = URL.createObjectURL(zipBlob);
      showToast({
        variant: 'success',
        title: `Batch archive ready (${manifestEntries.length} project${
          manifestEntries.length === 1 ? '' : 's'
        })`,
        description: `${zipFileName} · ${formatBytes(zipBlob.size)}`,
        downloadLink: {
          label: `Download ${zipFileName}`,
          href: toastUrl,
          download: zipFileName,
        },
        durationMs: 20_000,
        onDismiss: () => URL.revokeObjectURL(toastUrl),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create batch ZIP archive.';
      setBannerError(msg);
      showToast({
        variant: 'error',
        title: 'Batch ZIP export failed',
        description: msg,
      });
    } finally {
      setIsDownloadingAllZip(false);
      setDownloadAllProgress(null);
    }
  };

  const projectToPngBlob = async (proj: DrawingProject): Promise<{ blob: Blob; fileName: string }> => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Could not read sample illustration.'));
      img.src = proj.imageUrl;
    });

    const maxSide = 1280;
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1024, img.naturalHeight || 576));
    const w = Math.max(160, Math.round((img.naturalWidth || 1024) * scale));
    const h = Math.max(120, Math.round((img.naturalHeight || 576) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0, w, h);

    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))),
        'image/png'
      )
    );
    const safeSlug = proj.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'scene';
    return { blob, fileName: `${safeSlug}.png` };
  };

  const handleRunHeadlessFlow = async () => {
    if (!runnerToken.trim()) {
      setBannerError('Create an API key above (or paste a lede_ token) before running the API flow.');
      return;
    }

    const proj = projects.find((p) => p.id === selectedProjectId) || projects[0];
    if (!proj) return;

    setIsRunningFlow(true);
    setBannerError(null);
    setStepLogs([]);
    setLastPreviewUrl(null);
    setLastRenderUrl(null);

    const pushLog = (entry: StepLog) => {
      setStepLogs((prev) => [...prev, entry]);
    };

    try {
      const { blob, fileName } = await projectToPngBlob(proj);
      const authHeaders = {
        Authorization: `Bearer ${runnerToken.trim()}`,
        'Content-Type': 'application/json',
      };

      // 1. POST /api/v1/uploads
      const uplRes = await fetch('/api/v1/uploads', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          file_name: fileName,
          content_type: 'image/png',
          size: blob.size,
        }),
      });
      const uplJson = await uplRes.json();
      pushLog({
        step: '1. Create Upload',
        method: 'POST',
        endpoint: '/api/v1/uploads',
        status: uplRes.status,
        ok: uplRes.ok,
        body: uplJson,
      });
      if (!uplRes.ok) return;

      // 2. PUT signed upload_url (no Authorization header!)
      const uploadTargetUrl = new URL(uplJson.upload_url, window.location.origin);
      const putRes = await fetch(uploadTargetUrl.pathname + uploadTargetUrl.search, {
        method: 'PUT',
        headers: uplJson.upload_headers,
        body: blob,
      });
      pushLog({
        step: '2. PUT Raw Image Bytes',
        method: 'PUT',
        endpoint: uploadTargetUrl.pathname + uploadTargetUrl.search,
        status: putRes.status,
        ok: putRes.ok,
        body: putRes.ok ? { uploaded_bytes: blob.size } : await putRes.json().catch(() => ({})),
      });
      if (!putRes.ok) return;

      // 3. POST /api/v1/uploads/confirm
      const confRes = await fetch('/api/v1/uploads/confirm', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ upload_id: uplJson.upload_id }),
      });
      const confJson = await confRes.json();
      pushLog({
        step: '3. Confirm Upload',
        method: 'POST',
        endpoint: '/api/v1/uploads/confirm',
        status: confRes.status,
        ok: confRes.ok,
        body: confJson,
      });
      if (!confRes.ok) return;

      // 4. POST /api/v1/drawings
      const idemKey = `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      const drwRes = await fetch('/api/v1/drawings', {
        method: 'POST',
        headers: {
          ...authHeaders,
          'Idempotency-Key': idemKey,
        },
        body: JSON.stringify({
          upload_id: uplJson.upload_id,
          title: proj.title,
          settings: {
            line_duration: runnerLineDur,
            color_duration: runnerColorDur,
            hold: runnerHold,
            color_order: proj.settings.colorOrder,
            strategy: proj.settings.strategy,
            brush: proj.settings.brush,
          },
        }),
      });
      const drwJson = await drwRes.json();
      pushLog({
        step: '4. Queue Drawing',
        method: 'POST',
        endpoint: '/api/v1/drawings',
        status: drwRes.status,
        ok: drwRes.ok,
        body: drwJson,
      });
      if (!drwRes.ok) return;

      // 5. Poll GET /api/v1/drawings/:id
      let pollJson: Record<string, unknown> | null = null;
      let pollStatus = 0;
      for (let attempt = 0; attempt < 15; attempt++) {
        await new Promise((r) => setTimeout(r, 450));
        const pRes = await fetch(`/api/v1/drawings/${drwJson.drawing_id}`, {
          headers: { Authorization: `Bearer ${runnerToken.trim()}` },
        });
        pollStatus = pRes.status;
        pollJson = await pRes.json();
        if (!pRes.ok || pollJson?.status === 'succeeded' || pollJson?.status === 'failed') {
          break;
        }
      }
      pushLog({
        step: '5. Poll Drawing Status',
        method: 'GET',
        endpoint: `/api/v1/drawings/${drwJson.drawing_id}`,
        status: pollStatus,
        ok: pollStatus === 200 && pollJson?.status === 'succeeded',
        body: pollJson,
      });

      if (typeof pollJson?.preview_url === 'string') {
        const parsed = new URL(pollJson.preview_url, window.location.origin);
        setLastPreviewUrl(parsed.pathname + parsed.hash);
      }

      if (pollJson?.status !== 'succeeded') return;

      // 6. POST /api/v1/renders
      const rndRes = await fetch('/api/v1/renders', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          drawings: [
            {
              drawing_id: drwJson.drawing_id,
              format: runnerFormat,
              resolution: runnerResolution,
              aspect: runnerAspect,
              background: runnerBackground,
              ...(runnerBackground === 'colour' ? { colour: runnerColour } : {}),
              hand: runnerHand,
              trace: runnerTrace,
            },
          ],
        }),
      });
      const rndJson = await rndRes.json();
      pushLog({
        step: '6. Create Render Link',
        method: 'POST',
        endpoint: '/api/v1/renders',
        status: rndRes.status,
        ok: rndRes.ok,
        body: rndJson,
      });

      if (rndRes.ok && typeof rndJson?.url === 'string') {
        const parsed = new URL(rndJson.url, window.location.origin);
        setLastRenderUrl(parsed.pathname + parsed.hash);
      }

      await fetchConfig();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Headless API runner failed.');
    } finally {
      setIsRunningFlow(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#F6F4EF] dark:bg-[#13120F]">
      <div className="max-w-6xl mx-auto px-5 lg:px-8 py-8 flex flex-col gap-8">
        {/* Top Section Header & Workspace Plan Switcher */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#DED8CC] dark:border-[#32302A] pb-6">
          <div>
            <p className="text-xs font-medium text-[#5C5952] dark:text-[#A39E93] mb-1">
              Studio → Headless API
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#1A1916] dark:text-[#F4F1EA]">
              API Keys & Render Pipeline
            </h1>
            <p className="text-sm text-[#5C5952] dark:text-[#A39E93] mt-1 max-w-2xl">
              Upload illustrations over REST, generate timed whiteboard plans up to 10 minutes, and mint ticketed preview and batch render links.
            </p>
          </div>

          <div className="flex flex-col gap-1.5 shrink-0">
            <span className="text-[11px] font-semibold text-[#5C5952] dark:text-[#A39E93] uppercase tracking-wider">
              Workspace Plan
            </span>
            <div className="inline-flex p-1 bg-[#EAE6DC] dark:bg-[#262520] rounded-lg">
              {(['free', 'starter', 'pro'] as const).map((planKey) => (
                <button
                  key={planKey}
                  type="button"
                  onClick={() => handlePlanChange(planKey)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold capitalize transition-colors cursor-pointer ${
                    config?.plan === planKey
                      ? 'bg-white dark:bg-[#32302A] text-[#1A1916] dark:text-[#F4F1EA] shadow-xs'
                      : 'text-[#5C5952] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA]'
                  }`}
                >
                  {planKey}
                </button>
              ))}
            </div>
          </div>
        </div>

        {config && config.plan !== 'pro' && (
          <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-800/60 bg-amber-50/90 dark:bg-amber-950/30 flex items-start gap-3">
            <ShieldAlert className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-950 dark:text-amber-200">
              <p className="font-semibold">Workspace is currently on the {config.plan} plan.</p>
              <p className="mt-0.5 text-amber-800 dark:text-amber-300/90">
                Existing API keys stay intact (not revoked), while all <code className="font-mono">/api/v1/**</code> requests return HTTP <code className="font-mono">403 plan_required</code> until upgraded to Pro.
              </p>
            </div>
          </div>
        )}

        {bannerError && (
          <div className="p-3.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-800 dark:text-red-300 flex items-center justify-between gap-4">
            <span>{bannerError}</span>
            <button
              type="button"
              onClick={() => setBannerError(null)}
              className="font-semibold underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Two-column workspace: Key Management + Interactive Runner */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.05fr_1fr] gap-6 items-start">
          {/* Left: Create & Manage API Keys */}
          <section className="bg-white dark:bg-[#1E1D19] border border-[#DED8CC] dark:border-[#32302A] rounded-xl overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-[#EAE6DC] dark:border-[#2C2A24] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#1A1916] dark:text-[#F4F1EA]" />
                <h2 className="font-display text-sm font-bold text-[#1A1916] dark:text-[#F4F1EA]">API Keys</h2>
              </div>
              <span className="text-xs text-[#5C5952] dark:text-[#A39E93] font-mono-tabular">
                {config ? `${config.keys.filter((k) => !k.revokedAt).length} active` : 'Loading...'}
              </span>
            </div>

            <form onSubmit={handleCreateKey} className="p-5 border-b border-[#EAE6DC] dark:border-[#2C2A24] flex flex-col gap-4 bg-[#FAF8F3] dark:bg-[#181713]">
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_132px] gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]" htmlFor="api-key-name">
                    Key Name
                  </label>
                  <input
                    id="api-key-name"
                    type="text"
                    value={keyName}
                    onChange={(e) => setKeyName(e.target.value)}
                    placeholder="Production Render Worker"
                    className="h-9 px-3 text-xs bg-white dark:bg-[#262520] border border-[#DED8CC] dark:border-[#32302A] rounded-lg text-[#1A1916] dark:text-[#F4F1EA] placeholder:text-[#8C877C] dark:placeholder:text-[#78736A] focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]" htmlFor="api-key-expiry">
                    Expiry
                  </label>
                  <select
                    id="api-key-expiry"
                    value={String(expiryDays)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setExpiryDays(val === 'none' ? 'none' : (Number(val) as 30 | 90 | 365));
                    }}
                    className="h-9 px-2.5 text-xs bg-white dark:bg-[#262520] border border-[#DED8CC] dark:border-[#32302A] rounded-lg text-[#1A1916] dark:text-[#F4F1EA] focus:outline-none focus:border-[#2563EB]"
                  >
                    <option value="30">30 days</option>
                    <option value="90">90 days</option>
                    <option value="365">365 days</option>
                    <option value="none">No expiry</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  {ALL_PERMS.map((perm) => (
                    <label key={perm} className="inline-flex items-center gap-1.5 text-xs text-[#1A1916] dark:text-[#F4F1EA] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={perms.includes(perm)}
                        onChange={() => togglePerm(perm)}
                        className="w-3.5 h-3.5 accent-[#2563EB] rounded cursor-pointer"
                      />
                      <span className="font-mono text-[11px]">{perm}</span>
                    </label>
                  ))}
                </div>
                <button
                  type="submit"
                  disabled={creatingKey || config?.plan !== 'pro'}
                  className="h-9 px-4 rounded-lg bg-[#1A1916] dark:bg-[#2563EB] hover:bg-[#2F2D28] dark:hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  {creatingKey ? 'Creating...' : 'Create API Key'}
                </button>
              </div>
            </form>

            {mintedRawKey && (
              <div className="px-5 py-3.5 bg-[#EFF6FF] dark:bg-[#1E3A8A]/30 border-b border-[#BFDBFE] dark:border-[#1D4ED8]/50 flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#1E40AF] dark:text-[#93C5FD]">
                    Secret key created — store it now (shown once)
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText(mintedRawKey)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
                  >
                    {copiedKey ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <code className="text-[11px] font-mono bg-white dark:bg-[#262520] border border-[#BFDBFE] dark:border-[#1D4ED8]/50 rounded-md px-2.5 py-1.5 text-[#1A1916] dark:text-[#F4F1EA] break-all">
                  {mintedRawKey}
                </code>
              </div>
            )}

            <div className="divide-y divide-[#EAE6DC] dark:divide-[#2C2A24]">
              {loading ? (
                <div className="p-5 text-xs text-[#5C5952] dark:text-[#A39E93]">Loading workspace keys...</div>
              ) : !config?.keys.length ? (
                <div className="p-5 text-xs text-[#5C5952] dark:text-[#A39E93]">No API keys yet.</div>
              ) : (
                config.keys.map((k) => {
                  const isRevoked = k.revokedAt !== null;
                  const isExpired = k.expiresAt !== null && Date.now() > k.expiresAt;
                  return (
                    <div key={k.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA] truncate">
                            {k.name}
                          </span>
                          <span className="font-mono text-[11px] text-[#5C5952] dark:text-[#A39E93]">
                            {k.prefix}…
                          </span>
                        </div>
                        <div className="text-[11px] text-[#5C5952] dark:text-[#A39E93] mt-0.5 font-mono-tabular truncate">
                          {k.permissions.join(' · ')}
                          {' · '}
                          {isRevoked
                            ? 'Revoked'
                            : isExpired
                            ? 'Expired'
                            : k.expiresAt
                            ? `Expires ${new Date(k.expiresAt).toLocaleDateString()}`
                            : 'No expiry'}
                        </div>
                      </div>
                      {!isRevoked && (
                        <button
                          type="button"
                          onClick={() => handleRevokeKey(k.id)}
                          className="px-2.5 py-1.5 rounded-md border border-[#DED8CC] dark:border-[#32302A] hover:border-red-300 dark:hover:border-red-800/60 hover:text-red-700 dark:hover:text-red-400 text-xs font-medium text-[#5C5952] dark:text-[#A39E93] inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Revoke</span>
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Right: Live End-to-End Headless API Runner */}
          <section className="bg-white dark:bg-[#1E1D19] border border-[#DED8CC] dark:border-[#32302A] rounded-xl overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-[#EAE6DC] dark:border-[#2C2A24] flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-[#1A1916] dark:text-[#F4F1EA]">
                Interactive Headless Flow Runner
              </h2>
              <span className="text-[11px] font-mono text-[#5C5952] dark:text-[#A39E93]">/api/v1/**</span>
            </div>

            <div className="p-5 flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]" htmlFor="runner-token">
                  Bearer Token (WHITEBOARD_API_KEY)
                </label>
                <input
                  id="runner-token"
                  type="password"
                  value={runnerToken}
                  onChange={(e) => setRunnerToken(e.target.value)}
                  placeholder="Create a key on the left or paste lede_..."
                  className="h-9 px-3 font-mono text-xs bg-[#FAF8F3] dark:bg-[#262520] border border-[#DED8CC] dark:border-[#32302A] rounded-lg text-[#1A1916] dark:text-[#F4F1EA] placeholder:text-[#8C877C] dark:placeholder:text-[#78736A] focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]" htmlFor="runner-source">
                    Source Illustration
                  </label>
                  <select
                    id="runner-source"
                    value={selectedProjectId}
                    onChange={(e) => setSelectedProjectId(e.target.value)}
                    className="h-9 px-2.5 text-xs bg-[#FAF8F3] dark:bg-[#262520] border border-[#DED8CC] dark:border-[#32302A] rounded-lg text-[#1A1916] dark:text-[#F4F1EA]"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} ({p.sourceWidth}×{p.sourceHeight})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]" htmlFor="runner-hold">
                    Hold Before Colour
                  </label>
                  <select
                    id="runner-hold"
                    value={runnerHold}
                    onChange={(e) => setRunnerHold(Number(e.target.value) as 0 | 0.08 | 0.16 | 0.32)}
                    className="h-9 px-2.5 text-xs bg-[#FAF8F3] dark:bg-[#262520] border border-[#DED8CC] dark:border-[#32302A] rounded-lg text-[#1A1916] dark:text-[#F4F1EA]"
                  >
                    <option value={0}>0s</option>
                    <option value={0.08}>0.08s</option>
                    <option value={0.16}>0.16s</option>
                    <option value={0.32}>0.32s</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-semibold text-[#5C5952] dark:text-[#A39E93]">Line (1–600s)</label>
                  <input
                    type="number"
                    min={1}
                    max={600}
                    value={runnerLineDur}
                    onChange={(e) => setRunnerLineDur(Math.max(1, Math.min(600, Number(e.target.value) || 1)))}
                    className="h-8 px-2 font-mono-tabular text-xs bg-[#FAF8F3] dark:bg-[#262520] border border-[#DED8CC] dark:border-[#32302A] rounded-md text-[#1A1916] dark:text-[#F4F1EA]"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-semibold text-[#5C5952] dark:text-[#A39E93]">Colour (1–600s)</label>
                  <input
                    type="number"
                    min={1}
                    max={600}
                    value={runnerColorDur}
                    onChange={(e) => setRunnerColorDur(Math.max(1, Math.min(600, Number(e.target.value) || 1)))}
                    className="h-8 px-2 font-mono-tabular text-xs bg-[#FAF8F3] dark:bg-[#262520] border border-[#DED8CC] dark:border-[#32302A] rounded-md text-[#1A1916] dark:text-[#F4F1EA]"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-semibold text-[#5C5952] dark:text-[#A39E93]">Format</label>
                  <select
                    value={runnerFormat}
                    onChange={(e) => setRunnerFormat(e.target.value as ExportFormat)}
                    className="h-8 px-2 text-xs bg-[#FAF8F3] dark:bg-[#262520] border border-[#DED8CC] dark:border-[#32302A] rounded-md text-[#1A1916] dark:text-[#F4F1EA]"
                  >
                    <option value="webm">webm</option>
                    <option value="mp4">mp4</option>
                    <option value="png">png (.zip)</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-semibold text-[#5C5952] dark:text-[#A39E93]">Resolution</label>
                  <select
                    value={runnerResolution}
                    onChange={(e) => setRunnerResolution(e.target.value as ExportResolution)}
                    className="h-8 px-2 text-xs bg-[#FAF8F3] dark:bg-[#262520] border border-[#DED8CC] dark:border-[#32302A] rounded-md text-[#1A1916] dark:text-[#F4F1EA]"
                  >
                    <option value="original">original</option>
                    <option value="720p">720p</option>
                    <option value="1080p">1080p</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 items-end">
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-semibold text-[#5C5952] dark:text-[#A39E93]">Aspect</label>
                  <select
                    value={runnerAspect}
                    onChange={(e) => setRunnerAspect(e.target.value as ExportAspect)}
                    className="h-8 px-2 text-xs bg-[#FAF8F3] dark:bg-[#262520] border border-[#DED8CC] dark:border-[#32302A] rounded-md text-[#1A1916] dark:text-[#F4F1EA]"
                  >
                    <option value="original">original</option>
                    <option value="16:9">16:9</option>
                    <option value="9:16">9:16</option>
                    <option value="1:1">1:1</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-semibold text-[#5C5952] dark:text-[#A39E93]">Background</label>
                  <select
                    value={runnerBackground}
                    onChange={(e) => setRunnerBackground(e.target.value as ExportBackground)}
                    className="h-8 px-2 text-xs bg-[#FAF8F3] dark:bg-[#262520] border border-[#DED8CC] dark:border-[#32302A] rounded-md text-[#1A1916] dark:text-[#F4F1EA]"
                  >
                    <option value="paper">paper</option>
                    <option value="colour">colour</option>
                    <option value="transparent">transparent</option>
                    <option value="layers">layers (.zip)</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-semibold text-[#5C5952] dark:text-[#A39E93]">Hand</label>
                  <select
                    value={runnerHand}
                    onChange={(e) => setRunnerHand(e.target.value)}
                    className="h-8 px-2 text-xs bg-[#FAF8F3] dark:bg-[#262520] border border-[#DED8CC] dark:border-[#32302A] rounded-md text-[#1A1916] dark:text-[#F4F1EA]"
                  >
                    <option value="marker">marker</option>
                    <option value="pen">pen</option>
                    <option value="brush">brush</option>
                    <option value="pencil">pencil</option>
                    <option value="left-marker">left-marker</option>
                    <option value="nib-only">nib-only</option>
                    <option value="none">none</option>
                  </select>
                </div>
                <label className="h-8 px-2.5 rounded-md border border-[#DED8CC] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] text-[#1A1916] dark:text-[#F4F1EA] flex items-center justify-between text-xs cursor-pointer">
                  <span>Trace</span>
                  <input
                    type="checkbox"
                    checked={runnerTrace}
                    onChange={(e) => setRunnerTrace(e.target.checked)}
                    className="accent-[#2563EB] cursor-pointer"
                  />
                </label>
              </div>

              {runnerBackground === 'colour' && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-[#5C5952] dark:text-[#A39E93] font-medium">Custom #rrggbb:</span>
                  <input
                    type="color"
                    value={runnerColour}
                    onChange={(e) => setRunnerColour(e.target.value)}
                    className="h-7 w-10 rounded border border-[#DED8CC] dark:border-[#32302A] cursor-pointer"
                  />
                  <span className="font-mono text-[#1A1916] dark:text-[#F4F1EA]">{runnerColour}</span>
                </div>
              )}

              <button
                type="button"
                disabled={isRunningFlow}
                onClick={handleRunHeadlessFlow}
                className="h-10 px-4 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {isRunningFlow ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Running 6-Step API Flow...</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    <span>Run Upload → Draw → Preview → Render Link</span>
                  </>
                )}
              </button>

              {(lastPreviewUrl || lastRenderUrl) && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {lastPreviewUrl && (
                    <button
                      type="button"
                      onClick={() => onNavigatePath(lastPreviewUrl)}
                      className="px-3 py-2 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] hover:bg-[#EFECE4] dark:hover:bg-[#32302A] text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                      <span>Open Preview Link</span>
                    </button>
                  )}
                  {lastRenderUrl && (
                    <button
                      type="button"
                      onClick={() => onNavigatePath(lastRenderUrl)}
                      className="px-3 py-2 rounded-lg bg-[#1A1916] dark:bg-[#32302A] hover:bg-[#2F2D28] dark:hover:bg-[#3F3D36] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Batch Render Link</span>
                    </button>
                  )}
                </div>
              )}

              {stepLogs.length > 0 && (
                <div className="border border-[#EAE6DC] dark:border-[#2C2A24] rounded-lg divide-y divide-[#EAE6DC] dark:divide-[#2C2A24] max-h-72 overflow-y-auto bg-[#FAF8F3] dark:bg-[#181713]">
                  {stepLogs.map((log, idx) => (
                    <div key={idx} className="p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#1A1916] dark:text-[#F4F1EA]">{log.step}</span>
                        <span
                          className={`font-mono-tabular font-semibold ${
                            log.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          {log.method} · HTTP {log.status}
                        </span>
                      </div>
                      <pre className="mt-1.5 text-[11px] font-mono text-[#4A4740] dark:text-[#A39E93] overflow-x-auto whitespace-pre-wrap break-all">
                        {JSON.stringify(log.body, null, 2)}
                      </pre>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Bottom Tables: Headless Drawings (with Bulk Render) & Render Links */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <section className="bg-white dark:bg-[#1E1D19] border border-[#DED8CC] dark:border-[#32302A] rounded-xl overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 border-b border-[#EAE6DC] dark:border-[#2C2A24] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-sm font-bold text-[#1A1916] dark:text-[#F4F1EA]">
                  Headless Drawings
                </h2>
                <span className="text-xs font-mono-tabular text-[#5C5952] dark:text-[#A39E93]">
                  {finishedDrawings.length} finished · {config?.drawings.length || 0} total
                </span>
              </div>
              <div className="flex items-center gap-2">
                {finishedDrawings.length > 0 && (
                  <button
                    type="button"
                    onClick={handleToggleSelectAllFinished}
                    className="px-2.5 py-1 rounded-md border border-[#DED8CC] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] hover:bg-[#EFECE4] dark:hover:bg-[#32302A] text-xs font-medium text-[#1A1916] dark:text-[#F4F1EA] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {allSelectableChosen ? (
                      <>
                        <CheckSquare className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                        <span>Deselect All</span>
                      </>
                    ) : (
                      <>
                        <Square className="w-3.5 h-3.5 text-[#5C5952] dark:text-[#A39E93]" />
                        <span>
                          Select All Finished
                          {finishedDrawings.length > MAX_BULK_RENDER_ITEMS ? ' (20)' : ''}
                        </span>
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleRefreshDrawings}
                  disabled={isRefreshingDrawings}
                  aria-label="Refresh headless drawings"
                  title="Refresh drawings list"
                  className="p-1.5 rounded-md border border-[#DED8CC] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] hover:bg-[#EFECE4] dark:hover:bg-[#32302A] text-[#5C5952] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingDrawings ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {/* Shared Bulk Render Toolbar */}
            {finishedDrawings.length > 0 && (
              <div className="px-5 py-4 border-b border-[#EAE6DC] dark:border-[#2C2A24] bg-[#FAF8F3] dark:bg-[#181713] flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Layers className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                    <span className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]">
                      Bulk Render Job Defaults
                    </span>
                  </div>
                  <span className="text-[11px] font-mono-tabular text-[#5C5952] dark:text-[#A39E93]">
                    {selectedDrawingIds.length} / {MAX_BULK_RENDER_ITEMS} selected
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="bulk-format" className="text-[11px] font-semibold text-[#5C5952] dark:text-[#A39E93]">
                      Format
                    </label>
                    <select
                      id="bulk-format"
                      value={bulkFormat}
                      onChange={(e) => handleBulkFormatChange(e.target.value as ExportFormat)}
                      className="h-8 px-2 text-xs bg-white dark:bg-[#262520] border border-[#DED8CC] dark:border-[#32302A] rounded-md text-[#1A1916] dark:text-[#F4F1EA]"
                    >
                      <option value="mp4" disabled={bulkBackground === 'transparent'}>
                        mp4
                      </option>
                      <option value="webm">webm</option>
                      <option value="png" disabled={bulkBackground === 'layers'}>
                        png (.zip)
                      </option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="bulk-res" className="text-[11px] font-semibold text-[#5C5952] dark:text-[#A39E93]">
                      Resolution
                    </label>
                    <select
                      id="bulk-res"
                      value={bulkResolution}
                      onChange={(e) => setBulkResolution(e.target.value as ExportResolution)}
                      className="h-8 px-2 text-xs bg-white dark:bg-[#262520] border border-[#DED8CC] dark:border-[#32302A] rounded-md text-[#1A1916] dark:text-[#F4F1EA]"
                    >
                      <option value="original">original</option>
                      <option value="720p">720p (auto-clamp)</option>
                      <option value="1080p">1080p (auto-clamp)</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="bulk-aspect" className="text-[11px] font-semibold text-[#5C5952] dark:text-[#A39E93]">
                      Aspect
                    </label>
                    <select
                      id="bulk-aspect"
                      value={bulkAspect}
                      onChange={(e) => setBulkAspect(e.target.value as ExportAspect)}
                      className="h-8 px-2 text-xs bg-white dark:bg-[#262520] border border-[#DED8CC] dark:border-[#32302A] rounded-md text-[#1A1916] dark:text-[#F4F1EA]"
                    >
                      <option value="original">original</option>
                      <option value="16:9">16:9</option>
                      <option value="9:16">9:16</option>
                      <option value="1:1">1:1</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="bulk-bg" className="text-[11px] font-semibold text-[#5C5952] dark:text-[#A39E93]">
                      Background
                    </label>
                    <select
                      id="bulk-bg"
                      value={bulkBackground}
                      onChange={(e) => handleBulkBackgroundChange(e.target.value as ExportBackground)}
                      className="h-8 px-2 text-xs bg-white dark:bg-[#262520] border border-[#DED8CC] dark:border-[#32302A] rounded-md text-[#1A1916] dark:text-[#F4F1EA]"
                    >
                      <option value="paper">paper</option>
                      <option value="colour">colour</option>
                      <option value="transparent" disabled={bulkFormat === 'mp4'}>
                        transparent
                      </option>
                      <option value="layers" disabled={bulkFormat === 'png'}>
                        layers (.zip)
                      </option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="bulk-hand" className="text-[11px] font-semibold text-[#5C5952] dark:text-[#A39E93]">
                      Hand
                    </label>
                    <select
                      id="bulk-hand"
                      value={bulkHand}
                      onChange={(e) => setBulkHand(e.target.value)}
                      className="h-8 px-2 text-xs bg-white dark:bg-[#262520] border border-[#DED8CC] dark:border-[#32302A] rounded-md text-[#1A1916] dark:text-[#F4F1EA]"
                    >
                      <option value="marker">marker</option>
                      <option value="pen">pen</option>
                      <option value="brush">brush</option>
                      <option value="pencil">pencil</option>
                      <option value="left-marker">left-marker</option>
                      <option value="nib-only">nib-only</option>
                      <option value="none">none</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1 justify-end">
                    <label className="h-8 px-2.5 rounded-md border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] text-[#1A1916] dark:text-[#F4F1EA] flex items-center justify-between text-xs cursor-pointer">
                      <span>Trace</span>
                      <input
                        type="checkbox"
                        checked={bulkTrace}
                        onChange={(e) => setBulkTrace(e.target.checked)}
                        className="accent-[#2563EB] cursor-pointer"
                      />
                    </label>
                  </div>
                </div>

                {bulkBackground === 'colour' && (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-[#5C5952] dark:text-[#A39E93] font-medium">Custom #rrggbb:</span>
                    <input
                      type="color"
                      value={bulkColour}
                      onChange={(e) => setBulkColour(e.target.value)}
                      className="h-7 w-10 rounded border border-[#DED8CC] dark:border-[#32302A] cursor-pointer"
                    />
                    <span className="font-mono text-[#1A1916] dark:text-[#F4F1EA]">{bulkColour}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={handleStartBulkRender}
                    disabled={
                      selectedDrawingIds.length === 0 ||
                      isCreatingBulkRender ||
                      config?.plan !== 'pro'
                    }
                    className="h-9 px-4 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {isCreatingBulkRender ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Creating Bulk Render Job...</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        <span>
                          {selectedDrawingIds.length === 0
                            ? 'Select Finished Drawings to Render'
                            : `Start Bulk Render Job (${selectedDrawingIds.length} drawing${
                                selectedDrawingIds.length === 1 ? '' : 's'
                              })`}
                        </span>
                      </>
                    )}
                  </button>

                  {selectedDrawingIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedDrawingIds([])}
                      className="h-9 px-3 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] hover:bg-[#EFECE4] dark:hover:bg-[#32302A] text-xs font-medium text-[#5C5952] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA] transition-colors cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {bulkRenderResult && (
                  <div className="p-3 rounded-lg border border-[#BFDBFE] dark:border-[#1D4ED8]/50 bg-[#EFF6FF] dark:bg-[#1E3A8A]/30 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#1E40AF] dark:text-[#93C5FD]">
                        Bulk render link ready ({bulkRenderResult.itemCount} drawing
                        {bulkRenderResult.itemCount === 1 ? '' : 's'})
                      </p>
                      <p className="text-[11px] font-mono text-[#3B82F6] dark:text-[#60A5FA] truncate">
                        {bulkRenderResult.renderId}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(bulkRenderResult.fullUrl);
                            setCopiedBulkUrl(true);
                            setTimeout(() => setCopiedBulkUrl(false), 2000);
                          } catch {
                            // Ignore clipboard failure
                          }
                        }}
                        className="px-2.5 py-1.5 rounded-md border border-[#BFDBFE] dark:border-[#1D4ED8]/50 bg-white dark:bg-[#262520] hover:bg-[#F8FAFC] dark:hover:bg-[#32302A] text-xs font-medium text-[#1E40AF] dark:text-[#93C5FD] inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedBulkUrl ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedBulkUrl ? 'Copied' : 'Copy URL'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigatePath(bulkRenderResult.pathWithHash)}
                        className="px-3 py-1.5 rounded-md bg-[#1A1916] dark:bg-[#2563EB] hover:bg-[#2F2D28] dark:hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <span>Open Bulk Render</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="divide-y divide-[#EAE6DC] dark:divide-[#2C2A24] max-h-[420px] overflow-y-auto">
              {!config?.drawings.length ? (
                <p className="p-5 text-xs text-[#5C5952] dark:text-[#A39E93]">
                  No API-created drawings yet. Run the flow above or call <code className="font-mono">POST /api/v1/drawings</code>.
                </p>
              ) : (
                config.drawings.map((d) => {
                  const isFinished = d.status === 'succeeded';
                  const isSelected = selectedDrawingIds.includes(d.drawing_id);
                  const reachedCap = !isSelected && selectedDrawingIds.length >= MAX_BULK_RENDER_ITEMS;
                  const canSelect = isFinished && !reachedCap;

                  return (
                    <div
                      key={d.drawing_id}
                      onClick={() => {
                        if (canSelect || isSelected) {
                          toggleDrawingSelection(d.drawing_id);
                        }
                      }}
                      className={`px-5 py-3 flex items-center justify-between gap-3 transition-colors ${
                        isSelected
                          ? 'bg-[#EFF6FF]/60 dark:bg-[#1E3A8A]/25'
                          : isFinished
                          ? 'hover:bg-[#FAF8F3] dark:hover:bg-[#262520] cursor-pointer'
                          : 'opacity-75'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          disabled={!canSelect && !isSelected}
                          aria-label={`Select ${d.title} for bulk render`}
                          title={
                            !isFinished
                              ? 'Only finished drawings can be added to a bulk render job'
                              : reachedCap
                              ? `Maximum ${MAX_BULK_RENDER_ITEMS} drawings per render link`
                              : 'Include in bulk render job'
                          }
                          onChange={(e) => {
                            e.stopPropagation();
                            toggleDrawingSelection(d.drawing_id);
                          }}
                          onClick={(e) => e.stopPropagation()}
                          className="w-4 h-4 accent-[#2563EB] rounded shrink-0 cursor-pointer disabled:cursor-not-allowed"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA] truncate">
                            {d.title}
                          </div>
                          <div className="text-[11px] font-mono-tabular text-[#5C5952] dark:text-[#A39E93] flex flex-wrap items-center gap-1.5">
                            <span>{d.drawing_id}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {d.width}×{d.height}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`font-semibold ${
                                d.status === 'succeeded'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : d.status === 'failed'
                                  ? 'text-red-700 dark:text-red-400'
                                  : 'text-[#2563EB] dark:text-[#60A5FA]'
                              }`}
                            >
                              {d.status}
                            </span>
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onNavigatePath(d.preview_path);
                        }}
                        className="px-2.5 py-1.5 rounded-md border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] hover:bg-[#FAF8F3] dark:hover:bg-[#32302A] text-xs font-medium text-[#1A1916] dark:text-[#F4F1EA] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <span>Preview</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          <section className="bg-white dark:bg-[#1E1D19] border border-[#DED8CC] dark:border-[#32302A] rounded-xl overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 border-b border-[#EAE6DC] dark:border-[#2C2A24] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-sm font-bold text-[#1A1916] dark:text-[#F4F1EA]">
                  Render Links
                </h2>
                <span className="text-xs font-mono-tabular text-[#5C5952] dark:text-[#A39E93]">
                  {config?.renders.length || 0}
                </span>
              </div>

              <button
                type="button"
                disabled={!currentBatch || currentBatchSavedCount === 0 || isDownloadingAllZip}
                onClick={() => handleDownloadAllBatchZip()}
                title={
                  !currentBatch
                    ? 'Create a render batch first'
                    : currentBatchSavedCount === 0
                    ? 'Render items via the batch render link first so completed outputs can be zipped'
                    : `Create a .zip of ${currentBatchSavedCount} rendered project${
                        currentBatchSavedCount === 1 ? '' : 's'
                      } in ${currentBatch.render_id}`
                }
                className="h-8 px-3 rounded-lg bg-[#1A1916] dark:bg-[#32302A] hover:bg-[#2F2D28] dark:hover:bg-[#3F3D36] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                {isDownloadingAllZip ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>
                      Zipping
                      {downloadAllProgress
                        ? ` (${downloadAllProgress.completed}/${downloadAllProgress.total})`
                        : '...'}
                    </span>
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      Download All
                      {currentBatchSavedCount > 0 ? ` (${currentBatchSavedCount})` : ''}
                    </span>
                  </>
                )}
              </button>
            </div>

            {currentBatch && (
              <div className="px-5 py-2.5 border-b border-[#EAE6DC] dark:border-[#2C2A24] bg-[#FAF8F3] dark:bg-[#181713] flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#5C5952] dark:text-[#A39E93] truncate">
                  Current batch:{' '}
                  <span className="font-mono font-semibold text-[#1A1916] dark:text-[#F4F1EA]">
                    {currentBatch.render_id}
                  </span>
                </span>
                <span className="font-mono-tabular text-[11px] text-[#5C5952] dark:text-[#A39E93]">
                  {currentBatchSavedCount}/{currentBatch.items.length} rendered
                </span>
              </div>
            )}

            <div className="divide-y divide-[#EAE6DC] dark:divide-[#2C2A24] max-h-[420px] overflow-y-auto">
              {!config?.renders.length ? (
                <p className="p-5 text-xs text-[#5C5952] dark:text-[#A39E93]">
                  No render links created yet. Call <code className="font-mono">POST /api/v1/renders</code> to batch export up to 20 drawings.
                </p>
              ) : (
                config.renders.map((r) => {
                  const savedCount = r.items.filter((i) => i.state === 'saved').length;
                  const isCurrentBatch = currentBatch?.render_id === r.render_id;
                  return (
                    <div
                      key={r.render_id}
                      onClick={() => setActiveBatchId(r.render_id)}
                      className={`px-5 py-3 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                        isCurrentBatch
                          ? 'bg-[#EFF6FF]/60 dark:bg-[#1E3A8A]/25'
                          : 'hover:bg-[#FAF8F3] dark:hover:bg-[#262520]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA] font-mono">
                            {r.render_id}
                          </span>
                          {isCurrentBatch && (
                            <span className="text-[10px] font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                              Active batch
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono-tabular text-[#5C5952] dark:text-[#A39E93]">
                          {r.items.length} item{r.items.length === 1 ? '' : 's'} · {savedCount} saved ·{' '}
                          {r.expired ? 'expired' : r.done ? 'done' : 'pending'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveBatchId(r.render_id);
                          onNavigatePath(r.url_path);
                        }}
                        className="px-2.5 py-1.5 rounded-md border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] hover:bg-[#FAF8F3] dark:hover:bg-[#32302A] text-xs font-medium text-[#1A1916] dark:text-[#F4F1EA] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <span>Open Render</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
