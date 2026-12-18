import { api } from '../../../convex/_generated/api';
import { logAudit, setSetting } from '../db/database';
import type {
  BackupPreview,
  FrequencyType,
  RadioControlBackup,
} from '../types';
import {
  ensureOnlineClient,
  getActiveSessionToken,
  getActiveWorkspaceSnapshot,
  remoteUpdateUserSettings,
} from './workspaceDataStore';

export const AUTO_BACKUP_FILENAME = 'Respaldo_Automatico_SRG_Musica.json';

export function buildBackupFilename(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const datePart = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const timePart = `${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `Respaldo_SRG_Musica_${datePart}_${timePart}.json`;
}

export async function createFullBackupPayload(customFilename?: string): Promise<{
  filename: string;
  blob: Blob;
  payload: RadioControlBackup;
}> {
  const snapshot = getActiveWorkspaceSnapshot();

  const payload: RadioControlBackup = {
    schemaVersion: 2,
    app: 'SRG Música',
    exportedAt: new Date().toISOString(),
    stationName: snapshot.stationName || 'SRG Música',
    settings: {
      stationName: snapshot.stationName || 'SRG Música',
      theme: snapshot.theme || 'light',
    },
    programs: snapshot.programs,
    deliveries: snapshot.deliveries,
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
  try {
    if (navigator.onLine && getActiveSessionToken()) {
      await remoteUpdateUserSettings({ lastBackupAt: now });
    }
  } catch {
    // Keep local timestamp even if offline
  }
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
      stationName: parsed.stationName || parsed.settings?.stationName || 'SRG Música',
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
  const client = ensureOnlineClient();
  const sessionToken = getActiveSessionToken();

  const normalizedPrograms = backup.programs.map((p, idx) => ({
    sourceId: String(p.id ?? p.code ?? `idx-${idx}`),
    code: String(p.code || `PRG-${String(idx + 1).padStart(3, '0')}`),
    name: String(p.name),
    frequencyType: (p.frequencyType || 'L-V') as FrequencyType,
    daysOfWeek: Array.isArray(p.daysOfWeek) ? p.daysOfWeek : [],
    isSpecial: Boolean(p.isSpecial),
    scheduleTime: p.scheduleTime || '',
    responsible: p.responsible || '',
    notes: p.notes || '',
    active: p.active !== false,
    orderIndex: p.orderIndex || idx + 1,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  }));

  const normalizedDeliveries = backup.deliveries
    .filter((d) => typeof d.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.date))
    .map((d) => ({
      sourceProgramId: String(d.programId),
      date: d.date,
      status: d.status || 'pending',
      note: d.note || '',
      updatedAt: d.updatedAt,
    }));

  const res = await client.mutation(api.producciones.restoreBackup, {
    sessionToken,
    mode,
    stationName: backup.stationName || backup.settings?.stationName,
    theme: backup.settings?.theme,
    programs: normalizedPrograms,
    deliveries: normalizedDeliveries,
  });

  await logAudit(
    mode === 'replace' ? 'restore_replace' : 'restore_merge',
    `Respaldo restaurado: ${res.programs} programas, ${res.deliveries} entregas`
  );

  // Pull restored records immediately into local Dexie cache and active UI state
  const { flushSyncNow } = await import('./syncEngine');
  await flushSyncNow();

  return {
    programsImported: res.programs,
    deliveriesImported: res.deliveries,
  };
}
