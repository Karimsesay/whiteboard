import {
  AnimationStyle,
  DrawingPlan,
  DrawingSettings,
  HandStyle,
  SketchSoundTimbre,
  SoundEffectSettings,
  SurfaceStyle,
  TimelineClipSegment,
} from '../types/studio';
import {
  synthesizeClickSamples,
  synthesizePageTurnSamples,
} from './soundEffectsLibrary';
import { sampleCursorStateAtTime } from './whiteboardEngine';

export type ResolvedSketchTimbre =
  | 'agent'
  | 'pencil'
  | 'marker'
  | 'marker-chisel'
  | 'marker-fine'
  | 'chalk'
  | 'brush';

interface TimbreDspProfile {
  centerHz: number;
  q: number;
  toothHz: number;
  toothMix: number;
  gainScale: number;
}

const TIMBRE_PROFILES: Record<ResolvedSketchTimbre, TimbreDspProfile> = {
  agent: {
    centerHz: 2200,
    q: 1.7,
    toothHz: 4400,
    toothMix: 0.34,
    gainScale: 0.96,
  },
  pencil: {
    centerHz: 1750,
    q: 1.55,
    toothHz: 3900,
    toothMix: 0.48,
    gainScale: 1.0,
  },
  marker: {
    centerHz: 940,
    q: 1.25,
    toothHz: 2150,
    toothMix: 0.26,
    gainScale: 0.88,
  },
  'marker-chisel': {
    centerHz: 1080,
    q: 1.45,
    toothHz: 2550,
    toothMix: 0.34,
    gainScale: 0.94,
  },
  'marker-fine': {
    centerHz: 1520,
    q: 1.65,
    toothHz: 3250,
    toothMix: 0.28,
    gainScale: 0.86,
  },
  chalk: {
    centerHz: 2150,
    q: 1.85,
    toothHz: 4500,
    toothMix: 0.56,
    gainScale: 1.06,
  },
  brush: {
    centerHz: 560,
    q: 0.95,
    toothHz: 1420,
    toothMix: 0.22,
    gainScale: 0.95,
  },
};

// E-minor espionage cinema bassline & chromatic spy motif frequencies (Hz)
const AGENT_BASS_NOTES = [82.41, 82.41, 98.0, 92.5, 82.41, 65.41, 61.74, 77.78];
const AGENT_LEAD_NOTES = [164.81, 185.0, 196.0, 185.0, 164.81, 130.81, 123.47, 155.56];

export function resolveSketchTimbre(
  timbre: SketchSoundTimbre | undefined,
  _handStyle: HandStyle,
  _style: AnimationStyle,
  _surface: SurfaceStyle
): ResolvedSketchTimbre {
  if (!timbre || timbre === 'auto') return 'marker-chisel';
  return timbre;
}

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

function computeBandpassCoeffs(sampleRate: number, freqHz: number, q: number) {
  const clampedFreq = Math.max(80, Math.min(sampleRate * 0.45, freqHz));
  const w0 = (2 * Math.PI * clampedFreq) / sampleRate;
  const sinW = Math.sin(w0);
  const cosW = Math.cos(w0);
  const alpha = sinW / (2 * Math.max(0.25, q));
  const a0 = 1 + alpha;
  return {
    b0: alpha / a0,
    b1: 0,
    b2: -alpha / a0,
    a1: (-2 * cosW) / a0,
    a2: (1 - alpha) / a0,
  };
}

/**
 * Builds a seamless 3-second paper-grain / tactical stylus texture buffer.
 */
