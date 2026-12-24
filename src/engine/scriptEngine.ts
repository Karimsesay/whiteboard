import {
  DrawingSettings,
  ScriptAfterReadMode,
  ScriptCue,
  ScriptFontFamily,
  ScriptFontTone,
  ScriptHighlightMode,
  ScriptSettings,
  ScriptTransitionStyle,
  SurfaceStyle,
} from '../types/studio';

export const DEFAULT_SCRIPT_SETTINGS: ScriptSettings = {
  text: '',
  showCaptions: true,
  captionPosition: 'bottom',
  captionStyle: 'card',
  fontSize: 'md',
  fontScale: 1,
  fontFamily: 'sans',
  fontTone: 'bold',
  textColor: 'auto',
  bgColor: 'auto',
  transition: 'fade',
  transitionDuration: 0.35,
  afterReadMode: 'move',
  timingMode: 'full',
  startTimeSec: 0,
  readAloud: false,
  voiceUri: 'auto',
  voiceRate: 1,
  voicePitch: 1,
  highlightMode: 'word-pop',
  highlightColor: '#FACC15',
};

export interface ScriptTimingOptions {
  script?: ScriptSettings;
  sketchEndSec?: number;
}

const TS_LINE_REGEX = /^\[?((?:\d{1,2}:)?\d{1,2}(?:\.\d+)?s?)\]?[\s\-–|]+(.+)$/i;

function parseTimestampToken(raw: string): number | null {
  const clean = raw.trim().toLowerCase().replace(/s$/, '');
  if (clean.includes(':')) {
    const parts = clean.split(':').map((p) => Number(p));
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return null;
  }
  const sec = Number(clean);
  return Number.isFinite(sec) && sec >= 0 ? sec : null;
}

export function formatScriptBracketTimestamp(sec: number): string {
  const clamped = Math.max(0, sec);
  const mins = Math.floor(clamped / 60);
  const rem = clamped - mins * 60;
  const rounded = Math.round(rem * 10) / 10;
  const whole = Math.floor(rounded);
  const tenths = Math.round((rounded - whole) * 10);
  const secPad = String(whole).padStart(2, '0');
  return tenths > 0 ? `${mins}:${secPad}.${tenths}` : `${mins}:${secPad}`;
}

export function resolveScriptTimeWindow(
  script: ScriptSettings | undefined,
  totalDuration: number,
  sketchEndSec?: number
): { startSec: number; endSec: number } {
  const dur = Math.max(0.5, totalDuration);
  const mode = script?.timingMode || 'full';

  if (mode === 'sketch') {
    const sketchEnd =
      typeof sketchEndSec === 'number' && sketchEndSec > 0.5
        ? Math.min(dur, sketchEndSec)
        : dur * 0.55;
    const startSec = Math.max(0, Math.min(sketchEnd - 0.4, script?.startTimeSec ?? 0));
    return {
      startSec: Number(startSec.toFixed(2)),
      endSec: Number(Math.max(startSec + 0.5, sketchEnd).toFixed(2)),
    };
  }

  if (mode === 'custom') {
    const startSec = Math.max(0, Math.min(dur - 0.5, script?.startTimeSec ?? 0));
    const rawEnd =
      typeof script?.endTimeSec === 'number' && script.endTimeSec > startSec + 0.4
        ? script.endTimeSec
        : dur;
    return {
      startSec: Number(startSec.toFixed(2)),
      endSec: Number(Math.min(dur, Math.max(startSec + 0.5, rawEnd)).toFixed(2)),
    };
  }

  const startSec = Math.max(0, Math.min(dur - 0.5, script?.startTimeSec ?? 0));
  return {
    startSec: Number(startSec.toFixed(2)),
    endSec: Number(dur.toFixed(2)),
  };
}

function splitLongLine(line: string): string[] {
  const trimmed = line.trim();
  if (!trimmed) return [];
  if (trimmed.length <= 140) return [trimmed];
  const sentences = trimmed
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return sentences.length > 0 ? sentences : [trimmed];
}

