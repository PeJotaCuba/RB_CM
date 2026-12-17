import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  Award,
  Calendar,
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  HardDriveDownload,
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
import type { DeliveryRecord, Program, ViewId } from '../../../core/types';
import { cn } from '../../../core/utils/cn';
import {
  addDaysToDateKey,
  computePeriodAnalytics,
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
  onQuickBackup: () => Promise<void>;
}

type PeriodType = 'week' | 'month' | 'quarter';
type SortField = 'order' | 'name' | 'scheduled' | 'delivered' | 'pending' | 'pct';

export const DashboardView: React.FC<DashboardViewProps> = ({
  programs,
  deliveries,
  onNavigate,
  onQuickBackup,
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

  // Also compute current week scheduled metric for KPI 1 as requested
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

    const sorted = [...filtered].sort((a, b) => {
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

    return sorted;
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

  return (
    <div className="space-y-6">
      {/* Period & Cutoff Controls Bar */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          {/* Period Type + Navigator */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
              {(
                [
                  { id: 'week', label: 'Semana' },
                  { id: 'month', label: 'Mes' },
                  { id: 'quarter', label: 'Trimestre' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPeriodType(tab.id)}
                  className={cn(
                    'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0',
                    periodType === tab.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Period Specific Selector */}
            {periodType === 'week' && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setWeekRefDate((d) => addDaysToDateKey(d, -7))}
                  aria-label="Semana anterior"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="px-2 text-sm font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                  {periodRange.title}
                </span>
                <button
                  type="button"
                  onClick={() => setWeekRefDate((d) => addDaysToDateKey(d, 7))}
                  aria-label="Semana siguiente"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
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
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <select
                  aria-label="Mes"
                  value={month}
                  onChange={(e) => setMonth(Number(e.target.value))}
                  className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm font-medium text-slate-800 dark:text-slate-200"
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
                  className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm font-medium font-mono tabular-nums text-slate-800 dark:text-slate-200"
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
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}

            {periodType === 'quarter' && (
              <div className="flex items-center gap-2">
                <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
                  {([1, 2, 3, 4] as const).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setQuarter(q)}
                      className={cn(
                        'px-3 py-1.5 text-xs font-semibold transition-colors',
                        quarter === q
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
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
                  className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm font-medium font-mono tabular-nums"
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

          {/* Cutoff Mode Selector */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Cálculo al corte:
            </span>
            <select
              aria-label="Modo de fecha de corte"
              value={cutoffMode}
              onChange={(e) => setCutoffMode(e.target.value as CutoffMode)}
              className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs font-medium text-slate-800 dark:text-slate-200"
            >
              <option value="last_data">Hasta el último día con datos registrados</option>
              <option value="today">Hasta la fecha actual ({formatHumanDateEs(todayKey, false)})</option>
              <option value="full_period">Período completo</option>
            </select>
          </div>
        </div>

        {/* Cutoff Info + Quick Actions */}
        <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <Calendar className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>
              <strong className="font-semibold text-slate-800 dark:text-slate-200">
                {periodRange.title}
              </strong>{' '}
              · {analytics.cutoffDescription}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('agenda')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0"
            >
              <CalendarCheck2 className="h-3.5 w-3.5" />
              Marcar entregas de hoy
            </button>
            <button
              type="button"
              onClick={() => onNavigate('reportes')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Exportar PDF
            </button>
            <button
              type="button"
              onClick={onQuickBackup}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <HardDriveDownload className="h-3.5 w-3.5" />
              Hacer respaldo
            </button>
          </div>
        </div>
      </section>

      {/* 4 Main KPI Cards (2 cols on mobile, 4 on desktop) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Programadas (Semana actual)
          </p>
          <p className="mt-2 font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {currentWeekAnalytics.totals.fullPeriodScheduled}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {analytics.totals.scheduled} al corte del período ({analytics.totals.fullPeriodScheduled} totales)
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Entregadas en el período
          </p>
          <div className="mt-2 flex items-baseline gap-2">
            <p className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
              {analytics.totals.delivered}
            </p>
            <span className="font-mono text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
              {analytics.totals.compliancePct.toFixed(1)}%
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-emerald-500 transition-[width] duration-300"
              style={{ width: `${Math.min(100, analytics.totals.compliancePct)}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Pendientes al corte
          </p>
          <p className="mt-2 font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-amber-600 dark:text-amber-400">
            {analytics.totals.pending}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {analytics.totals.noEmission > 0
              ? `${analytics.totals.noEmission} sin emisión excluidas`
              : 'Hasta la fecha de corte'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Programas al 100% vs Atrasos
          </p>
          <div className="mt-2 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-2xl sm:text-3xl font-semibold text-indigo-600 dark:text-indigo-400">
              {analytics.totals.programs100Count}
            </span>
            <span className="text-sm text-slate-400">/</span>
            <span className="text-lg sm:text-xl font-semibold text-amber-600 dark:text-amber-400">
              {analytics.totals.programsWithDelayCount} con atrasos
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Sobre {analytics.programStats.filter((s) => s.scheduled > 0).length} programas con emisión
          </p>
        </div>
      </section>

      {/* Charts Section */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Daily Compliance Bar Chart */}
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Evolución diaria de entregas
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Entregadas vs pendientes por fecha hasta el corte
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
                Entregadas
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-amber-400" />
                Pendientes
              </span>
            </div>
          </div>

          {analytics.dailySeries.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center text-sm text-slate-500 dark:text-slate-400">
              <p>No hay fechas evaluadas hasta el corte seleccionado.</p>
              <button
                type="button"
                onClick={() => onNavigate('matriz')}
                className="mt-3 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Ir a Control Mensual
              </button>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.dailySeries} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                  <XAxis
                    dataKey="shortDay"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#1e293b',
                      borderRadius: '12px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                    formatter={(value: unknown, name: unknown) => [
                      String(value),
                      name === 'delivered' ? 'Entregadas' : 'Pendientes',
                    ]}
                    labelFormatter={(label, payload) => {
                      const item = payload?.[0]?.payload as { label?: string; pct?: number } | undefined;
                      return item ? `${item.label} · ${item.pct}% cumplimiento` : String(label);
                    }}
                  />
                  <Bar dataKey="delivered" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="pending" stackId="a" fill="#fbbf24" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Compliance by Frequency Chart */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <div className="mb-4">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              Cumplimiento por frecuencia
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Comparativa según días de emisión
            </p>
          </div>

          <div className="space-y-3.5">
            {analytics.frequencyStats.map((grp) => (
              <div key={grp.group} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {grp.label}
                  </span>
                  <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {grp.delivered}/{grp.scheduled} ({grp.compliancePct.toFixed(0)}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className={cn(
                      'h-full rounded-full transition-[width] duration-300',
                      grp.compliancePct >= 90
                        ? 'bg-emerald-500'
                        : grp.compliancePct >= 60
                        ? 'bg-indigo-500'
                        : 'bg-amber-500'
                    )}
                    style={{ width: `${Math.min(100, grp.compliancePct)}%` }}
                  />
                </div>
              </div>
            ))}
            {analytics.frequencyStats.length === 0 && (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Sin frecuencias evaluadas en este período.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Punctuality Ranking & Pending Alerts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <Award className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                Programas con cumplimiento total (100%)
              </h2>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {analytics.totals.programs100Count} programas
            </span>
          </div>
          {topPunctual.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
              Aún no hay programas con el 100% de entregas registradas en el rango evaluado.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {topPunctual.map((item) => (
                <div
                  key={item.program.id}
                  className="flex items-center justify-between py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {item.program.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {item.frequencyLabel}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                    {item.delivered}/{item.scheduled} · 100%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                Programas con entregas pendientes
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('matriz')}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
            >
              Ver en matriz
            </button>
          </div>
          {delayedPrograms.length === 0 ? (
            <p className="text-xs text-emerald-700 dark:text-emerald-400 py-4">
              Sin atrasos registrados hasta el corte evaluado.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {delayedPrograms.map((item) => (
                <div
                  key={item.program.id}
                  className="flex items-center justify-between py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {item.program.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {item.frequencyLabel} · {item.delivered} entregadas de {item.scheduled}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold tabular-nums text-amber-600 dark:text-amber-400 whitespace-nowrap">
                    {item.pending} {item.pending === 1 ? 'pendiente' : 'pendientes'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Interactive Program Summary Table */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              Resumen por programa
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Ordena o filtra para inspeccionar el cumplimiento individual
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar programa..."
                className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 text-xs text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <select
              aria-label="Filtrar por frecuencia"
              value={freqFilter}
              onChange={(e) => setFreqFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs font-medium"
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
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-xs font-semibold text-slate-600 dark:text-slate-400">
                <th className="py-3 px-4">
                  <button
                    type="button"
                    onClick={() => handleSort('name')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    Programa <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-3">Frec.</th>
                <th className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('scheduled')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    Prog. <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('delivered')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    Entreg. <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('pending')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    Pend. <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-4 text-right min-w-[160px]">
                  <button
                    type="button"
                    onClick={() => handleSort('pct')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    Cumplimiento <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {filteredAndSortedPrograms.map((stat: ProgramPeriodStat) => {
                const pct = stat.compliancePct ?? 0;
                return (
                  <tr
                    key={stat.program.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                      {stat.program.name}
                    </td>
                    <td className="py-2.5 px-3 text-xs font-mono text-slate-500 dark:text-slate-400">
                      {stat.frequencyLabel}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {stat.scheduled}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-emerald-600 dark:text-emerald-400">
                      {stat.delivered}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                      {stat.pending}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="flex items-center justify-end gap-2.5">
                        <div className="hidden sm:block h-1.5 w-20 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className={cn(
                              'h-full rounded-full',
                              stat.compliancePct === null
                                ? 'bg-slate-300 dark:bg-slate-700'
                                : pct >= 95
                                ? 'bg-emerald-500'
                                : pct >= 70
                                ? 'bg-indigo-500'
                                : 'bg-amber-500'
                            )}
                            style={{ width: `${stat.compliancePct === null ? 0 : Math.min(100, pct)}%` }}
                          />
                        </div>
                        <span className="font-mono text-xs font-semibold tabular-nums w-12 text-right text-slate-800 dark:text-slate-200">
                          {stat.compliancePct !== null ? `${stat.compliancePct.toFixed(1)}%` : 'N/A'}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredAndSortedPrograms.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    No se encontraron programas con los filtros actuales.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