function buildSeamlessGrainBuffer(ctx: AudioContext): AudioBuffer {
  const durationSec = 3.0;
  const sampleRate = ctx.sampleRate;
  const length = Math.max(2048, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const out = buffer.getChannelData(0);
  const rand = createMulberry32(20261214);

  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let fiberEnv = 0.7;

  const raw = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const white = rand() * 2 - 1;
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    const pink = (b0 + b1 + b2 + white * 0.1848) * 0.22;
    b3 = b3 * 0.92 + white * 0.25;
    if ((i & 63) === 0) {
      fiberEnv = 0.65 + rand() * 0.55;
    }
    raw[i] = (pink * 0.68 + b3 * 0.32) * fiberEnv;
  }

  const fadeSamples = Math.min(Math.floor(length * 0.15), Math.floor(sampleRate * 0.064));
  for (let i = 0; i < length; i++) {
    out[i] = raw[i];
  }
  for (let i = 0; i < fadeSamples; i++) {
    const t = i / fadeSamples;
    const tailIdx = length - fadeSamples + i;
    out[i] = raw[i] * t + raw[tailIdx] * (1 - t);
  }

  let peak = 0;
  for (let i = 0; i < length; i++) {
    const a = Math.abs(out[i]);
    if (a > peak) peak = a;
  }
  if (peak > 0.001) {
    const norm = 0.85 / peak;
    for (let i = 0; i < length; i++) out[i] *= norm;
  }

  return buffer;
}

export interface LiveSketchFrameInput {
  isPlaying: boolean;
  isExporting: boolean;
  viewMode: string;
  active: boolean;
  phase: 'sketch' | 'color' | 'hold' | 'done';
  brushSwapping?: boolean;
  x: number;
  y: number;
  width: number;
  speed: number;
  enabled: boolean;
  volume: number;
  timbre?: SketchSoundTimbre;
  handStyle: HandStyle;
  style: AnimationStyle;
  surface: SurfaceStyle;
}

/**
 * Manages real-time Agent Movie soundscape + tactile stylus foley synced to cursor movement
 * during canvas preview and Live Paint drawing.
 */
export class LiveSketchSoundController {
  private ctx: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private bandpass: BiquadFilterNode | null = null;
  private lowpass: BiquadFilterNode | null = null;
  private gain: GainNode | null = null;

  // Agent Movie score nodes (spy bass pulse + minor thriller motif)
  private agentBassOsc: OscillatorNode | null = null;
  private agentBassFilter: BiquadFilterNode | null = null;
  private agentBassGain: GainNode | null = null;
  private agentLeadOsc: OscillatorNode | null = null;
  private agentLeadFilter: BiquadFilterNode | null = null;
  private agentLeadGain: GainNode | null = null;

  private lastX: number | null = null;
  private lastY: number | null = null;
  private lastTimestampMs = 0;
  private smoothedSpeed = 0;
  private agentBeatIndex = 0;
  private lastAgentStepMs = 0;
  private livePulseDecayTimer: number | null = null;

  private ensureAudioGraph(): boolean {
    if (typeof window === 'undefined') return false;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    if (!this.source || !this.bandpass || !this.lowpass || !this.gain) {
      const buf = buildSeamlessGrainBuffer(this.ctx);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1750;
      bp.Q.value = 1.5;

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 5200;
      lp.Q.value = 0.7;

      const gn = this.ctx.createGain();
      gn.gain.value = 0;

      src.connect(bp);
      bp.connect(lp);
      lp.connect(gn);
      gn.connect(this.ctx.destination);
      src.start();

      this.source = src;
      this.bandpass = bp;
      this.lowpass = lp;
      this.gain = gn;
    }

    if (
      !this.agentBassOsc ||
      !this.agentBassFilter ||
      !this.agentBassGain ||
      !this.agentLeadOsc ||
      !this.agentLeadFilter ||
      !this.agentLeadGain
    ) {
      const bassOsc = this.ctx.createOscillator();
      bassOsc.type = 'sawtooth';
      bassOsc.frequency.value = AGENT_BASS_NOTES[0];

      const bassFilter = this.ctx.createBiquadFilter();
      bassFilter.type = 'lowpass';
      bassFilter.frequency.value = 240;
      bassFilter.Q.value = 2.1;

      const bassGain = this.ctx.createGain();
      bassGain.gain.value = 0;

      bassOsc.connect(bassFilter);
      bassFilter.connect(bassGain);
      bassGain.connect(this.ctx.destination);
      bassOsc.start();

      const leadOsc = this.ctx.createOscillator();
      leadOsc.type = 'triangle';
      leadOsc.frequency.value = AGENT_LEAD_NOTES[0];

      const leadFilter = this.ctx.createBiquadFilter();
      leadFilter.type = 'lowpass';
      leadFilter.frequency.value = 1050;
      leadFilter.Q.value = 1.6;

      const leadGain = this.ctx.createGain();
      leadGain.gain.value = 0;

      leadOsc.connect(leadFilter);
      leadFilter.connect(leadGain);
      leadGain.connect(this.ctx.destination);
      leadOsc.start();

      this.agentBassOsc = bassOsc;
      this.agentBassFilter = bassFilter;
      this.agentBassGain = bassGain;
      this.agentLeadOsc = leadOsc;
      this.agentLeadFilter = leadFilter;
      this.agentLeadGain = leadGain;
    }

    return true;
  }

