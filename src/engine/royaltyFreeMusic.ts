export interface RoyaltyFreeTrackMeta {
  id: string;
  title: string;
  genre: string;
  mood: string;
  bpm: number;
  durationSec: number;
  accentColor: string;
  description: string;
}

export const ROYALTY_FREE_TRACKS: RoyaltyFreeTrackMeta[] = [
  {
    id: 'rf-lofi-sketch',
    title: 'Lo-Fi Sketchbook',
    genre: 'Lo-Fi Chill',
    mood: 'Relaxed & Warm',
    bpm: 84,
    durationSec: 11.43, // 4 bars at 84 BPM
    accentColor: '#2563EB',
    description: 'Mellow electric keys with soft brushed beat',
  },
  {
    id: 'rf-sunny-acoustic',
    title: 'Sunny Acoustic Pluck',
    genre: 'Acoustic Folk',
    mood: 'Bright & Friendly',
    bpm: 108,
    durationSec: 8.89, // 4 bars at 108 BPM
    accentColor: '#16A34A',
    description: 'Clean plucked strings & light studio shaker',
  },
  {
    id: 'rf-studio-piano',
    title: 'Warm Studio Piano',
    genre: 'Minimal Piano',
    mood: 'Calm Tutorial',
    bpm: 76,
    durationSec: 12.63, // 4 bars at 76 BPM
    accentColor: '#7C3AED',
    description: 'Soft felt piano arpeggios for easy focus',
  },
  {
    id: 'rf-shorts-groove',
    title: 'Upbeat Shorts Groove',
    genre: 'Upbeat Pop',
    mood: 'Energetic Shorts',
    bpm: 120,
    durationSec: 8.0, // 4 bars at 120 BPM
    accentColor: '#EA580C',
    description: 'Bouncy marimba hook, warm bass & snap pulse',
  },
  {
    id: 'rf-ambient-focus',
    title: 'Calm Ambient Focus',
    genre: 'Ambient Pad',
    mood: 'Airy & Peaceful',
    bpm: 72,
    durationSec: 13.33, // 4 bars at 72 BPM
    accentColor: '#0D9488',
    description: 'Floating studio pads & soft crystal chimes',
  },
  {
    id: 'rf-playful-class',
    title: 'Playful Art Class',
    genre: 'Light Playful',
    mood: 'Cheerful & Fun',
    bpm: 112,
    durationSec: 8.57, // 4 bars at 112 BPM
    accentColor: '#DB2777',
    description: 'Cheerful xylophone melody & warm bassline',
  },
];

const cachedTrackBlobs = new Map<string, Blob>();

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function encodeAudioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = length * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // 16-bit
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

function createNoiseBuffer(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const frameCount = Math.max(1, Math.floor(sampleRate * seconds));
  const buffer = ctx.createBuffer(1, frameCount, sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 0x1234567;
  for (let i = 0; i < frameCount; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }
  return buffer;
}

function scheduleTone(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  midi: number,
  startSec: number,
  durSec: number,
  peakGain: number,
  type: OscillatorType = 'triangle',
  attackSec = 0.02,
  filterFreq = 2600,
  pan = 0
) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(midiToFreq(midi), startSec);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(filterFreq, startSec);

  const gain = ctx.createGain();
  const safeAttack = Math.min(attackSec, durSec * 0.35);
  gain.gain.setValueAtTime(0.0001, startSec);
  gain.gain.linearRampToValueAtTime(peakGain, startSec + safeAttack);
  gain.gain.exponentialRampToValueAtTime(0.0001, startSec + Math.max(safeAttack + 0.05, durSec));

  const panner = ctx.createStereoPanner();
  panner.pan.setValueAtTime(pan, startSec);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(panner);
  panner.connect(dest);

  osc.start(startSec);
  osc.stop(startSec + durSec + 0.04);
}

function scheduleSoftKick(ctx: OfflineAudioContext, dest: AudioNode, startSec: number, level = 0.24) {
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(118, startSec);
  osc.frequency.exponentialRampToValueAtTime(44, startSec + 0.14);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, startSec);
  gain.gain.linearRampToValueAtTime(level, startSec + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, startSec + 0.19);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(startSec);
  osc.stop(startSec + 0.22);
}