export function countScriptWords(rawText: string): number {
  const clean = rawText
    .replace(/\[?\b\d{1,2}:\d{2}(?:\.\d+)?\b\]?/g, ' ')
    .trim();
  if (!clean) return 0;
  return clean.split(/\s+/).filter(Boolean).length;
}

export function estimateScriptReadingDurationSec(rawText: string, wpm = 145): number {
  const words = countScriptWords(rawText);
  if (words === 0) return 0;
  return Math.max(4, Math.min(600, Math.round((words / wpm) * 60)));
}

export function hasManualScriptTimestamps(rawText: string): boolean {
  const rawLines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  return rawLines.some((line) => {
    const m = TS_LINE_REGEX.exec(line);
    return Boolean(m && parseTimestampToken(m[1]) !== null && m[2].trim());
  });
}

export function stripScriptTimestamps(rawText: string): string {
  return rawText
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return '';
      const m = TS_LINE_REGEX.exec(trimmed);
      if (m && parseTimestampToken(m[1]) !== null && m[2].trim()) {
        return m[2].trim();
      }
      return trimmed;
    })
    .filter(Boolean)
    .join('\n');
}

export function parseScriptToCues(
  rawText: string,
  totalDuration: number,
  options?: ScriptTimingOptions
): ScriptCue[] {
  const dur = Math.max(0.5, totalDuration);
  const { startSec: winStart, endSec: winEnd } = resolveScriptTimeWindow(
    options?.script,
    dur,
    options?.sketchEndSec
  );

  const rawLines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (rawLines.length === 0) return [];

  const parsedEntries: Array<{ text: string; explicitStart: number | null }> = [];

  for (const line of rawLines) {
    const match = TS_LINE_REGEX.exec(line);
    if (match) {
      const ts = parseTimestampToken(match[1]);
      if (ts !== null && match[2].trim()) {
        parsedEntries.push({ text: match[2].trim(), explicitStart: ts });
        continue;
      }
    }
    for (const part of splitLongLine(line)) {
      parsedEntries.push({ text: part, explicitStart: null });
    }
  }

  if (parsedEntries.length === 0) return [];

  const hasExplicit = parsedEntries.some((e) => e.explicitStart !== null);
  if (hasExplicit) {
    const cues: ScriptCue[] = [];
    let lastTime = winStart;
    for (let i = 0; i < parsedEntries.length; i++) {
      const entry = parsedEntries[i];
      const start =
        entry.explicitStart !== null
          ? Math.max(0, Math.min(dur - 0.1, entry.explicitStart))
          : lastTime;
      const clampedStart = Math.max(lastTime, start);
      lastTime = clampedStart;
      cues.push({
        id: `cue-${i}`,
        text: entry.text,
        startTime: Number(clampedStart.toFixed(3)),
        endTime: Math.max(clampedStart + 0.2, winEnd),
      });
    }
    for (let i = 0; i < cues.length - 1; i++) {
      const nextStart = cues[i + 1].startTime;
      if (nextStart > cues[i].startTime) {
        cues[i].endTime = nextStart;
      } else {
        // Divide tied block cleanly before the next distinct timestamp
        let j = i + 1;
        while (j < cues.length && cues[j].startTime <= cues[i].startTime) {
          j++;
        }
        const blockEnd = j < cues.length ? cues[j].startTime : Math.max(cues[i].startTime + 0.5, winEnd);
        const count = j - i;
        const span = Math.max(0.25, blockEnd - cues[i].startTime);
        for (let k = 0; k < count; k++) {
          cues[i + k].startTime = Number((cues[i].startTime + (span * k) / count).toFixed(3));
          cues[i + k].endTime = Number((cues[i].startTime + (span * (k + 1)) / count).toFixed(3));
        }
        i = j - 1;
      }
    }
    return cues;
  }

  // Automatic word-weighted timing across [winStart, winEnd]
  const weights = parsedEntries.map((e) => Math.max(2, e.text.split(/\s+/).filter(Boolean).length));
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  const windowSpan = Math.max(0.5, winEnd - winStart);
  let cursor = winStart;

  return parsedEntries.map((entry, idx) => {
    const startTime = cursor;
    const portion = (weights[idx] / Math.max(1, totalWeight)) * windowSpan;
    const endTime = idx === parsedEntries.length - 1 ? winEnd : Math.min(winEnd, cursor + portion);
    cursor = endTime;
    return {
      id: `cue-${idx}`,
      text: entry.text,
      startTime: Number(startTime.toFixed(3)),
      endTime: Number(endTime.toFixed(3)),
    };
  });
}