  public silence(): void {
    this.lastX = null;
    this.lastY = null;
    this.smoothedSpeed = 0;
    if (this.ctx) {
      const now = this.ctx.currentTime;
      try {
        this.gain?.gain.setTargetAtTime(0, now, 0.025);
        this.agentBassGain?.gain.setTargetAtTime(0, now, 0.035);
        this.agentLeadGain?.gain.setTargetAtTime(0, now, 0.035);
      } catch {
        // Ignore if context closed
      }
    }
  }

  public updateFrame(input: LiveSketchFrameInput): void {
    const canSound =
      input.enabled &&
      input.volume > 0.01 &&
      !input.isExporting &&
      input.isPlaying &&
      input.viewMode === 'animation' &&
      input.active &&
      !input.brushSwapping &&
      (input.phase === 'sketch' || input.phase === 'color');

    if (!canSound) {
      this.silence();
      return;
    }

    if (
      !this.ensureAudioGraph() ||
      !this.ctx ||
      !this.bandpass ||
      !this.lowpass ||
      !this.gain ||
      !this.source
    ) {
      return;
    }

    const nowMs = performance.now();
    const dtSec = this.lastTimestampMs > 0 ? Math.max(0.008, (nowMs - this.lastTimestampMs) / 1000) : 0.016;
    let instantNormSpeed = 0.55;

    if (this.lastX !== null && this.lastY !== null && dtSec < 0.25) {
      const dist = Math.hypot(input.x - this.lastX, input.y - this.lastY);
      const jumpThreshold = Math.max(60, input.width * 0.1);
      if (dist > jumpThreshold) {
        instantNormSpeed = 0.14;
      } else {
        const pxPerSec = dist / dtSec;
        const refSpeed = Math.max(120, input.width * 0.36);
        instantNormSpeed = Math.min(1.4, Math.max(0.18, pxPerSec / refSpeed));
      }
    }

    this.smoothedSpeed = this.smoothedSpeed * 0.65 + instantNormSpeed * 0.35;
    this.lastX = input.x;
    this.lastY = input.y;
    this.lastTimestampMs = nowMs;

    const resolved = resolveSketchTimbre(
      input.timbre,
      input.handStyle,
      input.style,
      input.surface
    );
    const profile = TIMBRE_PROFILES[resolved];
    const nowCtx = this.ctx.currentTime;
    const speedRatio = Math.min(1.35, Math.max(0.35, 0.55 + this.smoothedSpeed * 0.55));
    const playbackMod = Math.min(1.35, Math.max(0.72, speedRatio * (0.85 + Math.min(2, input.speed) * 0.15)));

    this.bandpass.frequency.setTargetAtTime(profile.centerHz * (0.85 + this.smoothedSpeed * 0.3), nowCtx, 0.03);
    this.bandpass.Q.setTargetAtTime(profile.q, nowCtx, 0.04);
    this.lowpass.frequency.setTargetAtTime(profile.toothHz * (0.9 + this.smoothedSpeed * 0.25), nowCtx, 0.03);
    this.source.playbackRate.setTargetAtTime(playbackMod, nowCtx, 0.04);

    if (resolved === 'agent') {
      // Tactical stylus grain blended smoothly below the Agent Movie spy score
      const foleyGain =
        Math.max(0, Math.min(1, input.volume)) *
        0.095 *
        Math.min(1.1, 0.3 + this.smoothedSpeed * 0.65);
      this.gain.gain.setTargetAtTime(foleyGain, nowCtx, 0.03);

      const stepIntervalMs = Math.max(185, 310 / Math.max(0.55, Math.min(1.6, input.speed || 0.75)));
      if (this.lastAgentStepMs === 0 || nowMs - this.lastAgentStepMs >= stepIntervalMs) {
        this.lastAgentStepMs = nowMs;
        const stepIdx = this.agentBeatIndex % AGENT_BASS_NOTES.length;
        this.agentBeatIndex += 1;

        const bassFreq = AGENT_BASS_NOTES[stepIdx];
        const leadFreq = AGENT_LEAD_NOTES[stepIdx];
        const bassLevel = Math.max(0, Math.min(1, input.volume)) * (stepIdx % 2 === 0 ? 0.16 : 0.11);
        const leadLevel =
          Math.max(0, Math.min(1, input.volume)) *
          (input.phase === 'color' ? 0.085 : 0.07) *
          Math.min(1.2, 0.55 + this.smoothedSpeed * 0.55);

        if (this.agentBassOsc && this.agentBassFilter && this.agentBassGain) {
          this.agentBassOsc.frequency.setTargetAtTime(bassFreq, nowCtx, 0.012);
          this.agentBassFilter.frequency.setTargetAtTime(210 + this.smoothedSpeed * 120, nowCtx, 0.02);
          this.agentBassGain.gain.cancelScheduledValues(nowCtx);
          this.agentBassGain.gain.setValueAtTime(bassLevel, nowCtx);
          this.agentBassGain.gain.exponentialRampToValueAtTime(Math.max(0.018, bassLevel * 0.22), nowCtx + stepIntervalMs / 1000 * 0.85);
        }

        if (this.agentLeadOsc && this.agentLeadFilter && this.agentLeadGain) {
          this.agentLeadOsc.frequency.setTargetAtTime(leadFreq, nowCtx, 0.01);
          this.agentLeadFilter.frequency.setTargetAtTime(750 + this.smoothedSpeed * 650, nowCtx, 0.02);
          this.agentLeadGain.gain.cancelScheduledValues(nowCtx);
          this.agentLeadGain.gain.setValueAtTime(leadLevel, nowCtx);
          this.agentLeadGain.gain.exponentialRampToValueAtTime(0.004, nowCtx + stepIntervalMs / 1000 * 0.78);
        }
      }
    } else {
      this.agentBassGain?.gain.setTargetAtTime(0, nowCtx, 0.03);
      this.agentLeadGain?.gain.setTargetAtTime(0, nowCtx, 0.03);
      const targetGain =
        Math.max(0, Math.min(1, input.volume)) *
        0.22 *
        profile.gainScale *
        Math.min(1.15, 0.32 + this.smoothedSpeed * 0.68);
      this.gain.gain.setTargetAtTime(targetGain, nowCtx, 0.025);
    }
  }

