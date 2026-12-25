import { useEffect, useId, useRef } from 'react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      dlg.showModal();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className="w-full max-w-md rounded-xl border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.26)] bg-white dark:bg-[#161920] text-[#111318] dark:text-[#F5F6F8] p-5 luxury-surface"
    >
      <h1 id={titleId} className="text-sm font-bold tracking-tight">
        {title}
      </h1>
      <p className="mt-2 text-xs text-[#4B5563] dark:text-[#9CA3AF] leading-relaxed">{description}</p>
      <div className="mt-5 flex justify-end gap-2">
        <button
          type="button"
          autoFocus
          onClick={onCancel}
          className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-[#E6E8EE] dark:border-white/12 hover:bg-[#F7F8FA] dark:hover:bg-white/6"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg ${
            destructive
              ? 'bg-[#B91C1C] hover:bg-[#991B1B] text-white'
              : 'bg-[#111318] hover:bg-[#1F2430] text-[#F6DF92] border border-[#D4AF37]/45'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
