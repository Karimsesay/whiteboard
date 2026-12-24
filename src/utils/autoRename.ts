const CAMERA_OR_GENERIC_STEM_PATTERNS: RegExp[] = [
  /^(?:img|image|photo|pic|picture|dsc|dcim|pxl|mvimg|vid|snap|capture|scan|sketch|drawing|untitled|download|file|media|whatsapp\s*image|signal|telegram|facebook|fb_img|ig|saved|temp|tmp)[\s_-]*(?:\d+[\s_-]*)*$/i,
  /^(?:screen[\s_-]*shot|screenshot)[\s_-]*(?:of|from|on|at)?[\s\d._-]*(?:am|pm)?$/i,
  /^[0-9a-f]{8,}(?:-[0-9a-f]{4,}){0,4}$/i,
  /^\d[\d\s_-]*$/,
  /^(?:copy|new|edit|edited|final|v\d+|rev\d+)[\s\d_-]*$/i,
];

const SHORT_ACRONYMS = new Set(['ai', '2d', '3d', 'hd', '4k', 'ui', 'ux', 'fx', 'bgm', 'sfx']);
const LOWERCASE_WORDS = new Set(['a', 'an', 'and', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with']);

function toSmartTitleCase(raw: string): string {
  const words = raw
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '';

  return words
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (SHORT_ACRONYMS.has(lower)) {
        return lower.toUpperCase();
      }
      if (index > 0 && LOWERCASE_WORDS.has(lower)) {
        return lower;
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

function cleanRawFilenameStem(fileName: string): string {
  let stem = (fileName || '').replace(/\.[^.]+$/, '');

  // Strip common screenshot / messaging / timestamp noise
  stem = stem
    .replace(/^(?:whatsapp\s+image|screenshot|screen\s*shot)\s+\d{4}[-_.]\d{2}[-_.]\d{2}(?:\s+at\s+[\d.:_-]+(?:\s*(?:am|pm))?)?/i, '')
    .replace(/\(\d+\)\s*$/g, '')
    .replace(/(?:^|[\s_-])(?:20\d{2}[-_.]?\d{2}[-_.]?\d{2})(?:[\s_T-]\d{6,9})?/g, ' ')
    .replace(/(?:^|[\s_-])(?:v\d+|rev\d+|final|copy|edited)(?=$|[\s_-])/gi, ' ')
    .replace(/[_+.]+/g, ' ')
    .replace(/-+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip trailing standalone numeric camera indices (e.g. "sunset 0012" -> "sunset")
  const withoutTrailingIndex = stem.replace(/\s+\d{3,}$/, '').trim();
  if (withoutTrailingIndex.length >= 3) {
    stem = withoutTrailingIndex;
  }

  // Remove any leftover camera prefix words if nothing descriptive follows
  if (
    !stem ||
    stem.length < 2 ||
    CAMERA_OR_GENERIC_STEM_PATTERNS.some((rx) => rx.test(stem))
  ) {
    return '';
  }

  return toSmartTitleCase(stem).slice(0, 64).trim();
}

export function makeUniqueTitle(baseTitle: string, existingTitles: Iterable<string>): string {
  const taken = new Set<string>();
  for (const t of existingTitles) {
    const clean = (t || '').trim().toLowerCase();
    if (clean) taken.add(clean);
  }

  const trimmedBase = baseTitle.trim() || 'Drawing Sketch';
  const isGenericSeries =
    trimmedBase === 'Drawing Sketch' ||
    trimmedBase === 'Uploaded Picture' ||
    trimmedBase === 'Audio Track' ||
    trimmedBase === 'Voice Recording';

  if (!isGenericSeries && !taken.has(trimmedBase.toLowerCase())) {
    return trimmedBase;
  }

  let seq = 1;
  if (!isGenericSeries) {
    seq = 2;
  }
  while (true) {
    const candidate = `${trimmedBase} ${String(seq).padStart(2, '0')}`;
    if (!taken.has(candidate.toLowerCase())) {
      return candidate;
    }
    seq += 1;
  }
}

export function autoRenameUploadedFile(
  fileName: string,
  existingTitles: Iterable<string>,
  fallbackBase = 'Drawing Sketch'
): string {
  const cleaned = cleanRawFilenameStem(fileName);
  const base = cleaned || fallbackBase;
  return makeUniqueTitle(base, existingTitles);
}

export function autoRenameUploadedAudio(
  fileName: string,
  fallbackBase = 'Audio Track'
): string {
  const cleaned = cleanRawFilenameStem(fileName);
  return cleaned || fallbackBase;
}