  /**
   * Produces Agent Movie / tool sound while the user draws freehand in Live Paint mode.
   */
  public pulseLiveStroke(params: {
    distancePx: number;
    tool: 'pencil' | 'brush' | 'eraser';
    enabled: boolean;
    volume: number;
    timbre?: SketchSoundTimbre;
    handStyle: HandStyle;
    style: AnimationStyle;
    surface: SurfaceStyle;
  }): void {
    if (!params.enabled || params.volume <= 0.01 || params.distancePx < 0.8) return;
    if (!this.ensureAudioGraph() || !this.ctx || !this.bandpass || !this.lowpass || !this.gain || !this.source) {
      return;
    }

    const effectiveTimbre: ResolvedSketchTimbre =
      params.tool === 'brush'
        ? 'brush'
        : params.tool === 'eraser'
        ? 'chalk'
        : params.timbre === 'agent' ||
          params.timbre === 'pencil' ||
          params.timbre === 'marker' ||
          params.timbre === 'marker-chisel' ||
          params.timbre === 'marker-fine' ||
          params.timbre === 'chalk' ||
          params.timbre === 'brush'
        ? params.timbre
        : 'marker-chisel';

    const profile = TIMBRE_PROFILES[effectiveTimbre];
    const nowCtx = this.ctx.currentTime;
    const strokeIntensity = Math.min(1.25, Math.max(0.28, params.distancePx / 12));

    this.bandpass.frequency.setTargetAtTime(profile.centerHz * (0.9 + strokeIntensity * 0.22), nowCtx, 0.015);
    this.bandpass.Q.setTargetAtTime(profile.q, nowCtx, 0.02);
    this.lowpass.frequency.setTargetAtTime(profile.toothHz * 1.05, nowCtx, 0.02);
    this.source.playbackRate.setTargetAtTime(0.9 + strokeIntensity * 0.25, nowCtx, 0.02);

    if (effectiveTimbre === 'agent') {
      const foleyGain = Math.max(0, Math.min(1, params.volume)) * 0.11 * strokeIntensity;
      this.gain.gain.setTargetAtTime(foleyGain, nowCtx, 0.012);
      const nowMs = performance.now();
      if (nowMs - this.lastAgentStepMs >= 210) {
        this.lastAgentStepMs = nowMs;
        const stepIdx = this.agentBeatIndex % AGENT_BASS_NOTES.length;
        this.agentBeatIndex += 1;
        this.agentBassOsc?.frequency.setTargetAtTime(AGENT_BASS_NOTES[stepIdx], nowCtx, 0.012);
        this.agentLeadOsc?.frequency.setTargetAtTime(AGENT_LEAD_NOTES[stepIdx], nowCtx, 0.012);
        this.agentBassGain?.gain.setTargetAtTime(params.volume * 0.11, nowCtx, 0.015);
        this.agentLeadGain?.gain.setTargetAtTime(params.volume * 0.055, nowCtx, 0.015);
      }
    } else {
      this.agentBassGain?.gain.setTargetAtTime(0, nowCtx, 0.02);
      this.agentLeadGain?.gain.setTargetAtTime(0, nowCtx, 0.02);
      const targetGain =
        Math.max(0, Math.min(1, params.volume)) *
        0.24 *
        profile.gainScale *
        strokeIntensity;
      this.gain.gain.setTargetAtTime(targetGain, nowCtx, 0.012);
    }

    if (this.livePulseDecayTimer !== null) {
      window.clearTimeout(this.livePulseDecayTimer);
    }
    this.livePulseDecayTimer = window.setTimeout(() => {
      this.livePulseDecayTimer = null;
      this.silence();
    }, 110);
  }

