import React, { useEffect } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { RBButton } from '../../../core/components/ui';

interface PdfSavedConfirmationModalProps {
  open: boolean;
  filename: string;
  message: string;
  onAccept: () => void;
}

export const PdfSavedConfirmationModal: React.FC<PdfSavedConfirmationModalProps> = ({
  open,
  filename,
  message,
  onAccept,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        onAccept();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onAccept]);

  if (!open) return null;

  return (
    <div
      data-guide-ignore="true"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/55 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-saved-confirm-title"
      onClick={onAccept}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[#DCE4F0] bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#ECF2FB] text-[#25589D] dark:bg-blue-950/50 dark:text-blue-400">
            <CheckCircle2 className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <h3
              id="pdf-saved-confirm-title"
              className="font-display text-base font-bold text-[#153057] dark:text-slate-100"
            >
              PDF generado y guardado correctamente
            </h3>
            <p className="mt-1 text-xs text-[#465B7C] dark:text-slate-300 leading-relaxed">
              {message}
            </p>
            {filename && (
              <p className="mt-2 rounded-lg border border-[#DCE4F0] bg-[#F4F7FC] px-2.5 py-1.5 font-mono text-[11px] font-semibold text-[#1E4178] dark:border-slate-800 dark:bg-slate-950/70 dark:text-blue-300 break-all">
                {filename}
              </p>
            )}
          </div>
        </div>

        <div className="flex justify-end pt-1">
          <RBButton variant="primary" size="md" onClick={onAccept}>
            Aceptar
          </RBButton>
        </div>
      </div>
    </div>
  );
};
