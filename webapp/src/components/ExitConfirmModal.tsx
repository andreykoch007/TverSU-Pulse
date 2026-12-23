import React from 'react';
import { X } from 'lucide-react';

interface ExitConfirmModalProps {
  open: boolean;
  onCancel: () => void;
  onConfirmExit: () => void;
}

export const ExitConfirmModal: React.FC<ExitConfirmModalProps> = ({
  open,
  onCancel,
  onConfirmExit,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="exit-confirm-title"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-sm rounded-2xl border app-surface p-6 shadow-2xl anim-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="exit-confirm-title" className="text-base font-semibold">
            Выйти из приложения?
          </h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Закрыть"
            className="p-1.5 -m-1.5 rounded-lg app-text-muted hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="mt-2.5 text-sm app-text-muted leading-relaxed">
          Вы сейчас на главном экране «Расписание». Подтвердите, если хотите свернуть или закрыть приложение.
        </p>

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border app-border px-4 py-2.5 text-sm font-medium hover:bg-black/[0.04] dark:hover:bg-white/[0.06] whitespace-nowrap"
          >
            Остаться
          </button>
          <button
            type="button"
            onClick={onConfirmExit}
            className="rounded-xl app-btn-primary px-4 py-2.5 text-sm font-medium whitespace-nowrap"
          >
            Выйти
          </button>
        </div>
      </div>
    </div>
  );
};
