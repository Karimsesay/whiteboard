import React, { useMemo, useState } from 'react';
import {
  ChevronRight,
  Download,
  FolderHeart,
  Lock,
  Paintbrush,
  Share2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useToast } from '../components/ToastProvider';
import { useSoundEffectsMute } from './SoundEffectsController';
import { playPopSound, playSuccessFanfare } from './kidsSounds';
import { KIDS_CATEGORIES } from './kidsTemplates';
import { KidsCategory, KidsSavedArtwork } from './kidsTypes';

export interface KidsGalleryProps {
  artworks: KidsSavedArtwork[];
  muted?: boolean;
  onBackToDrawing: () => void;
  onOpenArtwork: (art: KidsSavedArtwork) => void;
  onDownloadArtwork: (dataUrl: string, title: string) => void;
  onDeleteArtwork: (id: string) => void;
}

const MODE_LABELS: Record<KidsSavedArtwork['mode'], string> = {
  'step-by-step': 'Step-by-Step',
  trace: 'Trace & Draw',
  colouring: 'Colouring Book',
  'free-draw': 'Free Draw',
};

export const KidsGallery: React.FC<KidsGalleryProps> = ({
  artworks,
  muted: mutedProp,
  onBackToDrawing,
  onOpenArtwork,
  onDownloadArtwork,
  onDeleteArtwork,
}) => {
  const { showToast } = useToast();
  const [globalMuted] = useSoundEffectsMute();
  const muted = mutedProp ?? globalMuted;

  const [categoryFilter, setCategoryFilter] = useState<KidsCategory | 'freestyle' | 'all'>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Parental Approval Required modal state
  const [parentGateTarget, setParentGateTarget] = useState<KidsSavedArtwork | null>(null);
  const [parentPuzzle, setParentPuzzle] = useState<{ a: number; b: number; op: '+' | '×' }>({
    a: 14,
    b: 8,
    op: '+',
  });
  const [parentAnswerInput, setParentAnswerInput] = useState<string>('');
  const [parentAnswerError, setParentAnswerError] = useState<string | null>(null);

  const visibleArtworks = useMemo(() => {
    if (categoryFilter === 'all') return artworks;
    return artworks.filter((a) => a.category === categoryFilter);
  }, [artworks, categoryFilter]);

  const availableCategories = useMemo(() => {
    const present = new Set(artworks.map((a) => a.category));
    const list: Array<{ id: KidsCategory | 'freestyle'; label: string }> = [];
    for (const cat of KIDS_CATEGORIES) {
      if (present.has(cat.id)) {
        list.push({ id: cat.id, label: cat.label });
      }
    }
    if (present.has('freestyle')) {
      list.push({ id: 'freestyle', label: 'Free Draw' });
    }
    return list;
  }, [artworks]);

  const openParentalGate = (art: KidsSavedArtwork) => {
    playPopSound(muted);
    const useMultiply = Math.random() > 0.5;
    const a = useMultiply ? Math.floor(Math.random() * 5) + 4 : Math.floor(Math.random() * 14) + 11;
    const b = useMultiply ? Math.floor(Math.random() * 6) + 3 : Math.floor(Math.random() * 9) + 4;
    setParentPuzzle({ a, b, op: useMultiply ? '×' : '+' });
    setParentAnswerInput('');
    setParentAnswerError(null);
    setParentGateTarget(art);
  };

  const handleVerifyParentAndShare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parentGateTarget) return;

    const expected =
      parentPuzzle.op === '×'
        ? parentPuzzle.a * parentPuzzle.b
        : parentPuzzle.a + parentPuzzle.b;

    if (!parentAnswerInput.trim() || Number(parentAnswerInput.trim()) !== expected) {
      setParentAnswerError(
        'Incorrect answer. Please ask a parent or grown-up to solve the math check.'
      );
      return;
    }

    const target = parentGateTarget;
    setParentGateTarget(null);

    try {
      const res = await fetch(target.imageDataUrl);
      const blob = await res.blob();
      const safeSlug =
        target.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'kids-artwork';
      const file = new File([blob], `${safeSlug}.png`, { type: 'image/png' });

      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        (!navigator.canShare || navigator.canShare({ files: [file] }))
      ) {
        await navigator.share({
          title: target.title,
          text: `Look at "${target.title}" created in Kids Easy Drawing Studio!`,
          files: [file],
        });
        playSuccessFanfare(muted);
        showToast({
          variant: 'success',
          title: 'Artwork shared!',
          description: `"${target.title}" was shared with parental approval.`,
        });
        return;
      }
    } catch {
      // Fallback cleanly to downloading the share-ready image when native Share API is unavailable or cancelled
    }

    onDownloadArtwork(target.imageDataUrl, target.title);
    showToast({
      variant: 'success',
      title: 'Parental approval verified',
      description: `Downloaded ${target.title}.png so a parent can share it safely.`,
    });
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div className="max-w-6xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-[#F4F1EA]">
              My Art Gallery
            </h1>
            <p className="text-sm text-slate-600 dark:text-[#A39E93] mt-1">
              Your saved drawings stay private on this device. External sharing requires parental
              approval.
            </p>
          </div>
          <button
            type="button"
            onClick={onBackToDrawing}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Paintbrush className="w-4 h-4" />
            <span>Back to Drawing</span>
          </button>
        </div>

        {availableCategories.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-5">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                categoryFilter === 'all'
                  ? 'bg-slate-900 dark:bg-[#2563EB] text-white'
                  : 'bg-white dark:bg-[#1E1D19] border border-slate-200 dark:border-[#32302A] text-slate-700 dark:text-[#E5E0D5] hover:bg-slate-50 dark:hover:bg-[#262520]'
              }`}
            >
              All ({artworks.length})
            </button>
            {availableCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  categoryFilter === cat.id
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-white dark:bg-[#1E1D19] border border-slate-200 dark:border-[#32302A] text-slate-700 dark:text-[#E5E0D5] hover:bg-slate-50 dark:hover:bg-[#262520]'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        )}

        {visibleArtworks.length === 0 ? (
          <div className="bg-white dark:bg-[#1E1D19] rounded-2xl border border-slate-200 dark:border-[#32302A] p-10 text-center max-w-lg mx-auto mt-8">
            <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-[#1E3A8A]/40 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center mx-auto mb-4">
              <FolderHeart className="w-7 h-7" />
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-[#F4F1EA]">
              {artworks.length === 0
                ? 'Your art gallery is ready!'
                : 'No drawings in this category yet'}
            </h2>
            <p className="text-sm text-slate-600 dark:text-[#A39E93] mt-1.5">
              {artworks.length === 0
                ? 'Draw or colour a picture and tap Save Artwork to keep it in your private gallery.'
                : 'Switch back to All to see all of your saved pictures.'}
            </p>
            <button
              type="button"
              onClick={
                artworks.length === 0 ? onBackToDrawing : () => setCategoryFilter('all')
              }
              className="mt-5 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#2563EB] text-white text-sm font-semibold cursor-pointer"
            >
              {artworks.length === 0 ? 'Start Drawing' : 'Show All Drawings'}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {visibleArtworks.map((art) => {
              const catLabel =
                art.category === 'freestyle'
                  ? 'Free Draw'
                  : KIDS_CATEGORIES.find((c) => c.id === art.category)?.label || 'Drawing';
              const isConfirmingDelete = confirmDeleteId === art.id;

              return (
                <div
                  key={art.id}
                  className="bg-white dark:bg-[#1E1D19] rounded-2xl border border-slate-200 dark:border-[#32302A] p-4 flex flex-col gap-3 shadow-xs"
                >
                  <img
                    src={art.imageDataUrl}
                    alt={art.title}
                    className="w-full aspect-[3/2] object-contain rounded-xl border border-slate-100 dark:border-[#32302A] bg-white"
                  />
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-[#F4F1EA] truncate">
                      {art.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-[#A39E93] mt-0.5 truncate">
                      {catLabel} · {MODE_LABELS[art.mode] || 'Drawing'} ·{' '}
                      {new Date(art.createdAt).toLocaleDateString()}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenArtwork(art)}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#262520] hover:bg-slate-200 dark:hover:bg-[#32302A] text-slate-800 dark:text-[#F4F1EA] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Paintbrush className="w-3.5 h-3.5 shrink-0" />
                      <span>Keep Drawing</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDownloadArtwork(art.imageDataUrl, art.title)}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>Export / Download</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openParentalGate(art)}
                      className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-[#32302A] hover:bg-amber-50 dark:hover:bg-amber-950/30 hover:border-amber-200 dark:hover:border-amber-800 text-slate-700 dark:text-[#E5E0D5] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span>Share</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (!isConfirmingDelete) {
                          setConfirmDeleteId(art.id);
                          window.setTimeout(() => {
                            setConfirmDeleteId((cur) => (cur === art.id ? null : cur));
                          }, 3000);
                        } else {
                          setConfirmDeleteId(null);
                          onDeleteArtwork(art.id);
                        }
                      }}
                      aria-label={`Delete ${art.title}`}
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        isConfirmingDelete
                          ? 'bg-red-600 border-red-600 text-white'
                          : 'border-red-200 dark:border-red-800/70 hover:bg-red-50 dark:hover:bg-red-950/30 text-red-600 dark:text-red-400'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{isConfirmingDelete ? 'Tap to Remove' : 'Remove'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Parental Approval Required Modal Gate */}
      {parentGateTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="parent-gate-title"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleVerifyParentAndShare}
            className="w-full max-w-md bg-white dark:bg-[#1E1D19] rounded-2xl border border-slate-200 dark:border-[#32302A] shadow-xl p-6 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <h2
                  id="parent-gate-title"
                  className="font-display text-lg font-bold text-slate-900 dark:text-[#F4F1EA]"
                >
                  Parental Approval Required
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setParentGateTarget(null)}
                aria-label="Cancel external sharing"
                className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-500 dark:text-[#A39E93] hover:bg-slate-100 dark:hover:bg-[#262520] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-sm text-slate-600 dark:text-[#A39E93] leading-relaxed">
              Sharing <strong className="text-slate-900 dark:text-[#F4F1EA]">"{parentGateTarget.title}"</strong> outside
              the studio requires a grown-up. Ask a parent to solve this quick math check to
              continue:
            </p>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#262520] border border-slate-200 dark:border-[#32302A] flex items-center justify-between gap-4">
              <span className="font-mono-tabular text-xl font-bold text-slate-900 dark:text-[#F4F1EA]">
                {parentPuzzle.a} {parentPuzzle.op} {parentPuzzle.b} = ?
              </span>
              <input
                type="number"
                inputMode="numeric"
                value={parentAnswerInput}
                onChange={(e) => {
                  setParentAnswerInput(e.target.value);
                  setParentAnswerError(null);
                }}
                placeholder="Answer"
                aria-label="Parent verification math answer"
                autoFocus
                className="w-28 min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 dark:border-[#32302A] bg-white dark:bg-[#1E1D19] text-center font-mono-tabular text-base font-bold text-slate-900 dark:text-[#F4F1EA] focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            {parentAnswerError && (
              <p className="text-xs font-semibold text-red-600 dark:text-red-400">{parentAnswerError}</p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setParentGateTarget(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-[#32302A] text-sm font-semibold text-slate-700 dark:text-[#E5E0D5] hover:bg-slate-50 dark:hover:bg-[#262520] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                <span>Approve &amp; Share</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
