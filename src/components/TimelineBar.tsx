import React, { useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookmarkPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Music,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { BookmarkColor, TimelineBookmark, TimelineClipSegment } from '../types/studio';

interface TimelineBarProps {
  segments: TimelineClipSegment[];
  totalDuration: number;
  currentTime: number;
  isPlaying: boolean;
  speed: number;
  musicName?: string;
  musicMuted?: boolean;
  bookmarks?: TimelineBookmark[];
  onTogglePlay: () => void;
  onRestart: () => void;
  onSeek: (timeSec: number) => void;
  onJumpToBookmark?: (timeSec: number) => void;
  onAddBookmark?: (timeSec: number) => void;
  onUpdateBookmark?: (id: string, patch: Partial<TimelineBookmark>) => void;
  onDeleteBookmark?: (id: string) => void;
  onSpeedChange: (speed: number) => void;
  onToggleMusicMute?: () => void;
  onAddOrEditMusic?: () => void;
}

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2, 4];

const BOOKMARK_COLOR_ORDER: BookmarkColor[] = ['blue', 'amber', 'emerald', 'rose'];

const BOOKMARK_COLOR_STYLES: Record<
  BookmarkColor,
  { pinBg: string; lineBg: string; dotBg: string; activeBorder: string; activeBg: string }
> = {
  blue: {
    pinBg: 'bg-[#2563EB] text-white border-white dark:border-[#1E1D19]',
    lineBg: 'bg-[#2563EB]',
    dotBg: 'bg-[#2563EB]',
    activeBorder: 'border-[#2563EB]',
    activeBg: 'bg-[#EFF6FF] dark:bg-[#1E3A8A]/35',
  },
  amber: {
    pinBg: 'bg-[#D97706] text-white border-white dark:border-[#1E1D19]',
    lineBg: 'bg-[#D97706]',
    dotBg: 'bg-[#D97706]',
    activeBorder: 'border-[#D97706]',
    activeBg: 'bg-[#FFFBEB] dark:bg-[#78350F]/35',
  },
  emerald: {
    pinBg: 'bg-[#059669] text-white border-white dark:border-[#1E1D19]',
    lineBg: 'bg-[#059669]',
    dotBg: 'bg-[#059669]',
    activeBorder: 'border-[#059669]',
    activeBg: 'bg-[#ECFDF5] dark:bg-[#064E3B]/35',
  },
  rose: {
    pinBg: 'bg-[#E11D48] text-white border-white dark:border-[#1E1D19]',
    lineBg: 'bg-[#E11D48]',
    dotBg: 'bg-[#E11D48]',
    activeBorder: 'border-[#E11D48]',
    activeBg: 'bg-[#FFF1F2] dark:bg-[#881337]/35',
  },
};

