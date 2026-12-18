import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  Award,
  BarChart2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  ListTodo,
  Plus,
  Radio,
  Search,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  fieldClassName,
  PageHeader,
  RBButton,
  SegmentedControl,
  SurfaceCard,
} from '../../../core/components/ui';
import type { DeliveryRecord, Program, ViewId } from '../../../core/types';
import { cn } from '../../../core/utils/cn';
import {
  DeliveredProgramsModal,
  PendingProgramsModal,
} from '../components/KpiDetailModals';
import {
  addDaysToDateKey,
  computePeriodAnalytics,
  formatFullDateEs,
  formatHumanDateEs,
  getMonthRange,
  getQuarterRange,
  getTodayKey,
  getWeekRange,
  MONTH_NAMES_ES,
  type CutoffMode,
  type ProgramPeriodStat,
} from '../utils/scheduleUtils';

interface DashboardViewProps {
  programs: Program[];
  deliveries: DeliveryRecord[];
  onNavigate: (view: ViewId) => void;
}

type PeriodType = 'week' | 'month' | 'quarter';
type SortField = 'order' | 'name' | 'scheduled' | 'delivered' | 'pending' | 'pct';

export const DashboardView: React.FC<DashboardViewProps> = ({
  programs,
  deliveries,
  onNavigate,
}) => {
  const todayKey = getTodayKey();
  const [todayYear, todayMonth] = todayKey.split('-').map(Number);

  const [periodType, setPeriodType] = useState<PeriodType>('month');
  const [weekRefDate, setWeekRefDate] = useState<string>(todayKey);
  const [year, setYear] = useState<number>(todayYear);
  const [month, setMonth] = useState<number>(todayMonth);
  const [quarter, setQuarter] = useState<1 | 2 | 3 | 4>(
    (Math.floor((todayMonth - 1) / 3) + 1) as 1 | 2 | 3 | 4
  );
  const [cutoffMode, setCutoffMode] = useState<CutoffMode>('last_data');

  const [searchQuery, setSearchQuery] = useState('');
  const [freqFilter, setFreqFilter] = useState<string>('ALL');
  const [sortField, setSortField] = useState<SortField>('order');
  const [sortAsc, setSortAsc] = useState(true);
  const [activeKpiModal, setActiveKpiModal] = useState<'delivered' | 'pending' | null>(null);

  const periodRange = useMemo(() => {
    if (periodType === 'week') {
      const r = getWeekRange(weekRefDate);
      return {
        ...r,
        title: `Semana del ${formatHumanDateEs(r.start, false)} al ${formatHumanDateEs(r.end)}`,
      };
    }
    if (periodType === 'quarter') {
      const r = getQuarterRange(year, quarter);
      return { start: r.start, end: r.end, title: r.label };
    }
    const r = getMonthRange(year, month);
    return {
      ...r,
      title: `${MONTH_NAMES_ES[month - 1]} ${year}`,
    };
  }, [periodType, weekRefDate, year, month, quarter]);

  const analytics = useMemo(
    () =>
      computePeriodAnalytics({
        programs,
        deliveries,
        periodStart: periodRange.start,
        periodEnd: periodRange.end,
        cutoffMode,
      }),
    [programs, deliveries, periodRange, cutoffMode]
  );

  const currentWeekAnalytics = useMemo(() => {
    const wk = getWeekRange(todayKey);
    return computePeriodAnalytics({
      programs,
      deliveries,
      periodStart: wk.start,
      periodEnd: wk.end,
      cutoffMode: 'full_period',
    });
  }, [programs, deliveries, todayKey]);

  const filteredAndSortedPrograms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = analytics.programStats.filter((stat) => {
      if (q && !stat.program.name.toLowerCase().includes(q)) return false;
      if (freqFilter !== 'ALL') {
        if (freqFilter === 'ESP' && !stat.program.isSpecial) return false;
        if (freqFilter !== 'ESP' && stat.program.frequencyType !== freqFilter) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'name':
          cmp = a.program.name.localeCompare(b.program.name, 'es');
          break;
        case 'scheduled':
          cmp = a.scheduled - b.scheduled;
          break;
        case 'delivered':
          cmp = a.delivered - b.delivered;
          break;
        case 'pending':
          cmp = a.pending - b.pending;
          break;
        case 'pct':
          cmp = (a.compliancePct ?? -1) - (b.compliancePct ?? -1);
          break;
        default:
          cmp = (a.program.orderIndex || 0) - (b.program.orderIndex || 0);
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [analytics.programStats, searchQuery, freqFilter, sortField, sortAsc]);

  const topPunctual = useMemo(() => {
    return analytics.programStats
      .filter((s) => s.scheduled > 0 && s.compliancePct === 100)
      .slice(0, 6);
  }, [analytics.programStats]);

  const delayedPrograms = useMemo(() => {
    return analytics.programStats
      .filter((s) => s.pending > 0)
      .sort((a, b) => b.pending - a.pending)
      .slice(0, 6);
  }, [analytics.programStats]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc((prev) => !prev);
    } else {
      setSortField(field);
      setSortAsc(field === 'name' || field === 'order');
    }
  };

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

  const todayFormatted = formatFullDateEs(todayKey);

  return (
    <div className="space-y-5 pb-20 sm:pb-0">
      {/* Workspace Header matching Radio Bayamo reference */}
      <PageHeader
        title="Resumen de producciones musicales"
        subtitle={todayFormatted}
        actions={
          <button
            type="button"
            onClick={() => onNavigate('agenda')}
            data-guide-key="dash-btn-agenda"
            data-guide-title="Registrar entregas"
            data-guide-tip="Abre la Agenda diaria para marcar rápida y cómodamente qué programas entregaron hoy."
            className="hidden sm:inline-flex flex-col items-center justify-center gap-0.5 min-w-[96px] py-2.5 px-4 rounded-2xl bg-[#25589D] hover:bg-[#1D4680] active:scale-[0.98] text-white border border-[#1E4A87] shadow-[0_2px_6px_rgba(37,88,157,0.25)] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25589D] focus-visible:ring-offset-1 dark:bg-[#376DB5] dark:hover:bg-[#25589D]"
          >
            <Plus className="h-6 w-6 stroke-[2.5]" />
            <span className="text-xs font-bold tracking-wide">Registrar</span>
          </button>
        }
      />

      {/* Filter & Cutoff Bar */}
      <SurfaceCard className="p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <SegmentedControl
              value={periodType}
              onChange={setPeriodType}
              options={[
                {
                  id: 'week',
                  label: 'Semana',
                  guideKey: 'dash-period-week',
                  guideTitle: 'Ver estadísticas por semana',
                  guideTip: 'Muestra los totales, gráficos y atrasos correspondientes a una semana específica.',
                },
                {
                  id: 'month',
                  label: 'Mes',
                  guideKey: 'dash-period-month',
                  guideTitle: 'Ver estadísticas por mes',
                  guideTip: 'Calcula el cumplimiento mensual completo y permite elegir cualquier mes y año.',
                },
                {
                  id: 'quarter',
                  label: 'Trimestre',
                  guideKey: 'dash-period-quarter',
                  guideTitle: 'Ver estadísticas por trimestre',
                  guideTip: 'Agrupa tres meses (Q1 a Q4) del año seleccionado para balances trimestrales.',
                },
              ]}
            />

            {periodType === 'week' && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setWeekRefDate((d) => addDaysToDateKey(d, -7))}
                  aria-label="Semana anterior"
                  data-guide-key="dash-period-prev"
                  data-guide-title="Período anterior"
                  data-guide-tip="Retrocede una semana o un mes en los indicadores y gráficos."
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#CBD7EA] bg-white text-[#1B3861] hover:bg-[#F4F7FC] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="px-2 text-sm font-semibold text-[#153057] dark:text-slate-200 whitespace-nowrap">
                  {periodRange.title}
                </span>
                <button
                  type="button"
                  onClick={() => setWeekRefDate((d) => addDaysToDateKey(d, 7))}
                  aria-label="Semana siguiente"
                  data-guide-key="dash-period-next"
                  data-guide-title="Período siguiente"
                  data-guide-tip="Avanza a la semana o al mes siguiente para consultar sus datos."
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#CBD7EA] bg-white text-[#1B3861] hover:bg-[#F4F7FC] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}

            {periodType === 'month' && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  aria-label="Mes anterior"
                  data-guide-key="dash-period-prev"
                  data-guide-title="Período anterior"
                  data-guide-tip="Retrocede una semana o un mes en los indicadores y gráficos."
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#CBD7EA] bg-white text-[#1B3861] hover:bg-[#F4F7FC] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <select
                  aria-label="Mes"
                  value={month}
                  onChange={(e) => setMonth(Number(e.target.value))}
                  data-guide-key="dash-month-select"
                  data-guide-title="Seleccionar mes"
                  data-guide-tip="Elige cualquier mes del año para revisar sus estadísticas."
                  className={cn(fieldClassName, 'h-9 rounded-xl px-3 text-xs font-semibold')}
                >
                  {MONTH_NAMES_ES.map((mName, idx) => (
                    <option key={mName} value={idx + 1}>
                      {mName}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Año"
                  value={year}
                  onChange={(e) => setYear(Number(e.target.value))}
                  data-guide-key="dash-year-select"
                  data-guide-title="Seleccionar año"
                  data-guide-tip="Cambia el año consultado en las estadísticas mensuales o trimestrales."
                  className={cn(
                    fieldClassName,
                    'h-9 rounded-xl px-3 text-xs font-semibold font-mono tabular-nums'
                  )}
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
                  data-guide-key="dash-period-next"
                  data-guide-title="Período siguiente"
                  data-guide-tip="Avanza a la semana o al mes siguiente para consultar sus datos."
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#CBD7EA] bg-white text-[#1B3861] hover:bg-[#F4F7FC] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}

            {periodType === 'quarter' && (
              <div className="flex items-center gap-2">
                <div className="inline-flex items-center rounded-xl border border-[#CBD7EA] dark:border-slate-700 overflow-hidden">
                  {([1, 2, 3, 4] as const).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setQuarter(q)}
                      data-guide-key="dash-quarter-btn"
                      data-guide-title="Seleccionar trimestre (Q1-Q4)"
                      data-guide-tip="Elige el trimestre del año (Q1 ene-mar, Q2 abr-jun, Q3 jul-sep, Q4 oct-dic)."
                      className={cn(
                        'px-3 py-1.5 text-xs font-semibold transition-colors',
                        quarter === q
                          ? 'bg-[#25589D] text-white'
                          : 'bg-white dark:bg-slate-950 text-[#3F5475] dark:text-slate-300 hover:bg-[#F4F7FC] dark:hover:bg-slate-800'
                      )}
                    >
                      Q{q}
                    </button>
                  ))}
                </div>
                <select
                  aria-label="Año del trimestre"
                  value={year}
                  onChange={(e) => setYear(Number(e.target.value))}
                  data-guide-key="dash-year-select"
                  data-guide-title="Seleccionar año"
                  data-guide-tip="Cambia el año consultado en las estadísticas mensuales o trimestrales."
                  className={cn(fieldClassName, 'h-9 px-3 text-xs font-semibold font-mono tabular-nums')}
                >
                  {[todayYear - 1, todayYear, todayYear + 1].map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 xl:pl-4 xl:border-l xl:border-[#E9EFF8] dark:xl:border-slate-800">
            <span className="text-xs font-medium text-[#556987] dark:text-slate-400">
              Cálculo al corte:
            </span>
            <select
              aria-label="Modo de fecha de corte"
              value={cutoffMode}
              onChange={(e) => setCutoffMode(e.target.value as CutoffMode)}
              data-guide-key="dash-cutoff-select"
              data-guide-title="Modo de cálculo al corte"
              data-guide-tip="Define hasta qué día se evalúa el cumplimiento: último dato registrado, fecha actual o todo el período."
              className={cn(fieldClassName, 'h-9 px-3 text-xs font-semibold')}
            >
              <option value="last_data">Hasta el último día con datos registrados</option>
              <option value="today">Hasta la fecha actual ({formatHumanDateEs(todayKey, false)})</option>
              <option value="full_period">Período completo</option>
            </select>
          </div>
        </div>

        <div className="mt-3 pt-3 border-t border-[#EDF2FA] dark:border-slate-800 flex items-center gap-2 text-xs text-[#556987] dark:text-slate-400">
          <Calendar className="h-4 w-4 text-[#25589D] dark:text-blue-400 shrink-0" />
          <span>
            <strong className="font-semibold text-[#153057] dark:text-slate-200">
              {periodRange.title}
            </strong>{' '}
            · {analytics.cutoffDescription}
          </span>
        </div>
      </SurfaceCard>

      {/* 4 KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <SurfaceCard className="p-4 sm:p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#465B7C] dark:text-slate-400">
            <Calendar className="h-4 w-4 text-[#25589D] dark:text-blue-400 shrink-0" />
            <span className="truncate">Programadas esta semana</span>
          </div>
          <p className="mt-2.5 font-display text-3xl sm:text-[34px] font-extrabold tabular-nums tracking-tight text-[#153057] dark:text-slate-100 leading-none">
            {currentWeekAnalytics.totals.fullPeriodScheduled}
          </p>
          <p className="mt-2 text-xs text-[#556987] dark:text-slate-400 tabular-nums">
            {analytics.totals.scheduled} al corte · {analytics.totals.fullPeriodScheduled} totales
          </p>
        </SurfaceCard>

        <button
          type="button"
          onClick={() => setActiveKpiModal('delivered')}
          data-guide-key="dash-kpi-delivered"
          data-guide-title="Detalle de entregadas"
          data-guide-tip="Haz clic para ver el listado completo de programas y las fechas exactas entregadas en este período."
          className="group text-left rounded-2xl border border-[#DCE4F0] bg-white p-4 sm:p-5 shadow-[0_1px_3px_rgba(27,56,97,0.05)] hover:border-[#25589D] hover:shadow-md transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25589D] dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-500"
        >
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#465B7C] dark:text-slate-400">
            <span className="inline-flex items-center gap-2 min-w-0">
              <ClipboardCheck className="h-4 w-4 text-[#25589D] dark:text-blue-400 shrink-0" />
              <span className="truncate">Entregadas en el período</span>
            </span>
            <ChevronRight className="h-4 w-4 text-[#7E90AC] group-hover:text-[#25589D] group-hover:translate-x-0.5 transition-all shrink-0" />
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <p className="font-display text-3xl sm:text-[34px] font-extrabold tabular-nums tracking-tight text-[#25589D] dark:text-blue-400 leading-none">
              {analytics.totals.delivered}
            </p>
            <span className="font-mono text-sm font-semibold tabular-nums text-[#1E4178] dark:text-blue-300">
              ({analytics.totals.compliancePct.toFixed(0)}%)
            </span>
          </div>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#E5ECF6] dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-[#25589D] transition-[width] duration-300"
              style={{ width: `${Math.min(100, analytics.totals.compliancePct)}%` }}
            />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveKpiModal('pending')}
          data-guide-key="dash-kpi-pending"
          data-guide-title="Detalle de pendientes"
          data-guide-tip="Haz clic para ver qué programas tienen entregas pendientes, sus fechas exactas y consultar la semana anterior."
          className="group text-left rounded-2xl border border-[#DCE4F0] bg-white p-4 sm:p-5 shadow-[0_1px_3px_rgba(27,56,97,0.05)] hover:border-[#A33737] hover:shadow-md transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A33737] dark:border-slate-800 dark:bg-slate-900 dark:hover:border-red-500"
        >
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#465B7C] dark:text-slate-400">
            <span className="inline-flex items-center gap-2 min-w-0">
              <ListTodo className="h-4 w-4 text-[#A33737] dark:text-red-400 shrink-0" />
              <span className="truncate">Pendientes al corte</span>
            </span>
            <ChevronRight className="h-4 w-4 text-[#7E90AC] group-hover:text-[#A33737] group-hover:translate-x-0.5 transition-all shrink-0" />
          </div>
          <p className="mt-2.5 font-display text-3xl sm:text-[34px] font-extrabold tabular-nums tracking-tight text-[#A33737] dark:text-red-400 leading-none">
            {analytics.totals.pending}
          </p>
          <p className="mt-2 text-xs text-[#556987] dark:text-slate-400 tabular-nums">
            {analytics.totals.noEmission > 0
              ? `${analytics.totals.noEmission} sin emisión excluidas`
              : 'Ver fechas pendientes y semana anterior'}
          </p>
        </button>

        <SurfaceCard className="p-4 sm:p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#465B7C] dark:text-slate-400">
            <Clock className="h-4 w-4 text-[#25589D] dark:text-blue-400 shrink-0" />
            <span className="truncate">Programas con atrasos</span>
          </div>
          <p className="mt-2.5 font-display text-3xl sm:text-[34px] font-extrabold tabular-nums tracking-tight text-[#25589D] dark:text-blue-400 leading-none">
            {analytics.totals.programsWithDelayCount}
          </p>
          <p className="mt-2 text-xs text-[#556987] dark:text-slate-400 tabular-nums">
            {analytics.totals.programs100Count} al día (100%)
          </p>
        </SurfaceCard>
      </section>

      {/* Charts Row */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Daily Compliance Bar Chart */}
        <SurfaceCard className="lg:col-span-2 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
            <div className="flex items-start gap-2.5">
              <BarChart2 className="h-5 w-5 text-[#25589D] dark:text-blue-400 mt-0.5 shrink-0" />
              <div>
                <h2 className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
                  Evolución diaria de entregas
                </h2>
                <p className="text-xs text-[#556987] dark:text-slate-400">
                  Entregadas vs pendientes por fecha hasta el corte
                </p>
              </div>
            </div>
            <div className="flex items-center gap-4 text-xs font-medium text-[#3F5475] dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-[3px] bg-[#25589D]" />
                Entregadas
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-[3px] bg-[#B34242]" />
                Pendientes
              </span>
            </div>
          </div>

          {analytics.dailySeries.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center text-sm text-[#556987] dark:text-slate-400">
              <p>No hay fechas evaluadas hasta el corte seleccionado.</p>
              <RBButton
                variant="primary"
                size="sm"
                className="mt-3"
                onClick={() => onNavigate('matriz')}
              >
                Ir a Control mensual
              </RBButton>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={analytics.dailySeries}
                  margin={{ top: 6, right: 8, left: -18, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(37, 88, 157, 0.12)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="shortDay"
                    tick={{ fontSize: 11, fill: '#556987' }}
                    axisLine={{ stroke: '#DCE4F0' }}
                    tickLine={false}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#556987' }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#1E4178',
                      borderColor: '#346AA8',
                      borderRadius: '12px',
                      color: '#FFFFFF',
                      fontSize: '12px',
                    }}
                    formatter={(value: unknown, name: unknown) => [
                      String(value),
                      name === 'delivered' ? 'Entregadas' : 'Pendientes',
                    ]}
                    labelFormatter={(label, payload) => {
                      const item = payload?.[0]?.payload as
                        | { label?: string; pct?: number }
                        | undefined;
                      return item ? `${item.label} · ${item.pct}% cumplimiento` : String(label);
                    }}
                  />
                  <Bar dataKey="delivered" stackId="a" fill="#25589D" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="pending" stackId="a" fill="#B34242" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </SurfaceCard>

        {/* Compliance by Frequency */}
        <SurfaceCard className="p-4 sm:p-5">
          <div className="flex items-start gap-2.5 mb-4">
            <Radio className="h-5 w-5 text-[#25589D] dark:text-blue-400 mt-0.5 shrink-0" />
            <div>
              <h2 className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
                Cumplimiento por frecuencia
              </h2>
              <p className="text-xs text-[#556987] dark:text-slate-400">
                Comparativa según días de emisión
              </p>
            </div>
          </div>

          <div className="space-y-4">
            {analytics.frequencyStats.map((grp) => (
              <div key={grp.group} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#1B3861] dark:text-slate-200">
                    {grp.label}
                  </span>
                  <span className="font-mono tabular-nums text-[#556987] dark:text-slate-400">
                    {grp.delivered}/{grp.scheduled} ({grp.compliancePct.toFixed(0)}%)
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#E5ECF6] dark:bg-slate-800">
                  <div
                    className={cn(
                      'h-full rounded-full transition-[width] duration-300',
                      grp.compliancePct >= 75
                        ? 'bg-[#25589D]'
                        : grp.compliancePct > 0
                        ? 'bg-[#B34242]'
                        : 'bg-[#25589D]'
                    )}
                    style={{ width: `${Math.min(100, grp.compliancePct)}%` }}
                  />
                </div>
              </div>
            ))}
            {analytics.frequencyStats.length === 0 && (
              <p className="text-sm text-[#556987] dark:text-slate-400">
                Sin frecuencias evaluadas en este período.
              </p>
            )}
          </div>
        </SurfaceCard>
      </section>

      {/* Punctuality Ranking & Pending Alerts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SurfaceCard className="p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <Award className="h-4 w-4 text-[#25589D] dark:text-blue-400" />
              <h2 className="font-display text-sm font-bold text-[#153057] dark:text-slate-100">
                Programas con cumplimiento total (100%)
              </h2>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#556987] dark:text-slate-400">
              {analytics.totals.programs100Count} programas
            </span>
          </div>
          {topPunctual.length === 0 ? (
            <p className="text-xs text-[#556987] dark:text-slate-400 py-4">
              Aún no hay programas con el 100% de entregas registradas en el rango evaluado.
            </p>
          ) : (
            <div className="divide-y divide-[#EDF2FA] dark:divide-slate-800">
              {topPunctual.map((item) => (
                <div
                  key={item.program.id}
                  className="flex items-center justify-between py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#1B3861] dark:text-slate-200 truncate">
                      {item.program.name}
                    </p>
                    <p className="text-xs text-[#556987] dark:text-slate-400">
                      {item.frequencyLabel}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#25589D] dark:text-blue-400 whitespace-nowrap">
                    {item.delivered}/{item.scheduled} · 100%
                  </span>
                </div>
              ))}
            </div>
          )}
        </SurfaceCard>

        <SurfaceCard className="p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-[#A33737] dark:text-red-400" />
              <h2 className="font-display text-sm font-bold text-[#153057] dark:text-slate-100">
                Programas con entregas pendientes
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('matriz')}
              data-guide-key="dash-go-matrix"
              data-guide-title="Ver en matriz mensual"
              data-guide-tip="Abre la matriz de 1 a 31 días para revisar o completar las entregas pendientes."
              className="text-xs font-semibold text-[#25589D] hover:text-[#1D4680] dark:text-blue-400"
            >
              Ver en matriz
            </button>
          </div>
          {delayedPrograms.length === 0 ? (
            <p className="text-xs text-[#25589D] dark:text-blue-400 py-4 font-medium">
              Sin atrasos registrados hasta el corte evaluado.
            </p>
          ) : (
            <div className="divide-y divide-[#EDF2FA] dark:divide-slate-800">
              {delayedPrograms.map((item) => (
                <div
                  key={item.program.id}
                  className="flex items-center justify-between py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#1B3861] dark:text-slate-200 truncate">
                      {item.program.name}
                    </p>
                    <p className="text-xs text-[#556987] dark:text-slate-400">
                      {item.frequencyLabel} · {item.delivered} entregadas de {item.scheduled}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#A33737] dark:text-red-400 whitespace-nowrap">
                    {item.pending} {item.pending === 1 ? 'pendiente' : 'pendientes'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </SurfaceCard>
      </section>

      {/* Interactive Program Summary Table */}
      <SurfaceCard className="overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#DCE4F0] dark:border-slate-800 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
              Resumen por programa
            </h2>
            <p className="text-xs text-[#556987] dark:text-slate-400">
              Ordena o filtra para inspeccionar el cumplimiento individual
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7E90AC]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar programa..."
                data-guide-key="dash-search-input"
                data-guide-title="Buscar programa"
                data-guide-tip="Escribe parte del nombre de un programa para filtrarlo al instante en esta tabla."
                className={cn(fieldClassName, 'h-9 w-full pl-9 pr-3 text-xs')}
              />
            </div>
            <select
              aria-label="Filtrar por frecuencia"
              value={freqFilter}
              onChange={(e) => setFreqFilter(e.target.value)}
              data-guide-key="dash-freq-filter"
              data-guide-title="Filtrar por frecuencia"
              data-guide-tip="Muestra solo los programas según su esquema de emisión (L-V, L-S, S, D o especiales)."
              className={cn(fieldClassName, 'h-9 px-2.5 text-xs font-semibold')}
            >
              <option value="ALL">Todas las frecuencias</option>
              <option value="L-V">Lun-Vie (L-V)</option>
              <option value="L-S">Lun-Sáb (L-S)</option>
              <option value="S">Sábados (S)</option>
              <option value="D">Domingos (D)</option>
              <option value="ESP">Especiales (*)</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DCE4F0] dark:border-slate-800 bg-[#F4F7FC] dark:bg-slate-950/60 text-xs font-semibold text-[#465B7C] dark:text-slate-400">
                <th className="py-3 px-4">
                  <button
                    type="button"
                    onClick={() => handleSort('name')}
                    data-guide-key="dash-sort-col"
                    data-guide-title="Ordenar columna"
                    data-guide-tip="Haz clic en los encabezados de la tabla para ordenar los programas ascendente o descendentemente."
                    className="inline-flex items-center gap-1 hover:text-[#153057] dark:hover:text-slate-100"
                  >
                    Programa <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-3">Frec.</th>
                <th className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('scheduled')}
                    data-guide-key="dash-sort-col"
                    data-guide-title="Ordenar columna"
                    data-guide-tip="Haz clic en los encabezados de la tabla para ordenar los programas ascendente o descendentemente."
                    className="inline-flex items-center gap-1 hover:text-[#153057] dark:hover:text-slate-100"
                  >
                    Prog. <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('delivered')}
                    data-guide-key="dash-sort-col"
                    data-guide-title="Ordenar columna"
                    data-guide-tip="Haz clic en los encabezados de la tabla para ordenar los programas ascendente o descendentemente."
                    className="inline-flex items-center gap-1 hover:text-[#153057] dark:hover:text-slate-100"
                  >
                    Entreg. <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('pending')}
                    data-guide-key="dash-sort-col"
                    data-guide-title="Ordenar columna"
                    data-guide-tip="Haz clic en los encabezados de la tabla para ordenar los programas ascendente o descendentemente."
                    className="inline-flex items-center gap-1 hover:text-[#153057] dark:hover:text-slate-100"
                  >
                    Pend. <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-4 text-right min-w-[160px]">
                  <button
                    type="button"
                    onClick={() => handleSort('pct')}
                    data-guide-key="dash-sort-col"
                    data-guide-title="Ordenar columna"
                    data-guide-tip="Haz clic en los encabezados de la tabla para ordenar los programas ascendente o descendentemente."
                    className="inline-flex items-center gap-1 hover:text-[#153057] dark:hover:text-slate-100"
                  >
                    Cumplimiento <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF2FA] dark:divide-slate-800 text-sm">
              {filteredAndSortedPrograms.map((stat: ProgramPeriodStat) => {
                const pct = stat.compliancePct ?? 0;
                return (
                  <tr
                    key={stat.program.id}
                    className="hover:bg-[#F8FAFD] dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2.5 px-4 font-semibold text-[#1B3861] dark:text-slate-100">
                      {stat.program.name}
                    </td>
                    <td className="py-2.5 px-3 text-xs font-mono text-[#556987] dark:text-slate-400">
                      {stat.frequencyLabel}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#3F5475] dark:text-slate-300">
                      {stat.scheduled}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#25589D] dark:text-blue-400">
                      {stat.delivered}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#A33737] dark:text-red-400">
                      {stat.pending}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="flex items-center justify-end gap-2.5">
                        <div className="hidden sm:block h-2 w-20 overflow-hidden rounded-full bg-[#E5ECF6] dark:bg-slate-800">
                          <div
                            className={cn(
                              'h-full rounded-full',
                              stat.compliancePct === null
                                ? 'bg-slate-300 dark:bg-slate-700'
                                : pct >= 75
                                ? 'bg-[#25589D]'
                                : 'bg-[#B34242]'
                            )}
                            style={{ width: `${stat.compliancePct === null ? 0 : Math.min(100, pct)}%` }}
                          />
                        </div>
                        <span className="font-mono text-xs font-bold tabular-nums w-12 text-right text-[#153057] dark:text-slate-200">
                          {stat.compliancePct !== null ? `${stat.compliancePct.toFixed(1)}%` : 'N/A'}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredAndSortedPrograms.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-sm text-[#556987] dark:text-slate-400">
                    No se encontraron programas con los filtros actuales.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </SurfaceCard>

      {/* Mobile Floating Action Button (+) to register musical productions */}
      <button
        type="button"
        onClick={() => onNavigate('agenda')}
        aria-label="Registrar producción musical"
        data-guide-key="dash-fab-agenda"
        data-guide-title="Registrar producción"
        data-guide-tip="Toca este botón para ir directo a registrar producciones musicales."
        className="sm:hidden fixed bottom-5 right-5 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[#25589D] text-white border border-[#1E4A87] shadow-[0_6px_20px_rgba(30,65,120,0.35)] hover:bg-[#1D4680] active:scale-95 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25589D] focus-visible:ring-offset-2"
      >
        <Plus className="h-7 w-7 stroke-[2.5]" />
      </button>

      {/* Interactive KPI Detail Modals (~80% screen) */}
      <DeliveredProgramsModal
        open={activeKpiModal === 'delivered'}
        onClose={() => setActiveKpiModal(null)}
        periodTitle={periodRange.title}
        analytics={analytics}
        programs={programs}
        deliveries={deliveries}
        onNavigate={onNavigate}
      />

      <PendingProgramsModal
        open={activeKpiModal === 'pending'}
        onClose={() => setActiveKpiModal(null)}
        periodTitle={periodRange.title}
        analytics={analytics}
        programs={programs}
        deliveries={deliveries}
        onNavigate={onNavigate}
      />
    </div>
  );
};
