import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  ListTodo,
  MessageCircle,
  X,
} from 'lucide-react';
import { useToast } from '../../../core/components/ToastProvider';
import { RBButton } from '../../../core/components/ui';
import { smartExportFile } from '../../../core/services/fileExportService';
import type { DeliveryRecord, Program } from '../../../core/types';
import { buildPdfFilename, generateProductionsPdfBlob } from '../services/pdfReportService';
import { buildMondayPendingWhatsAppText } from '../services/mondayReportService';
import {
  computePeriodAnalytics,
  computeProgramDeliveryDates,
  formatHumanDateEs,
  getDayOfWeek,
  getPreviousWeekRange,
  getTodayKey,
  parseDateKey,
  WEEKDAY_INITIALS_ES,
} from '../utils/scheduleUtils';
import { PdfSavedConfirmationModal } from './PdfSavedConfirmationModal';

function formatShortDayDate(dateStr: string): string {
  const dow = WEEKDAY_INITIALS_ES[getDayOfWeek(dateStr)];
  return `${dow} ${formatHumanDateEs(dateStr, false)}`;
}

interface MondayPendingReportModalProps {
  open: boolean;
  isAutoScheduled: boolean;
  stationName: string;
  programs: Program[];
  deliveries: DeliveryRecord[];
  onAccept: (prevWeekStart: string) => void;
}