export function updateScriptCueTimestamp(
  rawText: string,
  cueIndex: number,
  newStartSec: number,
  totalDuration: number,
  options?: ScriptTimingOptions
): string {
  const cues = parseScriptToCues(rawText, totalDuration, options);
  if (cueIndex < 0 || cueIndex >= cues.length) return rawText;

  const maxTime = Math.max(0.2, totalDuration - 0.2);
  const clampedNew = Math.max(0, Math.min(maxTime, Number(newStartSec.toFixed(1))));
  const starts = cues.map((c) => c.startTime);
  starts[cueIndex] = clampedNew;

  // Keep preceding & following cues monotonically ordered with at least 0.2s spacing
  for (let i = cueIndex - 1; i >= 0; i--) {
    if (starts[i] > starts[i + 1] - 0.2) {
      starts[i] = Math.max(0, Number((starts[i + 1] - 0.2).toFixed(1)));
    }
  }
  for (let i = cueIndex + 1; i < starts.length; i++) {
    if (starts[i] < starts[i - 1] + 0.2) {
      starts[i] = Math.min(maxTime, Number((starts[i - 1] + 0.2).toFixed(1)));
    }
  }

  return cues
    .map((cue, idx) => `[${formatScriptBracketTimestamp(starts[idx])}] ${cue.text}`)
    .join('\n');
}

export function getActiveScriptCue(
  cues: ScriptCue[],
  timeSec: number,
  options?: {
    afterReadMode?: ScriptAfterReadMode;
    hiddenCueIds?: ReadonlySet<string>;
  }
): ScriptCue | null {
  if (cues.length === 0) return null;
  const afterReadMode: ScriptAfterReadMode = options?.afterReadMode || 'move';
  const hiddenCueIds = options?.hiddenCueIds;

  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    const isLast = i === cues.length - 1;
    const isActive = isLast
      ? afterReadMode === 'hide'
        ? timeSec >= cue.startTime && timeSec < cue.endTime
        : timeSec >= cue.startTime && timeSec <= cue.endTime + 0.65
      : timeSec >= cue.startTime && timeSec < cue.endTime;

    if (isActive) {
      if (hiddenCueIds && hiddenCueIds.has(cue.id)) {
        return null;
      }
      return cue;
    }
  }
  return null;
}

