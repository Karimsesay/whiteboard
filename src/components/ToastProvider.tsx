import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AlertCircle, CheckCircle2, Download, Info, X } from 'lucide-react';

export interface ToastDownloadLink {
  label: string;
  href: string;
  download: string;
}

export interface ShowToastInput {
  variant?: 'success' | 'error' | 'info';
  title: string;
  description?: string;
  downloadLink?: ToastDownloadLink;
  durationMs?: number;
  onDismiss?: () => void;
}

interface ToastRecord extends Required<Pick<ShowToastInput, 'variant' | 'title'>> {
  id: string;
  description?: string;
  downloadLink?: ToastDownloadLink;
  durationMs: number;
  onDismiss?: () => void;
}

interface ToastContextValue {
  showToast: (input: ShowToastInput) => string;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}

interface ToastCardProps {
  toast: ToastRecord;
  onDismiss: (id: string) => void;
}

const ToastCard: React.FC<ToastCardProps> = ({ toast, onDismiss }) => {
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused || toast.durationMs <= 0) return;
    const timer = window.setTimeout(() => {
      onDismiss(toast.id);
    }, toast.durationMs);
    return () => window.clearTimeout(timer);
  }, [paused, toast.durationMs, toast.id, onDismiss]);

  const icon =
    toast.variant === 'error' ? (
      <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
    ) : toast.variant === 'info' ? (
      <Info className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
    ) : (
      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
    );

  const borderClass =
    toast.variant === 'error'
      ? 'border-red-200 dark:border-red-900/70'
      : toast.variant === 'info'
      ? 'border-[#BFDBFE] dark:border-blue-800/70'
      : 'border-[#DED8CC] dark:border-[#2E3440]';

  return (
    <div
      role="status"
      aria-live={toast.variant === 'error' ? 'assertive' : 'polite'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`pointer-events-auto rounded-xl border ${borderClass} bg-white dark:bg-[#191D25] shadow-lg p-3.5 flex items-start gap-3 transition-all`}
    >
      {icon}
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-semibold text-[#1A1916] dark:text-[#F1EFEA] leading-snug">
            {toast.title}
          </p>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label="Dismiss notification"
            className="p-0.5 -mr-1 -mt-0.5 rounded text-[#7A756C] dark:text-[#9CA3AF] hover:text-[#1A1916] dark:hover:text-white hover:bg-[#F6F4EF] dark:hover:bg-[#262B36] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {toast.description && (
          <p className="text-[11px] text-[#5C5952] dark:text-[#9CA3AF] mt-0.5 break-words leading-relaxed">
            {toast.description}
          </p>
        )}

        {toast.downloadLink && (
          <div className="mt-2.5 flex items-center gap-2">
            <a
              href={toast.downloadLink.href}
              download={toast.downloadLink.download}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1A1916] hover:bg-[#2F2D28] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] text-white text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{toast.downloadLink.label}</span>
            </a>
          </div>
        )}
      </div>
    </div>
  );
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
  const dismissCallbacksRef = useRef<Map<string, () => void>>(new Map());

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    const cb = dismissCallbacksRef.current.get(id);
    if (cb) {
      dismissCallbacksRef.current.delete(id);
      try {
        cb();
      } catch {
        // Ignore cleanup errors
      }
    }
  }, []);

  const showToast = useCallback((input: ShowToastInput): string => {
    const id = `toast-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    if (input.onDismiss) {
      dismissCallbacksRef.current.set(id, input.onDismiss);
    }

    const record: ToastRecord = {
      id,
      variant: input.variant ?? 'success',
      title: input.title,
      description: input.description,
      downloadLink: input.downloadLink,
      durationMs: input.durationMs ?? (input.downloadLink ? 20_000 : 6_000),
      onDismiss: input.onDismiss,
    };

    setToasts((prev) => {
      const next = [...prev, record];
      if (next.length > 4) {
        const removed = next.shift();
        if (removed) {
          const cb = dismissCallbacksRef.current.get(removed.id);
          if (cb) {
            dismissCallbacksRef.current.delete(removed.id);
            try {
              cb();
            } catch {
              // Ignore cleanup errors
            }
          }
        }
      }
      return next;
    });

    return id;
  }, []);

  useEffect(() => {
    const callbacks = dismissCallbacksRef.current;
    return () => {
      callbacks.forEach((cb) => {
        try {
          cb();
        } catch {
          // Ignore cleanup errors
        }
      });
      callbacks.clear();
    };
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({ showToast, dismissToast }),
    [showToast, dismissToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toasts.length > 0 && (
        <div
          aria-label="Notifications"
          className="fixed bottom-4 right-4 z-50 flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
        >
          {toasts.map((toast) => (
            <ToastCard key={toast.id} toast={toast} onDismiss={dismissToast} />
          ))}
        </div>
      )}
    </ToastContext.Provider>
  );
};
