import React, { useMemo, useState } from 'react';
import {
  Ban,
  CalendarCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  MessageSquare,
  Sparkles,
} from 'lucide-react';
import { useToast } from '../../../core/components/ToastProvider';
import { useAuth } from '../../../core/context/AuthContext';
import {
  PageHeader,
  RBButton,
  SegmentedControl,
  SurfaceCard,
} from '../../../core/components/ui';
import type { DeliveryRecord, DeliveryStatus, Program } from '../../../core/types';
import { cn } from '../../../core/utils/cn';
import { CellDetailModal } from '../components/CellDetailModal';
import {
  markDayForScheduledPrograms,
  restoreDeliverySnapshots,
  setDeliveryStatus,
  toggleDelivery,
} from '../services/deliveryService';
import {
  addDaysToDateKey,
  enumerateDates,
  formatFullDateEs,
  formatHumanDateEs,
  getDayOfWeek,
  getFrequencyLabel,
  getTodayKey,
  getWeekRange,
  isFixedScheduledDay,
  parseDateKey,
  WEEKDAY_INITIALS_ES,
  WEEKDAY_NAMES_ES,
} from '../utils/scheduleUtils';

interface AgendaViewProps {
  programs: Program[];
  deliveries: DeliveryRecord[];
}

export const AgendaView: React.FC<AgendaViewProps> = ({ programs, deliveries }) => {
  const { permissions } = useAuth();
  const canEdit = permissions.registerDeliveries;
  const { showToast } = useToast();
  const todayKey = getTodayKey();

  const [agendaMode, setAgendaMode] = useState<'day' | 'week'>('day');
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [detailTarget, setDetailTarget] = useState<{
    program: Program;
    date: string;
    status: DeliveryStatus;
    note: string;
  } | null>(null);

  const weekRange = useMemo(() => getWeekRange(selectedDate), [selectedDate]);
  const weekDates = useMemo(
    () => enumerateDates(weekRange.start, weekRange.end),
    [weekRange]
  );

  const deliveryMap = useMemo(() => {
    const map = new Map<string, DeliveryRecord>();
    for (const d of deliveries) {
      map.set(`${d.programId}_${d.date}`, d);
    }
    return map;
  }, [deliveries]);

  const scheduledForSelectedDay = useMemo(() => {
    return programs.filter((p) => {
      if (!p.id || !p.active) return false;
      return isFixedScheduledDay(p, selectedDate);
    });
  }, [programs, selectedDate]);

  const specialPrograms = useMemo(() => {
    return programs.filter((p) => Boolean(p.id) && p.active && p.isSpecial);
  }, [programs]);

  const dayCounts = useMemo(() => {
    let scheduled = 0;
    let delivered = 0;
    for (const p of scheduledForSelectedDay) {
      const rec = deliveryMap.get(`${p.id}_${selectedDate}`);
      if (rec?.status === 'no_emission') continue;
      scheduled += 1;
      if (rec?.status === 'delivered') delivered += 1;
    }
    return { scheduled, delivered, pending: Math.max(0, scheduled - delivered) };
  }, [scheduledForSelectedDay, deliveryMap, selectedDate]);

  const handleToggle = async (program: Program, date: string) => {
    if (!program.id) return;
    if (!canEdit) {
      showToast({
        title: 'Solo lectura',
        description: 'El administrador deshabilitó el registro de entregas para tu rol.',
        variant: 'warning',
      });
      return;
    }
    const rec = deliveryMap.get(`${program.id}_${date}`);
    if (rec?.status === 'no_emission') {
      setDetailTarget({
        program,
        date,
        status: rec.status,
        note: rec.note || '',
      });
      return;
    }
    const { snapshot, nextStatus } = await toggleDelivery(program.id, date);
    showToast({
      title: `${program.name}`,
      description: `${formatHumanDateEs(date, false)} · ${
        nextStatus === 'delivered' ? 'Entregada' : 'Pendiente'
      }`,
      variant: nextStatus === 'delivered' ? 'success' : 'info',
      actionLabel: 'Deshacer',
      onAction: async () => {
        await restoreDeliverySnapshots([snapshot]);
      },
    });
  };

  const handleMarkAllDay = async (date: string) => {
    if (!canEdit) {
      showToast({
        title: 'Solo lectura',
        description: 'El administrador deshabilitó el registro de entregas para tu rol.',
        variant: 'warning',
      });
      return;
    }
    const { count, snapshots } = await markDayForScheduledPrograms(date, programs, 'delivered');
    if (count === 0) {
      showToast({
        title: 'Día completo',
        description: 'Todas las producciones programadas de este día ya estaban entregadas.',
        variant: 'info',
      });
      return;
    }
    showToast({
      title: `${count} producciones marcadas`,
      description: formatFullDateEs(date),
      variant: 'success',
      actionLabel: 'Deshacer',
      onAction: async () => {
        await restoreDeliverySnapshots(snapshots);
      },
    });
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Agenda del día y semana"
        subtitle={`Semana del ${formatHumanDateEs(weekRange.start, false)} al ${formatHumanDateEs(
          weekRange.end
        )}`}
        actions={
          canEdit && agendaMode === 'day' && scheduledForSelectedDay.length > 0 ? (
            <RBButton
              variant="primary"
              size="md"
              onClick={() => handleMarkAllDay(selectedDate)}
              data-guide-key="agenda-mark-all-day"
              data-guide-title="Marcar todo el día"
              data-guide-tip="Registra como entregados todos los programas programados de la fecha seleccionada."
            >
              <CalendarCheck className="h-4 w-4" />
              Marcar todo el día
            </RBButton>
          ) : undefined
        }
      />

      {/* Top Controls: Mode + Week Strip */}
      <SurfaceCard className="p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedControl
            value={agendaMode}
            onChange={setAgendaMode}
            options={[
              {
                id: 'day',
                label: 'Vista del Día',
                guideKey: 'agenda-mode-day',
                guideTitle: 'Vista del Día',
                guideTip: 'Muestra la lista detallada de programas para registrar entregas en la fecha elegida.',
              },
              {
                id: 'week',
                label: 'Resumen Semanal',
                guideKey: 'agenda-mode-week',
                guideTitle: 'Resumen Semanal',
                guideTip: 'Presenta los 7 días de la semana en tarjetas para comparar el avance día a día.',
              },
            ]}
          />

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedDate((d) => addDaysToDateKey(d, -7))}
              aria-label="Semana anterior"
              data-guide-key="agenda-prev-week"
              data-guide-title="Semana anterior"
              data-guide-tip="Desplaza la agenda 7 días hacia atrás."
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#CBD7EA] bg-white text-[#1B3861] hover:bg-[#F4F7FC] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <RBButton
              variant="secondary"
              size="md"
              onClick={() => setSelectedDate(todayKey)}
              data-guide-key="agenda-today"
              data-guide-title="Ir a hoy"
              data-guide-tip="Regresa al día y semana actual."
            >
              Hoy
            </RBButton>
            <button
              type="button"
              onClick={() => setSelectedDate((d) => addDaysToDateKey(d, 7))}
              aria-label="Semana siguiente"
              data-guide-key="agenda-next-week"
              data-guide-title="Semana siguiente"
              data-guide-tip="Avanza la agenda 7 días hacia adelante."
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#CBD7EA] bg-white text-[#1B3861] hover:bg-[#F4F7FC] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 7-Day Horizontal Touch Selector */}
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
          {weekDates.map((dt) => {
            const { day } = parseDateKey(dt);
            const dow = WEEKDAY_INITIALS_ES[getDayOfWeek(dt)];
            const isSelected = dt === selectedDate;
            const isToday = dt === todayKey;

            return (
              <button
                key={dt}
                type="button"
                onClick={() => {
                  setSelectedDate(dt);
                  if (agendaMode === 'week') setAgendaMode('day');
                }}
                data-guide-key="agenda-day-pill"
                data-guide-title="Seleccionar día de la semana"
                data-guide-tip="Haz clic en cualquier día (L–D) para ver y registrar sus producciones programadas."
                className={cn(
                  'flex flex-col items-center justify-center rounded-xl min-h-[54px] py-2 transition-colors',
                  isSelected
                    ? 'bg-[#25589D] text-white shadow-xs'
                    : isToday
                    ? 'bg-[#E6EEF9] text-[#193766] border border-[#B4CBE8] dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800'
                    : 'bg-[#F4F7FC] text-[#3F5475] hover:bg-[#E6EEF9] dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                )}
              >
                <span className="text-[11px] font-medium opacity-80">{dow}</span>
                <span className="font-mono text-sm sm:text-base font-bold tabular-nums mt-0.5">
                  {day}
                </span>
              </button>
            );
          })}
        </div>
      </SurfaceCard>

      {agendaMode === 'day' ? (
        <div className="space-y-4">
          {/* Day Summary Header */}
          <SurfaceCard className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
                {formatFullDateEs(selectedDate)}
              </h2>
              <p className="mt-0.5 text-xs text-[#556987] dark:text-slate-400 tabular-nums">
                <span className="font-semibold text-[#25589D] dark:text-blue-400">
                  {dayCounts.delivered} entregadas
                </span>{' '}
                de {dayCounts.scheduled} programadas ·{' '}
                <span
                  className={cn(
                    'font-semibold',
                    dayCounts.pending > 0
                      ? 'text-[#A33737] dark:text-red-400'
                      : 'text-[#556987] dark:text-slate-400'
                  )}
                >
                  {dayCounts.pending} pendientes
                </span>
              </p>
            </div>
            <div className="w-full sm:w-44 h-2 overflow-hidden rounded-full bg-[#E5ECF6] dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-[#25589D] transition-[width] duration-300"
                style={{
                  width: `${
                    dayCounts.scheduled > 0
                      ? Math.round((dayCounts.delivered / dayCounts.scheduled) * 100)
                      : 100
                  }%`,
                }}
              />
            </div>
          </SurfaceCard>

          {/* Scheduled Programs List */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {scheduledForSelectedDay.map((program) => {
              const rec = deliveryMap.get(`${program.id}_${selectedDate}`);
              const status = rec?.status ?? 'pending';

              return (
                <div
                  key={program.id}
                  className={cn(
                    'flex items-center justify-between gap-2 rounded-2xl border p-3 transition-colors',
                    status === 'delivered'
                      ? 'border-[#B4CBE8] bg-[#ECF2FB] dark:border-blue-900/60 dark:bg-blue-950/30'
                      : status === 'no_emission'
                      ? 'border-[#DCE4F0] bg-[#EEF2F7] dark:border-slate-800 dark:bg-slate-800/50'
                      : 'border-[#DCE4F0] bg-white dark:border-slate-800 dark:bg-slate-900'
                  )}
                >
                  <button
                    type="button"
                    onClick={() => handleToggle(program, selectedDate)}
                    data-guide-key="agenda-program-toggle"
                    data-guide-title="Marcar entrega del programa"
                    data-guide-tip="Haz clic en la tarjeta del programa para alternar su estado entre Entregada y Pendiente."
                    className="flex flex-1 items-center gap-3 text-left min-h-[48px]"
                  >
                    <span
                      className={cn(
                        'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors',
                        status === 'delivered'
                          ? 'border-[#25589D] bg-[#25589D] text-white'
                          : status === 'no_emission'
                          ? 'border-[#94A8C7] bg-[#E2E8F0] text-[#465B7C] dark:bg-slate-700 dark:text-slate-200'
                          : 'border-[#E5BEBE] bg-[#FBECEC] text-[#A33737] dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-400'
                      )}
                    >
                      {status === 'delivered' ? (
                        <Check className="h-5 w-5 stroke-[2.5]" />
                      ) : status === 'no_emission' ? (
                        <Ban className="h-4 w-4" />
                      ) : (
                        <Clock3 className="h-4 w-4" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[#1B3861] dark:text-slate-100 truncate">
                        {program.name}
                      </p>
                      <p className="text-xs text-[#556987] dark:text-slate-400 truncate">
                        {getFrequencyLabel(program)}
                        {program.scheduleTime ? ` · ${program.scheduleTime}` : ''}
                        {program.responsible ? ` · ${program.responsible}` : ''}
                        {rec?.note ? ` · "${rec.note}"` : ''}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setDetailTarget({
                        program,
                        date: selectedDate,
                        status,
                        note: rec?.note || '',
                      })
                    }
                    aria-label={`Notas y estado de ${program.name}`}
                    data-guide-key="agenda-note-btn"
                    data-guide-title="Notas y estado especial"
                    data-guide-tip="Abre opciones para agregar una observación o marcar que el programa no salió al aire."
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#556987] hover:bg-[#E6EEF9] hover:text-[#25589D] dark:text-slate-400 dark:hover:bg-slate-800"
                  >
                    <MessageSquare className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Special / Eventual Programs Section */}
          {specialPrograms.length > 0 && (
            <SurfaceCard className="p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#25589D] dark:text-blue-400" />
                <h3 className="font-display text-sm font-bold text-[#153057] dark:text-slate-100">
                  Programas especiales / eventuales (*)
                </h3>
              </div>
              <p className="text-xs text-[#556987] dark:text-slate-400">
                Se cuentan únicamente en las fechas en que salen al aire. Toca para registrar si tuvo emisión hoy.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {specialPrograms.map((program) => {
                  const rec = deliveryMap.get(`${program.id}_${selectedDate}`);
                  const status = rec?.status ?? 'pending';
                  const hasRecord = Boolean(rec);

                  return (
                    <div
                      key={program.id}
                      className={cn(
                        'flex items-center justify-between gap-2 rounded-xl border p-3',
                        hasRecord && status === 'delivered'
                          ? 'border-[#B4CBE8] bg-[#ECF2FB] dark:border-blue-900/60 dark:bg-blue-950/30'
                          : 'border-dashed border-[#B4CBE8] dark:border-slate-700'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => handleToggle(program, selectedDate)}
                        data-guide-key="agenda-special-toggle"
                        data-guide-title="Programa especial o eventual"
                        data-guide-tip="Los programas eventuales (*) solo se cuentan si tuvieron emisión; haz clic para registrar su entrega hoy."
                        className="flex flex-1 items-center gap-3 text-left min-h-[44px]"
                      >
                        <span
                          className={cn(
                            'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border',
                            hasRecord && status === 'delivered'
                              ? 'border-[#25589D] bg-[#25589D] text-white'
                              : 'border-[#B4CBE8] bg-[#E6EEF9] text-[#25589D] dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300'
                          )}
                        >
                          {hasRecord && status === 'delivered' ? (
                            <Check className="h-5 w-5" />
                          ) : (
                            <span className="text-sm font-bold">*</span>
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#1B3861] dark:text-slate-100 truncate">
                            {program.name}
                          </p>
                          <p className="text-xs text-[#556987] dark:text-slate-400">
                            {hasRecord && status === 'delivered'
                              ? 'Registrado como entregado en esta fecha'
                              : 'Tocar si tiene transmisión en esta fecha'}
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDetailTarget({
                            program,
                            date: selectedDate,
                            status,
                            note: rec?.note || '',
                          })
                        }
                        aria-label={`Opciones de ${program.name}`}
                        data-guide-key="agenda-note-btn"
                        data-guide-title="Notas y estado especial"
                        data-guide-tip="Abre opciones para agregar una observación o marcar que el programa no salió al aire."
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#556987] hover:bg-[#E6EEF9] hover:text-[#25589D] dark:text-slate-400 dark:hover:bg-slate-800"
                      >
                        <MessageSquare className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </SurfaceCard>
          )}
        </div>
      ) : (
        /* Week Overview Cards */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {weekDates.map((dt) => {
            const dowName = WEEKDAY_NAMES_ES[getDayOfWeek(dt)];
            const dayProgs = programs.filter(
              (p) => Boolean(p.id) && p.active && isFixedScheduledDay(p, dt)
            );
            let sched = 0;
            let deliv = 0;
            for (const p of dayProgs) {
              const rec = deliveryMap.get(`${p.id}_${dt}`);
              if (rec?.status === 'no_emission') continue;
              sched += 1;
              if (rec?.status === 'delivered') deliv += 1;
            }
            const pct = sched > 0 ? Math.round((deliv / sched) * 100) : 100;
            const isToday = dt === todayKey;

            return (
              <SurfaceCard
                key={dt}
                className={cn(
                  'p-4 flex flex-col justify-between',
                  isToday ? 'border-[#25589D] dark:border-blue-500' : ''
                )}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-display text-sm font-bold text-[#153057] dark:text-slate-100">
                      {dowName}
                    </p>
                    <span className="font-mono text-xs text-[#556987] dark:text-slate-400">
                      {formatHumanDateEs(dt, false)}
                    </span>
                  </div>
                  <div className="mt-3 flex items-baseline justify-between">
                    <span className="font-mono text-xl font-bold tabular-nums text-[#153057] dark:text-slate-100">
                      {deliv}/{sched}
                    </span>
                    <span
                      className={cn(
                        'font-mono text-xs font-bold tabular-nums',
                        pct === 100
                          ? 'text-[#25589D] dark:text-blue-400'
                          : 'text-[#A33737] dark:text-red-400'
                      )}
                    >
                      {pct}%
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#E5ECF6] dark:bg-slate-800">
                    <div
                      className={cn(
                        'h-full rounded-full',
                        pct === 100 ? 'bg-[#25589D]' : 'bg-[#B34242]'
                      )}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-2">
                  <RBButton
                    variant="secondary"
                    size="sm"
                    className="flex-1"
                    data-guide-key="agenda-week-open"
                    data-guide-title="Abrir detalle del día"
                    data-guide-tip="Cambia a la vista diaria de esa fecha para revisar o marcar programa por programa."
                    onClick={() => {
                      setSelectedDate(dt);
                      setAgendaMode('day');
                    }}
                  >
                    Abrir día
                  </RBButton>
                  {sched > deliv && (
                    <RBButton
                      variant="primary"
                      size="sm"
                      data-guide-key="agenda-week-complete"
                      data-guide-title="Completar día"
                      data-guide-tip="Marca como entregadas todas las producciones pendientes de esa fecha."
                      onClick={() => handleMarkAllDay(dt)}
                    >
                      Completar
                    </RBButton>
                  )}
                </div>
              </SurfaceCard>
            );
          })}
        </div>
      )}

      <CellDetailModal
        open={Boolean(detailTarget)}
        program={detailTarget?.program ?? null}
        date={detailTarget?.date ?? selectedDate}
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
