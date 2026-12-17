import type { DeliveryRecord, Program } from '../../../core/types';
import {
  countsAsScheduledOnDate,
  enumerateDates,
  getFrequencyLabel,
  getMonthRange,
  MONTH_NAMES_ES,
  parseDateKey,
} from '../utils/scheduleUtils';

function escapeCsvCell(val: string): string {
  const needsQuotes = /[",\n\r;]/.test(val);
  const safe = val.replace(/"/g, '""');
  return needsQuotes ? `"${safe}"` : safe;
}

export function buildMonthlyCsv(params: {
  year: number;
  month: number;
  programs: Program[];
  deliveries: DeliveryRecord[];
}): { filename: string; blob: Blob } {
  const { year, month, programs, deliveries } = params;
  const { start, end } = getMonthRange(year, month);
  const dates = enumerateDates(start, end);

  const delMap = new Map<string, DeliveryRecord>();
  for (const d of deliveries) {
    if (d.date >= start && d.date <= end) {
      delMap.set(`${d.programId}_${d.date}`, d);
    }
  }

  const header = [
    'Nº',
    'Programa',
    'Frecuencia',
    ...dates.map((dt) => String(parseDateKey(dt).day)),
    'Programadas',
    'Entregadas',
    'Pendientes',
    '% Cumplimiento',
  ];

  const rows: string[][] = [header];

  programs.forEach((p, index) => {
    if (typeof p.id !== 'number') return;
    if (!p.active && !dates.some((dt) => delMap.has(`${p.id}_${dt}`))) return;

    let scheduled = 0;
    let delivered = 0;
    const dayValues = dates.map((dt) => {
      const rec = delMap.get(`${p.id}_${dt}`);
      const isSched = countsAsScheduledOnDate(p, dt, rec);
      if (rec?.status === 'no_emission') return 'N/E';
      if (isSched) scheduled += 1;
      if (rec?.status === 'delivered') {
        delivered += 1;
        return 'OK';
      }
      if (isSched) return 'PEND';
      return '';
    });

    const pending = Math.max(0, scheduled - delivered);
    const pct = scheduled > 0 ? `${((delivered / scheduled) * 100).toFixed(1)}%` : 'N/A';

    rows.push([
      String(index + 1),
      p.name,
      getFrequencyLabel(p),
      ...dayValues,
      String(scheduled),
      String(delivered),
      String(pending),
      pct,
    ]);
  });

  // Add UTF-8 BOM for clean Excel Spanish accents opening
  const csvString = '\uFEFF' + rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
  const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8' });
  const monthSlug = MONTH_NAMES_ES[month - 1].toLowerCase();
  const filename = `Control_Mensual_${monthSlug}_${year}.csv`;

  return { filename, blob };
}
