import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-md pointer-events-none">
      {toasts.map((t) => {
        const colors =
          t.type === 'error'
            ? 'bg-red-50/95 dark:bg-[#2A1417]/92 border-red-200 dark:border-red-800/70 text-[#991B1B] dark:text-red-100'
            : t.type === 'success'
              ? 'bg-emerald-50/95 dark:bg-[#11241B]/92 border-emerald-200 dark:border-emerald-800/70 text-[#14532D] dark:text-emerald-100'
              : 'bg-white/95 dark:bg-[#161920]/92 border-[#E6E8EE] dark:border-[rgba(212,175,55,0.28)] text-[#111318] dark:text-[#F5F6F8]';
        return (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto backdrop-blur-md flex items-start gap-2.5 px-4 py-3 rounded-xl border luxury-surface text-xs ${colors}`}
          >
            {t.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" />
            ) : t.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-[#15803D] dark:text-[#4ADE80] shrink-0 mt-0.5" />
            ) : (
              <Info className="w-4 h-4 text-[#C5932C] shrink-0 mt-0.5" />
            )}
            <span className="flex-1 leading-snug font-medium">{t.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss notification"
              className="opacity-70 hover:opacity-100 p-0.5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
