import { useEffect, useState } from 'react';

const MUTE_STORAGE_KEY = 'whiteboardanimation_kids_sound_muted_v1';
const SCRATCH_VOLUME_STORAGE_KEY = 'whiteboardanimation_kids_scratch_volume_v1';
const DEFAULT_SCRATCH_VOLUME = 0.7;

export type PenScratchTool =
  | 'pencil'
  | 'pen'
  | 'marker'
  | 'brush'
  | 'crayon'
  | 'rainbow'
  | 'eraser';

type MuteListener = (muted: boolean) => void;
type ScratchVolumeListener = (volume: number) => void;

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SCRATCH_VOLUME;
  return Math.max(0, Math.min(1, Math.round(value * 100) / 100));
}

/**
 * Global Web Audio API sound effects controller for Kids Easy Drawing Studio.
 * Synthesizes subtle pencil/pen-scratching clips during virtual & manual strokes,
 * crisp pop sounds when filling colors, and gentle UI feedback with mute & volume controls.
 */
export class SoundEffectsController {
  private audioCtx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private scratchVolume = DEFAULT_SCRATCH_VOLUME;
  private listeners = new Set<MuteListener>();
  private scratchVolumeListeners = new Set<ScratchVolumeListener>();
  private lastScratchAt = 0;
  private activeScratchSources = new Set<AudioBufferSourceNode>();

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        this.muted = window.localStorage.getItem(MUTE_STORAGE_KEY) === 'true';
      } catch {
        this.muted = false;
      }

      try {
        const rawVol = window.localStorage.getItem(SCRATCH_VOLUME_STORAGE_KEY);
        if (rawVol !== null) {
          const parsed = Number(rawVol);
          if (Number.isFinite(parsed)) {
            this.scratchVolume = clampVolume(parsed);
          }
        }
      } catch {
        this.scratchVolume = DEFAULT_SCRATCH_VOLUME;
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(nextMuted: boolean): void {
    if (this.muted === nextMuted) return;
    this.muted = nextMuted;

    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(MUTE_STORAGE_KEY, String(nextMuted));
      } catch {
        // Ignore storage quota / privacy errors
      }
    }

    if (this.masterGain && this.audioCtx) {
      const now = this.audioCtx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(nextMuted ? 0 : 1, now, 0.01);
    }

    if (nextMuted) {
      this.stopPencilScratch();
    }

    this.listeners.forEach((fn) => fn(nextMuted));
  }

  public toggleMute(): boolean {
    const next = !this.muted;
    this.setMuted(next);
    if (!next) {
      this.playPop();
    }
    return next;
  }

  public subscribe(listener: MuteListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getScratchVolume(): number {
    return this.scratchVolume;
  }

  public setScratchVolume(nextVolume: number): void {
    const clamped = clampVolume(nextVolume);
    if (this.scratchVolume === clamped) return;
    this.scratchVolume = clamped;

    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(SCRATCH_VOLUME_STORAGE_KEY, String(clamped));
      } catch {
        // Ignore storage quota / privacy errors
      }
    }

    if (clamped <= 0.01) {
      this.stopPencilScratch();
    }

    this.scratchVolumeListeners.forEach((fn) => fn(clamped));
  }

  public subscribeScratchVolume(listener: ScratchVolumeListener): () => void {
    this.scratchVolumeListeners.add(listener);
    return () => {
      this.scratchVolumeListeners.delete(listener);
    };
  }

  public unlockAudio(): void {
    this.ensureContext();
  }

  private ensureContext(): { ctx: AudioContext; master: GainNode } | null {
    if (typeof window === 'undefined') return null;

    if (!this.audioCtx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.audioCtx = new AudioCtx();
      } catch {
        return null;
      }
    }

    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }

    if (!this.masterGain) {
      this.masterGain = this.audioCtx.createGain();
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : 1, this.audioCtx.currentTime);
      this.masterGain.connect(this.audioCtx.destination);
    }

    return { ctx: this.audioCtx, master: this.masterGain };
  }

  private ensureNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }

    const durationSec = 0.6;
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    // Subtle textured noise (blends white noise with light paper-grain modulation)
    let prev = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Gentle pink/brown bias blended with crisp grit for realistic graphite/felt feel
      prev = prev * 0.42 + white * 0.58;
      const grain = 0.72 + 0.28 * Math.sin((i / ctx.sampleRate) * 240);
      data[i] = prev * grain;
    }

    this.noiseBuffer = buffer;
    return buffer;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType = 'sine',
    volume = 0.14,
    delaySec = 0
  ): void {
    if (this.muted) return;
    const audio = this.ensureContext();
    if (!audio) return;

    const { ctx, master } = audio;
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(master);

    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  /**
   * Triggers a short, subtle hand-drawn pen/pencil/brush paper scratching clip
   * tuned to stroke speed, active drawing tool, and the user's Pen Scratch Volume setting.
   */
  public triggerPencilScratch(
    strokeDistancePx = 8,
    tool: PenScratchTool = 'pencil'
  ): void {
    if (this.muted || this.scratchVolume <= 0.01 || strokeDistancePx < 1.0) return;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastScratchAt < 64) return;
    this.lastScratchAt = nowMs;

    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, master } = audio;

    const buffer = this.ensureNoiseBuffer(ctx);
    const source = ctx.createBufferSource();
    source.buffer = buffer;

    // Shape noise subtly depending on whether the pen, pencil, brush, crayon, or eraser is active
    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    const hpFreq =
      tool === 'crayon'
        ? 520
        : tool === 'eraser'
        ? 380
        : tool === 'brush'
        ? 540
        : tool === 'pen' || tool === 'marker'
        ? 780
        : 860;
    highpass.frequency.setValueAtTime(hpFreq, ctx.currentTime);

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    const baseBandFreq =
      tool === 'crayon'
        ? 1480
        : tool === 'eraser'
        ? 980
        : tool === 'brush'
        ? 1180
        : tool === 'pen' || tool === 'marker'
        ? 1720
        : 2150;
    bandpass.frequency.setValueAtTime(
      baseBandFreq + (Math.random() - 0.5) * 520,
      ctx.currentTime
    );
    const qVal =
      tool === 'eraser' || tool === 'brush'
        ? 1.1
        : tool === 'pen' || tool === 'marker'
        ? 1.35
        : 1.55;
    bandpass.Q.setValueAtTime(qVal, ctx.currentTime);

    const gain = ctx.createGain();
    const intensity = Math.min(1, Math.max(0.25, strokeDistancePx / 24));
    const maxScale =
      tool === 'eraser'
        ? 0.72
        : tool === 'brush'
        ? 0.8
        : tool === 'crayon'
        ? 0.92
        : tool === 'pen' || tool === 'marker'
        ? 0.96
        : 1;
    const basePeak = (0.024 + intensity * 0.036) * maxScale;
    const peakGain = Math.max(0.0005, basePeak * (this.scratchVolume * 1.45));
    const clipDuration = 0.064 + Math.random() * 0.024;
    const now = ctx.currentTime;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.013);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + clipDuration);

    source.connect(highpass);
    highpass.connect(bandpass);
    bandpass.connect(gain);
    gain.connect(master);

    const maxOffset = Math.max(0, buffer.duration - clipDuration - 0.02);
    const randomOffset = Math.random() * maxOffset;

    this.activeScratchSources.add(source);
    source.onended = () => {
      this.activeScratchSources.delete(source);
    };

    source.start(now, randomOffset, clipDuration + 0.01);
  }

  /** Brief sample triggered when adjusting Pen Scratch Volume slider */
  public playScratchPreview(tool: PenScratchTool = 'pen'): void {
    if (this.muted || this.scratchVolume <= 0.01) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastScratchAt < 95) return;
    this.lastScratchAt = 0;
    this.triggerPencilScratch(12, tool);
  }

  public stopPencilScratch(): void {
    this.activeScratchSources.forEach((src) => {
      try {
        src.stop();
      } catch {
        // Already stopped
      }
    });
    this.activeScratchSources.clear();
  }

  /** Crisp bubble-like 'pop' sound when filling colors in a drawing area */
  public playColorFillPop(): void {
    if (this.muted) return;
    this.playTone(340, 880, 0.085, 'sine', 0.16, 0);
    this.playTone(760, 1180, 0.055, 'triangle', 0.075, 0.022);
  }

  /** Light UI tap pop */
  public playPop(): void {
    if (this.muted) return;
    this.playTone(520, 760, 0.085, 'sine', 0.11);
  }

  /** Cheerful stamp thud-pop when placing shapes */
  public playStamp(): void {
    if (this.muted) return;
    this.playTone(340, 580, 0.12, 'triangle', 0.14);
  }

  /** Step-by-step progression chime */
  public playStep(): void {
    if (this.muted) return;
    this.playTone(523.25, 523.25, 0.11, 'triangle', 0.12, 0); // C5
    this.playTone(659.25, 659.25, 0.14, 'triangle', 0.12, 0.09); // E5
  }

  /** Gentle descending undo tone */
  public playUndo(): void {
    if (this.muted) return;
    this.playTone(480, 310, 0.11, 'sine', 0.1);
  }

  /** Celebratory chord arpeggio on completing or saving artwork */
  public playSuccessFanfare(): void {
    if (this.muted) return;
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
    notes.forEach((freq, idx) => {
      this.playTone(
        freq,
        freq,
        idx === notes.length - 1 ? 0.28 : 0.14,
        'triangle',
        0.13,
        idx * 0.09
      );
    });
  }
}

export const soundEffectsController = new SoundEffectsController();

export function useSoundEffectsMute(): [boolean, (muted?: boolean) => void] {
  const [muted, setMutedState] = useState<boolean>(() => soundEffectsController.isMuted());

  useEffect(() => {
    setMutedState(soundEffectsController.isMuted());
    return soundEffectsController.subscribe(setMutedState);
  }, []);

  const updateMute = (explicitMuted?: boolean) => {
    if (typeof explicitMuted === 'boolean') {
      soundEffectsController.setMuted(explicitMuted);
    } else {
      soundEffectsController.toggleMute();
    }
  };

  return [muted, updateMute];
}

export function usePenScratchVolume(): [number, (volume: number) => void] {
  const [scratchVolume, setScratchVolumeState] = useState<number>(() =>
    soundEffectsController.getScratchVolume()
  );

  useEffect(() => {
    setScratchVolumeState(soundEffectsController.getScratchVolume());
    return soundEffectsController.subscribeScratchVolume(setScratchVolumeState);
  }, []);

  const updateScratchVolume = (volume: number) => {
    soundEffectsController.setScratchVolume(volume);
  };

  return [scratchVolume, updateScratchVolume];
}
