import { db, getSetting, logAudit, setSetting } from '../db/database';
import type {
  BackupPreview,
  DeliveryRecord,
  Program,
  RadioControlBackup,
  ThemePreference,
} from '../types';

export const AUTO_BACKUP_FILENAME = 'Respaldo_Automatico_RB_Control.json';

export function buildBackupFilename(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const datePart = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const timePart = `${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `Respaldo_RB_Control_${datePart}_${timePart}.json`;
}

export async function createFullBackupPayload(customFilename?: string): Promise<{
  filename: string;
  blob: Blob;
  payload: RadioControlBackup;
}> {
  const [programs, deliveries, stationName, theme] = await Promise.all([
    db.programs.orderBy('orderIndex').toArray(),
    db.deliveries.toArray(),
    getSetting<string>('stationName', 'RB Control Musical'),
    getSetting<ThemePreference>('theme', 'light'),
  ]);

  const payload: RadioControlBackup = {
    schemaVersion: 1,
    app: 'RB Control Musical',
    exportedAt: new Date().toISOString(),
    stationName,
    settings: {
      stationName,
      theme,
    },
    programs,
    deliveries,
  };

  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });

  return {
    filename: customFilename || buildBackupFilename(),
    blob,
    payload,
  };
}

export async function markBackupCompleted(): Promise<void> {
  const now = new Date().toISOString();
  await setSetting('lastBackupAt', now);
  await logAudit('backup', 'Respaldo completo exportado');
}

export function validateAndPreviewBackup(rawText: string): BackupPreview {
  try {
    const parsed = JSON.parse(rawText) as Partial<RadioControlBackup>;
    if (!parsed || typeof parsed !== 'object') {
      return {
        valid: false,
        error: 'El archivo no contiene un objeto JSON válido.',
        programCount: 0,
        deliveryCount: 0,
        minDate: null,
        maxDate: null,
        exportedAt: '',
        stationName: '',
      };
    }

    if (!Array.isArray(parsed.programs) || !Array.isArray(parsed.deliveries)) {
      return {
        valid: false,
        error: 'Estructura inválida: faltan listas de programas o entregas.',
        programCount: 0,
        deliveryCount: 0,
        minDate: null,
        maxDate: null,
        exportedAt: '',
        stationName: '',
      };
    }

    const dates = parsed.deliveries
      .map((d) => d.date)
      .filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort();

    return {
      valid: true,
      backup: parsed as RadioControlBackup,
      programCount: parsed.programs.length,
      deliveryCount: parsed.deliveries.length,
      minDate: dates.length > 0 ? dates[0] : null,
      maxDate: dates.length > 0 ? dates[dates.length - 1] : null,
      exportedAt: parsed.exportedAt || '',
      stationName: parsed.stationName || parsed.settings?.stationName || 'RB Control Musical',
    };
  } catch {
    return {
      valid: false,
      error: 'No se pudo interpretar el archivo JSON. Verifica que no esté dañado.',
      programCount: 0,
      deliveryCount: 0,
      minDate: null,
      maxDate: null,
      exportedAt: '',
      stationName: '',
    };
  }
}

export async function restoreBackup(
  backup: RadioControlBackup,
  mode: 'replace' | 'merge'
): Promise<{ programsImported: number; deliveriesImported: number }> {
  const now = new Date().toISOString();

  if (mode === 'replace') {
    await db.transaction('rw', db.programs, db.deliveries, db.settings, db.auditLog, async () => {
      await db.programs.clear();
      await db.deliveries.clear();

      // Map old program IDs to newly inserted IDs to keep delivery links intact
      const idMap = new Map<number, number>();
      let orderFallback = 0;

      for (const prog of backup.programs) {
        orderFallback += 1;
        const oldId = prog.id;
        const cleanProg: Program = {
          code: String(prog.code || `PRG-${String(orderFallback).padStart(3, '0')}`),
          name: String(prog.name),
          frequencyType: prog.frequencyType || 'L-V',
          daysOfWeek: Array.isArray(prog.daysOfWeek) ? prog.daysOfWeek : [],
          isSpecial: Boolean(prog.isSpecial),
          scheduleTime: prog.scheduleTime || '',
          responsible: prog.responsible || '',
          notes: prog.notes || '',
          active: prog.active !== false,
          orderIndex: prog.orderIndex || orderFallback,
          createdAt: prog.createdAt || now,
          updatedAt: prog.updatedAt || now,
        };
        const newId = await db.programs.add(cleanProg);
        if (typeof oldId === 'number' && typeof newId === 'number') {
          idMap.set(oldId, newId);
        }
      }

      const validDeliveries: DeliveryRecord[] = [];
      for (const del of backup.deliveries) {
        const mappedProgramId = idMap.get(del.programId) ?? del.programId;
        if (typeof mappedProgramId !== 'number') continue;
        validDeliveries.push({
          programId: mappedProgramId,
          date: del.date,
          status: del.status || 'pending',
          note: del.note || '',
          updatedAt: del.updatedAt || now,
        });
      }

      if (validDeliveries.length > 0) {
        await db.deliveries.bulkPut(validDeliveries);
      }

      if (backup.stationName) {
        await setSetting('stationName', backup.stationName);
      }
      await setSetting('initialSeedCompleted', true);
      await logAudit(
        'restore_replace',
        `Respaldo restaurado (reemplazo): ${backup.programs.length} programas, ${validDeliveries.length} registros`
      );
    });

    return {
      programsImported: backup.programs.length,
      deliveriesImported: backup.deliveries.length,
    };
  }

  // Merge mode: match programs by name (case-insensitive) or code, merge deliveries keeping newer updatedAt
  let mergedPrograms = 0;
  let mergedDeliveries = 0;

  await db.transaction('rw', db.programs, db.deliveries, db.auditLog, async () => {
    const existingPrograms = await db.programs.toArray();
    const byName = new Map<string, Program>();
    let maxOrder = 0;
    for (const ep of existingPrograms) {
      byName.set(ep.name.trim().toLowerCase(), ep);
      maxOrder = Math.max(maxOrder, ep.orderIndex || 0);
    }

    const oldIdToLocalId = new Map<number, number>();

    for (const incoming of backup.programs) {
      const key = String(incoming.name).trim().toLowerCase();
      const existing = byName.get(key);
      if (existing && typeof existing.id === 'number') {
        if (typeof incoming.id === 'number') {
          oldIdToLocalId.set(incoming.id, existing.id);
        }
        if ((incoming.updatedAt || '') > (existing.updatedAt || '')) {
          await db.programs.update(existing.id, {
            frequencyType: incoming.frequencyType,
            daysOfWeek: incoming.daysOfWeek,
            isSpecial: incoming.isSpecial,
            scheduleTime: incoming.scheduleTime ?? existing.scheduleTime,
            responsible: incoming.responsible ?? existing.responsible,
            notes: incoming.notes ?? existing.notes,
            active: incoming.active,
            updatedAt: incoming.updatedAt || now,
          });
          mergedPrograms += 1;
        }
      } else {
        maxOrder += 1;
        const newId = await db.programs.add({
          code: String(incoming.code || `PRG-${String(maxOrder).padStart(3, '0')}`),
          name: String(incoming.name),
          frequencyType: incoming.frequencyType || 'L-V',
          daysOfWeek: Array.isArray(incoming.daysOfWeek) ? incoming.daysOfWeek : [],
          isSpecial: Boolean(incoming.isSpecial),
          scheduleTime: incoming.scheduleTime || '',
          responsible: incoming.responsible || '',
          notes: incoming.notes || '',
          active: incoming.active !== false,
          orderIndex: maxOrder,
          createdAt: incoming.createdAt || now,
          updatedAt: incoming.updatedAt || now,
        });
        if (typeof incoming.id === 'number' && typeof newId === 'number') {
          oldIdToLocalId.set(incoming.id, newId);
        }
        mergedPrograms += 1;
      }
    }

    for (const del of backup.deliveries) {
      const targetProgramId = oldIdToLocalId.get(del.programId);
      if (typeof targetProgramId !== 'number') continue;

      const existingDel = await db.deliveries
        .where('[programId+date]')
        .equals([targetProgramId, del.date])
        .first();

      if (!existingDel) {
        await db.deliveries.add({
          programId: targetProgramId,
          date: del.date,
          status: del.status,
          note: del.note || '',
          updatedAt: del.updatedAt || now,
        });
        mergedDeliveries += 1;
      } else if ((del.updatedAt || '') > (existingDel.updatedAt || '') && existingDel.id) {
        await db.deliveries.update(existingDel.id, {
          status: del.status,
          note: del.note || '',
          updatedAt: del.updatedAt || now,
        });
        mergedDeliveries += 1;
      }
    }

    await logAudit(
      'restore_merge',
      `Respaldo fusionado: ${mergedPrograms} programas, ${mergedDeliveries} entregas actualizadas`
    );
  });

  return {
    programsImported: mergedPrograms,
    deliveriesImported: mergedDeliveries,
  };
}
