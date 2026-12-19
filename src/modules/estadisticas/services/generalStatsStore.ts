import { api } from '../../../../convex/_generated/api';
import {
  normalizeStationKey,
  resolveOfficialStation,
} from '../../../../convex/lib/stations';
import {
  db,
  type CachedGeneralStatsReport,
} from '../../../core/db/database';
import { convexClient } from '../../../core/services/convexClient';
import { getOrCreateDeviceDescriptor } from '../../../core/services/deviceIdentity';
import { saveToScopedDirectorySilent } from '../../../core/services/scopedFolderService';
import type {
  TopAuthorRow,
  TopGenreRow,
  TopInterpreterRow,
  TopWorkRow,
  ZoneRow,
} from '../types';

export const GENERAL_STATS_USER_BACKUP_FILENAME =
  'Respaldo_Estadisticas_Generales_SRG_Musica.json';
export const GENERAL_STATS_SPECIALIST_BACKUP_FILENAME =
  'Respaldo_Estadisticas_Generales_Especialista.json';

export function toStationKey(stationName: string): string {
  const official = resolveOfficialStation(stationName) || stationName;
  return normalizeStationKey(official).replace(/\s+/g, '_');
}

export function buildGeneralReportKey(
  stationName: string,
  year: number,
  month: number
): string {
  return `${toStationKey(stationName)}::${year}-${String(month).padStart(2, '0')}`;
}