function formatSrtTimestamp(sec: number): string {
  const clamped = Math.max(0, sec);
  const hours = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = Math.floor(clamped % 60);
  const ms = Math.round((clamped - Math.floor(clamped)) * 1000);
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(
    2,
    '0'
  )},${String(ms).padStart(3, '0')}`;
}

export function buildScriptSrt(cues: ScriptCue[]): string {
  return cues
    .map(
      (cue, idx) =>
        `${idx + 1}\n${formatSrtTimestamp(cue.startTime)} --> ${formatSrtTimestamp(
          Math.max(cue.startTime + 0.25, cue.endTime)
        )}\n${cue.text}\n`
    )
    .join('\n');
}

function wrapCaptionText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length >= maxLines - 1) {
        const remaining = [current, ...words.slice(i + 1)].join(' ');
        let clipped = remaining;
        while (clipped.length > 4 && ctx.measureText(`${clipped}...`).width > maxWidth) {
          clipped = clipped.slice(0, -1).trimEnd();
        }
        lines.push(clipped === remaining ? remaining : `${clipped}...`);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines;
}

function isDarkHex(hex?: string): boolean {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return false;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 < 128;
}

function hexToRgba(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function resolveCaptionFontStack(family: ScriptFontFamily = 'sans'): string {
  switch (family) {
    case 'serif':
      return '"Lora", Georgia, "Times New Roman", serif';
    case 'handwritten':
      return '"Caveat", "Comic Sans MS", "Bradley Hand", "Segoe Print", cursive';
    case 'mono':
      return '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    default:
      return '"Plus Jakarta Sans", "DM Sans", ui-sans-serif, system-ui, sans-serif';
  }
}

function buildCaptionCanvasFont(
  fontSize: number,
  family: ScriptFontFamily = 'sans',
  tone: ScriptFontTone = 'bold'
): string {
  const stack = resolveCaptionFontStack(family);
  const prefix =
    tone === 'italic' ? 'italic 600' : tone === 'regular' ? '500' : '700';
  return `${prefix} ${fontSize}px ${stack}`;
}

function easeOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 3);
}

function easeOutBack(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(clamped - 1, 3) + c1 * Math.pow(clamped - 1, 2);
}

export interface ScriptRenderOptions {
  previewReveal?: boolean;
  hiddenCueIds?: ReadonlySet<string>;
}

export function drawScriptCaptionOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  surface: SurfaceStyle,
  settings: DrawingSettings,
  script: ScriptSettings | undefined,
  cues: ScriptCue[],
  timeSec: number,
  customBgHex?: string,
  renderOptions?: ScriptRenderOptions
): void {
  if (!script || !script.showCaptions || cues.length === 0) return;
  const afterReadMode: ScriptAfterReadMode = script.afterReadMode || 'move';
  const cue = getActiveScriptCue(cues, timeSec, {
    afterReadMode,
    hiddenCueIds: renderOptions?.hiddenCueIds,
  });
  if (!cue) return;

  const baseScale =
    script.fontSize === 'sm'
      ? 0.024
      : script.fontSize === 'lg'
      ? 0.039
      : script.fontSize === 'xl'
      ? 0.048
      : 0.031;
  const userScale = Math.max(0.7, Math.min(1.6, script.fontScale ?? 1));
  const family: ScriptFontFamily = script.fontFamily || 'sans';
  const tone: ScriptFontTone = script.fontTone || 'bold';
  const familyAdjust = family === 'handwritten' ? 1.18 : family === 'mono' ? 0.94 : 1;
  const fontSize = Math.max(12, Math.min(68, Math.round(width * baseScale * userScale * familyAdjust)));
  const lineHeight = Math.round(fontSize * 1.3);

  ctx.save();
  ctx.font = buildCaptionCanvasFont(fontSize, family, tone);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const maxTextWidth = Math.max(
    160,
    Math.round(width * (script.captionStyle === 'banner' ? 0.88 : 0.8))
  );
  const lines = wrapCaptionText(ctx, cue.text, maxTextWidth, 3);
  if (lines.length === 0) {
    ctx.restore();
    return;
  }

  let widestLine = 0;
  const lineWidths = lines.map((line) => {
    const w = ctx.measureText(line).width;
    widestLine = Math.max(widestLine, w);
    return w;
  });

  const isPill = script.captionStyle === 'pill';
  const isBanner = script.captionStyle === 'banner';
  const padX = Math.round(fontSize * (isPill ? 1.15 : 0.85));
  const padY = Math.round(fontSize * (isPill ? 0.4 : 0.48));
  const boxW = isBanner
    ? width
    : Math.min(Math.round(width * 0.92), Math.round(widestLine + padX * 2));
  const boxH = lines.length * lineHeight + padY * 2;
  const marginY = isBanner ? 0 : Math.max(16, Math.round(height * 0.045));
  const boxX = isBanner ? 0 : Math.round((width - boxW) / 2);
  const boxY =
    script.captionPosition === 'top' ? marginY : Math.max(marginY, height - marginY - boxH);

  // Transition progress
  const transition: ScriptTransitionStyle = script.transition || 'fade';
  const cueDur = Math.max(0.25, cue.endTime - cue.startTime);
  const reqDur = Math.max(0.15, Math.min(1.2, script.transitionDuration ?? 0.35));
  const elapsed = Math.max(0, timeSec - cue.startTime);
  const isStaticAtCueStart =
    Boolean(renderOptions?.previewReveal) && transition !== 'none' && elapsed < 0.005;

  const isLastCue = cues[cues.length - 1]?.id === cue.id;
  const effectiveEnd =
    afterReadMode === 'hide' ? cue.endTime : isLastCue ? cue.endTime + 0.65 : cue.endTime;
  const remaining = Math.max(0, effectiveEnd - timeSec);

  let outT = 1;
  let afterReadShiftY = 0;
  if (!isStaticAtCueStart) {
    if (afterReadMode === 'move') {
      const moveOutDur = isLastCue
        ? 0.65
        : Math.min(Math.max(0.26, reqDur * 0.85), cueDur * 0.28);
      if (moveOutDur > 0.001 && remaining < moveOutDur) {
        const moveEased = easeOutCubic(1 - remaining / moveOutDur);
        afterReadShiftY = -Math.round(Math.max(18, fontSize * 1.45) * moveEased);
        outT = 1 - moveEased;
      }
    } else if (transition !== 'none') {
      const exitDur = Math.min(0.16, cueDur * 0.14);
      if (exitDur > 0.001 && remaining < exitDur) {
        outT = easeOutCubic(remaining / exitDur);
      }
    }
  }

  let inT = 1;
  if (transition !== 'none' && !isStaticAtCueStart) {
    if (transition === 'typewriter') {
      const typeDur = Math.min(cueDur * 0.78, Math.max(0.35, reqDur * 2.2));
      inT = Math.min(1, elapsed / Math.max(0.1, typeDur));
    } else {
      const inDur = Math.min(reqDur, cueDur * 0.55);
      inT = Math.min(1, elapsed / Math.max(0.05, inDur));
    }
  }

  if (afterReadShiftY !== 0) {
    ctx.translate(0, afterReadShiftY);
  }

  const baseAlpha = ctx.globalAlpha;
  if (transition === 'fade') {
    ctx.globalAlpha = baseAlpha * easeOutCubic(inT) * outT;
  } else if (transition === 'slide') {
    const eased = easeOutCubic(inT);
    const dir = script.captionPosition === 'top' ? -1 : 1;
    const slideDist = Math.round(Math.max(14, fontSize * 0.85));
    ctx.globalAlpha = baseAlpha * eased * outT;
    ctx.translate(0, (1 - eased) * slideDist * dir);
  } else if (transition === 'pop') {
    const eased = easeOutBack(inT);
    const scale = 0.82 + 0.18 * eased;
    const cx = boxX + boxW / 2;
    const cy = boxY + boxH / 2;
    ctx.globalAlpha = baseAlpha * Math.min(1, inT * 2.2) * outT;
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);
  } else if (transition === 'wipe') {
    const eased = easeOutCubic(inT);
    ctx.globalAlpha = baseAlpha * outT;
    ctx.beginPath();
    ctx.rect(boxX - 4, boxY - 8, (boxW + 8) * eased, boxH + 16);
    ctx.clip();
  } else if (transition === 'typewriter') {
    const boxIn = isStaticAtCueStart ? 1 : easeOutCubic(Math.min(1, inT * 3.5));
    ctx.globalAlpha = baseAlpha * boxIn * outT;
  } else {
    ctx.globalAlpha = baseAlpha * outT;
  }

  const isDarkSurface =
    surface === 'chalkboard' ||
    settings.style === 'blueprint' ||
    (surface === 'colour' && isDarkHex(customBgHex));

  const customTextHex =
    script.textColor && script.textColor !== 'auto' && /^#[0-9a-fA-F]{6}$/.test(script.textColor)
      ? script.textColor
      : null;
  const customBoxHex =
    script.bgColor && script.bgColor !== 'auto' && /^#[0-9a-fA-F]{6}$/.test(script.bgColor)
      ? script.bgColor
      : null;

  if (script.captionStyle === 'minimal') {
    const resolvedTextColor = customTextHex ?? (isDarkSurface ? '#FAF8F3' : '#1A1916');
    const isLightText = !isDarkHex(resolvedTextColor);
    ctx.shadowColor = isLightText ? 'rgba(0, 0, 0, 0.72)' : 'rgba(250, 248, 243, 0.95)';
    ctx.shadowBlur = Math.max(4, Math.round(fontSize * 0.25));
    ctx.fillStyle = resolvedTextColor;
  } else {
    const radius = isBanner
      ? 0
      : isPill
      ? Math.round(boxH / 2)
      : Math.min(18, Math.round(fontSize * 0.48));
    const isDarkBox = customBoxHex ? isDarkHex(customBoxHex) : !isDarkSurface;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, radius);
    ctx.fillStyle = customBoxHex
      ? hexToRgba(customBoxHex, isBanner ? 0.92 : 0.9)
      : isDarkSurface
      ? 'rgba(250, 248, 243, 0.92)'
      : 'rgba(26, 25, 22, 0.86)';
    ctx.fill();
    if (!isBanner) {
      ctx.lineWidth = Math.max(1, Math.round(fontSize * 0.05));
      ctx.strokeStyle = isDarkBox ? 'rgba(255, 255, 255, 0.16)' : 'rgba(26, 25, 22, 0.14)';
      ctx.stroke();
    }

    ctx.fillStyle = customTextHex ?? (isDarkBox ? '#FAF8F3' : '#1A1916');
  }

  const centerX = width / 2;
  const firstLineY = boxY + padY + lineHeight / 2;
  const highlightMode: ScriptHighlightMode = script.highlightMode || 'none';
  const rawHighlightHex =
    script.highlightColor && /^#[0-9a-fA-F]{6}$/.test(script.highlightColor)
      ? script.highlightColor
      : '#FACC15';
  const baseFillColor = ctx.fillStyle as string;

  if (transition === 'typewriter' && inT < 1 && !isStaticAtCueStart) {
    ctx.globalAlpha = baseAlpha * outT;
    const totalChars = lines.reduce((sum, l) => sum + l.length, 0);
    let charsRemaining = Math.max(1, Math.round(totalChars * inT));
    ctx.textAlign = 'left';

    for (let i = 0; i < lines.length; i++) {
      if (charsRemaining <= 0) break;
      const fullLine = lines[i];
      const sliceLen = Math.min(fullLine.length, charsRemaining);
      const partial = fullLine.slice(0, sliceLen);
      charsRemaining -= sliceLen;

      const startX = centerX - lineWidths[i] / 2;
      const y = firstLineY + i * lineHeight;
      ctx.fillText(partial, startX, y);

      const isActiveTypingLine = sliceLen < fullLine.length || charsRemaining === 0;
      if (isActiveTypingLine) {
        const caretX = startX + ctx.measureText(partial).width + Math.max(2, Math.round(fontSize * 0.08));
        const caretH = Math.round(fontSize * 0.9);
        const caretW = Math.max(2, Math.round(fontSize * 0.08));
        ctx.fillRect(caretX, y - caretH / 2, caretW, caretH);
      }
    }
  } else if (highlightMode === 'word-pop' || highlightMode === 'karaoke-box') {
    const lineWords = lines.map((l) => l.split(/\s+/).filter(Boolean));
    const totalWords = lineWords.reduce((sum, ws) => sum + ws.length, 0);
    if (totalWords === 0) {
      ctx.restore();
      return;
    }

    const cueProgress = Math.max(0, Math.min(0.999, elapsed / Math.max(0.25, cueDur * 0.92)));
    const activeWordGlobalIdx = Math.min(totalWords - 1, Math.floor(cueProgress * totalWords));
    const isLightHighlight = !isDarkHex(rawHighlightHex);
    const karaokeTextColor = isLightHighlight ? '#0F172A' : '#FFFFFF';
    const baseTextAlpha = ctx.globalAlpha;
    const savedShadowBlur = ctx.shadowBlur;
    const savedShadowColor = ctx.shadowColor;
    const spaceW = ctx.measureText(' ').width;

    ctx.textAlign = 'left';
    let runningIdx = 0;

    for (let i = 0; i < lineWords.length; i++) {
      const words = lineWords[i];
      const wordWidths = words.map((w) => ctx.measureText(w).width);
      const totalLineW =
        wordWidths.reduce((s, w) => s + w, 0) + Math.max(0, words.length - 1) * spaceW;
      let cursorX = centerX - totalLineW / 2;
      const y = firstLineY + i * lineHeight;

      for (let wIdx = 0; wIdx < words.length; wIdx++) {
        const word = words[wIdx];
        const ww = wordWidths[wIdx];
        const isCurrent = runningIdx === activeWordGlobalIdx;
        const isSpoken = runningIdx < activeWordGlobalIdx;

        if (isCurrent) {
          const wordCenterX = cursorX + ww / 2;
          ctx.save();
          ctx.translate(wordCenterX, y);
          const popScale = highlightMode === 'word-pop' ? 1.09 : 1.04;
          ctx.scale(popScale, popScale);
          ctx.textAlign = 'center';
          ctx.globalAlpha = baseTextAlpha;

          if (highlightMode === 'karaoke-box') {
            const pillPadX = Math.max(6, Math.round(fontSize * 0.24));
            const pillPadY = Math.max(3, Math.round(fontSize * 0.14));
            const pillH = fontSize + pillPadY * 2;
            const pillW = ww + pillPadX * 2;
            ctx.shadowBlur = 0;
            ctx.fillStyle = rawHighlightHex;
            ctx.beginPath();
            ctx.roundRect(-pillW / 2, -pillH / 2, pillW, pillH, Math.min(10, Math.round(fontSize * 0.28)));
            ctx.fill();
            ctx.fillStyle = karaokeTextColor;
            ctx.fillText(word, 0, 0);
          } else {
            ctx.fillStyle = rawHighlightHex;
            if (script.captionStyle === 'minimal') {
              ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
              ctx.shadowBlur = Math.max(6, Math.round(fontSize * 0.28));
            } else {
              ctx.lineWidth = Math.max(2, Math.round(fontSize * 0.08));
              ctx.strokeStyle = isLightHighlight ? 'rgba(15, 23, 42, 0.5)' : 'rgba(255, 255, 255, 0.25)';
              ctx.strokeText(word, 0, 0);
            }
            ctx.fillText(word, 0, 0);
          }
          ctx.restore();
        } else {
          ctx.shadowBlur = savedShadowBlur;
          ctx.shadowColor = savedShadowColor;
          ctx.fillStyle = baseFillColor;
          ctx.globalAlpha = baseTextAlpha * (isSpoken ? 1 : 0.72);
          ctx.fillText(word, cursorX, y);
        }

        cursorX += ww + spaceW;
        runningIdx++;
      }
    }
    ctx.globalAlpha = baseTextAlpha;
  } else {
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], centerX, firstLineY + i * lineHeight);
    }
  }

  ctx.restore();
}

export function buildStarterScript(title: string, subjectLabels: string[]): string {
  const cleanTitle = title.trim() || 'this illustration';
  const primary = subjectLabels[0]?.toLowerCase() || 'the main subject';
  const hasSecondary = subjectLabels.length > 1;
  return [
    `Welcome — let's bring ${cleanTitle} to life, stroke by stroke.`,
    `First, we sketch the key outlines of ${primary} to set the composition.`,
    hasSecondary
      ? `Next, we layer in the surrounding details to frame the scene.`
      : `Next, we build up the fine line details across the drawing.`,
    `Finally, rich color sweeps across the board to complete the artwork.`,
  ].join('\n');
}
