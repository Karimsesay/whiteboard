import React, { useEffect, useMemo, useRef } from 'react';
import {
  Crosshair,
  Eye,
  Paintbrush,
  Palette,
  RotateCcw,
  SprayCan,
} from 'lucide-react';
import { OBJECT_PAINT_COLOR_SWATCHES } from '../data/samples';
import {
  AnimationStyle,
  ColorOrder,
  DrawingPlan,
  PaintTool,
  SubjectGroup,
} from '../types/studio';

interface ObjectColorPickerProps {
  paintTool: PaintTool;
  colorOrder: ColorOrder;
  drawingStyle: AnimationStyle;
  subjects: SubjectGroup[];
  plan?: DrawingPlan | null;
  objectColors: Record<string, string>;
  highlightedObjectId?: number | null;
  pickObjectOnCanvas?: boolean;
  onHighlightObject?: (subjectId: number | null) => void;
  onTogglePickObjectOnCanvas?: () => void;
  onPreviewObjectSpray?: (subjectId: number) => void;
  onAutoVaryColors?: () => void;
  onChangePaintTool: (tool: PaintTool) => void;
  onEnableSpraySequence?: () => void;
  onSetObjectColor: (subjectId: number, color: string | null) => void;
  onResetAllColors: () => void;
  compact?: boolean;
}