  public dispose(): void {
    if (this.livePulseDecayTimer !== null) {
      window.clearTimeout(this.livePulseDecayTimer);
      this.livePulseDecayTimer = null;
    }
    try {
      this.source?.stop();
      this.agentBassOsc?.stop();
      this.agentLeadOsc?.stop();
    } catch {
      // Ignore
    }
    try {
      this.source?.disconnect();
      this.bandpass?.disconnect();
      this.lowpass?.disconnect();
      this.gain?.disconnect();
      this.agentBassOsc?.disconnect();
      this.agentBassFilter?.disconnect();
      this.agentBassGain?.disconnect();
      this.agentLeadOsc?.disconnect();
      this.agentLeadFilter?.disconnect();
      this.agentLeadGain?.disconnect();
    } catch {
      // Ignore
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.source = null;
    this.bandpass = null;
    this.lowpass = null;
    this.gain = null;
    this.agentBassOsc = null;
    this.agentBassFilter = null;
    this.agentBassGain = null;
    this.agentLeadOsc = null;
    this.agentLeadFilter = null;
    this.agentLeadGain = null;
  }
}

/**
 * Pure DSP offline synthesizer returning an AudioBuffer containing Agent Movie sound
 * or sketching friction perfectly locked to cursor movement for MP4/WebM export mixing.
 */
export function renderSketchAudioBuffer(params: {
  plan: DrawingPlan;
  segments: TimelineClipSegment[];
  settings: DrawingSettings;
  surface: SurfaceStyle;
  handStyle: HandStyle;
  startSec: number;
  endSec: number;
  sampleRate?: number;
  channels?: number;
  volume?: number;
  timbre?: SketchSoundTimbre;
  sfx?: SoundEffectSettings;
  audioContext?: AudioContext | OfflineAudioContext;
}): AudioBuffer | null {
  const sampleRate = params.sampleRate ?? 48000;
  const channels = Math.max(1, Math.min(2, params.channels ?? 1));
  const durationSec = Math.max(0.1, params.endSec - params.startSec);
  const totalSamples = Math.max(1, Math.ceil(durationSec * sampleRate));

  const markerEnabled = params.sfx?.markerEnabled !== false;
  const markerVolume = markerEnabled
    ? Math.max(0, Math.min(1, params.sfx?.markerVolume ?? params.volume ?? 0.65))
    : 0;
  const pageTurnEnabled =
    Boolean(params.sfx?.pageTurnEnabled) &&
    params.sfx?.pageTurnPreset !== 'none' &&
    (params.sfx?.pageTurnVolume ?? 0.72) > 0.01;
  const clickEnabled =
    Boolean(params.sfx?.clickEnabled) &&
    params.sfx?.clickPreset !== 'none' &&
    (params.sfx?.clickVolume ?? 0.65) > 0.01;

  if (markerVolume <= 0.005 && !pageTurnEnabled && !clickEnabled) return null;

  let buffer: AudioBuffer | null = null;
  if (params.audioContext) {
    buffer = params.audioContext.createBuffer(channels, totalSamples, sampleRate);
  } else if (typeof AudioBuffer !== 'undefined') {
    buffer = new AudioBuffer({ length: totalSamples, numberOfChannels: channels, sampleRate });
  } else if (typeof window !== 'undefined') {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      const tmp = new AudioCtx();
      buffer = tmp.createBuffer(channels, totalSamples, sampleRate);
      void tmp.close().catch(() => {});
    }
  }
  if (!buffer) return null;

