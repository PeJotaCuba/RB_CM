import { api } from '../../../convex/_generated/api';
import type { AdminRealtimeAuditEntry, AuditCategory } from '../types';
import { convexClient } from './convexClient';
import { saveToScopedDirectorySilent } from './scopedFolderService';

export const ADMIN_CONFIG_BACKUP_FILENAME = 'SRG_Musica_Admin_Config.json';
export const AUDIT_ARCHIVE_PREFIX = 'Auditoria_SRG_Musica_';
export const SPECIALIST_BACKUP_FILENAME = 'SRG_Musica_Especialista_Backup.json';

export interface ArchivedAuditFilePayload {
  schemaVersion: number;
  app: string;
  type: 'admin_audit_archive';
  exportedAt: string;
  archivedByUsername: string;
  periodStart: string | null;
  periodEnd: string;
  totalEvents: number;
  events: AdminRealtimeAuditEntry[];
}

export function buildAuditArchiveFilename(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const hh = pad(date.getHours());
  const mm = pad(date.getMinutes());
  return `${AUDIT_ARCHIVE_PREFIX}${y}-${m}-${d}_${hh}-${mm}.json`;
}

export async function saveAdminConfigBackup(snapshot: Record<string, unknown>) {
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  return saveToScopedDirectorySilent('admin', ADMIN_CONFIG_BACKUP_FILENAME, blob);
}

export async function saveSpecialistBackupSnapshot(snapshot: Record<string, unknown>) {
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  return saveToScopedDirectorySilent('specialist', SPECIALIST_BACKUP_FILENAME, blob);
}

export async function archiveAndClearAuditLogs(
  sessionToken: string,
  archivedByUsername: string
): Promise<{
  success: boolean;
  filename?: string;
  eventCount?: number;
  reason?: 'empty' | 'unconfigured' | 'needs_permission' | 'write_error' | 'offline' | 'error';
  error?: string;
}> {
  if (!convexClient || !sessionToken) {
    return { success: false, reason: 'offline', error: 'Sin conexión al servidor.' };
  }

  try {
    const batch = await convexClient.query(api.admin.getAllAuditLogsForArchive, {
      sessionToken,
    });

    if (!batch || batch.totalEvents === 0) {
      return { success: true, eventCount: 0, reason: 'empty' };
    }

    const filename = buildAuditArchiveFilename(new Date());
    const payload: ArchivedAuditFilePayload = {
      schemaVersion: 1,
      app: 'SRG Música',
      type: 'admin_audit_archive',
      exportedAt: new Date().toISOString(),
      archivedByUsername,
      periodStart: batch.periodStart,
      periodEnd: batch.periodEnd,
      totalEvents: batch.totalEvents,
      events: batch.events as AdminRealtimeAuditEntry[],
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });

    // Save locally FIRST — never delete from Convex unless disk write succeeded!
    const writeRes = await saveToScopedDirectorySilent('admin', filename, blob);
    if (!writeRes.success) {
      return {
        success: false,
        reason: writeRes.reason === 'ok' ? 'write_error' : writeRes.reason,
        error:
          writeRes.error ||
          'Configura y autoriza la carpeta de Administración para archivar y limpiar la auditoría.',
      };
    }

    // Verified written to disk -> clear archived entries from Convex & reactive UI
    await convexClient.mutation(api.admin.clearArchivedAuditLogs, {
      sessionToken,
      upToTimestamp: batch.cutoffTimestamp,
    });

    return {
      success: true,
      filename,
      eventCount: batch.totalEvents,
    };
  } catch (err) {
    return {
      success: false,
      reason: 'error',
      error: err instanceof Error ? err.message : 'No se pudo archivar la auditoría.',
    };
  }
}

const VALID_CATEGORIES = new Set<AuditCategory>([
  'auth',
  'sync',
  'device',
  'user',
  'permissions',
  'security',
  'activity',
]);

export function parseArchivedAuditPayload(raw: unknown): ArchivedAuditFilePayload {
  if (!raw || typeof raw !== 'object') {
    throw new Error('El archivo JSON no tiene un formato válido.');
  }
  const obj = raw as Partial<ArchivedAuditFilePayload>;
  if (!Array.isArray(obj.events)) {
    throw new Error('El archivo JSON no contiene la lista de eventos de auditoría.');
  }

  const events: AdminRealtimeAuditEntry[] = obj.events
    .filter((e) => e && typeof e === 'object')
    .map((e, idx) => {
      const cat = VALID_CATEGORIES.has(e.category as AuditCategory)
        ? (e.category as AuditCategory)
        : 'activity';
      return {
        id: typeof e.id === 'string' ? e.id : `arch_${idx}`,
        source: e.source === 'admin' ? 'admin' : 'user',
        category: cat,
        actionLabel: typeof e.actionLabel === 'string' ? e.actionLabel : 'Actividad',
        actorUsername: typeof e.actorUsername === 'string' ? e.actorUsername : 'usuario',
        actorDisplayName:
          typeof e.actorDisplayName === 'string' ? e.actorDisplayName : 'Usuario',
        actorRole: e.actorRole === 'admin' ? 'admin' : 'user',
        isSpecialist: Boolean(e.isSpecialist),
        stationName: typeof e.stationName === 'string' ? e.stationName : 'SRG Música',
        targetLabel: typeof e.targetLabel === 'string' ? e.targetLabel : 'SRG Música',
        details: typeof e.details === 'string' ? e.details : '',
        timestamp: typeof e.timestamp === 'string' ? e.timestamp : new Date().toISOString(),
      };
    });

  return {
    schemaVersion: typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 1,
    app: typeof obj.app === 'string' ? obj.app : 'SRG Música',
    type: 'admin_audit_archive',
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    archivedByUsername:
      typeof obj.archivedByUsername === 'string' ? obj.archivedByUsername : 'admin',
    periodStart: typeof obj.periodStart === 'string' ? obj.periodStart : null,
    periodEnd: typeof obj.periodEnd === 'string' ? obj.periodEnd : new Date().toISOString(),
    totalEvents: events.length,
    events,
  };
}
