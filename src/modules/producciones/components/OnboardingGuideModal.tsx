import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { RadioBayamoBrandMark } from '../../../core/components/ui';
import { GuideCardsCarousel } from './GuideCardsCarousel';

interface OnboardingGuideModalProps {
  open: boolean;
  stationName: string;
  onComplete: () => void;
}

export const OnboardingGuideModal: React.FC<OnboardingGuideModalProps> = ({
  open,
  stationName,
  onComplete,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onComplete();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onComplete]);

  if (!open) return null;

  return (
    <div
      data-guide-ignore="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F2342]/60 p-0 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-guide-title"
    >
      <div className="w-full sm:max-w-3xl max-h-[94vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[#DCE4F0] bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Brand Header */}
        <div className="bg-[#1E4178] px-5 py-4 sm:px-6 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 border border-white/15 shrink-0">
              <RadioBayamoBrandMark className="h-5 w-6" accentRed />
            </div>
            <div className="min-w-0">
              <h2
                id="onboarding-guide-title"
                className="font-display text-base font-extrabold tracking-tight truncate"
              >
                Guía rápida de inicio · {stationName}
              </h2>
              <p className="text-xs text-blue-100/85 truncate">
                Recorre las 5 tarjetas principales o consulta la guía cuando quieras en el menú
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onComplete}
            aria-label="Cerrar guía de bienvenida"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-blue-100 hover:bg-white/10 hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6">
          <GuideCardsCarousel mode="modal" onFinish={onComplete} />
        </div>
      </div>
    </div>
  );
};