  const ch0 = buffer.getChannelData(0);
  const ch1 = channels > 1 ? buffer.getChannelData(1) : null;

  const mixDiscreteSfx = (samples: Float32Array, atSec: number, gain: number) => {
    if (samples.length === 0 || gain <= 0.005) return;
    const startIdx = Math.round((atSec - params.startSec) * sampleRate);
    if (startIdx >= totalSamples || startIdx + samples.length <= 0) return;
    for (let i = 0; i < samples.length; i++) {
      const idx = startIdx + i;
      if (idx < 0 || idx >= totalSamples) continue;
      const v = samples[i] * gain;
      ch0[idx] = Math.max(-0.96, Math.min(0.96, ch0[idx] + v));
      if (ch1) {
        ch1[idx] = Math.max(-0.96, Math.min(0.96, ch1[idx] + v));
      }
    }
  };

  // Build 50 Hz cursor velocity envelope via lightweight pure geometry sampling
  const stepSec = 0.02;
  const stepCount = Math.ceil(durationSec / stepSec) + 1;
  const stepEnv = new Float32Array(stepCount);
  let prevActive = false;
  let prevX = 0;
  let prevY = 0;
  let smoothEnv = 0;
  let anyActiveAtAll = false;
  const refSpeed = Math.max(120, params.plan.width * 0.34);
  const jumpDist = Math.max(60, params.plan.width * 0.1);

  if (markerVolume > 0.005) {
    for (let k = 0; k < stepCount; k++) {
      const t = params.startSec + k * stepSec;
      const cursor = sampleCursorStateAtTime(params.plan, params.segments, t);
      const isDrawing =
        cursor.active &&
        !cursor.brushSwapping &&
        (cursor.phase === 'sketch' || cursor.phase === 'color');

      let target = 0;
      if (isDrawing) {
        anyActiveAtAll = true;
        if (prevActive) {
          const dist = Math.hypot(cursor.x - prevX, cursor.y - prevY);
          if (dist > jumpDist) {
            target = 0.14;
          } else {
            const speedNorm = Math.min(1.25, Math.max(0.24, dist / stepSec / refSpeed));
            target = 0.28 + speedNorm * 0.72;
          }
        } else {
          target = 0.55;
        }
        prevX = cursor.x;
        prevY = cursor.y;
        prevActive = true;
      } else {
        prevActive = false;
        target = 0;
      }

      const coeff = target > smoothEnv ? 0.42 : 0.32;
      smoothEnv += (target - smoothEnv) * coeff;
      stepEnv[k] = smoothEnv;
    }
  }

