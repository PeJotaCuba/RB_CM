import { db, logAudit } from '../../../core/db/database';
import type { DeliveryRecord, DeliveryStatus, Program } from '../../../core/types';
import { enumerateDates, getMonthRange, getTodayKey, isFixedScheduledDay } from '../utils/scheduleUtils';

export interface DeliverySnapshot {
  programId: number;
  date: string;
  existed: boolean;
  previousStatus?: DeliveryStatus;
  previousNote?: string;
}

export async function setDeliveryStatus(
  programId: number,
  date: string,
  status: DeliveryStatus,
  note?: string
): Promise<DeliverySnapshot> {
  const existing = await db.deliveries
    .where('[programId+date]')
    .equals([programId, date])
    .first();

  const snapshot: DeliverySnapshot = {
    programId,
    date,
    existed: Boolean(existing),
    previousStatus: existing?.status,
    previousNote: existing?.note,
  };

  const now = new Date().toISOString();
  const cleanNote = note !== undefined ? note : existing?.note || '';

  if (status === 'pending' && !cleanNote.trim()) {
    if (existing?.id) {
      await db.deliveries.delete(existing.id);
    }
  } else if (existing?.id) {
    await db.deliveries.update(existing.id, {
      status,
      note: cleanNote,
      updatedAt: now,
    });
  } else {
    await db.deliveries.add({
      programId,
      date,
      status,
      note: cleanNote,
      updatedAt: now,
    });
  }

  await logAudit('delivery_update', `Programa #${programId} · ${date} -> ${status}`);
  return snapshot;
}

export async function toggleDelivery(
  programId: number,
  date: string
): Promise<{ snapshot: DeliverySnapshot; nextStatus: DeliveryStatus }> {
  const existing = await db.deliveries
    .where('[programId+date]')
    .equals([programId, date])
    .first();

  const nextStatus: DeliveryStatus =
    existing?.status === 'delivered' ? 'pending' : 'delivered';

  const snapshot = await setDeliveryStatus(programId, date, nextStatus, existing?.note);
  return { snapshot, nextStatus };
}

export async function restoreDeliverySnapshots(snapshots: DeliverySnapshot[]): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction('rw', db.deliveries, async () => {
    for (const snap of snapshots) {
      const current = await db.deliveries
        .where('[programId+date]')
        .equals([snap.programId, snap.date])
        .first();

      if (!snap.existed) {
        if (current?.id) {
          await db.deliveries.delete(current.id);
        }
      } else if (snap.previousStatus) {
        if (current?.id) {
          await db.deliveries.update(current.id, {
            status: snap.previousStatus,
            note: snap.previousNote || '',
            updatedAt: now,
          });
        } else {
          await db.deliveries.add({
            programId: snap.programId,
            date: snap.date,
            status: snap.previousStatus,
            note: snap.previousNote || '',
            updatedAt: now,
          });
        }
      }
    }
  });
}

export async function markDayForScheduledPrograms(
  date: string,
  programs: Program[],
  status: DeliveryStatus = 'delivered'
): Promise<{ count: number; snapshots: DeliverySnapshot[] }> {
  const snapshots: DeliverySnapshot[] = [];
  let count = 0;

  for (const p of programs) {
    if (typeof p.id !== 'number' || !p.active) continue;
    if (!isFixedScheduledDay(p, date)) continue;
    const existing = await db.deliveries
      .where('[programId+date]')
      .equals([p.id, date])
      .first();
    if (existing?.status === 'no_emission') continue;
    if (existing?.status === status) continue;

    const snap = await setDeliveryStatus(p.id, date, status, existing?.note);
    snapshots.push(snap);
    count += 1;
  }

  return { count, snapshots };
}

export async function markDatesForProgram(
  program: Program,
  dates: string[],
  status: DeliveryStatus = 'delivered'
): Promise<{ count: number; snapshots: DeliverySnapshot[] }> {
  if (typeof program.id !== 'number') return { count: 0, snapshots: [] };
  const snapshots: DeliverySnapshot[] = [];
  let count = 0;

  for (const date of dates) {
    if (!program.isSpecial && !isFixedScheduledDay(program, date)) continue;
    const existing = await db.deliveries
      .where('[programId+date]')
      .equals([program.id, date])
      .first();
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
  const programs = await db.programs.toArray();
  const { start, end } = getMonthRange(year, month);
  const today = getTodayKey();
  const limitEnd = end > today ? today : end;
  const dates = enumerateDates(start, limitEnd);
  if (dates.length === 0) return 0;

  const now = new Date().toISOString();
  const records: DeliveryRecord[] = [];

  for (const p of programs) {
    if (typeof p.id !== 'number' || !p.active) continue;
    for (let i = 0; i < dates.length; i++) {
      const dt = dates[i];
      if (p.isSpecial) {
        if (i === Math.floor(dates.length / 2)) {
          records.push({ programId: p.id, date: dt, status: 'delivered', updatedAt: now });
        }
        continue;
      }
      if (!isFixedScheduledDay(p, dt)) continue;
      // Deterministic realistic pattern (~88% delivered)
      const hash = (p.id * 31 + i * 17) % 10;
      const status: DeliveryStatus = hash === 0 ? 'pending' : 'delivered';
      if (status === 'delivered') {
        records.push({ programId: p.id, date: dt, status, updatedAt: now });
      }
    }
  }

  if (records.length > 0) {
    await db.deliveries.bulkPut(records);
    await logAudit('seed_sample', `Datos de ejemplo cargados (${records.length} entregas)`);
  }
  return records.length;
}