function buildObjectThumbnailUrl(
  plan: DrawingPlan,
  subj: SubjectGroup
): string | null {
  if (typeof document === 'undefined') return null;
  try {
    const thumbSize = 48;
    const pad = Math.max(6, Math.round(Math.max(plan.width, plan.height) * 0.012));
    const sx = Math.max(0, Math.floor(subj.bbox.minX - pad));
    const sy = Math.max(0, Math.floor(subj.bbox.minY - pad));
    const sw = Math.min(plan.width - sx, Math.max(12, Math.ceil(subj.bbox.maxX - subj.bbox.minX + pad * 2)));
    const sh = Math.min(plan.height - sy, Math.max(12, Math.ceil(subj.bbox.maxY - subj.bbox.minY + pad * 2)));

    const canvas = document.createElement('canvas');
    canvas.width = thumbSize;
    canvas.height = thumbSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, thumbSize, thumbSize);

    const scale = Math.min((thumbSize - 6) / sw, (thumbSize - 6) / sh);
    const dw = sw * scale;
    const dh = sh * scale;
    const dx = (thumbSize - dw) / 2;
    const dy = (thumbSize - dh) / 2;

    const colorSrc = subj.layerId === 'bg-0' ? plan.bgColorCanvas : plan.fgColorCanvas;
    const sketchSrc = subj.layerId === 'bg-0' ? plan.bgSketchCanvas : plan.fgSketchCanvas;

    if (colorSrc && colorSrc.width > 0 && colorSrc.height > 0) {
      ctx.drawImage(colorSrc, sx, sy, sw, sh, dx, dy, dw, dh);
    } else if (plan.sourceCanvas && plan.sourceCanvas.width > 0) {
      ctx.drawImage(plan.sourceCanvas, sx, sy, sw, sh, dx, dy, dw, dh);
    }
    if (sketchSrc && sketchSrc.width > 0 && sketchSrc.height > 0) {
      ctx.globalAlpha = 0.85;
      ctx.drawImage(sketchSrc, sx, sy, sw, sh, dx, dy, dw, dh);
      ctx.globalAlpha = 1;
    }

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

export const ObjectColorPicker: React.FC<ObjectColorPickerProps> = ({
  paintTool,
  colorOrder,
  drawingStyle,
  subjects,
  plan = null,
  objectColors,
  highlightedObjectId = null,
  pickObjectOnCanvas = false,
  onHighlightObject,
  onTogglePickObjectOnCanvas,
  onPreviewObjectSpray,
  onAutoVaryColors,
  onChangePaintTool,
  onEnableSpraySequence,
  onSetObjectColor,
  onResetAllColors,
  compact = false,
}) => {
  const cardRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const customCount = Object.values(objectColors).filter(
    (v) => v && /^#[0-9a-fA-F]{6}$/.test(v)
  ).length;
  const hasColorPhase = drawingStyle === 'colour' || drawingStyle === 'wash';
  const swatchList = compact
    ? OBJECT_PAINT_COLOR_SWATCHES.slice(1, 9)
    : OBJECT_PAINT_COLOR_SWATCHES.slice(1);

  const thumbnails = useMemo(() => {
    const map: Record<number, string | null> = {};
    if (!plan || subjects.length === 0) return map;
    for (const subj of subjects) {
      map[subj.id] = buildObjectThumbnailUrl(plan, subj);
    }
    return map;
  }, [plan, subjects]);

  useEffect(() => {
    if (highlightedObjectId === null) return;
    const node = cardRefs.current[highlightedObjectId];
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [highlightedObjectId]);

  return (
    <div className="p-3 rounded-xl border border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#1B1F28] flex flex-col gap-3">
      {/* Tool Switcher: Paint Brush vs Spray Paint Cup */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
            Painting Tool
          </span>
          <span className="text-[10px] text-[#5C5952] dark:text-[#9CA3AF]">
            After sketching
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onChangePaintTool('brush')}
            className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              paintTool === 'brush'
                ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/40 text-[#1E40AF] dark:text-blue-300'
                : 'border-[#DED8CC] dark:border-[#2E3440] bg-white dark:bg-[#14171D] text-[#1A1916] dark:text-zinc-200 hover:bg-[#F3F0E8] dark:hover:bg-[#232833]'
            }`}
          >
            <Paintbrush className="w-3.5 h-3.5" />
            <span>Brush</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onChangePaintTool('spray-cup');
              if (onEnableSpraySequence && (!hasColorPhase || colorOrder !== 'per-subject')) {
                onEnableSpraySequence();
              }
            }}
            className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              paintTool === 'spray-cup'
                ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/40 text-[#1E40AF] dark:text-blue-300'
                : 'border-[#DED8CC] dark:border-[#2E3440] bg-white dark:bg-[#14171D] text-[#1A1916] dark:text-zinc-200 hover:bg-[#F3F0E8] dark:hover:bg-[#232833]'
            }`}
          >
            <SprayCan className="w-3.5 h-3.5" />
            <span>Spray Paint Cup</span>
          </button>
        </div>

        {paintTool === 'spray-cup' && (!hasColorPhase || colorOrder !== 'per-subject') && onEnableSpraySequence && (
          <button
            type="button"
            onClick={onEnableSpraySequence}
            className="w-full py-1.5 px-2.5 rounded-lg bg-[#2563EB]/10 hover:bg-[#2563EB]/15 border border-[#2563EB]/30 text-[11px] font-medium text-[#1D4ED8] dark:text-blue-300 text-left cursor-pointer transition-colors"
          >
            Auto-set Full Color + Sketch-then-Spray each object
          </button>
        )}
      </div>

      {/* Per-Object Spray Color Selector */}
      <div className="flex flex-col gap-2 pt-2 border-t border-[#E6E0D4] dark:border-[#2A303C]">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[11px] font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
            {paintTool === 'spray-cup' ? 'Spray Color by Object' : 'Object Paint Colors'}
          </span>
          <div className="flex items-center gap-1.5">
            {subjects.length > 0 && onTogglePickObjectOnCanvas && (
              <button
                type="button"
                onClick={onTogglePickObjectOnCanvas}
                title="Click an object directly on the preview canvas to choose its spray color"
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-medium cursor-pointer transition-colors ${
                  pickObjectOnCanvas
                    ? 'border-[#2563EB] bg-[#2563EB] text-white'
                    : 'border-[#CFC9BC] dark:border-zinc-600 bg-white dark:bg-[#14171D] text-[#3B3832] dark:text-zinc-200 hover:bg-[#F3F0E8] dark:hover:bg-[#232833]'
                }`}
              >
                <Crosshair className="w-3 h-3" />
                <span>{pickObjectOnCanvas ? 'Picking…' : 'Pick'}</span>
              </button>
            )}
            {subjects.length >= 2 && onAutoVaryColors && (
              <button
                type="button"
                onClick={onAutoVaryColors}
                title="Assign a distinct vibrant spray color to each object"
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-[#CFC9BC] dark:border-zinc-600 bg-white dark:bg-[#14171D] text-[10px] font-medium text-[#3B3832] dark:text-zinc-200 hover:bg-[#F3F0E8] dark:hover:bg-[#232833] cursor-pointer transition-colors"
              >
                <Palette className="w-3 h-3" />
                <span>Vary</span>
              </button>
            )}
            {customCount > 0 && (
              <button
                type="button"
                onClick={onResetAllColors}
                className="inline-flex items-center gap-1 text-[10px] font-medium text-[#2563EB] dark:text-blue-400 hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset ({customCount})</span>
              </button>
            )}
          </div>
        </div>

        {pickObjectOnCanvas && (
          <p className="text-[10px] font-medium text-[#1D4ED8] dark:text-blue-300 bg-[#EFF6FF] dark:bg-blue-950/40 border border-[#BFDBFE] dark:border-blue-900/60 rounded-lg px-2 py-1 leading-snug">
            Click any object on the preview board to highlight it and select its spray color.
          </p>
        )}

        {subjects.length === 0 ? (
          <p className="text-[11px] text-[#6B665D] dark:text-[#9CA3AF] leading-snug">
            Objects appear here automatically once your drawing is analyzed.
          </p>
        ) : (
          <div className="flex flex-col gap-2 max-h-64 overflow-y-auto pr-0.5">
            {subjects.map((subj, idx) => {
              const rawHex = objectColors[String(subj.id)];
              const hasCustom = Boolean(rawHex && /^#[0-9a-fA-F]{6}$/.test(rawHex));
              const activeHex = hasCustom ? rawHex.toLowerCase() : null;
              const isHighlighted = highlightedObjectId === subj.id;
              const thumbUrl = thumbnails[subj.id];

              return (
                <div
                  key={subj.id}
                  ref={(el) => {
                    cardRefs.current[subj.id] = el;
                  }}
                  onMouseEnter={() => onHighlightObject?.(subj.id)}
                  onMouseLeave={() => {
                    if (!pickObjectOnCanvas) {
                      onHighlightObject?.(null);
                    }
                  }}
                  onClick={() => onHighlightObject?.(subj.id)}
                  className={`p-2 rounded-lg border transition-colors flex flex-col gap-1.5 ${
                    isHighlighted
                      ? 'border-[#2563EB] bg-[#EFF6FF]/60 dark:bg-blue-950/30 ring-1 ring-[#2563EB]/30'
                      : 'border-[#E5E0D5] dark:border-[#2A303C] bg-white dark:bg-[#14171D]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {/* Cropped Object Thumbnail */}
                      <div
                        className="relative w-9 h-9 rounded-md overflow-hidden shrink-0 border-2 bg-white"
                        style={{
                          borderColor: activeHex || (isHighlighted ? '#2563EB' : '#D6D1C5'),
                        }}
                      >
                        {thumbUrl ? (
                          <img
                            src={thumbUrl}
                            alt={subj.label || `Object ${idx + 1}`}
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[10px] font-bold text-[#6B665D]">
                            {idx + 1}
                          </div>
                        )}
                        <span
                          className="absolute top-0 left-0 px-1 text-[8px] font-bold leading-tight rounded-br text-white"
                          style={{
                            backgroundColor: activeHex || '#1A1916',
                          }}
                        >
                          {idx + 1}
                        </span>
                      </div>

                      <div className="flex flex-col min-w-0">
                        <span className="text-[11px] font-semibold text-[#1A1916] dark:text-zinc-100 truncate">
                          {subj.label || `Object ${idx + 1}`}
                        </span>
                        <span className="text-[10px] text-[#6B665D] dark:text-[#9CA3AF] flex items-center gap-1 truncate">
                          <span
                            className="w-2 h-2 rounded-full border border-black/15 inline-block shrink-0"
                            style={{
                              backgroundColor: activeHex || '#D4D0C7',
                              backgroundImage: activeHex
                                ? undefined
                                : 'linear-gradient(135deg, #f97316 0%, #3b82f6 50%, #10b981 100%)',
                            }}
                          />
                          <span>{activeHex ? activeHex.toUpperCase() : 'Original color'}</span>
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {onPreviewObjectSpray && (
                        <button
                          type="button"
                          title={`Jump preview to spray ${subj.label || `Object ${idx + 1}`}`}
                          aria-label={`Preview spray for ${subj.label || `Object ${idx + 1}`}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onHighlightObject?.(subj.id);
                            onPreviewObjectSpray(subj.id);
                          }}
                          className="w-6 h-6 rounded-md border border-[#CFC9BC] dark:border-zinc-600 bg-white dark:bg-[#1B1F28] text-[#3B3832] dark:text-zinc-200 hover:border-[#2563EB] hover:text-[#2563EB] inline-flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <Eye className="w-3 h-3" />
                        </button>
                      )}
                      <label
                        title="Pick custom spray color"
                        onClick={(e) => e.stopPropagation()}
                        className="relative w-6 h-6 rounded-md border border-[#CFC9BC] dark:border-zinc-600 overflow-hidden cursor-pointer shrink-0"
                        style={{
                          backgroundColor: activeHex || '#FFFFFF',
                          backgroundImage: activeHex
                            ? undefined
                            : 'conic-gradient(#ef4444, #f59e0b, #10b981, #3b82f6, #8b5cf6, #ef4444)',
                        }}
                      >
                        <input
                          type="color"
                          aria-label={`Custom spray color for ${subj.label || `Object ${idx + 1}`}`}
                          value={activeHex || '#3B82F6'}
                          onChange={(e) => onSetObjectColor(subj.id, e.target.value)}
                          className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                        />
                      </label>
                      {hasCustom && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSetObjectColor(subj.id, null);
                          }}
                          className="text-[10px] font-medium text-[#5C5952] dark:text-zinc-400 hover:text-[#1A1916] dark:hover:text-white cursor-pointer pl-0.5"
                        >
                          Orig
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center flex-wrap gap-1">
                    {swatchList.map((sw) => {
                      const selected = activeHex === sw.value.toLowerCase();
                      return (
                        <button
                          key={sw.id}
                          type="button"
                          title={sw.label}
                          aria-label={`${subj.label || `Object ${idx + 1}`}: ${sw.label}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSetObjectColor(subj.id, selected ? null : sw.value);
                          }}
                          className={`w-4 h-4 rounded-full border transition-transform cursor-pointer ${
                            selected
                              ? 'border-[#1A1916] dark:border-white scale-115 ring-1 ring-offset-1 ring-[#2563EB]'
                              : 'border-black/15 dark:border-white/15 hover:scale-110'
                          }`}
                          style={{ backgroundColor: sw.value }}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
