import {
  KidsAgeLevel,
  KidsCategory,
  KidsDrawingDifficulty,
  KidsDrawingStep,
  KidsTemplate,
} from './kidsTypes';

export interface KidsAnalyzedDrawingResult extends KidsTemplate {
  summary: string;
  sourceImageUrl: string;
}

/**
 * Downscales and normalizes any PNG, JPEG, WEBP, or SVG image data URL onto a crisp
 * max-768px white-backed JPEG so Gemini Vision inspects it quickly and reliably.
 */
export async function prepareImageForVisionAnalysis(imageUrl: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const natW = img.naturalWidth || 640;
      const natH = img.naturalHeight || 480;
      const maxDim = 768;
      const scale = Math.min(1, maxDim / Math.max(natW, natH));
      const w = Math.max(64, Math.round(natW * scale));
      const h = Math.max(64, Math.round(natH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Could not prepare image canvas.'));
        return;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', 0.86));
    };
    img.onerror = () => reject(new Error('Could not read the uploaded image.'));
    img.src = imageUrl;
  });
}

export async function analyzeKidsUploadedImage(
  imageUrl: string,
  ageLevel: KidsAgeLevel,
  titleHint?: string,
  drawingDifficulty: KidsDrawingDifficulty = 'simple'
): Promise<KidsAnalyzedDrawingResult> {
  const preparedDataUrl = await prepareImageForVisionAnalysis(imageUrl);

  const response = await fetch('/api/kids/analyze-drawing', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageDataUrl: preparedDataUrl,
      ageLevel,
      titleHint,
      drawingDifficulty,
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    title?: string;
    summary?: string;
    category?: KidsCategory;
    suggestedColors?: string[];
    funFacts?: string[];
    steps?: KidsDrawingStep[];
    error?: { code?: string; message?: string };
  };

  if (!response.ok) {
    throw new Error(
      payload?.error?.message || 'Could not look at this picture to build drawing steps.'
    );
  }

  const suggestedColors =
    Array.isArray(payload.suggestedColors) && payload.suggestedColors.length > 0
      ? payload.suggestedColors
      : ['#38BDF8', '#F97316', '#FACC15'];

  const steps = Array.isArray(payload.steps) ? payload.steps : [];
  if (steps.length === 0) {
    throw new Error('No simple drawing steps were found for this picture.');
  }

  const funFacts = Array.isArray(payload.funFacts)
    ? payload.funFacts.filter((f) => typeof f === 'string' && f.trim().length > 0)
    : undefined;

  const now = Date.now();
  return {
    id: `uploaded-${now.toString(36)}`,
    title: payload.title || titleHint || 'My Uploaded Picture',
    summary:
      payload.summary || 'Let us draw this picture together one simple shape at a time!',
    category: payload.category || 'characters',
    ageLevel,
    accentColor: suggestedColors[0] || '#2563EB',
    suggestedColors,
    steps,
    ...(funFacts && funFacts.length > 0 ? { funFacts } : {}),
    sourceImageUrl: imageUrl,
  };
}

export function buildKidScriptFromTemplate(
  template: Pick<KidsTemplate, 'title' | 'steps'>,
  summary?: string
): string {
  const lines: string[] = [];
  if (summary) {
    lines.push(summary);
  } else {
    lines.push(`Let's draw ${template.title} step by step!`);
  }
  template.steps.forEach((step, idx) => {
    lines.push(`Step ${idx + 1}: ${step.instruction} ${step.hint}`);
  });
  return lines.join('\n');
}
