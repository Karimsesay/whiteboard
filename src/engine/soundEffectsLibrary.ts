import { ClickSfxId, MarkerSfxId, PageTurnSfxId } from '../types/studio';

export interface SfxPresetItem<T extends string> {
  id: T;
  label: string;
  category: 'marker' | 'page-turn' | 'click';
  desc: string;
  badge: string;
}

export const MARKER_SFX_LIBRARY: SfxPresetItem<MarkerSfxId>[] = [
  {
    id: 'marker-chisel',
    label: 'Dry-Erase Chisel Marker',
    category: 'marker',
    desc: 'Authentic whiteboard felt squeak & glide',
    badge: 'Whiteboard',
  },
  {
    id: 'marker-fine',
    label: 'Fine-Tip Whiteboard Pen',
    category: 'marker',
    desc: 'Crisp smooth precision nib stroke',
    badge: 'Clean Nib',
  },
  {
    id: 'pencil',
    label: 'Graphite Sketch Pencil',
    category: 'marker',
    desc: 'Natural paper grain & graphite tooth',
    badge: 'Sketchbook',
  },
  {
    id: 'chalk',
    label: 'Chalkboard Stick',
    category: 'marker',
    desc: 'Textured dusty slate chalk friction',
    badge: 'Chalk',
  },
  {
    id: 'brush',
    label: 'Soft Studio Brush',
    category: 'marker',
    desc: 'Smooth wet bristle color wash sweep',
    badge: 'Paint',
  },
  {
    id: 'agent',
    label: 'Agent Movie Soundscape',
    category: 'marker',
    desc: 'Spy thriller pulse blended with stylus foley',
    badge: 'Cinematic',
  },
];

export const PAGE_TURN_SFX_LIBRARY: SfxPresetItem<PageTurnSfxId>[] = [
  {
    id: 'page-crisp',
    label: 'Crisp Ledger Page Flip',
    category: 'page-turn',
    desc: 'Bright layered paper flip between scenes',
    badge: 'Paper',
  },
  {
    id: 'page-heavy',
    label: 'Heavy Sketchbook Turn',
    category: 'page-turn',
    desc: 'Warm thick cardstock folio turn',
    badge: 'Ledger',
  },
  {
    id: 'page-quick',
    label: 'Quick Shorts Swipe',
    category: 'page-turn',
    desc: 'Snappy vertical swipe whoosh',
    badge: 'Fast',
  },
];

export const CLICK_SFX_LIBRARY: SfxPresetItem<ClickSfxId>[] = [
  {
    id: 'click-marker-cap',
    label: 'Marker Cap Snap',
    category: 'click',
    desc: 'Tactile dry-erase marker cap click',
    badge: 'Cap',
  },
  {
    id: 'click-pop',
    label: 'Pop-up Bubble Click',
    category: 'click',
    desc: 'Friendly crisp pop for callouts & cards',
    badge: 'Pop',
  },
  {
    id: 'click-mechanical',
    label: 'Studio Pen Click',
    category: 'click',
    desc: 'Sharp retractable drafting pen click',
    badge: 'Pen',
  },
];

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Pure DSP generator for Page Turn sound effects (suitable for both live AudioContext & offline export mixing).
 */
