import { api } from '../../../../convex/_generated/api';
import { resolveOfficialStation } from '../../../../convex/lib/stations';
import { db, type CachedValidationConfig } from '../../../core/db/database';
import { convexClient } from '../../../core/services/convexClient';
import { saveToScopedDirectorySilent } from '../../../core/services/scopedFolderService';
import { pullRemoteBayamoConflicts } from './bayamoConflictStore';
import { toStationKey } from './generalStatsStore';

export const PROVINCIAL_SCOPE_KEY = 'provincial_granma';
export const PROVINCIAL_SCOPE_LABEL = 'Sistema de la Radio en Granma';
export const DEFAULT_SPECIALIST_ROLE = 'Especialista en Música';
export const DEFAULT_PROGRAMMING_CHIEF_ROLE = 'Jefe de Programación';

const USER_VALIDATION_BACKUP_FILENAME = 'Datos_Validacion_SRG_Musica.json';
const SPECIALIST_VALIDATION_BACKUP_FILENAME = 'Datos_Validacion_Especialista.json';

export function resolveValidationScopeKey(
  stationNameOrAll: string,
  isProvincial: boolean
): { scopeKey: string; scopeLabel: string } {
  if (isProvincial) {
    return {
      scopeKey: PROVINCIAL_SCOPE_KEY,
      scopeLabel: PROVINCIAL_SCOPE_LABEL,
    };
  }
  const official = resolveOfficialStation(stationNameOrAll) || stationNameOrAll;
  return {
    scopeKey: toStationKey(official),
    scopeLabel: official,
  };
}

export function buildEmptyValidationConfig(
  scopeKey: string,
  scopeLabel: string,
  defaultSpecialistName = ''
): CachedValidationConfig {
  return {
    scopeKey,
    scopeLabel,
    specialistName: defaultSpecialistName,
    specialistRole: DEFAULT_SPECIALIST_ROLE,
    programmingChiefName: '',
    programmingChiefRole: DEFAULT_PROGRAMMING_CHIEF_ROLE,
    updatedByUsername: '',
    updatedAt: '',
    syncStatus: 'synced',
    syncError: null,
  };
}

export async function getLocalValidationConfig(
  scopeKey: string
): Promise<CachedValidationConfig | undefined> {
  return db.statsValidationConfigs.get(scopeKey);
}

export async function listLocalValidationConfigs(): Promise<CachedValidationConfig[]> {
  return db.statsValidationConfigs.toArray();
}

export async function backupValidationConfigsToFolder(
  scope: 'user' | 'specialist'
): Promise<{ success: boolean; reason: string; folderName?: string }> {
  const configs = await db.statsValidationConfigs.toArray();
  const payload = {
    schemaVersion: 1,
    app: 'SRG Música',
    type: 'stats_validation_configs',
    scope,
    exportedAt: new Date().toISOString(),
    configs,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const filename =
    scope === 'specialist'
      ? SPECIALIST_VALIDATION_BACKUP_FILENAME
      : USER_VALIDATION_BACKUP_FILENAME;
  return saveToScopedDirectorySilent(scope, filename, blob);
}

function extractConvexErrorMessage(err: unknown, fallback: string): string {
  const data =
    err && typeof err === 'object' && 'data' in err
      ? (err as { data?: unknown }).data
      : undefined;
  if (typeof data === 'string' && data.trim()) return data.trim();
  if (err instanceof Error && err.message.trim()) return err.message.trim();
  return fallback;
}

let flushValidationPromise: Promise<{
  synced: number;
  failed: number;
  conflictsDetected: number;
}> | null = null;

export async function flushValidationConfigSyncQueue(
  sessionToken: string
): Promise<{ synced: number; failed: number; conflictsDetected: number }> {
  if (!sessionToken || !convexClient || !navigator.onLine) {
    return { synced: 0, failed: 0, conflictsDetected: 0 };
  }
  if (flushValidationPromise) return flushValidationPromise;

  flushValidationPromise = (async () => {
    const pending = await db.statsValidationConfigs
      .filter((row) => row.syncStatus !== 'synced')
      .toArray();
    if (pending.length === 0) return { synced: 0, failed: 0, conflictsDetected: 0 };

    let synced = 0;
    let failed = 0;
    let conflictsDetected = 0;

    for (const item of pending) {
      try {
        const res = await convexClient.mutation(api.estadisticas.upsertValidationConfig, {
          sessionToken,
          scopeKey: item.scopeKey,
          scopeLabel: item.scopeLabel,
          mode: item.pendingMode,
          specialistName: item.specialistName,
          specialistRole: item.specialistRole,
          programmingChiefName: item.programmingChiefName,
          programmingChiefRole: item.programmingChiefRole,
          clientUpdatedAt: item.updatedAt,
          baseUpdatedAt: item.baseUpdatedAt,
          baseSnapshotJson: item.baseSnapshotJson,
        });

        const itemConflicts = res.conflictsDetected ?? 0;
        conflictsDetected += itemConflicts;

        await db.statsValidationConfigs.put({
          scopeKey: res.scopeKey,
          scopeLabel: res.scopeLabel,
          specialistName: res.specialistName,
          specialistRole: res.specialistRole,
          programmingChiefName: res.programmingChiefName,
          programmingChiefRole: res.programmingChiefRole,
          updatedByUsername: res.updatedByUsername,
          updatedAt: res.updatedAt,
          syncStatus: 'synced',
          syncError: null,
        });
        synced += 1;
      } catch (err) {
        await db.statsValidationConfigs.update(item.scopeKey, {
          syncStatus: 'error',
          syncError: extractConvexErrorMessage(
            err,
            'No se pudo sincronizar los datos de validación.'
          ),
        });
        failed += 1;
      }
    }

    if (conflictsDetected > 0) {
      await pullRemoteBayamoConflicts(sessionToken, false).catch(() => undefined);
    }

    if ((synced > 0 || conflictsDetected > 0) && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('srg:stats-synced', {
          detail: { synced, conflictsDetected, source: 'validation' },
        })
      );
    }

    return { synced, failed, conflictsDetected };
  })();

  try {
    return await flushValidationPromise;
  } finally {
    flushValidationPromise = null;
  }
}

