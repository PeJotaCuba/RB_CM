import { getSetting, setSetting } from '../../../core/db/database';
import { getActiveSessionToken, remoteUpdateUserSettings } from '../../../core/services/workspaceDataStore';
import {
  formatHumanDateEs,
  getDayOfWeek,
  getPreviousWeekRange,
  getTodayKey,
  WEEKDAY_INITIALS_ES,
  type ProgramDateDetails,
} from '../utils/scheduleUtils';

const MONDAY_ACK_STORAGE_KEY = 'rb_monday_pending_ack_week';
const MONDAY_ACK_SETTING_KEY = 'mondayPendingReportAckWeek';

export async function isMondayReportAcknowledged(prevWeekStart: string): Promise<boolean> {
  try {
    if (localStorage.getItem(MONDAY_ACK_STORAGE_KEY) === prevWeekStart) {
      return true;
    }
  } catch {
    // ignore localStorage read issues
  }
  try {
    const stored = await getSetting<string | null>(MONDAY_ACK_SETTING_KEY, null);
    return stored === prevWeekStart;
  } catch {
    return false;
  }
}

export async function markMondayReportAcknowledged(prevWeekStart: string): Promise<void> {
  try {
    localStorage.setItem(MONDAY_ACK_STORAGE_KEY, prevWeekStart);
  } catch {
    // ignore
  }
  try {
    await setSetting(MONDAY_ACK_SETTING_KEY, prevWeekStart);
  } catch {
    // ignore
  }
  try {
    if (navigator.onLine && getActiveSessionToken()) {
      await remoteUpdateUserSettings({ mondayAckWeek: prevWeekStart });
    }
  } catch {
    // ignore
  }
}

export async function shouldAutoShowMondayPendingReport(
  now: Date = new Date(),
  todayKey: string = getTodayKey()
): Promise<boolean> {
  // 1 = Monday, starting at 09:00 local time
  if (now.getDay() !== 1 || now.getHours() < 9) {
    return false;
  }
  const prevWeek = getPreviousWeekRange(todayKey);
  const acked = await isMondayReportAcknowledged(prevWeek.start);
  return !acked;
}

export function buildMondayPendingWhatsAppText(params: {
  stationName: string;
  periodLabel: string;
  pendingItems: ProgramDateDetails[];
  totalPending: number;
}): string {
  const { stationName, periodLabel, pendingItems, totalPending } = params;

  const lines: string[] = [
    `*${stationName && stationName !== 'SRG Música' ? `${stationName} · SRG Música` : 'SRG Música'}*`,
    `Informe de producciones musicales pendientes`,
    `Semana anterior: ${periodLabel}`,
    '',
  ];

  if (pendingItems.length === 0) {
    lines.push('Sin producciones pendientes. Todos los programas cumplieron al 100%.');
    return lines.join('\n');
  }

  lines.push(
    `Total: ${totalPending} ${
      totalPending === 1 ? 'producción pendiente' : 'producciones pendientes'
    } en ${pendingItems.length} ${pendingItems.length === 1 ? 'programa' : 'programas'}:`,
    ''
  );

  for (const item of pendingItems) {
    const datesText = item.pendingDates
      .map((dt) => `${WEEKDAY_INITIALS_ES[getDayOfWeek(dt)]} ${formatHumanDateEs(dt, false)}`)
      .join(', ');
    lines.push(
      `• *${item.program.name}* (${item.frequencyLabel}) — ${item.pending} pend.: ${datesText}`
    );
  }

  return lines.join('\n');
}
