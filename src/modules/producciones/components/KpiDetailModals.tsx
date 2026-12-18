import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  ListTodo,
  Search,
  X,
} from 'lucide-react';
import {
  fieldClassName,
  RBButton,
  SegmentedControl,
} from '../../../core/components/ui';
import type { DeliveryRecord, Program, ViewId } from '../../../core/types';
import { cn } from '../../../core/utils/cn';
import {
  computePeriodAnalytics,
  computeProgramDeliveryDates,
  formatHumanDateEs,
  getDayOfWeek,
  getPreviousWeekRange,
  getTodayKey,
  WEEKDAY_INITIALS_ES,
  type PeriodAnalyticsResult,
} from '../utils/scheduleUtils';

function formatShortDayDate(dateStr: string): string {
  const dow = WEEKDAY_INITIALS_ES[getDayOfWeek(dateStr)];
  return `${dow} ${formatHumanDateEs(dateStr, false)}`;
}

interface DeliveredProgramsModalProps {
  open: boolean;
  onClose: () => void;
  periodTitle: string;
  analytics: PeriodAnalyticsResult;
  programs: Program[];
  deliveries: DeliveryRecord[];
  onNavigate: (view: ViewId) => void;
}

export const DeliveredProgramsModal: React.FC<DeliveredProgramsModalProps> = ({
  open,
  onClose,
  periodTitle,
  analytics,
  programs,
  deliveries,
  onNavigate,
}) => {
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    setSearchQuery('');
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const programDetails = useMemo(() => {
    if (!open) return [];
    const evaluatedDates = analytics.dailySeries.map((d) => d.date);
    return computeProgramDeliveryDates({
      programs,
      deliveries,
      periodStart: analytics.periodStart,
      cutoffDate: analytics.cutoffDate,
      evaluatedDates,
    });
  }, [open, programs, deliveries, analytics]);

  const filteredDetails = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return programDetails;
    return programDetails.filter((item) => item.program.name.toLowerCase().includes(q));
  }, [programDetails, searchQuery]);

  if (!open) return null;

  return (
    <div
      data-guide-ignore="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-[2px] p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delivered-modal-title"
      onClick={onClose}
    >
      <div
        className="w-[92vw] sm:w-[82vw] max-w-5xl h-[82vh] max-h-[82vh] flex flex-col overflow-hidden rounded-2xl border border-[#DCE4F0] bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 bg-[#1E4178] px-5 py-4 text-white border-b-2 border-[#A33737] flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/12 text-white">
              <ClipboardCheck className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 id="delivered-modal-title" className="font-display text-base sm:text-lg font-bold leading-snug">
                Entregadas en el período · {periodTitle}
              </h2>
              <p className="text-xs text-blue-100/90 mt-0.5 truncate">
                {analytics.cutoffDescription} · {analytics.totals.delivered} entregadas de{' '}
                {analytics.totals.scheduled} programadas ({analytics.totals.compliancePct.toFixed(1)}%)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle de entregadas"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Filter Bar */}
        <div className="shrink-0 border-b border-[#DCE4F0] dark:border-slate-800 bg-[#F4F7FC] dark:bg-slate-950/60 px-5 py-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7E90AC]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar programa..."
              className={cn(fieldClassName, 'h-9 w-full pl-9 pr-3 text-xs')}
            />
          </div>
          <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-[#3F5475] dark:text-slate-300">
            <span>
              Programas mostrados: <strong className="text-[#153057] dark:text-white">{filteredDetails.length}</strong>
            </span>
            <span>
              Total entregadas:{' '}
              <strong className="text-[#25589D] dark:text-blue-400">{analytics.totals.delivered}</strong>
            </span>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-5 space-y-2.5">
          {filteredDetails.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#556987] dark:text-slate-400">
              No hay programas que coincidan con la búsqueda actual.
            </div>
          ) : (
            filteredDetails.map((item) => (
              <div
                key={item.program.id}
                className="rounded-xl border border-[#DCE4F0] bg-white p-3.5 sm:p-4 dark:border-slate-800 dark:bg-slate-950/40"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#EDF2FA] dark:border-slate-800">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-sm font-bold text-[#153057] dark:text-slate-100">
                        {item.program.name}
                      </h3>
                      <span className="font-mono text-xs text-[#556987] dark:text-slate-400">
                        ({item.frequencyLabel})
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
                    <span className="font-bold text-[#25589D] dark:text-blue-400">
                      {item.delivered} entregadas de {item.scheduled}
                    </span>
                    <span className="font-semibold text-[#153057] dark:text-slate-200">
                      {item.compliancePct !== null ? `${item.compliancePct.toFixed(1)}%` : 'N/A'}
                    </span>
                  </div>
                </div>

                <div className="mt-2.5">
                  {item.deliveredDates.length === 0 ? (
                    <p className="text-xs text-[#7E90AC] dark:text-slate-500">
                      Sin fechas entregadas registradas en este período.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {item.deliveredDates.map((dt) => (
                        <span
                          key={dt}
                          className="inline-flex items-center gap-1 rounded-md border border-[#C6D7EE] bg-[#EDF3FC] px-2 py-1 text-xs font-mono font-semibold text-[#1E4178] dark:border-blue-900/70 dark:bg-blue-950/40 dark:text-blue-200"
                        >
                          <Calendar className="h-3 w-3 text-[#25589D] dark:text-blue-400 shrink-0" />
                          {formatShortDayDate(dt)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 border-t border-[#DCE4F0] dark:border-slate-800 bg-[#F8FAFD] dark:bg-slate-950/60 px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <RBButton
            variant="secondary"
            size="md"
            onClick={() => {
              onClose();
              onNavigate('matriz');
            }}
          >
            Abrir Control mensual
          </RBButton>
          <RBButton variant="primary" size="md" onClick={onClose}>
            Cerrar
          </RBButton>
        </div>
      </div>
    </div>
  );
};

interface PendingProgramsModalProps {
  open: boolean;
  onClose: () => void;
  periodTitle: string;
  analytics: PeriodAnalyticsResult;
  programs: Program[];
  deliveries: DeliveryRecord[];
  onNavigate: (view: ViewId) => void;
}

type PendingScopeMode = 'current' | 'previous_week';

export const PendingProgramsModal: React.FC<PendingProgramsModalProps> = ({
  open,
  onClose,
  periodTitle,
  analytics,
  programs,
  deliveries,
  onNavigate,
}) => {
  const todayKey = getTodayKey();
  const [scopeMode, setScopeMode] = useState<PendingScopeMode>('current');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    setScopeMode('current');
    setSearchQuery('');
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const previousWeekAnalytics = useMemo(() => {
    if (!open) return null;
    const prevRange = getPreviousWeekRange(todayKey);
    return computePeriodAnalytics({
      programs,
      deliveries,
      periodStart: prevRange.start,
      periodEnd: prevRange.end,
      cutoffMode: 'full_period',
    });
  }, [open, todayKey, programs, deliveries]);

  const activeAnalytics =
    scopeMode === 'previous_week' && previousWeekAnalytics ? previousWeekAnalytics : analytics;

  const activeScopeTitle =
    scopeMode === 'previous_week'
      ? `Semana anterior (${formatHumanDateEs(activeAnalytics.periodStart, false)} al ${formatHumanDateEs(
          activeAnalytics.periodEnd
        )})`
      : periodTitle;

  const pendingItems = useMemo(() => {
    if (!open) return [];
    const details = computeProgramDeliveryDates({
      programs,
      deliveries,
      periodStart: activeAnalytics.periodStart,
      cutoffDate: activeAnalytics.cutoffDate,
      evaluatedDates: activeAnalytics.dailySeries.map((d) => d.date),
    });
    const q = searchQuery.trim().toLowerCase();
    return details
      .filter((item) => item.pending > 0)
      .filter((item) => (!q ? true : item.program.name.toLowerCase().includes(q)))
      .sort((a, b) => b.pending - a.pending || (a.program.orderIndex || 0) - (b.program.orderIndex || 0));
  }, [open, programs, deliveries, activeAnalytics, searchQuery]);

  if (!open) return null;

  return (
    <div
      data-guide-ignore="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-[2px] p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pending-modal-title"
      onClick={onClose}
    >
      <div
        className="w-[92vw] sm:w-[82vw] max-w-5xl h-[82vh] max-h-[82vh] flex flex-col overflow-hidden rounded-2xl border border-[#DCE4F0] bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 bg-[#1E4178] px-5 py-4 text-white border-b-2 border-[#A33737] flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#A33737] text-white">
              <ListTodo className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 id="pending-modal-title" className="font-display text-base sm:text-lg font-bold leading-snug">
                Pendientes al corte · {activeScopeTitle}
              </h2>
              <p className="text-xs text-blue-100/90 mt-0.5 truncate">
                {activeAnalytics.totals.pending}{' '}
                {activeAnalytics.totals.pending === 1 ? 'producción pendiente' : 'producciones pendientes'} en{' '}
                {activeAnalytics.totals.programsWithDelayCount}{' '}
                {activeAnalytics.totals.programsWithDelayCount === 1 ? 'programa' : 'programas'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle de pendientes"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scope Switcher + Search Bar */}
        <div className="shrink-0 border-b border-[#DCE4F0] dark:border-slate-800 bg-[#F4F7FC] dark:bg-slate-950/60 px-5 py-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <SegmentedControl
              value={scopeMode}
              onChange={setScopeMode}
              options={[
                { id: 'current', label: 'Período actual' },
                { id: 'previous_week', label: 'Semana anterior' },
              ]}
            />
            <span className="text-xs text-[#556987] dark:text-slate-400">
              {activeAnalytics.cutoffDescription}
            </span>
          </div>

          <div className="relative sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7E90AC]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrar programa pendiente..."
              className={cn(fieldClassName, 'h-9 w-full pl-9 pr-3 text-xs')}
            />
          </div>
        </div>

        {/* Scrollable Body - ONLY programs with pending & ONLY pending dates */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-5 space-y-2.5">
          {pendingItems.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#ECF2FB] text-[#25589D] dark:bg-blue-950/50 dark:text-blue-400">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <p className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
                {searchQuery.trim()
                  ? 'No hay programas pendientes con ese filtro'
                  : 'Sin entregas pendientes en este rango'}
              </p>
              <p className="text-xs text-[#556987] dark:text-slate-400 max-w-md mx-auto">
                {searchQuery.trim()
                  ? 'Prueba limpiar el buscador para ver todos los programas con entregas pendientes.'
                  : 'Todos los programas evaluados cumplen con sus entregas hasta la fecha de corte.'}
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

        {/* Footer */}
        <div className="shrink-0 border-t border-[#DCE4F0] dark:border-slate-800 bg-[#F8FAFD] dark:bg-slate-950/60 px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <RBButton
            variant="secondary"
            size="md"
            onClick={() => {
              onClose();
              onNavigate('agenda');
            }}
          >
            Ir a Agenda para registrar
          </RBButton>
          <RBButton variant="primary" size="md" onClick={onClose}>
            Cerrar
          </RBButton>
        </div>
      </div>
    </div>
  );
};
