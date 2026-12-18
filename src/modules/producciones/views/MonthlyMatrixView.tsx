import React, { useMemo, useRef, useState } from 'react';
import {
  Ban,
  CalendarCheck,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Download,
  Grid3X3,
  LayoutList,
  MessageSquare,
  Search,
} from 'lucide-react';
import { useToast } from '../../../core/components/ToastProvider';
import { useAuth } from '../../../core/context/AuthContext';
import {
  fieldClassName,
  PageHeader,
  RBButton,
  SegmentedControl,
  SurfaceCard,
} from '../../../core/components/ui';
import { smartExportFile } from '../../../core/services/fileExportService';
import type { DeliveryRecord, DeliveryStatus, Program } from '../../../core/types';
import { cn } from '../../../core/utils/cn';
import { CellDetailModal } from '../components/CellDetailModal';
import { buildMonthlyCsv } from '../services/csvExportService';
import {
  markDatesForProgram,
  markDayForScheduledPrograms,
  restoreDeliverySnapshots,
  setDeliveryStatus,
  toggleDelivery,
} from '../services/deliveryService';
import {
  canInteractOnDate,
  countsAsScheduledOnDate,
  enumerateDates,
  formatFullDateEs,
  formatHumanDateEs,
  getDayOfWeek,
  getDaysInMonth,
  getFrequencyLabel,
  getMonthRange,
  getTodayKey,
  isFixedScheduledDay,
  MONTH_NAMES_ES,
  parseDateKey,
  WEEKDAY_INITIALS_ES,
} from '../utils/scheduleUtils';

interface MonthlyMatrixViewProps {
  programs: Program[];
  deliveries: DeliveryRecord[];
}

