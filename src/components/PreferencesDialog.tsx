import React, { useState } from 'react';
import { Moon, Sun, X } from 'lucide-react';
import {
  ExportFormat,
  ExportFps,
  StudioPreferences,
  SurfaceStyle,
} from '../types/studio';
import { ThemeMode } from '../utils/theme';

interface PreferencesDialogProps {
  preferences: StudioPreferences;
  theme: ThemeMode;
  onChangeTheme: (theme: ThemeMode) => void;
  onSave: (prefs: StudioPreferences) => void;
  onClose: () => void;
}

const TARGET_PRESETS = [
  { sec: 22, label: '22s' },
  { sec: 60, label: '1m' },
  { sec: 180, label: '3m' },
  { sec: 300, label: '5m' },
  { sec: 600, label: '10m' },
];

export const PreferencesDialog: React.FC<PreferencesDialogProps> = ({
  preferences,
  theme,
  onChangeTheme,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState<StudioPreferences>(preferences);
  const [draftTheme, setDraftTheme] = useState<ThemeMode>(theme);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="prefs-title"
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md bg-white dark:bg-[#171A21] border border-[#DED8CC] dark:border-[#2A303B] rounded-xl shadow-lg overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-4 border-b border-[#EAE6DC] dark:border-[#262B35] flex items-center justify-between shrink-0">
          <h2 id="prefs-title" className="font-display text-base font-bold text-[#1A1916] dark:text-[#F1EFEA]">
            Studio Preferences
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preferences"
            className="p-1.5 rounded-md text-[#5C5952] dark:text-[#9CA3AF] hover:text-[#1A1916] dark:hover:text-white hover:bg-[#F6F4EF] dark:hover:bg-[#232833] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex flex-col gap-5 overflow-y-auto">
          <div className="flex flex-col gap-2">
            <label className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
              Studio Appearance
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setDraftTheme('light');
                  onChangeTheme('light');
                }}
                className={`py-2 px-3 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  draftTheme === 'light'
                    ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/60 text-[#1E40AF] dark:text-blue-300'
                    : 'border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#1E222B] text-[#1A1916] dark:text-[#D1D5DB]'
                }`}
              >
                <Sun className="w-3.5 h-3.5 text-amber-500" />
                <span>Light Mode</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraftTheme('dark');
                  onChangeTheme('dark');
                }}
                className={`py-2 px-3 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  draftTheme === 'dark'
                    ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/60 text-[#1E40AF] dark:text-blue-300'
                    : 'border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#1E222B] text-[#1A1916] dark:text-[#D1D5DB]'
                }`}
              >
                <Moon className="w-3.5 h-3.5 text-blue-400" />
                <span>Dark Mode</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
              Default Animation Length for New Uploads
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {TARGET_PRESETS.map((p) => (
                <button
                  key={p.sec}
                  type="button"
                  onClick={() => setDraft({ ...draft, defaultTargetDuration: p.sec })}
                  className={`py-2 rounded-lg border text-xs font-mono-tabular font-medium transition-colors cursor-pointer ${
                    draft.defaultTargetDuration === p.sec
                      ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/60 text-[#1E40AF] dark:text-blue-300'
                      : 'border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#1E222B] text-[#1A1916] dark:text-[#D1D5DB]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
              Default Download Format
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'mp4', label: 'MP4 Video (.mp4)' },
                  { id: 'webm', label: 'WebM Video (.webm)' },
                  { id: 'png', label: 'PNG Frames (.zip)' },
                  { id: 'layers-zip', label: 'Layered Clips (.zip)' },
                ] as { id: ExportFormat | 'layers-zip'; label: string }[]
              ).map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => setDraft({ ...draft, defaultExportFormat: fmt.id })}
                  className={`py-2 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                    (draft.defaultExportFormat || 'mp4') === fmt.id
                      ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/60 text-[#1E40AF] dark:text-blue-300'
                      : 'border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#1E222B] text-[#1A1916] dark:text-[#D1D5DB]'
                  }`}
                >
                  {fmt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
              Video Canvas &amp; Export Resolution
            </label>
            <div className="px-3 py-2.5 rounded-lg border border-[#BFDBFE] dark:border-blue-800 bg-[#EFF6FF] dark:bg-blue-950/40 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#1E40AF] dark:text-blue-300">
                1080 × 1920 Full HD · 9:16 Vertical
              </span>
              <span className="text-[11px] font-mono-tabular text-[#1E40AF] dark:text-blue-300">
                YouTube Shorts
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
              Default Canvas Surface
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(
                [
                  { id: 'paper', label: 'Warm Paper' },
                  { id: 'wood', label: 'Wood Board' },
                  { id: 'whiteboard', label: 'Whiteboard' },
                  { id: 'chalkboard', label: 'Chalkboard' },
                  { id: 'transparent', label: 'Transparent' },
                ] as { id: SurfaceStyle; label: string }[]
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setDraft({ ...draft, defaultExportSurface: s.id })}
                  className={`py-2 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                    draft.defaultExportSurface === s.id
                      ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/60 text-[#1E40AF] dark:text-blue-300'
                      : 'border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#1E222B] text-[#1A1916] dark:text-[#D1D5DB]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
              Default Export Frame Rate
            </label>
            <div className="grid grid-cols-3 gap-2">
              {([15, 24, 30] as ExportFps[]).map((fps) => (
                <button
                  key={fps}
                  type="button"
                  onClick={() => setDraft({ ...draft, defaultExportFps: fps })}
                  className={`py-2 rounded-lg border text-xs font-mono-tabular font-medium transition-colors cursor-pointer ${
                    draft.defaultExportFps === fps
                      ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/60 text-[#1E40AF] dark:text-blue-300'
                      : 'border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#1E222B] text-[#1A1916] dark:text-[#D1D5DB]'
                  }`}
                >
                  {fps} fps
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
              Default Export Video Speed
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {([0.5, 0.75, 1, 1.5, 2] as const).map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setDraft({ ...draft, defaultExportSpeed: sp })}
                  className={`py-2 rounded-lg border text-xs font-mono-tabular font-medium transition-colors cursor-pointer ${
                    Math.abs((draft.defaultExportSpeed ?? 1) - sp) < 0.04
                      ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/60 text-[#1E40AF] dark:text-blue-300'
                      : 'border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#1E222B] text-[#1A1916] dark:text-[#D1D5DB]'
                  }`}
                >
                  {sp}×
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between p-3 rounded-lg border border-[#DED8CC] dark:border-[#2E3440] bg-[#FAF8F3] dark:bg-[#1E222B] cursor-pointer">
            <span className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA]">
              Include drawing hand in exports
            </span>
            <input
              type="checkbox"
              checked={draft.defaultIncludeHand}
              onChange={(e) => setDraft({ ...draft, defaultIncludeHand: e.target.checked })}
              className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer"
            />
          </label>
        </div>

        <div className="px-5 py-3.5 border-t border-[#EAE6DC] dark:border-[#262B35] bg-[#FAF8F3] dark:bg-[#14171D] flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[#DED8CC] dark:border-[#2E3440] bg-white dark:bg-[#1E222B] text-xs font-medium text-[#1A1916] dark:text-[#D1D5DB] hover:bg-[#F2EFE8] dark:hover:bg-[#272C37] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(draft);
              onClose();
            }}
            className="px-4 py-2 rounded-lg bg-[#1A1916] hover:bg-[#2F2D28] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] text-xs font-semibold text-white cursor-pointer"
          >
            Save Preferences
          </button>
        </div>
      </div>
    </div>
  );
};
