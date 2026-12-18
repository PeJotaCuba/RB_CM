import React, { useEffect, useMemo } from 'react';
import { CheckCircle2, FileCheck2, FileText, ListTodo, X } from 'lucide-react';
import { RBButton } from '../../../core/components/ui';
import type { DeliveryRecord, Program } from '../../../core/types';
import type { PdfReportFilterMode } from '../services/pdfReportService';
import {
  computeProgramDeliveryDates,
  formatHumanDateEs,
  type PeriodAnalyticsResult,
} from '../utils/scheduleUtils';

interface PdfExportChoiceModalProps {
  open: boolean;
  onClose: () => void;
  periodLabel: string;
  analytics: PeriodAnalyticsResult;
  programs: Program[];
  deliveries: DeliveryRecord[];
  includeMonthlyMatrix: boolean;
  generating: boolean;
  onSelectMode: (filterMode: PdfReportFilterMode) => void;
}

export const PdfExportChoiceModal: React.FC<PdfExportChoiceModalProps> = ({
  open,
  onClose,
  periodLabel,
  analytics,
  programs,
  deliveries,
  includeMonthlyMatrix,
  generating,
  onSelectMode,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !generating) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, generating, onClose]);

  const pendingPreview = useMemo(() => {
    if (!open) return [];
    return computeProgramDeliveryDates({
      programs,
      deliveries,
      periodStart: analytics.periodStart,
      cutoffDate: analytics.cutoffDate,
      evaluatedDates: analytics.dailySeries.map((d) => d.date),
    }).filter((item) => item.pending > 0);
  }, [open, programs, deliveries, analytics]);

  if (!open) return null;

  return (
    <div
      data-guide-ignore="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-[2px] p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-choice-modal-title"
      onClick={() => !generating && onClose()}
    >
      <div
        className="w-[92vw] sm:w-[82vw] max-w-5xl h-[82vh] max-h-[82vh] flex flex-col overflow-hidden rounded-2xl border border-[#DCE4F0] bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 bg-[#1E4178] px-5 py-4 text-white border-b-2 border-[#A33737] flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/12 text-white">
              <FileText className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 id="pdf-choice-modal-title" className="font-display text-base sm:text-lg font-bold leading-snug">
                Elige el tipo de reporte PDF · {periodLabel}
              </h2>
              <p className="text-xs text-blue-100/90 mt-0.5 truncate">
                {analytics.cutoffDescription}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={generating}
            onClick={onClose}
            aria-label="Cerrar opciones de PDF"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6 space-y-5">
          {/* Two Distinct PDF Options */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Option 1: Complete PDF */}
            <div className="rounded-2xl border border-[#CBD7EA] bg-[#F8FAFD] p-5 flex flex-col justify-between gap-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="space-y-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#25589D] text-white">
                    <FileCheck2 className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
                      PDF Completo
                    </h3>
                    <p className="text-xs text-[#556987] dark:text-slate-400">
                      Todos los programas evaluados
                    </p>
                  </div>
                </div>

                <ul className="space-y-1.5 text-xs text-[#3F5475] dark:text-slate-300">
                  <li>
                    • Incluye los <strong>{analytics.programStats.length}</strong> programas del período.
                  </li>
                  <li>
                    • Muestra programadas ({analytics.totals.scheduled}), entregadas ({analytics.totals.delivered}), pendientes ({analytics.totals.pending}) y % de cumplimiento.
                  </li>
                  {includeMonthlyMatrix && (
                    <li>• Incluye la matriz horizontal mensual (días 1 al 31).</li>
                  )}
                </ul>
              </div>

              <RBButton
                variant="primary"
                size="lg"
                disabled={generating}
                onClick={() => onSelectMode('complete')}
                className="w-full"
              >
                <FileText className="h-4 w-4" />
                {generating ? 'Generando PDF...' : 'Generar PDF completo'}
              </RBButton>
            </div>

            {/* Option 2: Pending Only PDF */}
            <div className="rounded-2xl border border-[#E5BEBE] bg-[#FFFDFD] p-5 flex flex-col justify-between gap-4 dark:border-red-900/60 dark:bg-slate-950/60">
              <div className="space-y-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#A33737] text-white">
                    <ListTodo className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
                      PDF Solo Pendientes
                    </h3>
                    <p className="text-xs text-[#8A2C2C] dark:text-red-300">
                      Únicamente programas con entregas pendientes
                    </p>
                  </div>
                </div>

                <ul className="space-y-1.5 text-xs text-[#3F5475] dark:text-slate-300">
                  <li>
                    • Filtra solo los <strong>{pendingPreview.length}</strong> programas con atrasos al corte.
                  </li>
                  <li>
                    • Detalla las <strong>{analytics.totals.pending}</strong> entregas pendientes con sus fechas exactas por programa.
                  </li>
                  <li>• Ideal para seguimiento rápido y reclamo puntual de entregas.</li>
                </ul>
              </div>

              <RBButton
                variant="danger"
                size="lg"
                disabled={generating}
                onClick={() => onSelectMode('pending_only')}
                className="w-full"
              >
                <ListTodo className="h-4 w-4" />
                {generating ? 'Generando PDF...' : 'Generar PDF solo pendientes'}
              </RBButton>
            </div>
          </div>

          {/* Pending Preview List inside the ~80% Modal */}
          <div className="rounded-2xl border border-[#DCE4F0] dark:border-slate-800 overflow-hidden">
            <div className="bg-[#F4F7FC] dark:bg-slate-950/60 px-4 py-3 border-b border-[#DCE4F0] dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-display text-xs sm:text-sm font-bold text-[#153057] dark:text-slate-100">
                Vista previa de programas incluidos en "PDF Solo Pendientes"
              </h4>
              <span className="font-mono text-xs font-semibold tabular-nums text-[#A33737] dark:text-red-400">
                {pendingPreview.length} programas · {analytics.totals.pending} pendientes
              </span>
            </div>

            {pendingPreview.length === 0 ? (
              <div className="p-6 text-center space-y-1.5">
                <CheckCircle2 className="h-6 w-6 text-[#25589D] mx-auto" />
                <p className="text-sm font-semibold text-[#153057] dark:text-slate-100">
                  No hay programas con entregas pendientes en este período
                </p>
                <p className="text-xs text-[#556987] dark:text-slate-400">
                  Si generas el PDF solo pendientes, reflejará que todos los programas están al día.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#EDF2FA] dark:divide-slate-800 max-h-64 overflow-y-auto custom-scrollbar">
                {pendingPreview.map((item) => (
                  <div
                    key={item.program.id}
                    className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-xs"
                  >
                    <div className="font-semibold text-[#1B3861] dark:text-slate-100">
                      {item.program.name}{' '}
                      <span className="font-mono font-normal text-[#556987]">
                        ({item.frequencyLabel})
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-[#A33737] dark:text-red-400 whitespace-nowrap">
                        {item.pending} pend.:
                      </span>
                      <span className="text-[#465B7C] dark:text-slate-300 font-mono">
                        {item.pendingDates.map((d) => formatHumanDateEs(d, false)).join(', ')}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="shrink-0 border-t border-[#DCE4F0] dark:border-slate-800 bg-[#F8FAFD] dark:bg-slate-950/60 px-5 py-3 flex justify-end">
          <RBButton variant="secondary" size="md" disabled={generating} onClick={onClose}>
            Cancelar
          </RBButton>
        </div>
      </div>
    </div>
  );
};
