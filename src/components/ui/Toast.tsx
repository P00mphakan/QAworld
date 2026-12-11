import { useEffect, useState } from 'react';
import { CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  message: string;
  tone?: 'info' | 'success' | 'warning' | 'danger';
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

interface ToastContainerProps {
  toast: ToastItem | null;
  onDismiss: () => void;
  position?: 'bottom' | 'top';
}

export function ToastContainer({ toast, onDismiss, position = 'bottom' }: ToastContainerProps) {
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (!toast || paused) return;
    const ms = toast.durationMs ?? (toast.onAction ? 6000 : 4000);
    const timer = window.setTimeout(onDismiss, ms);
    return () => window.clearTimeout(timer);
  }, [toast, paused, onDismiss]);

  if (!toast) return null;

  const tone = toast.tone ?? 'info';
  const Icon =
    tone === 'success'
      ? CheckCircle2
      : tone === 'warning' || tone === 'danger'
        ? AlertTriangle
        : Info;

  const iconColor =
    tone === 'success'
      ? 'text-[#34D399]'
      : tone === 'warning'
        ? 'text-[#FBBF24]'
        : tone === 'danger'
          ? 'text-[#F87171]'
          : 'text-[#8C9BFF]';

  const posClass =
    position === 'top'
      ? 'top-4 left-1/2 -translate-x-1/2'
      : 'bottom-24 lg:bottom-6 left-1/2 -translate-x-1/2';

  return (
    <div
      role="status"
      aria-live="polite"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`fixed ${posClass} z-[var(--z-toast)] w-max max-w-[calc(100vw-24px)] bg-[var(--ml-ink)] text-white rounded-full px-3.5 sm:px-4 py-2 sm:py-2.5 shadow-[var(--shadow-2)] flex items-center flex-nowrap gap-2 sm:gap-2.5 text-xs sm:text-sm font-medium`}
    >
      <Icon className={`w-4 h-4 shrink-0 ${iconColor}`} aria-hidden="true" />
      <span className="whitespace-nowrap truncate leading-[1.4]">{toast.message}</span>
      {toast.actionLabel && toast.onAction && (
        <button
          type="button"
          onClick={() => {
            toast.onAction?.();
            onDismiss();
          }}
          className="ml-0.5 px-2.5 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-white font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          {toast.actionLabel}
        </button>
      )}
      <button
        type="button"
        onClick={onDismiss}
        aria-label="ปิดการแจ้งเตือน"
        className="ml-0.5 p-1 rounded-full hover:bg-white/15 text-white/80 hover:text-white shrink-0 cursor-pointer"
      >
        <X className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