function scheduleShaker(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  noiseBuffer: AudioBuffer,
  startSec: number,
  level = 0.04,
  highpass = 5200
) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;

  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(highpass, startSec);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, startSec);
  gain.gain.linearRampToValueAtTime(level, startSec + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, startSec + 0.055);

  src.connect(hp);
  hp.connect(gain);
  gain.connect(dest);
  src.start(startSec);
  src.stop(startSec + 0.07);
}

function scheduleBrushSnare(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  noiseBuffer: AudioBuffer,
  startSec: number,
  level = 0.075
) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(2200, startSec);
  bp.Q.setValueAtTime(1.1, startSec);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, startSec);
  gain.gain.linearRampToValueAtTime(level, startSec + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, startSec + 0.12);

  src.connect(bp);
  bp.connect(gain);
  gain.connect(dest);
  src.start(startSec);
  src.stop(startSec + 0.14);
}

export async function synthesizeRoyaltyFreeTrackBlob(trackId: string): Promise<Blob> {
  const cached = cachedTrackBlobs.get(trackId);
  if (cached) return cached;

  const meta = ROYALTY_FREE_TRACKS.find((t) => t.id === trackId) || ROYALTY_FREE_TRACKS[0];
  const sampleRate = 24000;
  const beatSec = 60 / meta.bpm;
  const bars = 4;
  const totalBeats = bars * 4;
  const durationSec = totalBeats * beatSec;
  const frameCount = Math.ceil(durationSec * sampleRate);

  const ctx = new OfflineAudioContext(2, frameCount, sampleRate);
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.86, 0);

  // Subtle master lowpass + fade edges (12ms) for click-free seamless looping
  const masterLp = ctx.createBiquadFilter();
  masterLp.type = 'lowpass';
  masterLp.frequency.setValueAtTime(6800, 0);

  const loopEnvelope = ctx.createGain();
  loopEnvelope.gain.setValueAtTime(0.001, 0);
  loopEnvelope.gain.linearRampToValueAtTime(1, 0.015);
  loopEnvelope.gain.setValueAtTime(1, Math.max(0.02, durationSec - 0.015));
  loopEnvelope.gain.linearRampToValueAtTime(0.001, durationSec);

  master.connect(masterLp);
  masterLp.connect(loopEnvelope);
  loopEnvelope.connect(ctx.destination);

  const noiseBuf = createNoiseBuffer(ctx, 0.2);

  if (meta.id === 'rf-lofi-sketch') {
    // Fmaj7 -> Em7 -> Dm7 -> Cmaj7 chill lofi electric keys
    const chords = [
      [53, 57, 60, 64],
      [52, 55, 59, 62],
      [50, 53, 57, 60],
      [48, 52, 55, 59],
    ];
    const bass = [41, 40, 38, 36];
    const leadPattern = [69, 72, 71, 67, 69, 65, 67, 64];

    for (let bar = 0; bar < bars; bar++) {
      const barStart = bar * 4 * beatSec;
      const chord = chords[bar];
      chord.forEach((n, idx) => {
        scheduleTone(ctx, master, n, barStart + idx * 0.02, 3.8 * beatSec, 0.065, 'sine', 0.06, 1500, idx % 2 === 0 ? -0.18 : 0.18);
      });
      scheduleTone(ctx, master, bass[bar], barStart, 1.8 * beatSec, 0.16, 'triangle', 0.02, 420, 0);
      scheduleTone(ctx, master, bass[bar], barStart + 2.5 * beatSec, 1.3 * beatSec, 0.13, 'triangle', 0.02, 420, 0);

      // Gentle dusty lofi beat
      scheduleSoftKick(ctx, master, barStart, 0.22);
      scheduleSoftKick(ctx, master, barStart + 2.5 * beatSec, 0.18);
      scheduleBrushSnare(ctx, master, noiseBuf, barStart + 1 * beatSec, 0.055);
      scheduleBrushSnare(ctx, master, noiseBuf, barStart + 3 * beatSec, 0.055);
      for (let sub = 0; sub < 8; sub++) {
        scheduleShaker(ctx, master, noiseBuf, barStart + sub * 0.5 * beatSec, sub % 2 === 0 ? 0.026 : 0.016, 4600);
      }

      // Sparse melodic sparkles
      scheduleTone(ctx, master, leadPattern[bar * 2], barStart + 1.5 * beatSec, 0.9 * beatSec, 0.055, 'sine', 0.03, 2200, 0.22);
      scheduleTone(ctx, master, leadPattern[bar * 2 + 1], barStart + 3.25 * beatSec, 0.65 * beatSec, 0.05, 'sine', 0.02, 2200, -0.2);
    }
  } else if (meta.id === 'rf-sunny-acoustic') {
    // C -> G -> Am -> F bright fingerpicking
    const chords = [
      [48, 55, 60, 64, 67],
      [43, 50, 55, 59, 62],
      [45, 52, 57, 60, 64],
      [41, 48, 53, 57, 60],
    ];
    for (let bar = 0; bar < bars; bar++) {
      const barStart = bar * 4 * beatSec;
      const c = chords[bar];
      const pickOrder = [0, 2, 3, 4, 1, 3, 4, 2];
      for (let step = 0; step < 8; step++) {
        const note = c[pickOrder[step]];
        const t = barStart + step * 0.5 * beatSec;
        scheduleTone(ctx, master, note, t, 0.95 * beatSec, step === 0 ? 0.13 : 0.085, 'triangle', 0.008, 2800, step % 2 === 0 ? -0.15 : 0.15);
      }
      scheduleSoftKick(ctx, master, barStart, 0.18);
      scheduleSoftKick(ctx, master, barStart + 2 * beatSec, 0.15);
      for (let sub = 0; sub < 8; sub++) {
        scheduleShaker(ctx, master, noiseBuf, barStart + sub * 0.5 * beatSec, sub % 2 === 1 ? 0.035 : 0.018, 5800);
      }
    }
  } else if (meta.id === 'rf-studio-piano') {
    // Warm felt piano Am7 - Fmaj7 - Cmaj7 - G6
    const chords = [
      [45, 52, 57, 60, 64],
      [41, 48, 53, 57, 60],
      [48, 55, 60, 64, 67],
      [43, 50, 55, 59, 64],
    ];
    const topMelody = [72, 71, 69, 67, 69, 72, 71, 67];
    for (let bar = 0; bar < bars; bar++) {
      const barStart = bar * 4 * beatSec;
      const c = chords[bar];
      // Warm sustained bass + low fifth
      scheduleTone(ctx, master, c[0], barStart, 3.8 * beatSec, 0.14, 'sine', 0.025, 950, -0.1);
      scheduleTone(ctx, master, c[1], barStart + 0.5 * beatSec, 3.2 * beatSec, 0.09, 'sine', 0.03, 1200, 0.1);
      // Flowing 8th arpeggio
      for (let step = 0; step < 8; step++) {
        const idx = 2 + (step % 3);
        scheduleTone(ctx, master, c[idx], barStart + step * 0.5 * beatSec, 1.15 * beatSec, 0.075, 'triangle', 0.015, 1650, (step % 3 - 1) * 0.18);
      }
      scheduleTone(ctx, master, topMelody[bar * 2], barStart + 1.0 * beatSec, 1.4 * beatSec, 0.075, 'sine', 0.02, 2400, 0.15);
      scheduleTone(ctx, master, topMelody[bar * 2 + 1], barStart + 2.5 * beatSec, 1.3 * beatSec, 0.07, 'sine', 0.02, 2400, -0.15);
    }
  } else if (meta.id === 'rf-shorts-groove') {
    // Upbeat pop Shorts groove in G major: G - D - Em - C
    const bassLine = [43, 50, 45, 48];
    const hooks = [
      [67, 71, 74, 71, 74, 76, 74, 71],
      [66, 69, 74, 69, 74, 76, 74, 69],
      [64, 67, 71, 67, 71, 74, 71, 67],
      [60, 64, 67, 72, 71, 67, 64, 67],
    ];
    for (let bar = 0; bar < bars; bar++) {
      const barStart = bar * 4 * beatSec;
      const bNote = bassLine[bar];
      [0, 0.75, 1.5, 2, 2.75, 3.5].forEach((bOff) => {
        scheduleTone(ctx, master, bNote - 12, barStart + bOff * beatSec, 0.42 * beatSec, 0.17, 'triangle', 0.01, 520, 0);
      });
      hooks[bar].forEach((n, idx) => {
        scheduleTone(ctx, master, n, barStart + idx * 0.5 * beatSec, 0.36 * beatSec, 0.095, 'sine', 0.008, 3600, idx % 2 === 0 ? -0.22 : 0.22);
      });
      for (let beat = 0; beat < 4; beat++) {
        scheduleSoftKick(ctx, master, barStart + beat * beatSec, 0.25);
        if (beat === 1 || beat === 3) {
          scheduleBrushSnare(ctx, master, noiseBuf, barStart + beat * beatSec, 0.085);
        }
        scheduleShaker(ctx, master, noiseBuf, barStart + (beat + 0.5) * beatSec, 0.042, 6200);
      }
    }
  } else if (meta.id === 'rf-ambient-focus') {
    // Dreamy Cmaj9 - G6 - Am9 - Fmaj9
    const pads = [
      [48, 55, 60, 64, 71, 74],
      [43, 50, 55, 59, 64, 67],
      [45, 52, 57, 60, 67, 71],
      [41, 48, 53, 57, 64, 67],
    ];
    for (let bar = 0; bar < bars; bar++) {
      const barStart = bar * 4 * beatSec;
      pads[bar].forEach((n, idx) => {
        scheduleTone(ctx, master, n, barStart, 3.9 * beatSec, 0.048, 'sine', 0.45, 1400, (idx / 5 - 0.5) * 0.6);
      });
      // Soft crystal chimes
      scheduleTone(ctx, master, pads[bar][4] + 12, barStart + 1.0 * beatSec, 2.1 * beatSec, 0.04, 'sine', 0.02, 3200, 0.32);
      scheduleTone(ctx, master, pads[bar][5] + 12, barStart + 2.75 * beatSec, 1.4 * beatSec, 0.035, 'sine', 0.02, 3200, -0.32);
    }
  } else {
    // rf-playful-class: cheerful C - F - G - C xylophone & pizzicato
    const chords = [
      [48, 60, 64, 67],
      [41, 57, 60, 65],
      [43, 59, 62, 67],
      [48, 60, 64, 67],
    ];
    const xyl = [
      [72, 76, 79, 76, 74, 72, 76, 72],
      [77, 76, 74, 72, 69, 72, 77, 72],
      [74, 76, 79, 74, 71, 74, 76, 74],
      [72, 76, 79, 84, 79, 76, 74, 72],
    ];
    for (let bar = 0; bar < bars; bar++) {
      const barStart = bar * 4 * beatSec;
      const c = chords[bar];
      for (let beat = 0; beat < 4; beat++) {
        scheduleTone(ctx, master, c[0], barStart + beat * beatSec, 0.35 * beatSec, 0.14, 'triangle', 0.01, 680, 0);
        scheduleTone(ctx, master, c[1], barStart + (beat + 0.5) * beatSec, 0.25 * beatSec, 0.06, 'triangle', 0.008, 2200, -0.2);
        scheduleTone(ctx, master, c[2], barStart + (beat + 0.5) * beatSec, 0.25 * beatSec, 0.06, 'triangle', 0.008, 2200, 0.2);
      }
      xyl[bar].forEach((n, idx) => {
        scheduleTone(ctx, master, n, barStart + idx * 0.5 * beatSec, 0.32 * beatSec, 0.085, 'sine', 0.006, 4200, idx % 2 === 0 ? -0.15 : 0.15);
      });
      scheduleSoftKick(ctx, master, barStart, 0.19);
      scheduleSoftKick(ctx, master, barStart + 2 * beatSec, 0.16);
      scheduleShaker(ctx, master, noiseBuf, barStart + 1 * beatSec, 0.04, 5600);
      scheduleShaker(ctx, master, noiseBuf, barStart + 3 * beatSec, 0.04, 5600);
    }
  }

  const rendered = await ctx.startRendering();
  const wavBlob = encodeAudioBufferToWavBlob(rendered);
  cachedTrackBlobs.set(meta.id, wavBlob);
  return wavBlob;
}