export async function backupGeneralStatsToFolder(
  scope: 'user' | 'specialist'
): Promise<{ success: boolean; reason: string; folderName?: string }> {
  const allReports = await db.generalStatsReports.toArray();
  const payload = {
    schemaVersion: 1,
    app: 'SRG Música',
    type: 'general_stats_reports',
    scope,
    exportedAt: new Date().toISOString(),
    totalReports: allReports.length,
    reports: allReports,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const filename =
    scope === 'specialist'
      ? GENERAL_STATS_SPECIALIST_BACKUP_FILENAME
      : GENERAL_STATS_USER_BACKUP_FILENAME;
  return saveToScopedDirectorySilent(scope, filename, blob);
}

export async function listLocalGeneralStatsForStation(
  stationName: string
): Promise<CachedGeneralStatsReport[]> {
  const key = toStationKey(stationName);
  const rows = await db.generalStatsReports
    .where('stationKey')
    .equals(key)
    .toArray();
  rows.sort((a, b) => {
    if (a.year !== b.year) return b.year - a.year;
    return b.month - a.month;
  });
  return rows;
}

export async function listLocalAllGeneralStats(): Promise<CachedGeneralStatsReport[]> {
  const rows = await db.generalStatsReports.toArray();
  rows.sort((a, b) => {
    if (a.year !== b.year) return b.year - a.year;
    if (a.month !== b.month) return b.month - a.month;
    return a.stationName.localeCompare(b.stationName, 'es');
  });
  return rows;
}

export async function findExistingLocalGeneralReport(
  stationName: string,
  year: number,
  month: number
): Promise<CachedGeneralStatsReport | undefined> {
  const key = buildGeneralReportKey(stationName, year, month);
  return db.generalStatsReports.get(key);
}

let flushPromise: Promise<{ synced: number; failed: number }> | null = null;

/**
 * Flushes all pending offline Generales reports from Dexie into Convex.
 * Survives app restarts because both the report and queue item live in IndexedDB.
 */
export async function flushGeneralStatsSyncQueue(
  sessionToken: string
): Promise<{ synced: number; failed: number }> {
  if (!sessionToken || !convexClient || !navigator.onLine) {
    return { synced: 0, failed: 0 };
  }
  if (flushPromise) return flushPromise;

  flushPromise = (async () => {
    const queue = await db.generalStatsSyncQueue.toArray();
    if (queue.length === 0) {
      return { synced: 0, failed: 0 };
    }

    const device = getOrCreateDeviceDescriptor();
    let synced = 0;
    let failed = 0;

    for (const item of queue) {
      if (item.action === 'delete') {
        if (!item.stationName || !item.month || !item.year) {
          await db.generalStatsSyncQueue.delete(item.reportKey);
          continue;
        }
        try {
          await convexClient.mutation(api.estadisticas.deleteGeneralStatsReport, {
            sessionToken,
            stationName: item.stationName,
            month: item.month,
            year: item.year,
          });
          await db.generalStatsSyncQueue.delete(item.reportKey);
          synced += 1;
        } catch (err) {
          const data =
            err && typeof err === 'object' && 'data' in err
              ? (err as { data?: unknown }).data
              : undefined;
          const msg =
            typeof data === 'string' && data.trim()
              ? data.trim()
              : err instanceof Error
              ? err.message
              : 'No se pudo eliminar el informe en la nube.';
          await db.generalStatsSyncQueue.update(item.reportKey, {
            lastError: msg,
          });
          failed += 1;
        }
        continue;
      }

      const report = await db.generalStatsReports.get(item.reportKey);
      if (!report) {
        await db.generalStatsSyncQueue.delete(item.reportKey);
        continue;
      }

      try {
        await convexClient.mutation(api.estadisticas.upsertGeneralStatsReport, {
          sessionToken,
          stationName: report.stationName,
          mode: item.mode,
          month: report.month,
          year: report.year,
          sourceFileName: report.sourceFileName,
          zones: report.zones,
          topWorks: report.topWorks,
          topAuthors: report.topAuthors,
          topInterpreters: report.topInterpreters,
          topGenres: report.topGenres,
          confirmReplace: true,
          deviceId: device.deviceId,
          clientUpdatedAt: report.updatedAt,
        });

        await db.generalStatsReports.update(item.reportKey, {
          syncStatus: 'synced',
          syncError: null,
        });
        await db.generalStatsSyncQueue.delete(item.reportKey);
        synced += 1;
      } catch (err) {
        const data =
          err && typeof err === 'object' && 'data' in err
            ? (err as { data?: unknown }).data
            : undefined;
        const msg =
          typeof data === 'string' && data.trim()
            ? data.trim()
            : err instanceof Error
            ? err.message
            : 'No se pudo sincronizar el informe.';
        await db.generalStatsReports.update(item.reportKey, {
          syncStatus: 'error',
          syncError: msg,
        });
        await db.generalStatsSyncQueue.update(item.reportKey, {
          lastError: msg,
        });
        failed += 1;
      }
    }

    return { synced, failed };
  })();

  try {
    return await flushPromise;
  } finally {
    flushPromise = null;
  }
}

/**
 * Pulls remote Generales reports from Convex into IndexedDB without overwriting
 * any report that still has pending offline changes in `generalStatsSyncQueue`.
 */
export async function pullRemoteGeneralStats(
  sessionToken: string,
  stationName: string,
  mode: 'user' | 'specialist'
): Promise<CachedGeneralStatsReport[]> {
  if (sessionToken && convexClient && navigator.onLine) {
    try {
      await flushGeneralStatsSyncQueue(sessionToken);

      const remoteRows = await convexClient.query(
        api.estadisticas.listGeneralStatsReports,
        {
          sessionToken,
          stationName,
          mode,
        }
      );

      const pendingKeys = new Set(
        (await db.generalStatsSyncQueue.toArray()).map((q) => q.reportKey)
      );

      for (const r of remoteRows) {
        if (pendingKeys.has(r.reportKey)) continue;
        await db.generalStatsReports.put({
          reportKey: r.reportKey,
          stationKey: r.stationKey,
          stationName: r.stationName,
          month: r.month,
          year: r.year,
          sourceFileName: r.sourceFileName,
          zones: r.zones,
          topWorks: r.topWorks,
          topAuthors: r.topAuthors,
          topInterpreters: r.topInterpreters,
          topGenres: r.topGenres,
          importedByUsername: r.importedByUsername,
          importedByMode: r.importedByMode,
          syncStatus: 'synced',
          syncError: null,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        });
      }
    } catch {
      // Keep working seamlessly with local cached reports offline
    }
  }

  return listLocalGeneralStatsForStation(stationName);
}

/**
 * Pulls remote Generales reports across all official stations for Specialist mode,
 * preserving any local pending offline edits/deletes.
 */
export async function pullRemoteAllGeneralStats(
  sessionToken: string
): Promise<CachedGeneralStatsReport[]> {
  if (sessionToken && convexClient && navigator.onLine) {
    try {
      await flushGeneralStatsSyncQueue(sessionToken);

      const remoteRows = await convexClient.query(
        api.estadisticas.listGeneralStatsReports,
        {
          sessionToken,
          mode: 'specialist',
        }
      );

      const pendingKeys = new Set(
        (await db.generalStatsSyncQueue.toArray()).map((q) => q.reportKey)
      );

      for (const r of remoteRows) {
        if (pendingKeys.has(r.reportKey)) continue;
        await db.generalStatsReports.put({
          reportKey: r.reportKey,
          stationKey: r.stationKey,
          stationName: r.stationName,
          month: r.month,
          year: r.year,
          sourceFileName: r.sourceFileName,
          zones: r.zones,
          topWorks: r.topWorks,
          topAuthors: r.topAuthors,
          topInterpreters: r.topInterpreters,
          topGenres: r.topGenres,
          importedByUsername: r.importedByUsername,
          importedByMode: r.importedByMode,
          syncStatus: 'synced',
          syncError: null,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        });
      }
    } catch {
      // Keep working seamlessly with local cached reports offline
    }
  }

  return listLocalAllGeneralStats();
}

/**
 * Saves a Generales monthly report offline-first:
 * 1) Persists immediately to IndexedDB + persistent sync queue
 * 2) Updates local JSON backup in the active scoped folder ('user' or 'specialist')
 * 3) Attempts immediate sync with Convex if online (stays queued if offline)
 */
export async function saveGeneralStatsReportOfflineFirst(params: {
  sessionToken: string;
  stationName: string;
  mode: 'user' | 'specialist';
  importedByUsername: string;
  month: number;
  year: number;
  sourceFileName: string;
  zones: ZoneRow[];
  topWorks: TopWorkRow[];
  topAuthors: TopAuthorRow[];
  topInterpreters: TopInterpreterRow[];
  topGenres: TopGenreRow[];
  confirmReplace: boolean;
}): Promise<{
  report: CachedGeneralStatsReport;
  syncStatus: 'synced' | 'pending' | 'error';
  syncError?: string | null;
  backupResult: { success: boolean; reason: string; folderName?: string };
}> {
  const officialStation = resolveOfficialStation(params.stationName) || params.stationName;
  const stationKey = toStationKey(officialStation);
  const reportKey = buildGeneralReportKey(officialStation, params.year, params.month);
  const existing = await db.generalStatsReports.get(reportKey);
  const now = new Date().toISOString();

  const record: CachedGeneralStatsReport = {
    reportKey,
    stationKey,
    stationName: officialStation,
    month: params.month,
    year: params.year,
    sourceFileName: params.sourceFileName,
    zones: params.zones,
    topWorks: params.topWorks,
    topAuthors: params.topAuthors,
    topInterpreters: params.topInterpreters,
    topGenres: params.topGenres,
    importedByUsername: params.importedByUsername,
    importedByMode: params.mode,
    syncStatus: 'pending',
    syncError: null,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  await db.transaction('rw', db.generalStatsReports, db.generalStatsSyncQueue, async () => {
    await db.generalStatsReports.put(record);
    await db.generalStatsSyncQueue.put({
      reportKey,
      stationKey,
      stationName: officialStation,
      month: params.month,
      year: params.year,
      action: 'upsert',
      mode: params.mode,
      confirmReplace: params.confirmReplace,
      queuedAt: now,
      lastError: null,
    });
  });

  // Always update local automatic backup inside the active scope folder
  const backupResult = await backupGeneralStatsToFolder(params.mode).catch(() => ({
    success: false,
    reason: 'error',
  }));

  // Best-effort immediate push to Convex if online
  if (params.sessionToken && navigator.onLine && convexClient) {
    await flushGeneralStatsSyncQueue(params.sessionToken);
    const refreshed = await db.generalStatsReports.get(reportKey);
    if (refreshed) {
      return {
        report: refreshed,
        syncStatus: refreshed.syncStatus,
        syncError: refreshed.syncError,
        backupResult,
      };
    }
  }

  return {
    report: record,
    syncStatus: 'pending',
    syncError: null,
    backupResult,
  };
}

/**
 * Specialist-only offline-first deletion of a specific monthly report.
 * Removes locally immediately, updates local JSON backup, and deletes from
 * Convex (or queues deletion persistently until online).
 */
export async function deleteGeneralStatsReportOfflineFirst(params: {
  sessionToken: string;
  stationName: string;
  month: number;
  year: number;
}): Promise<{
  deletedRemote: boolean;
  pendingRemoteDelete: boolean;
  error?: string | null;
}> {
  const officialStation = resolveOfficialStation(params.stationName) || params.stationName;
  const stationKey = toStationKey(officialStation);
  const reportKey = buildGeneralReportKey(officialStation, params.year, params.month);
  const now = new Date().toISOString();

  await db.transaction('rw', db.generalStatsReports, db.generalStatsSyncQueue, async () => {
    await db.generalStatsReports.delete(reportKey);
    await db.generalStatsSyncQueue.put({
      reportKey,
      stationKey,
      stationName: officialStation,
      month: params.month,
      year: params.year,
      action: 'delete',
      mode: 'specialist',
      confirmReplace: true,
      queuedAt: now,
      lastError: null,
    });
  });

  await backupGeneralStatsToFolder('specialist').catch(() => undefined);

  if (params.sessionToken && navigator.onLine && convexClient) {
    const res = await flushGeneralStatsSyncQueue(params.sessionToken);
    const stillQueued = await db.generalStatsSyncQueue.get(reportKey);
    if (!stillQueued && res.failed === 0) {
      return { deletedRemote: true, pendingRemoteDelete: false };
    }
    return {
      deletedRemote: false,
      pendingRemoteDelete: Boolean(stillQueued),
      error: stillQueued?.lastError || null,
    };
  }

  return { deletedRemote: false, pendingRemoteDelete: true };
}
