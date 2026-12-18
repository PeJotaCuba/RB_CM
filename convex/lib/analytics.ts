import type { Doc } from '../_generated/dataModel';

const MONTH_SHORT_ES = [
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

const WEEKDAY_INITIALS_ES = ['D', 'L', 'M', 'X', 'J', 'V', 'S'] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDateKey(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function parseDateKey(dateStr: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateStr.split('-').map(Number);
  return { year: y, month: m, day: d };
}

function getDayOfWeek(dateStr: string): number {
  const { year, month, day } = parseDateKey(dateStr);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function addDaysToDateKey(dateStr: string, offsetDays: number): string {
  const { year, month, day } = parseDateKey(dateStr);
  const dt = new Date(Date.UTC(year, month - 1, day + offsetDays));
  return formatDateKey(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

function formatHumanDateEs(dateStr: string, includeYear = true): string {
  const { year, month, day } = parseDateKey(dateStr);
  const mShort = MONTH_SHORT_ES[month - 1] || '';
  return includeYear ? `${day} ${mShort} ${year}` : `${day} ${mShort}`;
}

function enumerateDates(startDateStr: string, endDateStr: string): string[] {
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

function getFrequencyLabel(program: Doc<'programs'>): string {
  if (program.isSpecial || program.frequencyType === 'ESP') return '*';
  if (program.frequencyType !== 'CUSTOM') return program.frequencyType;
  const order = [1, 2, 3, 4, 5, 6, 0];
  const letters = order
    .filter((d) => program.daysOfWeek.includes(d))
    .map((d) => WEEKDAY_INITIALS_ES[d]);
  return letters.length > 0 ? letters.join(', ') : 'Pers.';
}

function countsAsScheduledOnDate(
  program: Doc<'programs'>,
  dateStr: string,
  existingDelivery?: Doc<'deliveries'>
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

export function computeServerPeriodAnalytics(params: {
  programs: Doc<'programs'>[];
  deliveries: Doc<'deliveries'>[];
  periodStart: string;
  periodEnd: string;
  cutoffMode: CutoffMode;
  referenceToday: string;
}) {
  const { programs, deliveries, periodStart, periodEnd, cutoffMode, referenceToday } = params;

  const deliveryMap = new Map<string, Doc<'deliveries'>>();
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
    cutoffDate =
      referenceToday < periodStart
        ? periodStart
        : referenceToday > periodEnd
          ? periodEnd
          : referenceToday;
    cutoffDescription =
      referenceToday < periodStart
        ? 'Período futuro · sin días transcurridos aún'
        : `Corte al día de hoy (${formatHumanDateEs(cutoffDate)})`;
  } else if (cutoffMode === 'last_data') {
    if (latestDataDateInPeriod) {
      cutoffDate = latestDataDateInPeriod;
      cutoffDescription = `Corte al último dato registrado (${formatHumanDateEs(cutoffDate)})`;
    } else if (latestGlobalDataDate && latestGlobalDataDate < periodStart) {
      const clampedToday =
        referenceToday < periodStart
          ? periodStart
          : referenceToday > periodEnd
            ? periodEnd
            : referenceToday;
      cutoffDate = clampedToday;
      cutoffDescription = `Sin registros en este período · referencia al ${formatHumanDateEs(cutoffDate)}`;
    } else {
      cutoffDate =
        referenceToday < periodStart
          ? periodStart
          : referenceToday > periodEnd
            ? periodEnd
            : referenceToday;
      cutoffDescription = `Sin datos registrados aún · corte al ${formatHumanDateEs(cutoffDate)}`;
    }
  }

  const fullDates = enumerateDates(periodStart, periodEnd);
  const cutoffDates =
    cutoffMode === 'today' && referenceToday < periodStart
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

  const getGroupMeta = (p: Doc<'programs'>): { key: string; label: string } => {
    if (p.isSpecial || p.frequencyType === 'ESP') return { key: 'ESP', label: 'Especiales (*)' };
    if (p.frequencyType === 'L-V') return { key: 'L-V', label: 'Lun a Vie (L-V)' };
    if (p.frequencyType === 'L-S') return { key: 'L-S', label: 'Lun a Sáb (L-S)' };
    if (p.frequencyType === 'S') return { key: 'S', label: 'Sábados (S)' };
    if (p.frequencyType === 'D') return { key: 'D', label: 'Domingos (D)' };
    return { key: 'OTROS', label: 'Otros / Pers.' };
  };

  const programStats = [];
  let totalScheduled = 0;
  let totalFullScheduled = 0;
  let totalDelivered = 0;
  let totalPending = 0;
  let totalNoEmission = 0;
  let programs100Count = 0;
  let programsWithDelayCount = 0;

  for (const program of programs) {
    let scheduled = 0;
    let fullPeriodScheduled = 0;
    let delivered = 0;
    let noEmission = 0;

    for (const dt of fullDates) {
      const rec = deliveryMap.get(`${program._id}_${dt}`);
      if (countsAsScheduledOnDate(program, dt, rec)) {
        fullPeriodScheduled += 1;
      }
    }

    for (const dt of cutoffDates) {
      const rec = deliveryMap.get(`${program._id}_${dt}`);
      if (rec?.status === 'no_emission') {
        noEmission += 1;
        continue;
      }
      if (countsAsScheduledOnDate(program, dt, rec)) {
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
      program: {
        id: program._id,
        code: program.code,
        name: program.name,
        frequencyType: program.frequencyType,
        daysOfWeek: program.daysOfWeek,
        isSpecial: program.isSpecial,
        scheduleTime: program.scheduleTime || '',
        responsible: program.responsible || '',
        notes: program.notes || '',
        active: program.active,
        orderIndex: program.orderIndex,
        createdAt: program.createdAt,
        updatedAt: program.updatedAt,
      },
      frequencyLabel: getFrequencyLabel(program),
      scheduled,
      fullPeriodScheduled,
      delivered,
      pending,
      noEmission,
      compliancePct,
    });
  }

  const dailySeries = cutoffDates.map((dt) => {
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
  const frequencyStats = orderKeys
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
