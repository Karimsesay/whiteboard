import { soundEffectsController } from './SoundEffectsController';

// Re-export SoundEffectsController helpers while respecting any explicit muted flag
export {
  SoundEffectsController,
  soundEffectsController,
  usePenScratchVolume,
  useSoundEffectsMute,
} from './SoundEffectsController';
export type { PenScratchTool } from './SoundEffectsController';

export function playPencilScratchSound(muted: boolean, distancePx = 10) {
  if (muted) return;
  soundEffectsController.triggerPencilScratch(distancePx);
}

export function playPopSound(muted: boolean) {
  if (muted) return;
  soundEffectsController.playPop();
}

export function playStampSound(muted: boolean) {
  if (muted) return;
  soundEffectsController.playStamp();
}

export function playFillSound(muted: boolean) {
  if (muted) return;
  soundEffectsController.playColorFillPop();
}

export function playStepSound(muted: boolean) {
  if (muted) return;
  soundEffectsController.playStep();
}

export function playUndoSound(muted: boolean) {
  if (muted) return;
  soundEffectsController.playUndo();
}

export function playSuccessFanfare(muted: boolean) {
  if (muted) return;
  soundEffectsController.playSuccessFanfare();
}
