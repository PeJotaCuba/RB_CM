import {
  getActiveWorkspaceSnapshot,
  remoteBulkSetDeliveries,
  remoteSeedSampleDeliveries,
  remoteSetDeliveryStatus,
} from '../../../core/services/workspaceDataStore';
import type { DeliveryStatus, Program } from '../../../core/types';
import { getMonthRange, getTodayKey, isFixedScheduledDay } from '../utils/scheduleUtils';

export interface DeliverySnapshot {
  programId: string;
  date: string;
  existed: boolean;
  previousStatus?: DeliveryStatus;
  previousNote?: string;
}

function findCurrentRecord(programId: string, date: string) {
  const { deliveries } = getActiveWorkspaceSnapshot();
  return deliveries.find((d) => d.programId === programId && d.date === date);
}

export async function setDeliveryStatus(
  programId: string,
  date: string,
  status: DeliveryStatus,
  note?: string
): Promise<DeliverySnapshot> {
  const existing = findCurrentRecord(programId, date);
  const snapshot: DeliverySnapshot = {
    programId,
    date,
    existed: Boolean(existing),
    previousStatus: existing?.status,
    previousNote: existing?.note,
  };

  const cleanNote = note !== undefined ? note : existing?.note || '';
  if (status === 'pending' && !cleanNote.trim()) {
    await remoteSetDeliveryStatus(programId, date, null, '');
  } else {
    await remoteSetDeliveryStatus(programId, date, status, cleanNote);
  }

  return snapshot;
}

export async function toggleDelivery(
  programId: string,
  date: string
): Promise<{ snapshot: DeliverySnapshot; nextStatus: DeliveryStatus }> {
  const existing = findCurrentRecord(programId, date);
  const nextStatus: DeliveryStatus =
    existing?.status === 'delivered' ? 'pending' : 'delivered';

  const snapshot = await setDeliveryStatus(programId, date, nextStatus, existing?.note);
  return { snapshot, nextStatus };
}

export async function restoreDeliverySnapshots(snapshots: DeliverySnapshot[]): Promise<void> {
  for (const snap of snapshots) {
    if (!snap.existed) {
      await remoteSetDeliveryStatus(snap.programId, snap.date, null, '');
    } else if (snap.previousStatus) {
      await remoteSetDeliveryStatus(
        snap.programId,
        snap.date,
        snap.previousStatus,
        snap.previousNote || ''
      );
    }
  }
}

export async function markDayForScheduledPrograms(
  date: string,
  programs: Program[],
  status: DeliveryStatus = 'delivered'
): Promise<{ count: number; snapshots: DeliverySnapshot[] }> {
  const snapshots: DeliverySnapshot[] = [];
  const programIds: string[] = [];

  for (const p of programs) {
    if (!p.id || !p.active) continue;
    if (!isFixedScheduledDay(p, date)) continue;
    const existing = findCurrentRecord(p.id, date);
    if (existing?.status === 'no_emission') continue;
    if (existing?.status === status) continue;

    snapshots.push({
      programId: p.id,
      date,
      existed: Boolean(existing),
      previousStatus: existing?.status,
      previousNote: existing?.note,
    });
    programIds.push(p.id);
  }

  if (programIds.length > 0) {
    await remoteBulkSetDeliveries(programIds, date, status);
  }

  return { count: programIds.length, snapshots };
}

export async function markDatesForProgram(
  program: Program,
  dates: string[],
  status: DeliveryStatus = 'delivered'
): Promise<{ count: number; snapshots: DeliverySnapshot[] }> {
  if (!program.id) return { count: 0, snapshots: [] };
  const snapshots: DeliverySnapshot[] = [];
  let count = 0;

  for (const date of dates) {
    if (!program.isSpecial && !isFixedScheduledDay(program, date)) continue;
    const existing = findCurrentRecord(program.id, date);
    if (existing?.status === 'no_emission') continue;
    if (existing?.status === status) continue;
    const snap = await setDeliveryStatus(program.id, date, status, existing?.note);
    snapshots.push(snap);
    count += 1;
  }

  return { count, snapshots };
}

export async function seedSampleDeliveriesForMonth(
  year: number,
  month: number
): Promise<number> {
  const { end } = getMonthRange(year, month);
  const today = getTodayKey();
  const limitEnd = end > today ? today : end;
  const upToDay = Number(limitEnd.split('-')[2] || 1);
  return remoteSeedSampleDeliveries(year, month, upToDay);
}
