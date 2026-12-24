import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import { DrawingProject } from '../types/studio';

interface YouTubeKitModalProps {
  open: boolean;
  onClose: () => void;
  project: DrawingProject;
  onNotify?: (message: string) => void;
}

type ThumbFormat = '9:16' | '16:9';
type ThumbStyle = 'bold-shorts' | 'clean-studio' | 'neon-pop';

interface GeneratedKit {
  titles: string[];
  description: string;
  hashtags: string[];
  tags: string;
  thumbnailHeadline: string;
}

function formatChapterTimestamp(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export const YouTubeKitModal: React.FC<YouTubeKitModalProps> = ({
  open,
  onClose,
  project,
  onNotify,
}) => {
  const [format, setFormat] = useState<ThumbFormat>('9:16');
  const [thumbStyle, setThumbStyle] = useState<ThumbStyle>('bold-shorts');
  const [accentHex, setAccentHex] = useState('#FACC15');
  const [headline, setHeadline] = useState('WATCH THIS!');
  const [kit, setKit] = useState<GeneratedKit | null>(null);
  const [selectedTitleIdx, setSelectedTitleIdx] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imgLoaded, setImgLoaded] = useState(false);

  const scenes = project.scenes || [];
  const chaptersBlock = useMemo(() => {
    if (scenes.length < 2) return '';
    let t = 0;
    const lines = scenes.map((s) => {
      const line = `${formatChapterTimestamp(t)} ${s.title}`;
      t += Math.max(2, Number(s.durationSec) || 6);
      return line;
    });
    return `\n\nChapters:\n${lines.join('\n')}`;
  }, [scenes]);

  const fullDescription = useMemo(() => {
    if (!kit) return '';
    const hashLine = kit.hashtags.length > 0 ? `\n\n${kit.hashtags.join(' ')}` : '';
    return `${kit.description}${chaptersBlock}${hashLine}`;
  }, [kit, chaptersBlock]);

  useEffect(() => {
    if (!open) return;
    setImgLoaded(false);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imgRef.current = img;
      setImgLoaded(true);
    };
    img.src = project.imageUrl;
  }, [open, project.imageUrl]);

  // Draw crisp downloadable Thumbnail on canvas
  useEffect(() => {
    if (!open || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = format === '16:9' ? 1280 : 720;
    const h = format === '16:9' ? 720 : 1280;
    canvas.width = w;
    canvas.height = h;

    // 1. Backdrop
    if (thumbStyle === 'neon-pop') {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#0F172A');
      g.addColorStop(0.55, '#1E1B4B');
      g.addColorStop(1, '#09090B');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // Radial glow
      const rg = ctx.createRadialGradient(w * 0.5, h * 0.45, 40, w * 0.5, h * 0.45, Math.max(w, h) * 0.6);
      rg.addColorStop(0, `${accentHex}55`);
      rg.addColorStop(1, 'transparent');
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, w, h);
    } else if (thumbStyle === 'clean-studio') {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#FAF9F6');
      g.addColorStop(1, '#EAE5DA');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    } else {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#1C1917');
      g.addColorStop(1, '#0C0A09');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }

    // 2. Artwork framed neatly with subtle studio drop shadow
    const img = imgRef.current;
    if (img && imgLoaded && img.naturalWidth > 0) {
      const isWide = format === '16:9';
      const padX = isWide ? w * 0.05 : w * 0.06;
      const boxW = isWide ? w * 0.56 : w - padX * 2;
      const boxH = isWide ? h * 0.84 : h * 0.68;
      const boxX = isWide ? w - boxW - padX : padX;
      const boxY = isWide ? (h - boxH) / 2 : h * 0.25;

      const scale = Math.min(boxW / img.naturalWidth, boxH / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      const dx = boxX + (boxW - dw) / 2;
      const dy = boxY + (boxH - dh) / 2;

      ctx.save();
      ctx.shadowColor = thumbStyle === 'neon-pop' ? `${accentHex}88` : 'rgba(0,0,0,0.4)';
      ctx.shadowBlur = 32;
      ctx.shadowOffsetY = 12;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(dx - 8, dy - 8, dw + 16, dh + 16, 18);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(dx, dy, dw, dh, 12);
      ctx.clip();
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();
    }

    // 3. Headline Overlay
    const cleanText = (headline || 'WATCH THIS!').trim().toUpperCase();
    const words = cleanText.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let current = '';
    const maxCharsPerLine = format === '16:9' ? 11 : 12;
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (candidate.length <= maxCharsPerLine || !current) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    const displayLines = lines.slice(0, 3);

    const fontSize = format === '16:9' ? 92 : 84;
    const lineH = fontSize * 1.08;
    ctx.save();
    ctx.font = `900 ${fontSize}px "Plus Jakarta Sans", "DM Sans", sans-serif`;
    ctx.textBaseline = 'middle';

    if (format === '16:9') {
      ctx.textAlign = 'left';
      const tx = 64;
      const startY = h * 0.5 - ((displayLines.length - 1) * lineH) / 2;
      displayLines.forEach((ln, i) => {
        const y = startY + i * lineH;
        const isAccent = i === displayLines.length - 1;
        if (thumbStyle !== 'clean-studio') {
          ctx.lineWidth = 14;
          ctx.strokeStyle = 'rgba(0,0,0,0.85)';
          ctx.lineJoin = 'round';
          ctx.strokeText(ln, tx, y);
        }
        ctx.fillStyle = isAccent
          ? accentHex
          : thumbStyle === 'clean-studio'
          ? '#18181B'
          : '#FFFFFF';
        ctx.fillText(ln, tx, y);
      });
    } else {
      ctx.textAlign = 'center';
      const startY = h * 0.12;
      displayLines.forEach((ln, i) => {
        const y = startY + i * (lineH * 0.88);
        const isAccent = i === displayLines.length - 1;
        if (thumbStyle !== 'clean-studio') {
          ctx.lineWidth = 12;
          ctx.strokeStyle = 'rgba(0,0,0,0.88)';
          ctx.lineJoin = 'round';
          ctx.strokeText(ln, w / 2, y);
        }
        ctx.fillStyle = isAccent
          ? accentHex
          : thumbStyle === 'clean-studio'
          ? '#18181B'
          : '#FFFFFF';
        ctx.fillText(ln, w / 2, y);
      });
    }
    ctx.restore();

    // Accent strip
    ctx.fillStyle = accentHex;
    if (format === '16:9') {
      ctx.fillRect(0, 0, 14, h);
    } else {
      ctx.fillRect(0, h - 14, w, 14);
    }
  }, [open, format, thumbStyle, accentHex, headline, imgLoaded]);

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/youtube-kit/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: project.title,
          script: project.script?.text || '',
          format,
          style: project.settings.style,
          scenes: scenes.map((s) => ({
            title: s.title,
            durationSec: s.durationSec,
            captionText: s.captionText,
          })),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error?.message || data?.message || 'Failed to generate kit.');
      }
      setKit(data as GeneratedKit);
      setSelectedTitleIdx(0);
      if (data.thumbnailHeadline) {
        setHeadline(String(data.thumbnailHeadline));
      }
      onNotify?.('YouTube title, description & thumbnail headline ready!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
      onNotify?.('Copied to clipboard.');
    } catch {
      onNotify?.('Could not copy automatically.');
    }
  };

  const handleDownloadThumbnail = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    const safe = project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'thumbnail';
    a.download = `${safe}-${format === '16:9' ? 'youtube-16x9' : 'shorts-9x16'}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    onNotify?.('Thumbnail PNG downloaded.');
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-stone-200 dark:border-zinc-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
                YouTube &amp; Shorts Publishing Kit
              </h2>
              <p className="text-[11px] text-stone-500 dark:text-zinc-400">
                Auto-write titles, SEO description, tags &amp; export a high-CTR thumbnail.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Left: Metadata Generator */}
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-stone-100 dark:bg-zinc-800">
                {(['9:16', '16:9'] as ThumbFormat[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFormat(f)}
                    className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                      format === f
                        ? 'bg-white dark:bg-zinc-900 text-stone-900 dark:text-zinc-100 shadow-xs'
                        : 'text-stone-500 dark:text-zinc-400'
                    }`}
                  >
                    {f === '9:16' ? 'Shorts 9:16' : 'YouTube 16:9'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={loading}
                onClick={handleGenerate}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                {kit ? 'Regenerate' : 'Generate Kit'}
              </button>
            </div>

            {error && (
              <div className="p-2.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            {!kit ? (
              <div className="rounded-xl border border-dashed border-stone-300 dark:border-zinc-700 p-6 text-center space-y-2">
                <p className="text-xs font-medium text-stone-700 dark:text-zinc-300">
                  Ready to generate metadata for “{project.title}”
                </p>
                <p className="text-[11px] text-stone-500 dark:text-zinc-400">
                  Creates 4 title ideas, SEO description{scenes.length > 1 ? ' with chapter timestamps' : ''}, hashtags, tags, and a thumbnail hook.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Titles */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-stone-600 dark:text-zinc-300">
                      Title Options
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy('title', kit.titles[selectedTitleIdx] || '')}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 cursor-pointer"
                    >
                      {copiedKey === 'title' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      Copy Title
                    </button>
                  </div>
                  <div className="space-y-1">
                    {kit.titles.map((t, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setSelectedTitleIdx(idx)}
                        className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                          selectedTitleIdx === idx
                            ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/35 text-stone-900 dark:text-zinc-100 font-medium'
                            : 'border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950/50 text-stone-700 dark:text-zinc-300'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Description */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-stone-600 dark:text-zinc-300">
                      Description {scenes.length > 1 ? '+ Chapters' : ''} + Hashtags
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy('desc', fullDescription)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 cursor-pointer"
                    >
                      {copiedKey === 'desc' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      Copy
                    </button>
                  </div>
                  <textarea
                    readOnly
                    rows={6}
                    value={fullDescription}
                    className="w-full rounded-lg border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950 p-2.5 text-[11px] text-stone-700 dark:text-zinc-300 resize-none"
                  />
                </div>

                {/* Tags */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-stone-600 dark:text-zinc-300">
                      YouTube Studio Tags
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy('tags', kit.tags)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 cursor-pointer"
                    >
                      {copiedKey === 'tags' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      Copy
                    </button>
                  </div>
                  <input
                    readOnly
                    value={kit.tags}
                    className="w-full rounded-lg border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950 px-2.5 py-1.5 text-[11px] text-stone-700 dark:text-zinc-300"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Right: Thumbnail Studio */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-stone-900 dark:text-zinc-100 inline-flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-stone-500" />
                Thumbnail Studio
              </span>
              <span className="text-[10px] font-mono text-stone-400 tabular-nums">
                {format === '16:9' ? '1280 × 720' : '720 × 1280'}
              </span>
            </div>

            <div className="rounded-xl bg-stone-950 p-3 flex items-center justify-center min-h-[260px]">
              <canvas
                ref={canvasRef}
                className={`rounded-lg shadow-lg bg-stone-900 ${
                  format === '16:9' ? 'w-full aspect-video' : 'h-[310px] aspect-[9/16]'
                }`}
              />
            </div>

            <div className="space-y-2">
              <input
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                maxLength={32}
                placeholder="Thumbnail headline (2–4 words)"
                className="w-full rounded-lg border border-stone-200 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-stone-900 dark:text-zinc-100"
              />

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-stone-100 dark:bg-zinc-800">
                  {(
                    [
                      { id: 'bold-shorts', label: 'Bold Dark' },
                      { id: 'clean-studio', label: 'Clean Light' },
                      { id: 'neon-pop', label: 'Neon Pop' },
                    ] as Array<{ id: ThumbStyle; label: string }>
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setThumbStyle(st.id)}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                        thumbStyle === st.id
                          ? 'bg-white dark:bg-zinc-900 text-stone-900 dark:text-zinc-100 shadow-xs'
                          : 'text-stone-500 dark:text-zinc-400'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  {['#FACC15', '#22C55E', '#38BDF8', '#FB7185', '#F97316'].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setAccentHex(hex)}
                      className={`w-5 h-5 rounded-full border-2 cursor-pointer ${
                        accentHex === hex ? 'border-stone-900 dark:border-white scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: hex }}
                      title={`Accent ${hex}`}
                    />
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={handleDownloadThumbnail}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-stone-900 dark:bg-zinc-100 hover:bg-stone-800 dark:hover:bg-white text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download Thumbnail PNG
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