  if (anyActiveAtAll && markerVolume > 0.005) {
    const resolved = resolveSketchTimbre(
      params.sfx?.markerPreset || params.timbre,
      params.handStyle,
      params.settings.style,
      params.surface
    );
    const profile = TIMBRE_PROFILES[resolved];

    const mainCoeffs = computeBandpassCoeffs(sampleRate, profile.centerHz, profile.q);
    const toothCoeffs = computeBandpassCoeffs(sampleRate, profile.toothHz, profile.q * 1.15);

    const rand = createMulberry32((params.settings.brush?.seed ?? 17) + 9041);

    let x1 = 0;
    let x2 = 0;
    let y1 = 0;
    let y2 = 0;
    let tx1 = 0;
    let tx2 = 0;
    let ty1 = 0;
    let ty2 = 0;
    let pink0 = 0;
    let pink1 = 0;
    let pink2 = 0;
    let grainGain = 0.8;

    const isAgentMode = resolved === 'agent';
    const masterGain = markerVolume * (isAgentMode ? 0.14 : 0.25) * profile.gainScale;
    const samplesPerStep = stepSec * sampleRate;

    // Agent Movie synthesis phase accumulators
    const agentBeatSec = 0.3;
    let bassPhase = 0;
    let leadPhase = 0;
    let subPhase = 0;
    let bassLp = 0;

    for (let i = 0; i < totalSamples; i++) {
      const fIdx = i / samplesPerStep;
      const k0 = Math.min(stepCount - 1, Math.floor(fIdx));
      const k1 = Math.min(stepCount - 1, k0 + 1);
      const frac = fIdx - k0;
      const env = stepEnv[k0] + (stepEnv[k1] - stepEnv[k0]) * frac;

      if (env <= 0.0005) continue;

      const white = rand() * 2 - 1;
      pink0 = 0.996 * pink0 + white * 0.1;
      pink1 = 0.955 * pink1 + white * 0.3;
      pink2 = 0.57 * pink2 + white * 1.05;
      const pink = (pink0 + pink1 + pink2 + white * 0.18) * 0.24;

      if ((i & 127) === 0) {
        grainGain = 0.68 + rand() * 0.56;
      }

      const mainOut =
        mainCoeffs.b0 * pink +
        mainCoeffs.b1 * x1 +
        mainCoeffs.b2 * x2 -
        mainCoeffs.a1 * y1 -
        mainCoeffs.a2 * y2;
      x2 = x1;
      x1 = pink;
      y2 = y1;
      y1 = mainOut;

      const toothOut =
        toothCoeffs.b0 * white +
        toothCoeffs.b1 * tx1 +
        toothCoeffs.b2 * tx2 -
        toothCoeffs.a1 * ty1 -
        toothCoeffs.a2 * ty2;
      tx2 = tx1;
      tx1 = white;
      ty2 = ty1;
      ty1 = toothOut;

      const foleyVal = (mainOut + toothOut * profile.toothMix * 0.35) * env * grainGain * masterGain;
      let totalSample = foleyVal;

      if (isAgentMode) {
        const tSec = params.startSec + i / sampleRate;
        const beatFloat = tSec / agentBeatSec;
        const beatIdx = Math.floor(beatFloat) % AGENT_BASS_NOTES.length;
        const beatFrac = beatFloat - Math.floor(beatFloat);

        const bassFreq = AGENT_BASS_NOTES[beatIdx];
        const leadFreq = AGENT_LEAD_NOTES[beatIdx];

        bassPhase = (bassPhase + bassFreq / sampleRate) % 1;
        leadPhase = (leadPhase + leadFreq / sampleRate) % 1;
        subPhase = (subPhase + (bassFreq * 0.5) / sampleRate) % 1;

        // Filtered saw-triangle spy bass pulse
        const rawSaw = bassPhase * 2 - 1;
        const rawTri = 1 - 4 * Math.abs(Math.round(bassPhase - 0.25) - (bassPhase - 0.25));
        bassLp = bassLp * 0.88 + (rawSaw * 0.55 + rawTri * 0.45) * 0.12;
        const subWave = Math.sin(subPhase * Math.PI * 2);
        const bassDecay = Math.exp(-beatFrac * 3.4) * (beatIdx % 2 === 0 ? 1.0 : 0.72);
        const bassSample = (bassLp * 0.75 + subWave * 0.45) * bassDecay;

        // Chromatic spy motif pluck + crisp radar micro-tick on beat start
        const leadWave = Math.sin(leadPhase * Math.PI * 2) * 0.65 + Math.sin(leadPhase * Math.PI * 4) * 0.25;
        const leadDecay = Math.exp(-beatFrac * 5.2);
        const leadSample = leadWave * leadDecay;
        const tickEnv = beatFrac < 0.045 ? Math.exp(-beatFrac * 75) : 0;
        const radarTick = Math.sin(tSec * 2 * Math.PI * 1180) * tickEnv * 0.25;

        const scoreGain = markerVolume * Math.min(1, 0.35 + env * 0.75);
        const scoreVal = (bassSample * 0.19 + leadSample * 0.1 + radarTick * 0.08) * scoreGain;
        totalSample = Math.tanh((foleyVal * 0.85 + scoreVal) * 1.15);
      }

      const sampleVal = Math.max(-0.95, Math.min(0.95, totalSample));
      ch0[i] = sampleVal;
      if (ch1) {
        const prev = i >= 18 ? ch0[i - 18] : sampleVal;
        ch1[i] = sampleVal * 0.84 + prev * 0.16;
      }
    }
  }

