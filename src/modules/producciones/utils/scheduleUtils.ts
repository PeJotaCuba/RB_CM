import type { DeliveryRecord, FrequencyType, Program } from '../../../core/types';

export const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

export const MONTH_SHORT_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
] as const;

// 0 = Domingo .. 6 = Sábado
export const WEEKDAY_INITIALS_ES = ['D', 'L', 'M', 'X', 'J', 'V', 'S'] as const;
export const WEEKDAY_NAMES_ES = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
] as const;

export const FREQUENCY_PRESETS: Array<{
  type: FrequencyType;
  label: string;
  description: string;
  days: number[];
  isSpecial: boolean;
}> = [
  { type: 'L-V', label: 'L-V', description: 'Lunes a Viernes', days: [1, 2, 3, 4, 5], isSpecial: false },
  { type: 'L-S', label: 'L-S', description: 'Lunes a Sábado', days: [1, 2, 3, 4, 5, 6], isSpecial: false },
  { type: 'D-V', label: 'D-V', description: 'Domingo a Viernes', days: [0, 1, 2, 3, 4, 5], isSpecial: false },
  { type: 'L-D', label: 'L-D', description: 'Todos los días', days: [0, 1, 2, 3, 4, 5, 6], isSpecial: false },
  { type: 'S', label: 'S', description: 'Solo Sábados', days: [6], isSpecial: false },
  { type: 'D', label: 'D', description: 'Solo Domingos', days: [0], isSpecial: false },
  { type: 'CUSTOM', label: 'Personalizado', description: 'Días específicos de la semana', days: [2, 4], isSpecial: false },
  { type: 'ESP', label: 'Especial (*)', description: 'Eventual / sin días fijos', days: [], isSpecial: true },
];

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatDateKey(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function getTodayKey(): string {
  const now = new Date();
  return formatDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function parseDateKey(dateStr: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateStr.split('-').map(Number);
  return { year: y, month: m, day: d };
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function getDayOfWeek(dateStr: string): number {
  const { year, month, day } = parseDateKey(dateStr);
  return new Date(year, month - 1, day).getDay();
}

export function addDaysToDateKey(dateStr: string, offsetDays: number): string {
  const { year, month, day } = parseDateKey(dateStr);
  const dt = new Date(year, month - 1, day + offsetDays);
  return formatDateKey(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
}

export function formatHumanDateEs(dateStr: string, includeYear = true): string {
  const { year, month, day } = parseDateKey(dateStr);
  const mShort = MONTH_SHORT_ES[month - 1] || '';
  return includeYear ? `${day} ${mShort} ${year}` : `${day} ${mShort}`;
}

export function formatFullDateEs(dateStr: string): string {
  const { year, month, day } = parseDateKey(dateStr);
  const dow = WEEKDAY_NAMES_ES[getDayOfWeek(dateStr)];
  const mName = MONTH_NAMES_ES[month - 1];
  return `${dow} ${day} de ${mName.toLowerCase()} de ${year}`;
}

export function enumerateDates(startDateStr: string, endDateStr: string): string[] {
  if (startDateStr > endDateStr) return [];
  const list: string[] = [];
  let cursor = startDateStr;
  let guard = 0;
  while (cursor <= endDateStr && guard < 400) {
    list.push(cursor);
    cursor = addDaysToDateKey(cursor, 1);
    guard += 1;
  }
  return list;
}

export function getMonthRange(year: number, month: number): { start: string; end: string } {
  const days = getDaysInMonth(year, month);
  return {
    start: formatDateKey(year, month, 1),
    end: formatDateKey(year, month, days),
  };
}

export function getWeekRange(referenceDateStr: string): { start: string; end: string } {
  const dow = getDayOfWeek(referenceDateStr); // 0=Dom, 1=Lun..6=Sab
  const diffToMonday = dow === 0 ? -6 : 1 - dow;
  const start = addDaysToDateKey(referenceDateStr, diffToMonday);
  const end = addDaysToDateKey(start, 6);
  return { start, end };
}

export function getPreviousWeekRange(referenceDateStr: string): { start: string; end: string } {
  const currentWeek = getWeekRange(referenceDateStr);
  const lastSunday = addDaysToDateKey(currentWeek.start, -1);
  return getWeekRange(lastSunday);
}

export function getQuarterRange(year: number, quarter: 1 | 2 | 3 | 4): {
  start: string;
  end: string;
  label: string;
} {
  const startMonth = (quarter - 1) * 3 + 1;
  const endMonth = startMonth + 2;
  const endDay = getDaysInMonth(year, endMonth);
  return {
    start: formatDateKey(year, startMonth, 1),
    end: formatDateKey(year, endMonth, endDay),
    label: `Q${quarter} ${year} (${MONTH_SHORT_ES[startMonth - 1]} - ${MONTH_SHORT_ES[endMonth - 1]})`,
  };
}

export function getFrequencyLabel(program: Program): string {
  if (program.isSpecial || program.frequencyType === 'ESP') return '*';
  if (program.frequencyType !== 'CUSTOM') return program.frequencyType;
  const order = [1, 2, 3, 4, 5, 6, 0];
  const letters = order
    .filter((d) => program.daysOfWeek.includes(d))
    .map((d) => WEEKDAY_INITIALS_ES[d]);
  return letters.length > 0 ? letters.join(', ') : 'Pers.';
}

export function canInteractOnDate(
  program: Program,
  dateStr: string,
  existingDelivery?: DeliveryRecord
): boolean {
  if (existingDelivery) return true;
  if (!program.active) return false;
  if (program.isSpecial || program.frequencyType === 'ESP') return true;
  const dow = getDayOfWeek(dateStr);
  return program.daysOfWeek.includes(dow);
}

export function isFixedScheduledDay(program: Program, dateStr: string): boolean {
  if (program.isSpecial || program.frequencyType === 'ESP') return false;
  if (!program.active) return false;
  const dow = getDayOfWeek(dateStr);
  return program.daysOfWeek.includes(dow);
}

export function countsAsScheduledOnDate(
  program: Program,
  dateStr: string,
  existingDelivery?: DeliveryRecord
): boolean {
  if (existingDelivery?.status === 'no_emission') {
    return false;
  }
  if (program.isSpecial || program.frequencyType === 'ESP') {
    return Boolean(
      existingDelivery &&
        (existingDelivery.status === 'delivered' || existingDelivery.status === 'pending')
    );
  }
  if (!program.active) {
    return Boolean(
      existingDelivery &&
        (existingDelivery.status === 'delivered' || existingDelivery.status === 'pending')
    );
  }
  const dow = getDayOfWeek(dateStr);
  return program.daysOfWeek.includes(dow);
}

export type CutoffMode = 'last_data' | 'today' | 'full_period';

export interface ProgramPeriodStat {
  program: Program;
  frequencyLabel: string;
  scheduled: number;
  fullPeriodScheduled: number;
  delivered: number;
  pending: number;
  noEmission: number;
  compliancePct: number | null;
}

export interface DailySeriesPoint {
  date: string;
  label: string;
  shortDay: string;
  scheduled: number;
  delivered: number;
  pending: number;
  pct: number;
}

export interface FrequencyGroupStat {
  group: string;
  label: string;
  scheduled: number;
  delivered: number;
  pending: number;
  compliancePct: number;
}

export interface PeriodAnalyticsResult {
  periodStart: string;
  periodEnd: string;
  cutoffDate: string;
  latestDataDateInPeriod: string | null;
  latestGlobalDataDate: string | null;
  cutoffDescription: string;
  programStats: ProgramPeriodStat[];
  totals: {
    scheduled: number;
    fullPeriodScheduled: number;
    delivered: number;
    pending: number;
    noEmission: number;
    compliancePct: number;
    programs100Count: number;
    programsWithDelayCount: number;
  };
  dailySeries: DailySeriesPoint[];
  frequencyStats: FrequencyGroupStat[];
}

export function computePeriodAnalytics(params: {
  programs: Program[];
  deliveries: DeliveryRecord[];
  periodStart: string;
  periodEnd: string;
  cutoffMode: CutoffMode;
}): PeriodAnalyticsResult {
  const { programs, deliveries, periodStart, periodEnd, cutoffMode } = params;
  const today = getTodayKey();

  const deliveryMap = new Map<string, DeliveryRecord>();
  let latestGlobalDataDate: string | null = null;
  let latestDataDateInPeriod: string | null = null;

  for (const d of deliveries) {
    deliveryMap.set(`${d.programId}_${d.date}`, d);
    if (!latestGlobalDataDate || d.date > latestGlobalDataDate) {
      latestGlobalDataDate = d.date;
    }
    if (d.date >= periodStart && d.date <= periodEnd) {
      if (!latestDataDateInPeriod || d.date > latestDataDateInPeriod) {
        latestDataDateInPeriod = d.date;
      }
    }
  }

  let cutoffDate = periodEnd;
  let cutoffDescription = `Período completo (${formatHumanDateEs(periodStart, false)} al ${formatHumanDateEs(periodEnd)})`;

  if (cutoffMode === 'today') {
    cutoffDate = today < periodStart ? periodStart : today > periodEnd ? periodEnd : today;
    cutoffDescription =
      today < periodStart
        ? `Período futuro · sin días transcurridos aún`
        : `Corte al día de hoy (${formatHumanDateEs(cutoffDate)})`;
  } else if (cutoffMode === 'last_data') {
    if (latestDataDateInPeriod) {
      cutoffDate = latestDataDateInPeriod;
      cutoffDescription = `Corte al último dato registrado (${formatHumanDateEs(cutoffDate)})`;
    } else if (latestGlobalDataDate && latestGlobalDataDate < periodStart) {
      const clampedToday = today < periodStart ? periodStart : today > periodEnd ? periodEnd : today;
      cutoffDate = clampedToday;
      cutoffDescription = `Sin registros en este período · referencia al ${formatHumanDateEs(cutoffDate)}`;
    } else {
      cutoffDate = today < periodStart ? periodStart : today > periodEnd ? periodEnd : today;
      cutoffDescription = `Sin datos registrados aún · corte al ${formatHumanDateEs(cutoffDate)}`;
    }
  }

  const fullDates = enumerateDates(periodStart, periodEnd);
  const cutoffDates =
    cutoffMode === 'today' && today < periodStart
      ? []
      : enumerateDates(periodStart, cutoffDate);

  const dailyBuckets = new Map<string, { scheduled: number; delivered: number; pending: number }>();
  for (const dt of cutoffDates) {
    dailyBuckets.set(dt, { scheduled: 0, delivered: 0, pending: 0 });
  }

  const freqGroups = new Map<
    string,
    { label: string; scheduled: number; delivered: number; pending: number }
  >();

  const getGroupMeta = (p: Program): { key: string; label: string } => {
    if (p.isSpecial || p.frequencyType === 'ESP') return { key: 'ESP', label: 'Especiales (*)' };
    if (p.frequencyType === 'L-V') return { key: 'L-V', label: 'Lun a Vie (L-V)' };
    if (p.frequencyType === 'L-S') return { key: 'L-S', label: 'Lun a Sáb (L-S)' };
    if (p.frequencyType === 'S') return { key: 'S', label: 'Sábados (S)' };
    if (p.frequencyType === 'D') return { key: 'D', label: 'Domingos (D)' };
    return { key: 'OTROS', label: 'Otros / Pers.' };
  };

  const programStats: ProgramPeriodStat[] = [];
  let totalScheduled = 0;
  let totalFullScheduled = 0;
  let totalDelivered = 0;
  let totalPending = 0;
  let totalNoEmission = 0;
  let programs100Count = 0;
  let programsWithDelayCount = 0;

  for (const program of programs) {
    if (typeof program.id !== 'number') continue;

    let scheduled = 0;
    let fullPeriodScheduled = 0;
    let delivered = 0;
    let noEmission = 0;

    for (const dt of fullDates) {
      const rec = deliveryMap.get(`${program.id}_${dt}`);
      if (countsAsScheduledOnDate(program, dt, rec)) {
        fullPeriodScheduled += 1;
      }
    }

    for (const dt of cutoffDates) {
      const rec = deliveryMap.get(`${program.id}_${dt}`);
      if (rec?.status === 'no_emission') {
        noEmission += 1;
        continue;
      }
      const isSched = countsAsScheduledOnDate(program, dt, rec);
      if (isSched) {
        scheduled += 1;
        const bucket = dailyBuckets.get(dt);
        if (rec?.status === 'delivered') {
          delivered += 1;
          if (bucket) {
            bucket.scheduled += 1;
            bucket.delivered += 1;
          }
        } else {
          if (bucket) {
            bucket.scheduled += 1;
            bucket.pending += 1;
          }
        }
      }
    }

    // Hide archived programs with zero activity in this period
    if (!program.active && fullPeriodScheduled === 0 && scheduled === 0 && noEmission === 0) {
      continue;
    }

    const pending = Math.max(0, scheduled - delivered);
    const compliancePct =
      scheduled > 0 ? Math.round((delivered / scheduled) * 1000) / 10 : null;

    if (scheduled > 0) {
      if (pending === 0) programs100Count += 1;
      else programsWithDelayCount += 1;
    }

    totalScheduled += scheduled;
    totalFullScheduled += fullPeriodScheduled;
    totalDelivered += delivered;
    totalPending += pending;
    totalNoEmission += noEmission;

    const grp = getGroupMeta(program);
    const existingGrp = freqGroups.get(grp.key) || {
      label: grp.label,
      scheduled: 0,
      delivered: 0,
      pending: 0,
    };
    existingGrp.scheduled += scheduled;
    existingGrp.delivered += delivered;
    existingGrp.pending += pending;
    freqGroups.set(grp.key, existingGrp);

    programStats.push({
      program,
      frequencyLabel: getFrequencyLabel(program),
      scheduled,
      fullPeriodScheduled,
      delivered,
      pending,
      noEmission,
      compliancePct,
    });
  }

  const dailySeries: DailySeriesPoint[] = cutoffDates.map((dt) => {
    const b = dailyBuckets.get(dt) || { scheduled: 0, delivered: 0, pending: 0 };
    const { day, month } = parseDateKey(dt);
    const dow = WEEKDAY_INITIALS_ES[getDayOfWeek(dt)];
    return {
      date: dt,
      label: `${day} ${MONTH_SHORT_ES[month - 1]}`,
      shortDay: `${dow} ${day}`,
      scheduled: b.scheduled,
      delivered: b.delivered,
      pending: b.pending,
      pct: b.scheduled > 0 ? Math.round((b.delivered / b.scheduled) * 100) : 0,
    };
  });

  const orderKeys = ['L-V', 'L-S', 'S', 'D', 'ESP', 'OTROS'];
  const frequencyStats: FrequencyGroupStat[] = orderKeys
    .filter((k) => freqGroups.has(k))
    .map((k) => {
      const g = freqGroups.get(k)!;
      return {
        group: k,
        label: g.label,
        scheduled: g.scheduled,
        delivered: g.delivered,
        pending: g.pending,
        compliancePct:
          g.scheduled > 0 ? Math.round((g.delivered / g.scheduled) * 1000) / 10 : 0,
      };
    });

  const globalPct =
    totalScheduled > 0 ? Math.round((totalDelivered / totalScheduled) * 1000) / 10 : 0;

  return {
    periodStart,
    periodEnd,
    cutoffDate,
    latestDataDateInPeriod,
    latestGlobalDataDate,
    cutoffDescription,
    programStats,
    totals: {
      scheduled: totalScheduled,
      fullPeriodScheduled: totalFullScheduled,
      delivered: totalDelivered,
      pending: totalPending,
      noEmission: totalNoEmission,
      compliancePct: globalPct,
      programs100Count,
      programsWithDelayCount,
    },
    dailySeries,
    frequencyStats,
  };
}

export interface ProgramDateDetails {
  program: Program;
  frequencyLabel: string;
  scheduled: number;
  delivered: number;
  pending: number;
  noEmission: number;
  compliancePct: number | null;
  deliveredDates: string[];
  pendingDates: string[];
  notesByDate: Record<string, string>;
}

export function computeProgramDeliveryDates(params: {
  programs: Program[];
  deliveries: DeliveryRecord[];
  periodStart: string;
  cutoffDate: string;
  evaluatedDates?: string[];
}): ProgramDateDetails[] {
  const { programs, deliveries, periodStart, cutoffDate, evaluatedDates } = params;
  const dates = evaluatedDates ?? enumerateDates(periodStart, cutoffDate);

  const deliveryMap = new Map<string, DeliveryRecord>();
  for (const d of deliveries) {
    deliveryMap.set(`${d.programId}_${d.date}`, d);
  }

  const results: ProgramDateDetails[] = [];

  for (const program of programs) {
    if (typeof program.id !== 'number') continue;

    let scheduled = 0;
    let delivered = 0;
    let noEmission = 0;
    const deliveredDates: string[] = [];
    const pendingDates: string[] = [];
    const notesByDate: Record<string, string> = {};

    for (const dt of dates) {
      const rec = deliveryMap.get(`${program.id}_${dt}`);
      if (rec?.note?.trim()) {
        notesByDate[dt] = rec.note.trim();
      }
      if (rec?.status === 'no_emission') {
        noEmission += 1;
        continue;
      }
      if (countsAsScheduledOnDate(program, dt, rec)) {
        scheduled += 1;
        if (rec?.status === 'delivered') {
          delivered += 1;
          deliveredDates.push(dt);
        } else {
          pendingDates.push(dt);
        }
      }
    }

    if (!program.active && scheduled === 0 && noEmission === 0) {
      continue;
    }

    const pending = pendingDates.length;
    const compliancePct =
      scheduled > 0 ? Math.round((delivered / scheduled) * 1000) / 10 : null;

    results.push({
      program,
      frequencyLabel: getFrequencyLabel(program),
      scheduled,
      delivered,
      pending,
      noEmission,
      compliancePct,
      deliveredDates,
      pendingDates,
      notesByDate,
    });
  }

  return results;
}