export function formatTimeDisplay(sec: number): string {
  const clamped = Math.max(0, sec);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${secs.toFixed(1).padStart(4, '0')}`;
}

export const TimelineBar: React.FC<TimelineBarProps> = ({
  segments,
  totalDuration,
  currentTime,
  isPlaying,
  speed,
  musicName,
  musicMuted,
  bookmarks = [],
  onTogglePlay,
  onRestart,
  onSeek,
  onJumpToBookmark,
  onAddBookmark,
  onUpdateBookmark,
  onDeleteBookmark,
  onSpeedChange,
  onToggleMusicMute,
  onAddOrEditMusic,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [labelDraft, setLabelDraft] = useState('');
  const [hoveredBookmarkId, setHoveredBookmarkId] = useState<string | null>(null);

  const sortedBookmarks = useMemo(
    () =>
      [...bookmarks]
        .map((b) => ({
          ...b,
          timeSec: Math.max(0, Math.min(totalDuration || b.timeSec, b.timeSec)),
        }))
        .sort((a, b) => a.timeSec - b.timeSec),
    [bookmarks, totalDuration]
  );

  const jumpHandler = onJumpToBookmark ?? onSeek;

  const seekFromPointer = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
    onSeek(ratio * totalDuration);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    seekFromPointer(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    seekFromPointer(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDragging) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      setIsDragging(false);
    }
  };

  const progressPct =
    totalDuration > 0 ? Math.min(100, Math.max(0, (currentTime / totalDuration) * 100)) : 0;

  const activeSegment =
    segments.find((s) => currentTime >= s.startTime && currentTime <= s.endTime) ||
    (currentTime >= totalDuration ? { label: 'Completed' } : segments[0]);

  const cycleSpeed = () => {
    const idx = SPEEDS.indexOf(speed);
    const next = SPEEDS[(idx + 1) % SPEEDS.length];
    onSpeedChange(next);
  };

  const handlePrevBookmark = () => {
    if (sortedBookmarks.length === 0) return;
    const prev = [...sortedBookmarks]
      .reverse()
      .find((b) => b.timeSec < currentTime - 0.15);
    const target = prev ?? sortedBookmarks[sortedBookmarks.length - 1];
    jumpHandler(target.timeSec);
  };

  const handleNextBookmark = () => {
    if (sortedBookmarks.length === 0) return;
    const next = sortedBookmarks.find((b) => b.timeSec > currentTime + 0.15);
    const target = next ?? sortedBookmarks[0];
    jumpHandler(target.timeSec);
  };

  const startEditingBookmark = (bookmark: TimelineBookmark) => {
    setEditingId(bookmark.id);
    setLabelDraft(bookmark.label);
  };

  const commitBookmarkRename = (id: string) => {
    const trimmed = labelDraft.trim();
    if (trimmed && onUpdateBookmark) {
      onUpdateBookmark(id, { label: trimmed });
    }
    setEditingId(null);
    setLabelDraft('');
  };

  const cycleBookmarkColor = (bookmark: TimelineBookmark) => {
    if (!onUpdateBookmark) return;
    const current = bookmark.color || 'blue';
    const next = BOOKMARK_COLOR_ORDER[(BOOKMARK_COLOR_ORDER.indexOf(current) + 1) % BOOKMARK_COLOR_ORDER.length];
    onUpdateBookmark(bookmark.id, { color: next });
  };

  return (
    <div className="w-full bg-white dark:bg-[#1E1D19] border border-[#DED8CC] dark:border-[#32302A] rounded-xl px-4 py-3 flex flex-col gap-2.5">
      {/* Transport Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause animation' : 'Play animation'}
            className="h-10 px-4 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-medium text-xs inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            <span>{isPlaying ? 'Pause' : currentTime >= totalDuration - 0.05 ? 'Replay' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={onRestart}
            aria-label="Restart from beginning"
            title="Restart"
            className="h-10 w-10 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] hover:bg-[#EFECE4] dark:hover:bg-[#32302A] text-[#1A1916] dark:text-[#F4F1EA] inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={cycleSpeed}
            aria-label={`Playback speed ${speed}x`}
            title="Cycle playback preview speed"
            className="h-10 px-3 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] hover:bg-[#EFECE4] dark:hover:bg-[#32302A] text-[#1A1916] dark:text-[#F4F1EA] font-mono-tabular text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {speed}×
          </button>

          {onAddBookmark && (
            <div className="h-10 inline-flex items-center rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] overflow-hidden shrink-0">
              <button
                type="button"
                onClick={() => onAddBookmark(currentTime)}
                title="Add timeline bookmark at current timestamp (Shortcut: M)"
                aria-label="Add timeline bookmark at current time"
                className="h-full px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#1A1916] dark:text-[#F4F1EA] hover:bg-[#EFECE4] dark:hover:bg-[#32302A] transition-colors whitespace-nowrap cursor-pointer"
              >
                <BookmarkPlus className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Bookmark</span>
              </button>
              {sortedBookmarks.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={handlePrevBookmark}
                    aria-label="Jump to previous bookmark"
                    title="Previous bookmark ([)"
                    className="h-full w-8 border-l border-[#DED8CC] dark:border-[#32302A] inline-flex items-center justify-center text-[#5C5952] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA] hover:bg-[#EFECE4] dark:hover:bg-[#32302A] transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNextBookmark}
                    aria-label="Jump to next bookmark"
                    title="Next bookmark (])"
                    className="h-full w-8 border-l border-[#DED8CC] dark:border-[#32302A] inline-flex items-center justify-center text-[#5C5952] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA] hover:bg-[#EFECE4] dark:hover:bg-[#32302A] transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          )}

          {musicName ? (
            <div className="h-10 inline-flex items-center rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] overflow-hidden shrink-0">
              <button
                type="button"
                onClick={onAddOrEditMusic}
                title={`Music: ${musicName} (click to edit)`}
                className="h-full px-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-[#1A1916] dark:text-[#F4F1EA] hover:bg-[#EFECE4] dark:hover:bg-[#32302A] transition-colors cursor-pointer max-w-[150px]"
              >
                <Music className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                <span className="truncate">{musicName}</span>
              </button>
              {onToggleMusicMute && (
                <button
                  type="button"
                  onClick={onToggleMusicMute}
                  aria-label={musicMuted ? 'Unmute background music' : 'Mute background music'}
                  title={musicMuted ? 'Unmute music' : 'Mute music'}
                  className="h-full w-9 border-l border-[#DED8CC] dark:border-[#32302A] inline-flex items-center justify-center text-[#5C5952] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA] hover:bg-[#EFECE4] dark:hover:bg-[#32302A] transition-colors cursor-pointer"
                >
                  {musicMuted ? <VolumeX className="w-3.5 h-3.5 text-[#DC2626] dark:text-[#F87171]" /> : <Volume2 className="w-3.5 h-3.5" />}
                </button>
              )}
            </div>
          ) : (
            onAddOrEditMusic && (
              <button
                type="button"
                onClick={onAddOrEditMusic}
                title="Add background music to play and export with animation"
                className="h-10 px-3 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] hover:bg-[#EFECE4] dark:hover:bg-[#32302A] text-[#1A1916] dark:text-[#F4F1EA] text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Music className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Add Music</span>
              </button>
            )
          )}
        </div>

        <div className="flex items-center gap-3 text-xs text-[#5C5952] dark:text-[#A39E93] min-w-0">
          <span className="truncate hidden sm:inline">
            {activeSegment ? activeSegment.label : 'Ready'}
          </span>
          <span aria-hidden="true" className="hidden sm:inline text-[#C5BFB3] dark:text-[#57544C]">·</span>
          <span className="font-mono-tabular text-[#1A1916] dark:text-[#F4F1EA] font-medium whitespace-nowrap">
            {formatTimeDisplay(currentTime)} <span className="text-[#8C877C] dark:text-[#78736A]">/ {formatTimeDisplay(totalDuration)}</span>
          </span>
        </div>
      </div>

      {/* Interactive Segmented Scrubber Track */}
      <div
        ref={trackRef}
        role="slider"
        aria-label="Animation timeline scrubber"
        aria-valuemin={0}
        aria-valuemax={Number(totalDuration.toFixed(1))}
        aria-valuenow={Number(currentTime.toFixed(1))}
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onKeyDown={(e) => {
          const step = totalDuration > 120 ? 5 : 0.5;
          if (e.key === 'ArrowRight') onSeek(Math.min(totalDuration, currentTime + step));
          if (e.key === 'ArrowLeft') onSeek(Math.max(0, currentTime - step));
        }}
        className={`relative h-8 w-full rounded-lg bg-[#EFECE4] dark:bg-[#262520] border border-[#E2DDD3] dark:border-[#32302A] select-none touch-none cursor-ew-resize ${
          sortedBookmarks.length > 0 ? 'mt-1.5' : ''
        }`}
      >
        <div className="absolute inset-0 rounded-lg overflow-hidden flex items-stretch pointer-events-none">
          {segments.map((seg) => {
            const widthPct = totalDuration > 0 ? (seg.duration / totalDuration) * 100 : 0;
            const isActive = currentTime >= seg.startTime && currentTime <= seg.endTime;
            const bgClass =
              seg.phase === 'intro'
                ? 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#78350F]/45 dark:text-[#FDE68A]'
                : seg.phase === 'outro'
                ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#064E3B]/45 dark:text-[#A7F3D0]'
                : seg.phase === 'sketch'
                ? seg.layerId === 'fg-0'
                  ? 'bg-[#E5E0D5] text-[#2C2A25] dark:bg-[#3A3730] dark:text-[#F4F1EA]'
                  : 'bg-[#ECE8DF] text-[#5C5952] dark:bg-[#2F2D27] dark:text-[#C5BFB3]'
                : seg.phase === 'hold'
                ? 'bg-[#F6F4EF] text-[#8C877C] dark:bg-[#23211D] dark:text-[#9E998E]'
                : seg.layerId === 'fg-0'
                ? 'bg-[#DBEAFE] text-[#1E40AF] dark:bg-[#1E3A8A]/55 dark:text-[#BFDBFE]'
                : 'bg-[#EFF6FF] text-[#2563EB] dark:bg-[#172554]/55 dark:text-[#93C5FD]';

            return (
              <div
                key={seg.id}
                style={{ width: `${widthPct}%` }}
                className={`h-full border-r border-[#D8D2C5] dark:border-[#32302A] last:border-r-0 flex items-center justify-center px-1.5 overflow-hidden transition-colors ${bgClass} ${
                  isActive ? 'ring-1 ring-inset ring-[#2563EB]/40 dark:ring-[#60A5FA]/50' : ''
                }`}
                title={`${seg.label} (${formatTimeDisplay(seg.duration)})`}
              >
                {widthPct > 11 && (
                  <span className="inline-flex items-center gap-1 min-w-0 text-[11px] font-medium pointer-events-none">
                    {seg.brushColor && seg.phase === 'color' && (
                      <span
                        className="w-2 h-2 rounded-full border border-black/20 shrink-0"
                        style={{ backgroundColor: seg.brushColor }}
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate">{seg.label}</span>
                  </span>
                )}
              </div>
            );
          })}

          <div
            className="absolute inset-y-0 left-0 bg-[#2563EB]/10 dark:bg-[#60A5FA]/15 pointer-events-none"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Bookmark Marker Pins */}
        {sortedBookmarks.map((b) => {
          const pct = totalDuration > 0 ? Math.min(100, Math.max(0, (b.timeSec / totalDuration) * 100)) : 0;
          const colorKey = b.color || 'blue';
          const palette = BOOKMARK_COLOR_STYLES[colorKey];
          const isNearPlayhead = Math.abs(currentTime - b.timeSec) <= 0.25;
          const isHovered = hoveredBookmarkId === b.id;

          return (
            <button
              key={b.id}
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                jumpHandler(b.timeSec);
              }}
              onMouseEnter={() => setHoveredBookmarkId(b.id)}
              onMouseLeave={() => setHoveredBookmarkId((prev) => (prev === b.id ? null : prev))}
              onFocus={() => setHoveredBookmarkId(b.id)}
              onBlur={() => setHoveredBookmarkId((prev) => (prev === b.id ? null : prev))}
              aria-label={`Jump to bookmark ${b.label} at ${formatTimeDisplay(b.timeSec)}`}
              title={`${b.label} · ${formatTimeDisplay(b.timeSec)}`}
              style={{ left: `${pct}%` }}
              className="group absolute inset-y-0 -translate-x-1/2 w-4 flex flex-col items-center justify-start z-10 cursor-pointer focus:outline-none"
            >
              <span
                className={`-mt-2 w-3.5 h-3.5 rounded-sm border shadow-xs flex items-center justify-center transition-transform ${
                  palette.pinBg
                } ${isNearPlayhead || isHovered ? 'scale-115 ring-2 ring-[#1A1916]/20 dark:ring-white/30' : ''}`}
              >
                <Bookmark className="w-2 h-2 fill-current" />
              </span>
              <span className={`w-[2px] flex-1 opacity-75 group-hover:opacity-100 ${palette.lineBg}`} />

              {isHovered && (
                <span className="pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md border border-[#DED8CC] dark:border-[#32302A] bg-[#1A1916] px-2 py-0.5 text-[10px] font-medium text-white shadow-md z-30">
                  {b.label} <span className="font-mono-tabular opacity-80">· {formatTimeDisplay(b.timeSec)}</span>
                </span>
              )}
            </button>
          );
        })}

        {/* Playhead */}
        <div
          className="absolute inset-y-0 w-0.5 bg-[#2563EB] pointer-events-none z-20"
          style={{ left: `calc(${progressPct}% - 1px)` }}
        >
          <div className="w-2.5 h-2.5 rounded-full bg-[#2563EB] border-2 border-white dark:border-[#1E1D19] shadow-sm -translate-x-[4px] -translate-y-[1px]" />
        </div>
      </div>

      {/* Bookmark Markers Strip */}
      {sortedBookmarks.length > 0 && (
        <div className="pt-1 border-t border-[#EAE6DC] dark:border-[#2C2A24] flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-[#5C5952] dark:text-[#A39E93] mr-1 inline-flex items-center gap-1">
            <Bookmark className="w-3 h-3 text-[#2563EB] dark:text-[#60A5FA]" />
            <span>Bookmarks ({sortedBookmarks.length})</span>
          </span>

          {sortedBookmarks.map((b) => {
            const colorKey = b.color || 'blue';
            const palette = BOOKMARK_COLOR_STYLES[colorKey];
            const isNear = Math.abs(currentTime - b.timeSec) <= 0.25;
            const isEditing = editingId === b.id;

            if (isEditing) {
              return (
                <form
                  key={b.id}
                  onSubmit={(e) => {
                    e.preventDefault();
                    commitBookmarkRename(b.id);
                  }}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-[#2563EB] bg-[#EFF6FF] dark:bg-[#1E3A8A]/35"
                >
                  <input
                    type="text"
                    autoFocus
                    maxLength={40}
                    value={labelDraft}
                    onChange={(e) => setLabelDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setEditingId(null);
                        setLabelDraft('');
                      }
                    }}
                    className="w-28 h-5 px-1.5 text-[11px] bg-white dark:bg-[#262520] border border-[#BFDBFE] dark:border-[#3B82F6]/40 rounded text-[#1A1916] dark:text-[#F4F1EA] focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Save bookmark label"
                    className="p-0.5 rounded text-[#2563EB] dark:text-[#60A5FA] hover:bg-white dark:hover:bg-[#262520] cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setLabelDraft('');
                    }}
                    aria-label="Cancel rename"
                    className="p-0.5 rounded text-[#5C5952] dark:text-[#A39E93] hover:bg-white dark:hover:bg-[#262520] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </form>
              );
            }

            return (
              <div
                key={b.id}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition-colors ${
                  isNear
                    ? `${palette.activeBorder} ${palette.activeBg} text-[#1A1916] dark:text-[#F4F1EA]`
                    : 'border-[#DED8CC] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] hover:border-[#C5BFB3] dark:hover:border-[#4A473E] text-[#1A1916] dark:text-[#F4F1EA]'
                }`}
              >
                {onUpdateBookmark && (
                  <button
                    type="button"
                    onClick={() => cycleBookmarkColor(b)}
                    title="Cycle marker color"
                    aria-label={`Cycle color for ${b.label}`}
                    className={`w-2 h-2 rounded-sm ${palette.dotBg} shrink-0 cursor-pointer`}
                  />
                )}
                <button
                  type="button"
                  onClick={() => jumpHandler(b.timeSec)}
                  title={`Jump to ${b.label} (${formatTimeDisplay(b.timeSec)})`}
                  className="inline-flex items-center gap-1.5 text-left cursor-pointer hover:text-[#2563EB] dark:hover:text-[#60A5FA] transition-colors"
                >
                  <span className="font-medium max-w-[140px] truncate">{b.label}</span>
                  <span className="font-mono-tabular text-[10px] text-[#5C5952] dark:text-[#A39E93]">
                    {formatTimeDisplay(b.timeSec)}
                  </span>
                </button>
                {onUpdateBookmark && (
                  <button
                    type="button"
                    onClick={() => startEditingBookmark(b)}
                    aria-label={`Rename bookmark ${b.label}`}
                    title="Rename bookmark"
                    className="p-0.5 rounded text-[#7A756C] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA] hover:bg-white/80 dark:hover:bg-[#32302A] cursor-pointer"
                  >
                    <Pencil className="w-2.5 h-2.5" />
                  </button>
                )}
                {onDeleteBookmark && (
                  <button
                    type="button"
                    onClick={() => onDeleteBookmark(b.id)}
                    aria-label={`Remove bookmark ${b.label}`}
                    title="Remove bookmark"
                    className="p-0.5 rounded text-[#7A756C] dark:text-[#A39E93] hover:text-[#DC2626] dark:hover:text-[#F87171] hover:bg-white/80 dark:hover:bg-[#32302A] cursor-pointer"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
