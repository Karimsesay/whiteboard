import { AnimationStyle } from '../types/studio';

export interface PromptDrawingResponse {
  title: string;
  narration: string;
  suggestedStyle: 'pencil' | 'colour';
  svgMarkup: string;
}

export interface GeneratedPromptArtwork {
  title: string;
  narration: string;
  suggestedStyle: AnimationStyle;
  imageDataUrl: string;
  width: number;
  height: number;
}

export async function rasterizeSvgToPngDataUrl(
  svgMarkup: string,
  width = 1024,
  height = 576
): Promise<string> {
  const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const objectUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not render generated vector illustration.'));
      el.src = objectUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function generateDrawingFromPrompt(opts: {
  prompt: string;
  stylePreference?: 'auto' | 'pencil' | 'colour';
}): Promise<GeneratedPromptArtwork> {
  const res = await fetch('/api/drawings/from-prompt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: opts.prompt,
      stylePreference: opts.stylePreference ?? 'auto',
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as
    | PromptDrawingResponse
    | { error?: { message?: string }; message?: string };

  if (!res.ok) {
    const errMsg =
      (payload as { error?: { message?: string }; message?: string })?.error?.message ||
      (payload as { message?: string })?.message ||
      'Unable to draw from this prompt right now.';
    throw new Error(errMsg);
  }

  const data = payload as PromptDrawingResponse;
  if (!data.svgMarkup) {
    throw new Error('No illustration data was returned.');
  }

  const width = 1024;
  const height = 576;
  const imageDataUrl = await rasterizeSvgToPngDataUrl(data.svgMarkup, width, height);

  return {
    title: data.title || 'Prompt Drawing',
    narration: data.narration || '',
    suggestedStyle: data.suggestedStyle === 'pencil' ? 'pencil' : 'colour',
    imageDataUrl,
    width,
    height,
  };
}