export function synthesizePageTurnSamples(preset: PageTurnSfxId, sampleRate: number): Float32Array {
  if (preset === 'none') return new Float32Array(0);
  const durSec = preset === 'page-quick' ? 0.34 : preset === 'page-heavy' ? 0.56 : 0.45;
  const len = Math.max(1, Math.floor(durSec * sampleRate));
  const out = new Float32Array(len);
  const rand = createMulberry32(preset === 'page-heavy' ? 3091 : preset === 'page-quick' ? 7713 : 5129);

  let lp1 = 0;
  let lp2 = 0;
  let hpPrev = 0;
  let hpInPrev = 0;

  for (let i = 0; i < len; i++) {
    const t = i / len;
    const white = rand() * 2 - 1;

    // Sweeping air-friction curve for turning paper
    const arch1 = Math.sin(Math.PI * Math.pow(t, 0.85));
    const flutter = 0.72 + 0.28 * Math.sin(t * Math.PI * (preset === 'page-heavy' ? 7 : 11));
    const snapTime = preset === 'page-quick' ? 0.62 : 0.74;
    const snapDist = Math.abs(t - snapTime);
    const snapEnv = snapDist < 0.09 ? Math.exp(-snapDist * 55) * 0.95 : 0;

    // Bandpass noise shaping via simple cascaded filters
    const cutoff = preset === 'page-heavy' ? 0.14 : preset === 'page-quick' ? 0.34 : 0.24;
    lp1 += (white - lp1) * (cutoff + t * 0.18);
    lp2 += (lp1 - lp2) * 0.22;
    const hpOut = 0.88 * (hpPrev + lp1 - hpInPrev);
    hpInPrev = lp1;
    hpPrev = hpOut;

    // Soft paper settle thump near end of flip
    const thumpEnv = t > 0.68 && t < 0.94 ? Math.exp(-(t - 0.68) * 18) : 0;
    const thumpTone = Math.sin(2 * Math.PI * (preset === 'page-heavy' ? 98 : 132) * (i / sampleRate)) * thumpEnv * 0.22;

    const swoosh = (hpOut * 0.75 + lp2 * 0.35) * arch1 * flutter;
    const snapCrack = lp1 * snapEnv * 0.68;
    const fadeOut = t > 0.88 ? Math.max(0, (1 - t) / 0.12) : 1;

    out[i] = Math.max(-0.92, Math.min(0.92, (swoosh * 0.8 + snapCrack + thumpTone) * fadeOut));
  }
  return out;
}

/**
 * Pure DSP generator for Click / Marker Cap / Bubble Pop sound effects.
 */
export function synthesizeClickSamples(preset: ClickSfxId, sampleRate: number): Float32Array {
  if (preset === 'none') return new Float32Array(0);
  const durSec = preset === 'click-pop' ? 0.13 : 0.085;
  const len = Math.max(1, Math.floor(durSec * sampleRate));
  const out = new Float32Array(len);
  const rand = createMulberry32(preset === 'click-mechanical' ? 9182 : preset === 'click-pop' ? 4412 : 2048);

  let prev = 0;
  for (let i = 0; i < len; i++) {
    const tSec = i / sampleRate;
    const tNorm = i / len;
    const noise = rand() * 2 - 1;
    prev = prev * 0.45 + noise * 0.55;

    if (preset === 'click-pop') {
      // Pitch-rising clean bubble pop
      const freq = 420 + tNorm * 580;
      const env = Math.exp(-tSec * 42) * Math.min(1, tSec / 0.0025);
      const tone = Math.sin(2 * Math.PI * freq * tSec) * 0.75 + Math.sin(4 * Math.PI * freq * tSec) * 0.2;
      out[i] = Math.max(-0.9, Math.min(0.9, (tone + prev * 0.12) * env * 0.85));
    } else if (preset === 'click-mechanical') {
      // Two-stage crisp metallic spring click (down + release micro-click)
      const env1 = Math.exp(-tSec * 145);
      const env2 = tSec > 0.022 ? Math.exp(-(tSec - 0.022) * 165) * 0.72 : 0;
      const ping1 = Math.sin(2 * Math.PI * 2450 * tSec) * 0.55 + prev * 0.55;
      const ping2 = Math.sin(2 * Math.PI * 3150 * Math.max(0, tSec - 0.022)) * 0.55 + noise * 0.45;
      out[i] = Math.max(-0.9, Math.min(0.9, (ping1 * env1 + ping2 * env2) * 0.78));
    } else {
      // click-marker-cap: hollow plastic snap + warm body thud
      const envSnap = Math.exp(-tSec * 120);
      const envBody = Math.exp(-tSec * 72);
      const plastic = Math.sin(2 * Math.PI * 1680 * tSec) * 0.48 + Math.sin(2 * Math.PI * 2920 * tSec) * 0.34;
      const hollow = Math.sin(2 * Math.PI * 390 * tSec) * 0.42;
      out[i] = Math.max(-0.9, Math.min(0.9, (plastic * envSnap + hollow * envBody + prev * envSnap * 0.4) * 0.82));
    }
  }
  return out;
}