  // Mix dedicated Page Turn SFX on timeline phase transitions (intro -> sketch -> color -> outro)
  const sortedSegs = [...params.segments].sort((a, b) => a.startTime - b.startTime);
  const pageTurnTimes: number[] = [];

  if (pageTurnEnabled && sortedSegs.length > 0) {
    const pagePreset = params.sfx?.pageTurnPreset || 'page-crisp';
    const pageVol = Math.max(0, Math.min(1, params.sfx?.pageTurnVolume ?? 0.72));
    const pageSamples = synthesizePageTurnSamples(pagePreset, sampleRate);

    let prevPhase: string | null = null;
    for (const seg of sortedSegs) {
      if (prevPhase && seg.phase !== prevPhase) {
        if (seg.startTime >= params.startSec - 0.15 && seg.startTime <= params.endSec) {
          const lastPt = pageTurnTimes[pageTurnTimes.length - 1];
          if (lastPt === undefined || seg.startTime - lastPt > 0.35) {
            mixDiscreteSfx(pageSamples, seg.startTime, pageVol * 0.75);
            pageTurnTimes.push(seg.startTime);
          }
        }
      }
      prevPhase = seg.phase;
    }
  }

  // Mix dedicated Click SFX at step/subject transitions cleanly spaced from page turns
  if (clickEnabled && sortedSegs.length > 0) {
    const clickPreset = params.sfx?.clickPreset || 'click-marker-cap';
    const clickVol = Math.max(0, Math.min(1, params.sfx?.clickVolume ?? 0.65));
    const clickSamples = synthesizeClickSamples(clickPreset, sampleRate);

    let lastClickAt = -Infinity;
    for (let idx = 0; idx < sortedSegs.length; idx++) {
      const seg = sortedSegs[idx];
      if (seg.phase !== 'sketch' && seg.phase !== 'color') continue;
      if (seg.startTime < params.startSec || seg.startTime > params.endSec) continue;
      const nearPageTurn = pageTurnTimes.some((pt) => Math.abs(pt - seg.startTime) < 0.35);
      if (nearPageTurn) continue;
      if (seg.startTime - lastClickAt >= 1.25) {
        mixDiscreteSfx(clickSamples, seg.startTime, clickVol * 0.68);
        lastClickAt = seg.startTime;
      }
    }
  }

  return buffer;
}