export async function pullRemoteValidationConfigs(
  sessionToken: string
): Promise<CachedValidationConfig[]> {
  if (sessionToken && convexClient && navigator.onLine) {
    try {
      await flushValidationConfigSyncQueue(sessionToken);

      const remoteRows = await convexClient.query(api.estadisticas.listValidationConfigs, {
        sessionToken,
      });

      const localRows = await db.statsValidationConfigs.toArray();
      const pendingKeys = new Set(
        localRows.filter((r) => r.syncStatus !== 'synced').map((r) => r.scopeKey)
      );

      for (const r of remoteRows) {
        if (pendingKeys.has(r.scopeKey)) continue;
        await db.statsValidationConfigs.put({
          scopeKey: r.scopeKey,
          scopeLabel: r.scopeLabel,
          specialistName: r.specialistName,
          specialistRole: r.specialistRole,
          programmingChiefName: r.programmingChiefName,
          programmingChiefRole: r.programmingChiefRole,
          updatedByUsername: r.updatedByUsername,
          updatedAt: r.updatedAt,
          syncStatus: 'synced',
          syncError: null,
        });
      }
    } catch {
      // Offline-first fallback: keep cached local rows
    }
  }

  return listLocalValidationConfigs();
}

export async function saveValidationConfigOfflineFirst(params: {
  sessionToken: string;
  mode: 'user' | 'specialist';
  username: string;
  scopeKey: string;
  scopeLabel: string;
  specialistName: string;
  specialistRole: string;
  programmingChiefName: string;
  programmingChiefRole: string;
}): Promise<{
  config: CachedValidationConfig;
  syncStatus: 'synced' | 'pending' | 'error';
  syncError?: string | null;
  conflictsDetected?: number;
}> {
  const now = new Date().toISOString();
  const isProvincial = params.scopeKey === PROVINCIAL_SCOPE_KEY;
  const resolved = resolveValidationScopeKey(params.scopeLabel, isProvincial);
  const existing = await db.statsValidationConfigs.get(resolved.scopeKey);

  // Preserve original synced server baseline across multiple consecutive offline edits
  let baseUpdatedAt = existing?.baseUpdatedAt;
  let baseSnapshotJson = existing?.baseSnapshotJson;
  if (!baseUpdatedAt && existing && existing.syncStatus === 'synced' && existing.updatedAt) {
    baseUpdatedAt = existing.updatedAt;
    baseSnapshotJson = JSON.stringify({
      specialistName: existing.specialistName,
      specialistRole: existing.specialistRole,
      programmingChiefName: existing.programmingChiefName,
      programmingChiefRole: existing.programmingChiefRole,
    });
  }

  const record: CachedValidationConfig = {
    scopeKey: resolved.scopeKey,
    scopeLabel: resolved.scopeLabel,
    specialistName: params.specialistName.trim(),
    specialistRole: params.specialistRole.trim() || DEFAULT_SPECIALIST_ROLE,
    programmingChiefName: params.programmingChiefName.trim(),
    programmingChiefRole: params.programmingChiefRole.trim() || DEFAULT_PROGRAMMING_CHIEF_ROLE,
    updatedByUsername: params.username,
    updatedAt: now,
    syncStatus: 'pending',
    syncError: null,
    pendingMode: params.mode,
    baseUpdatedAt,
    baseSnapshotJson,
  };

  await db.statsValidationConfigs.put(record);
  await backupValidationConfigsToFolder(params.mode).catch(() => undefined);

  if (params.sessionToken && convexClient && navigator.onLine) {
    const flushRes = await flushValidationConfigSyncQueue(params.sessionToken);
    const refreshed = await db.statsValidationConfigs.get(record.scopeKey);
    if (refreshed) {
      return {
        config: refreshed,
        syncStatus: refreshed.syncStatus,
        syncError: refreshed.syncError,
        conflictsDetected: flushRes.conflictsDetected,
      };
    }
  }

  return {
    config: record,
    syncStatus: 'pending',
    syncError: null,
    conflictsDetected: 0,
  };
}