export const MonthlyMatrixView: React.FC<MonthlyMatrixViewProps> = ({
  programs,
  deliveries,
}) => {
  const { permissions } = useAuth();
  const canEdit = permissions.registerDeliveries;
  const canExport = permissions.exportReports;
  const { showToast } = useToast();
  const todayKey = getTodayKey();
  const [todayYear, todayMonth] = todayKey.split('-').map(Number);

  const [year, setYear] = useState<number>(todayYear);
  const [month, setMonth] = useState<number>(todayMonth);
  const [selectedMobileDay, setSelectedMobileDay] = useState<string>(todayKey);

  const [mobileDisplayMode, setMobileDisplayMode] = useState<'cards' | 'matrix'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'cards' : 'matrix'
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [freqFilter, setFreqFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'COMPLETE'>('ALL');

  const [detailTarget, setDetailTarget] = useState<{
    program: Program;
    date: string;
    status: DeliveryStatus;
    note: string;
  } | null>(null);

  const [confirmDayAction, setConfirmDayAction] = useState<string | null>(null);
  const longPressTimerRef = useRef<number | null>(null);

  const { start: monthStart, end: monthEnd } = useMemo(
    () => getMonthRange(year, month),
    [year, month]
  );

  const monthDates = useMemo(
    () => enumerateDates(monthStart, monthEnd),
    [monthStart, monthEnd]
  );

  const activeMobileDate = useMemo(() => {
    if (selectedMobileDay >= monthStart && selectedMobileDay <= monthEnd) {
      return selectedMobileDay;
    }
    if (todayKey >= monthStart && todayKey <= monthEnd) return todayKey;
    return monthStart;
  }, [selectedMobileDay, monthStart, monthEnd, todayKey]);

  const deliveryMap = useMemo(() => {
    const map = new Map<string, DeliveryRecord>();
    for (const d of deliveries) {
      if (d.date >= monthStart && d.date <= monthEnd) {
        map.set(`${d.programId}_${d.date}`, d);
      }
    }
    return map;
  }, [deliveries, monthStart, monthEnd]);

  const rowSummaries = useMemo(() => {
    return programs
      .filter((p) => {
        if (!p.id) return false;
        const hasMonthData = monthDates.some((dt) => deliveryMap.has(`${p.id}_${dt}`));
        if (!p.active && !hasMonthData) return false;
        return true;
      })
      .map((program) => {
        let scheduled = 0;
        let delivered = 0;
        for (const dt of monthDates) {
          const rec = deliveryMap.get(`${program.id}_${dt}`);
          if (countsAsScheduledOnDate(program, dt, rec)) {
            scheduled += 1;
            if (rec?.status === 'delivered') delivered += 1;
          }
        }
        const pending = Math.max(0, scheduled - delivered);
        const pct = scheduled > 0 ? Math.round((delivered / scheduled) * 100) : null;
        return {
          program,
          frequencyLabel: getFrequencyLabel(program),
          scheduled,
          delivered,
          pending,
          pct,
        };
      })
      .filter((row) => {
        if (
          searchQuery.trim() &&
          !row.program.name.toLowerCase().includes(searchQuery.trim().toLowerCase())
        ) {
          return false;
        }
        if (freqFilter !== 'ALL') {
          if (freqFilter === 'ESP' && !row.program.isSpecial) return false;
          if (freqFilter !== 'ESP' && row.program.frequencyType !== freqFilter) return false;
        }
        if (statusFilter === 'PENDING' && row.pending === 0) return false;
        if (statusFilter === 'COMPLETE' && (row.scheduled === 0 || row.pending > 0)) return false;
        return true;
      });
  }, [programs, monthDates, deliveryMap, searchQuery, freqFilter, statusFilter]);

  const shiftMonth = (delta: number) => {
    let m = month + delta;
    let y = year;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setYear(y);
    setMonth(m);
  };

  const jumpToToday = () => {
    setYear(todayYear);
    setMonth(todayMonth);
    setSelectedMobileDay(todayKey);
  };

  const handleCellToggle = async (program: Program, date: string) => {
    if (!program.id) return;
    if (!canEdit) {
      showToast({
        title: 'Solo lectura',
        description: 'El administrador deshabilitó el registro de entregas para tu rol.',
        variant: 'warning',
      });
      return;
    }
    const existing = deliveryMap.get(`${program.id}_${date}`);
    if (!canInteractOnDate(program, date, existing)) return;

    if (existing?.status === 'no_emission') {
      setDetailTarget({
        program,
        date,
        status: existing.status,
        note: existing.note || '',
      });
      return;
    }

    const { snapshot, nextStatus } = await toggleDelivery(program.id, date);
    const label = nextStatus === 'delivered' ? 'Entregada' : 'Pendiente';
    showToast({
      title: `${program.name} · ${formatHumanDateEs(date, false)}`,
      description: `Marcado como ${label}`,
      variant: nextStatus === 'delivered' ? 'success' : 'info',
      actionLabel: 'Deshacer',
      onAction: async () => {
        await restoreDeliverySnapshots([snapshot]);
      },
    });
  };

  const openCellDetail = (program: Program, date: string) => {
    if (!canEdit) return;
    const existing = deliveryMap.get(`${program.id}_${date}`);
    if (!canInteractOnDate(program, date, existing)) return;
    setDetailTarget({
      program,
      date,
      status: existing?.status ?? 'pending',
      note: existing?.note ?? '',
    });
  };

  const handleMarkWholeDay = async (date: string) => {
    if (!canEdit) return;
    const { count, snapshots } = await markDayForScheduledPrograms(date, programs, 'delivered');
    setConfirmDayAction(null);
    if (count === 0) {
      showToast({
        title: 'Sin cambios pendientes',
        description: `Todos los programas de ${formatHumanDateEs(date, false)} ya estaban marcados.`,
        variant: 'info',
      });
      return;
    }
    showToast({
      title: `${count} entregas marcadas`,
      description: formatFullDateEs(date),
      variant: 'success',
      actionLabel: 'Deshacer',
      onAction: async () => {
        await restoreDeliverySnapshots(snapshots);
      },
    });
  };

  const handleMarkRowMonth = async (program: Program) => {
    if (!canEdit) return;
    const targetDates = monthDates.filter((dt) => dt <= todayKey);
    const datesToUse = targetDates.length > 0 ? targetDates : monthDates;
    const { count, snapshots } = await markDatesForProgram(program, datesToUse, 'delivered');
    if (count === 0) {
      showToast({
        title: program.name,
        description: 'No hay días pendientes por completar hasta hoy en este mes.',
        variant: 'info',
      });
      return;
    }
    showToast({
      title: `${program.name}: ${count} días marcados`,
      description: `Completado hasta ${formatHumanDateEs(datesToUse[datesToUse.length - 1], false)}`,
      variant: 'success',
      actionLabel: 'Deshacer',
      onAction: async () => {
        await restoreDeliverySnapshots(snapshots);
      },
    });
  };

  const handleExportCsv = async () => {
    const { filename, blob } = buildMonthlyCsv({
      year,
      month,
      programs,
      deliveries,
    });
    const res = await smartExportFile({
      filename,
      blob,
      mimeType: 'text/csv;charset=utf-8',
      description: 'Hoja de cálculo CSV mensual',
      extensions: ['.csv'],
      mode: 'auto',
    });
    if (res.success) {
      showToast({
        title: 'CSV exportado',
        description: res.message,
        variant: 'success',
      });
    }
  };

  const daysInMonth = getDaysInMonth(year, month);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Control mensual de entregas"
        subtitle={`${MONTH_NAMES_ES[month - 1]} ${year} · Matriz de 1 a ${daysInMonth} días`}
        actions={
          <>
            {canEdit && todayKey >= monthStart && todayKey <= monthEnd && (
              <RBButton
                variant="primary"
                size="md"
                onClick={() => setConfirmDayAction(todayKey)}
                data-guide-key="matrix-complete-today"
                data-guide-title="Completar entregas de hoy"
                data-guide-tip="Marca como entregados todos los programas programados para la fecha de hoy."
              >
                <CalendarCheck className="h-4 w-4" />
                Completar hoy ({parseDateKey(todayKey).day})
              </RBButton>
            )}
            {canExport && (
              <RBButton
                variant="secondary"
                size="md"
                onClick={handleExportCsv}
                data-guide-key="matrix-export-csv"
                data-guide-title="Exportar CSV mensual"
                data-guide-tip="Descarga la matriz de este mes en formato compatible con Excel y hojas de cálculo."
              >
                <Download className="h-4 w-4 text-[#25589D]" />
                Exportar CSV
              </RBButton>
            )}
          </>
        }
      />

      {/* Toolbar */}
      <SurfaceCard className="p-4 space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Mes anterior"
              data-guide-key="matrix-prev-month"
              data-guide-title="Mes anterior"
              data-guide-tip="Retrocede al mes previo en la matriz de control."
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#CBD7EA] bg-white text-[#1B3861] hover:bg-[#F4F7FC] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <select
              aria-label="Seleccionar mes"
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              data-guide-key="matrix-month-select"
              data-guide-title="Elegir mes"
              data-guide-tip="Selecciona directamente cualquier mes para consultar o registrar entregas."
              className={cn(fieldClassName, 'h-10 font-semibold')}
            >
              {MONTH_NAMES_ES.map((mName, idx) => (
                <option key={mName} value={idx + 1}>
                  {mName}
                </option>
              ))}
            </select>
            <select
              aria-label="Seleccionar año"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              data-guide-key="matrix-year-select"
              data-guide-title="Elegir año"
              data-guide-tip="Cambia de año para revisar historiales anteriores o planificar fechas."
              className={cn(fieldClassName, 'h-10 font-semibold font-mono tabular-nums')}
            >
              {[todayYear - 1, todayYear, todayYear + 1].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Mes siguiente"
              data-guide-key="matrix-next-month"
              data-guide-title="Mes siguiente"
              data-guide-tip="Avanza al mes siguiente en la matriz de control."
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#CBD7EA] bg-white text-[#1B3861] hover:bg-[#F4F7FC] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <RBButton
              variant="secondary"
              size="md"
              onClick={jumpToToday}
              data-guide-key="matrix-jump-today"
              data-guide-title="Ir al mes actual"
              data-guide-tip="Vuelve inmediatamente al mes y día actual en el calendario."
            >
              Mes actual
            </RBButton>
          </div>

          <div className="md:hidden">
            <SegmentedControl
              value={mobileDisplayMode}
              onChange={setMobileDisplayMode}
              options={[
                {
                  id: 'cards',
                  label: 'Tarjetas',
                  icon: <LayoutList className="h-3.5 w-3.5" />,
                },
                {
                  id: 'matrix',
                  label: 'Matriz',
                  icon: <Grid3X3 className="h-3.5 w-3.5" />,
                },
              ]}
            />
          </div>
        </div>

        {/* Filters Row */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between pt-3 border-t border-[#EDF2FA] dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7E90AC]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filtrar programa..."
                data-guide-key="matrix-search"
                data-guide-title="Buscar programa en la matriz"
                data-guide-tip="Filtra las filas de la matriz por el nombre del programa."
                className={cn(fieldClassName, 'h-9 w-full pl-9 pr-3 text-xs')}
              />
            </div>

            <select
              aria-label="Filtrar por frecuencia"
              value={freqFilter}
              onChange={(e) => setFreqFilter(e.target.value)}
              data-guide-key="matrix-freq-filter"
              data-guide-title="Filtrar por frecuencia"
              data-guide-tip="Muestra solo los programas de una frecuencia (L-V, L-S, S, D o especiales)."
              className={cn(fieldClassName, 'h-9 px-2.5 text-xs font-semibold')}
            >
              <option value="ALL">Todos</option>
              <option value="L-V">L-V</option>
              <option value="L-S">L-S</option>
              <option value="S">Sábados (S)</option>
              <option value="D">Domingos (D)</option>
              <option value="ESP">Especiales (*)</option>
            </select>

            <select
              aria-label="Filtrar por estado"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'PENDING' | 'COMPLETE')}
              data-guide-key="matrix-status-filter"
              data-guide-title="Filtrar por estado de cumplimiento"
              data-guide-tip="Permite mostrar solo programas con entregas pendientes o solo los que van al 100%."
              className={cn(fieldClassName, 'h-9 px-2.5 text-xs font-semibold')}
            >
              <option value="ALL">Todos los estados</option>
              <option value="PENDING">Con pendientes</option>
              <option value="COMPLETE">Completos (100%)</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-[#556987] dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-[#25589D] text-white">
                <Check className="h-2.5 w-2.5" />
              </span>
              Entregada
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-4 w-4 rounded border border-[#DFB2B2] bg-white dark:border-red-900 dark:bg-slate-900" />
              Pendiente
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-[#E5ECF6] dark:bg-slate-700 text-[#465B7C] dark:text-slate-300">
                <Ban className="h-2.5 w-2.5" />
              </span>
              Sin emisión
            </span>
            <span className="hidden sm:inline">· Clic derecho para nota o sin emisión</span>
          </div>
        </div>
      </SurfaceCard>

      {/* Mobile Cards View */}
      {mobileDisplayMode === 'cards' && (
        <section className="md:hidden space-y-3">
          <SurfaceCard className="p-3.5">
            <div className="flex items-center justify-between mb-2.5">
              <p className="text-xs font-bold text-[#153057] dark:text-slate-200">
                {formatFullDateEs(activeMobileDate)}
              </p>
              <button
                type="button"
                onClick={() => setConfirmDayAction(activeMobileDate)}
                className="text-xs font-semibold text-[#25589D] dark:text-blue-400"
              >
                Marcar todo el día
              </button>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 custom-scrollbar">
              {monthDates.map((dt) => {
                const { day } = parseDateKey(dt);
                const dow = WEEKDAY_INITIALS_ES[getDayOfWeek(dt)];
                const isSelected = dt === activeMobileDate;
                const isToday = dt === todayKey;
                return (
                  <button
                    key={dt}
                    type="button"
                    onClick={() => setSelectedMobileDay(dt)}
                    className={cn(
                      'flex flex-col items-center justify-center rounded-xl min-w-[44px] min-h-[50px] px-2 transition-colors shrink-0',
                      isSelected
                        ? 'bg-[#25589D] text-white'
                        : isToday
                        ? 'bg-[#E6EEF9] text-[#1E4178] border border-[#B4CBE8] dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800'
                        : 'bg-[#F4F7FC] text-[#3F5475] dark:bg-slate-800 dark:text-slate-300'
                    )}
                  >
                    <span className="text-[10px] font-medium opacity-80">{dow}</span>
                    <span className="font-mono text-sm font-bold tabular-nums">{day}</span>
                  </button>
                );
              })}
            </div>
          </SurfaceCard>

          <div className="space-y-2">
            {rowSummaries
              .filter(({ program }) => {
                const existing = deliveryMap.get(`${program.id}_${activeMobileDate}`);
                return canInteractOnDate(program, activeMobileDate, existing);
              })
              .map(({ program, frequencyLabel, delivered, scheduled }) => {
                const rec = deliveryMap.get(`${program.id}_${activeMobileDate}`);
                const status = rec?.status ?? 'pending';
                return (
                  <div
                    key={program.id}
                    className={cn(
                      'flex items-center justify-between gap-3 rounded-2xl border p-3.5 transition-colors',
                      status === 'delivered'
                        ? 'border-[#B4CBE8] bg-[#ECF2FB] dark:border-blue-900/60 dark:bg-blue-950/30'
                        : status === 'no_emission'
                        ? 'border-[#DCE4F0] bg-[#EEF2F7] dark:border-slate-800 dark:bg-slate-800/50'
                        : 'border-[#DCE4F0] bg-white dark:border-slate-800 dark:bg-slate-900'
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => handleCellToggle(program, activeMobileDate)}
                      className="flex flex-1 items-center gap-3 text-left min-h-[44px]"
                    >
                      <span
                        className={cn(
                          'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors',
                          status === 'delivered'
                            ? 'border-[#25589D] bg-[#25589D] text-white'
                            : status === 'no_emission'
                            ? 'border-[#94A8C7] bg-[#E2E8F0] text-[#465B7C] dark:bg-slate-700 dark:text-slate-200'
                            : 'border-[#DFB2B2] bg-white text-transparent dark:border-red-900 dark:bg-slate-950'
                        )}
                      >
                        {status === 'delivered' && <Check className="h-5 w-5" />}
                        {status === 'no_emission' && <Ban className="h-4 w-4" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-[#1B3861] dark:text-slate-100 truncate">
                          {program.name}
                        </p>
                        <p className="text-xs text-[#556987] dark:text-slate-400 tabular-nums">
                          {frequencyLabel} · Mes: {delivered}/{scheduled}
                          {rec?.note ? ` · "${rec.note}"` : ''}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => openCellDetail(program, activeMobileDate)}
                      aria-label={`Opciones para ${program.name}`}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#556987] hover:bg-[#E6EEF9] hover:text-[#25589D] dark:text-slate-400 dark:hover:bg-slate-800"
                    >
                      <MessageSquare className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
          </div>
        </section>
      )}

      {/* Full Interactive Matrix Grid */}
      <SurfaceCard
        className={cn(
          'overflow-hidden',
          mobileDisplayMode === 'cards' ? 'hidden md:block' : 'block'
        )}
      >
        <div className="overflow-auto custom-scrollbar max-h-[calc(100vh-280px)]">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-[#1E4178] text-white">
                <th className="sticky top-0 left-0 z-30 min-w-[205px] sm:min-w-[235px] border-b border-r border-[#325A96] bg-[#1E4178] px-3.5 py-2.5 text-left font-semibold">
                  Programa ({rowSummaries.length})
                </th>
                <th className="sticky top-0 z-20 min-w-[54px] border-b border-r border-[#325A96] bg-[#1E4178] px-2 py-2.5 text-center font-semibold">
                  Frec.
                </th>
                {monthDates.map((dt) => {
                  const { day } = parseDateKey(dt);
                  const dowNum = getDayOfWeek(dt);
                  const dowLetter = WEEKDAY_INITIALS_ES[dowNum];
                  const isWeekend = dowNum === 0 || dowNum === 6;
                  const isToday = dt === todayKey;

                  return (
                    <th
                      key={dt}
                      title={`Clic para completar todo el día ${day} (${WEEKDAY_INITIALS_ES[dowNum]})`}
                      className={cn(
                        'sticky top-0 z-20 min-w-[34px] border-b border-r border-[#325A96] p-0 text-center select-none',
                        isToday
                          ? 'bg-[#25589D] text-white'
                          : isWeekend
                          ? 'bg-[#1A396B] text-blue-100'
                          : 'bg-[#1E4178] text-white'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => setConfirmDayAction(dt)}
                        data-guide-key="matrix-day-header"
                        data-guide-title="Columna del día"
                        data-guide-tip="Haz clic en el número de un día para marcar como entregados todos los programas de esa fecha."
                        className="w-full py-1.5 px-1 flex flex-col items-center justify-center hover:bg-white/10 transition-colors"
                      >
                        <span className="font-mono text-[11px] font-bold tabular-nums leading-tight">
                          {day}
                        </span>
                        <span
                          className={cn(
                            'text-[10px] leading-tight',
                            isToday ? 'text-white font-semibold' : 'text-blue-200/80'
                          )}
                        >
                          {dowLetter}
                        </span>
                      </button>
                    </th>
                  );
                })}
                <th className="sticky top-0 right-0 z-30 min-w-[96px] border-b border-l border-[#325A96] bg-[#1E4178] px-2.5 py-2.5 text-right font-semibold">
                  Cumpl.
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7EEF8] dark:divide-slate-800">
              {rowSummaries.map((row) => {
                const { program, frequencyLabel, delivered, scheduled, pct } = row;
                return (
                  <tr
                    key={program.id}
                    className="group hover:bg-[#F8FAFD] dark:hover:bg-slate-800/30"
                  >
                    <td className="sticky left-0 z-10 border-r border-[#DCE4F0] dark:border-slate-800 bg-white dark:bg-slate-900 group-hover:bg-[#F4F7FC] dark:group-hover:bg-slate-800/90 px-3.5 py-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#1B3861] dark:text-slate-100 truncate max-w-[170px]">
                          {program.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleMarkRowMonth(program)}
                          title="Completar días pendientes hasta hoy para este programa"
                          data-guide-key="matrix-row-complete"
                          data-guide-title="Completar fila hasta hoy"
                          data-guide-tip="Marca de una sola vez todas las emisiones pendientes de este programa hasta la fecha de hoy."
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 rounded p-1 text-[#7E90AC] hover:bg-[#E6EEF9] hover:text-[#25589D] dark:hover:bg-blue-950/60 dark:hover:text-blue-400 transition-opacity"
                        >
                          <CheckCheck className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>

                    <td className="border-r border-[#DCE4F0] dark:border-slate-800 px-2 py-1.5 text-center font-mono text-[11px] font-medium text-[#556987] dark:text-slate-400">
                      {frequencyLabel}
                    </td>

                    {monthDates.map((dt) => {
                      const rec = deliveryMap.get(`${program.id}_${dt}`);
                      const interactive = canInteractOnDate(program, dt, rec);
                      const dowNum = getDayOfWeek(dt);
                      const isWeekend = dowNum === 0 || dowNum === 6;
                      const isToday = dt === todayKey;
                      const status = rec?.status ?? 'pending';
                      const hasNote = Boolean(rec?.note && rec.note.trim().length > 0);

                      if (!interactive) {
                        return (
                          <td
                            key={dt}
                            className={cn(
                              'border-r border-[#E7EEF8] dark:border-slate-800 cell-hatched',
                              isWeekend
                                ? 'bg-[#EDF2FA]/90 dark:bg-slate-950/80'
                                : 'bg-[#F8FAFD] dark:bg-slate-950/50'
                            )}
                          />
                        );
                      }

                      return (
                        <td
                          key={dt}
                          className={cn(
                            'border-r border-[#E7EEF8] dark:border-slate-800 p-0.5 text-center relative',
                            isToday ? 'bg-[#E6EEF9]/75 dark:bg-blue-950/30' : ''
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => handleCellToggle(program, dt)}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              openCellDetail(program, dt);
                            }}
                            onTouchStart={() => {
                              longPressTimerRef.current = window.setTimeout(() => {
                                openCellDetail(program, dt);
                              }, 500);
                            }}
                            onTouchEnd={() => {
                              if (longPressTimerRef.current) {
                                clearTimeout(longPressTimerRef.current);
                                longPressTimerRef.current = null;
                              }
                            }}
                            aria-label={`${program.name} ${dt}: ${status}`}
                            data-guide-key="matrix-cell"
                            data-guide-title="Casilla diaria de entrega"
                            data-guide-tip="Haz clic para marcar o desmarcar como Entregada. Con clic derecho puedes añadir una nota o marcar Sin emisión."
                            title={
                              rec?.note
                                ? `Nota: ${rec.note} (clic derecho para editar)`
                                : program.isSpecial
                                ? 'Programa eventual: clic para marcar entrega, clic derecho para opciones'
                                : 'Clic para alternar Entregada/Pendiente · Clic derecho para nota/sin emisión'
                            }
                            className={cn(
                              'relative mx-auto flex h-7 w-7 items-center justify-center rounded-md transition-transform active:scale-95',
                              status === 'delivered'
                                ? 'bg-[#25589D] text-white hover:bg-[#1D4680]'
                                : status === 'no_emission'
                                ? 'bg-[#E2E8F0] text-[#465B7C] hover:bg-[#CBD5E1] dark:bg-slate-700 dark:text-slate-300'
                                : program.isSpecial
                                ? 'border border-dashed border-[#85AAD8] dark:border-blue-700 text-[#25589D] hover:bg-[#E6EEF9] dark:hover:bg-blue-950/50'
                                : isFixedScheduledDay(program, dt)
                                ? 'border border-[#DCE4F0] dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-[#25589D] dark:hover:border-blue-500'
                                : 'border border-[#DCE4F0] dark:border-slate-700'
                            )}
                          >
                            {status === 'delivered' && <Check className="h-4 w-4 stroke-[2.5]" />}
                            {status === 'no_emission' && <Ban className="h-3.5 w-3.5" />}
                            {status === 'pending' && program.isSpecial && (
                              <span className="text-[10px] font-bold">*</span>
                            )}
                            {hasNote && (
                              <span
                                aria-hidden="true"
                                className="absolute top-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-[#B34242] ring-1 ring-white dark:ring-slate-900"
                              />
                            )}
                          </button>
                        </td>
                      );
                    })}

                    <td className="sticky right-0 z-10 border-l border-[#DCE4F0] dark:border-slate-800 bg-white dark:bg-slate-900 group-hover:bg-[#F4F7FC] dark:group-hover:bg-slate-800/90 px-2.5 py-1.5 text-right font-mono tabular-nums">
                      <span
                        className={cn(
                          'font-bold',
                          pct === 100
                            ? 'text-[#25589D] dark:text-blue-400'
                            : pct !== null && pct < 70
                            ? 'text-[#A33737] dark:text-red-400'
                            : 'text-[#1B3861] dark:text-slate-200'
                        )}
                      >
                        {delivered}/{scheduled}
                      </span>
                      <span className="ml-1 text-[10px] text-[#7E90AC]">
                        {pct !== null ? `(${pct}%)` : ''}
                      </span>
                    </td>
                  </tr>
                );
              })}

              {rowSummaries.length === 0 && (
                <tr>
                  <td
                    colSpan={daysInMonth + 3}
                    className="py-10 text-center text-sm text-[#556987] dark:text-slate-400"
                  >
                    No hay programas que coincidan con los filtros aplicados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </SurfaceCard>

      {/* Bulk Day Confirmation Dialog */}
      {confirmDayAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2342]/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-[#DCE4F0] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl">
            <h3 className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
              Completar entregas del día
            </h3>
            <p className="mt-2 text-sm text-[#3F5475] dark:text-slate-300">
              ¿Deseas marcar como <strong>Entregadas</strong> todas las producciones programadas para el{' '}
              <strong>{formatFullDateEs(confirmDayAction)}</strong>?
            </p>
            <p className="mt-1.5 text-xs text-[#556987] dark:text-slate-400">
              Los programas eventuales (*) y los marcados como &quot;Sin emisión&quot; no se modificarán.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <RBButton variant="secondary" size="sm" onClick={() => setConfirmDayAction(null)}>
                Cancelar
              </RBButton>
              <RBButton
                variant="primary"
                size="sm"
                onClick={() => handleMarkWholeDay(confirmDayAction)}
              >
                Sí, marcar todas
              </RBButton>
            </div>
          </div>
        </div>
      )}

      <CellDetailModal
        open={Boolean(detailTarget)}
        program={detailTarget?.program ?? null}
        date={detailTarget?.date ?? todayKey}
        currentStatus={detailTarget?.status ?? 'pending'}
        currentNote={detailTarget?.note ?? ''}
        onClose={() => setDetailTarget(null)}
        onSave={async (nextStatus, nextNote) => {
          if (!detailTarget?.program.id) return;
          const snapshot = await setDeliveryStatus(
            detailTarget.program.id,
            detailTarget.date,
            nextStatus,
            nextNote
          );
          showToast({
            title: `${detailTarget.program.name} actualizado`,
            description: formatHumanDateEs(detailTarget.date),
            variant: 'success',
            actionLabel: 'Deshacer',
            onAction: async () => {
              await restoreDeliverySnapshots([snapshot]);
            },
          });
        }}
      />
    </div>
  );
};