/**
 * Generates an audition sample buffer for whiteboard marker / pencil / chalk / brush SFX preview.
 */
export function synthesizeMarkerPreviewSamples(preset: MarkerSfxId, sampleRate: number): Float32Array {
  const durSec = 0.85;
  const len = Math.max(1, Math.floor(durSec * sampleRate));
  const out = new Float32Array(len);
  const rand = createMulberry32(8831);

  const centerHz =
    preset === 'marker-chisel'
      ? 1120
      : preset === 'marker-fine'
      ? 1580
      : preset === 'pencil'
      ? 1850
      : preset === 'chalk'
      ? 2350
      : preset === 'brush'
      ? 620
      : 1950;

  let lp = 0;
  let hp = 0;
  let prevIn = 0;

  for (let i = 0; i < len; i++) {
    const tSec = i / sampleRate;
    const tNorm = i / len;
    // Two swift drawing strokes in the preview
    const stroke1 = tNorm < 0.46 ? Math.sin((tNorm / 0.46) * Math.PI) : 0;
    const stroke2 = tNorm > 0.52 ? Math.sin(((tNorm - 0.52) / 0.48) * Math.PI) : 0;
    const env = Math.max(stroke1, stroke2);

    const white = rand() * 2 - 1;
    const alpha = Math.min(0.85, (2 * Math.PI * centerHz) / sampleRate);
    lp += (white - lp) * alpha;
    hp = 0.84 * (hp + lp - prevIn);
    prevIn = lp;

    let squeak = 0;
    if (preset === 'marker-chisel' || preset === 'marker-fine') {
      const sqFreq = preset === 'marker-chisel' ? 2350 + Math.sin(tSec * 24) * 180 : 2880;
      squeak = Math.sin(2 * Math.PI * sqFreq * tSec) * 0.14 * env;
    } else if (preset === 'agent') {
      squeak =
        Math.sin(2 * Math.PI * 82.41 * tSec) * 0.35 +
        Math.sin(2 * Math.PI * 164.81 * tSec) * Math.exp(-(tSec % 0.28) * 6) * 0.22;
    }

    const grain = (hp * 0.85 + lp * 0.25) * env * 0.58;
    out[i] = Math.max(-0.92, Math.min(0.92, grain + squeak));
  }
  return out;
}

let sharedSfxCtx: AudioContext | null = null;

function getSfxAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedSfxCtx || sharedSfxCtx.state === 'closed') {
    sharedSfxCtx = new AudioCtx();
  }
  if (sharedSfxCtx.state === 'suspended') {
    void sharedSfxCtx.resume().catch(() => {});
  }
  return sharedSfxCtx;
}

function playFloatSamples(samples: Float32Array, volume: number): void {
  if (samples.length === 0 || volume <= 0.005) return;
  const ctx = getSfxAudioContext();
  if (!ctx) return;

  try {
    const buf = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buf.getChannelData(0).set(samples);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    gain.gain.value = Math.max(0, Math.min(1, volume)) * 0.85;
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start();
  } catch {
    // Ignore browser audio autoplay blocks
  }
}

export function playPageTurnSfx(preset: PageTurnSfxId, volume: number): void {
  const ctx = getSfxAudioContext();
  if (!ctx || preset === 'none') return;
  playFloatSamples(synthesizePageTurnSamples(preset, ctx.sampleRate), volume);
}

export function playClickSfx(preset: ClickSfxId, volume: number): void {
  const ctx = getSfxAudioContext();
  if (!ctx || preset === 'none') return;
  playFloatSamples(synthesizeClickSamples(preset, ctx.sampleRate), volume);
}

export function playMarkerSfxPreview(preset: MarkerSfxId, volume: number): void {
  const ctx = getSfxAudioContext();
  if (!ctx) return;
  playFloatSamples(synthesizeMarkerPreviewSamples(preset, ctx.sampleRate), volume);
}