export const MondayPendingReportModal: React.FC<MondayPendingReportModalProps> = ({
  open,
  isAutoScheduled,
  stationName,
  programs,
  deliveries,
  onAccept,
}) => {
  const { showToast } = useToast();
  const todayKey = getTodayKey();
  const prevWeek = useMemo(() => getPreviousWeekRange(todayKey), [todayKey]);

  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [pdfConfirm, setPdfConfirm] = useState<{
    open: boolean;
    filename: string;
    message: string;
  }>({ open: false, filename: '', message: '' });

  const prevWeekAnalytics = useMemo(() => {
    if (!open) return null;
    return computePeriodAnalytics({
      programs,
      deliveries,
      periodStart: prevWeek.start,
      periodEnd: prevWeek.end,
      cutoffMode: 'full_period',
    });
  }, [open, programs, deliveries, prevWeek]);

  const pendingItems = useMemo(() => {
    if (!open || !prevWeekAnalytics) return [];
    return computeProgramDeliveryDates({
      programs,
      deliveries,
      periodStart: prevWeekAnalytics.periodStart,
      cutoffDate: prevWeekAnalytics.cutoffDate,
      evaluatedDates: prevWeekAnalytics.dailySeries.map((d) => d.date),
    })
      .filter((item) => item.pending > 0)
      .sort((a, b) => b.pending - a.pending || (a.program.orderIndex || 0) - (b.program.orderIndex || 0));
  }, [open, prevWeekAnalytics, programs, deliveries]);

  const periodLabel = useMemo(
    () => `Del ${formatHumanDateEs(prevWeek.start, false)} al ${formatHumanDateEs(prevWeek.end)}`,
    [prevWeek]
  );

  const whatsappText = useMemo(
    () =>
      buildMondayPendingWhatsAppText({
        stationName,
        periodLabel,
        pendingItems,
        totalPending: prevWeekAnalytics?.totals.pending ?? 0,
      }),
    [stationName, periodLabel, pendingItems, prevWeekAnalytics]
  );

  const whatsappHref = useMemo(
    () => `https://wa.me/?text=${encodeURIComponent(whatsappText)}`,
    [whatsappText]
  );

  useEffect(() => {
    if (!open) return;
    setCopiedSummary(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !pdfConfirm.open) {
        onAccept(prevWeek.start);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, pdfConfirm.open, onAccept, prevWeek.start]);

  if (!open || !prevWeekAnalytics) return null;

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(whatsappText);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2500);
      showToast({
        title: 'Resumen copiado',
        description: 'El listado de pendientes quedó copiado en el portapapeles.',
        variant: 'success',
      });
    } catch {
      showToast({
        title: 'No se pudo copiar',
        description: 'Usa el botón Compartir por WhatsApp para enviar el resumen.',
        variant: 'warning',
      });
    }
  };

  const handleDownloadPdf = async () => {
    setGeneratingPdf(true);
    try {
      const { year, month } = parseDateKey(prevWeek.start);
      const blob = generateProductionsPdfBlob({
        stationName,
        reportTitle: 'Reporte Semanal de Producciones Pendientes',
        periodLabel,
        analytics: prevWeekAnalytics,
        deliveries,
        includeMonthlyMatrix: false,
        includeSignature: true,
        year,
        month,
        reportFilterMode: 'pending_only',
      });

      const filename = buildPdfFilename(`Semana_Anterior_${prevWeek.start}`, 'pending_only');
      const res = await smartExportFile({
        filename,
        blob,
        mimeType: 'application/pdf',
        description: 'Informe semanal de pendientes RB Control Musical',
        extensions: ['.pdf'],
        mode: 'auto',
      });

      if (res.success) {
        setPdfConfirm({
          open: true,
          filename,
          message: res.message,
        });
      } else if (!res.cancelled) {
        showToast({
          title: 'No se pudo generar el PDF',
          description: res.message,
          variant: 'error',
        });
      }
    } finally {
      setGeneratingPdf(false);
    }
  };

  return (
    <>
      <div
        data-guide-ignore="true"
        className="fixed inset-0 z-[55] flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-3 sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="monday-report-title"
      >
        <div className="w-[92vw] sm:w-[82vw] max-w-5xl h-[82vh] max-h-[82vh] flex flex-col overflow-hidden rounded-2xl border border-[#DCE4F0] bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
          {/* Top Header */}
          <div className="shrink-0 bg-[#1E4178] px-5 py-4 text-white border-b-2 border-[#A33737] flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#A33737] text-white">
                <ListTodo className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-200">
                  {isAutoScheduled
                    ? 'Informe automático · Lunes 9:00 a.m.'
                    : 'Vista previa · Informe de semana anterior'}
                </p>
                <h2 id="monday-report-title" className="font-display text-base sm:text-lg font-bold leading-snug">
                  Programas con producciones pendientes ({periodLabel})
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onAccept(prevWeek.start)}
              aria-label="Cerrar informe semanal"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Summary Bar */}
          <div className="shrink-0 border-b border-[#DCE4F0] dark:border-slate-800 bg-[#F4F7FC] dark:bg-slate-950/60 px-5 py-3 grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-[#DCE4F0] bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] font-semibold text-[#556987] dark:text-slate-400">
                Programas con pendientes
              </p>
              <p className="mt-0.5 font-mono text-xl font-extrabold tabular-nums text-[#A33737] dark:text-red-400">
                {pendingItems.length}
              </p>
            </div>
            <div className="rounded-xl border border-[#DCE4F0] bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] font-semibold text-[#556987] dark:text-slate-400">
                Producciones pendientes
              </p>
              <p className="mt-0.5 font-mono text-xl font-extrabold tabular-nums text-[#A33737] dark:text-red-400">
                {prevWeekAnalytics.totals.pending}
              </p>
            </div>
            <div className="rounded-xl border border-[#DCE4F0] bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] font-semibold text-[#556987] dark:text-slate-400">
                Cumplimiento semanal
              </p>
              <p className="mt-0.5 font-mono text-xl font-extrabold tabular-nums text-[#25589D] dark:text-blue-400">
                {prevWeekAnalytics.totals.compliancePct.toFixed(1)}%
              </p>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-5 space-y-2.5">
            {pendingItems.length === 0 ? (
              <div className="py-14 px-4 text-center space-y-2.5">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#ECF2FB] text-[#25589D] dark:bg-blue-950/50 dark:text-blue-400">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <h3 className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
                  Semana anterior al 100% sin pendientes
                </h3>
                <p className="text-xs text-[#556987] dark:text-slate-400 max-w-md mx-auto">
                  Todos los programas cumplieron con la entrega de sus producciones musicales durante la semana {periodLabel}.
                </p>
              </div>
            ) : (
              pendingItems.map((item) => (
                <div
                  key={item.program.id}
                  className="rounded-xl border border-[#E9D1D1] bg-[#FFFDFD] p-3.5 sm:p-4 dark:border-red-900/50 dark:bg-slate-950/40"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#F5E7E7] dark:border-slate-800">
                    <div className="flex items-center gap-2 min-w-0">
                      <h3 className="font-display text-sm font-bold text-[#153057] dark:text-slate-100 truncate">
                        {item.program.name}
                      </h3>
                      <span className="font-mono text-xs text-[#556987] dark:text-slate-400">
                        ({item.frequencyLabel})
                      </span>
                    </div>
                    <span className="font-mono text-xs font-bold tabular-nums text-[#A33737] dark:text-red-400">
                      {item.pending} {item.pending === 1 ? 'pendiente' : 'pendientes'}
                    </span>
                  </div>

                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {item.pendingDates.map((dt) => (
                      <span
                        key={dt}
                        className="inline-flex items-center gap-1 rounded-md border border-[#E5BEBE] bg-[#FBECEC] px-2 py-1 text-xs font-mono font-semibold text-[#8A2C2C] dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200"
                      >
                        <Calendar className="h-3 w-3 text-[#A33737] dark:text-red-400 shrink-0" />
                        {formatShortDayDate(dt)}
                      </span>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Footer Actions: WhatsApp, Descargar PDF, Aceptar */}
          <div className="shrink-0 border-t border-[#DCE4F0] dark:border-slate-800 bg-[#F8FAFD] dark:bg-slate-950/60 px-5 py-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 h-10 px-4 text-xs rounded-xl font-semibold bg-[#1E6B47] hover:bg-[#165236] text-white border border-[#175739] shadow-xs transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E6B47]"
              >
                <MessageCircle className="h-4 w-4" />
                Compartir por WhatsApp
              </a>

              <RBButton variant="secondary" size="md" onClick={handleCopySummary}>
                {copiedSummary ? <Check className="h-4 w-4 text-[#25589D]" /> : <Copy className="h-4 w-4 text-[#25589D]" />}
                {copiedSummary ? 'Copiado' : 'Copiar texto'}
              </RBButton>

              <RBButton
                variant="secondary"
                size="md"
                disabled={generatingPdf}
                onClick={handleDownloadPdf}
              >
                {generatingPdf ? (
                  <FileText className="h-4 w-4 animate-pulse text-[#A33737]" />
                ) : (
                  <Download className="h-4 w-4 text-[#A33737]" />
                )}
                Descargar PDF
              </RBButton>
            </div>

            <RBButton
              variant="primary"
              size="md"
              onClick={() => onAccept(prevWeek.start)}
            >
              Aceptar
            </RBButton>
          </div>
        </div>
      </div>

      <PdfSavedConfirmationModal
        open={pdfConfirm.open}
        filename={pdfConfirm.filename}
        message={pdfConfirm.message}
        onAccept={() => setPdfConfirm({ open: false, filename: '', message: '' })}
      />
    </>
  );
};
