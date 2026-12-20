import { api } from '../../../../convex/_generated/api';
import {
  normalizeStationKey,
  resolveOfficialStation,
} from '../../../../convex/lib/stations';
import {
  db,
  type CachedGeneralStatsReport,
  type GeneralStatsSyncQueueItem,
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
import { pullRemoteBayamoConflicts } from './bayamoConflictStore';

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

function buildReportContentSnapshotJson(report: {
  sourceFileName: string;
  zones: ZoneRow[];
  topWorks: TopWorkRow[];
  topAuthors: TopAuthorRow[];
  topInterpreters: TopInterpreterRow[];
  topGenres: TopGenreRow[];
}): string {
  return JSON.stringify({
    sourceFileName: report.sourceFileName,
    zones: report.zones,
    topWorks: report.topWorks,
    topAuthors: report.topAuthors,
    topInterpreters: report.topInterpreters,
    topGenres: report.topGenres,
  });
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

let flushPromise: Promise<{
  synced: number;
  failed: number;
  conflictsDetected: number;
}> | null = null;

/**
 * Flushes all pending offline Generales reports from Dexie into Convex.
 * Survives app restarts because both the report and queue item live in IndexedDB.
 */
export async function flushGeneralStatsSyncQueue(
  sessionToken: string
): Promise<{ synced: number; failed: number; conflictsDetected: number }> {
  if (!sessionToken || !convexClient || !navigator.onLine) {
    return { synced: 0, failed: 0, conflictsDetected: 0 };
  }
  if (flushPromise) return flushPromise;

  flushPromise = (async () => {
    const queue = await db.generalStatsSyncQueue.toArray();
    if (queue.length === 0) {
      return { synced: 0, failed: 0, conflictsDetected: 0 };
    }

    const device = getOrCreateDeviceDescriptor();
    let synced = 0;
    let failed = 0;
    let conflictsDetected = 0;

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
            attempts: (item.attempts || 0) + 1,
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
        const res = await convexClient.mutation(api.estadisticas.upsertGeneralStatsReport, {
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
          confirmReplace: item.confirmReplace || Boolean(item.baseUpdatedAt),
          isOfflineSync: Boolean(item.queuedOffline),
          deviceId: device.deviceId,
          clientUpdatedAt: report.updatedAt,
          baseUpdatedAt: item.baseUpdatedAt,
          baseSnapshotJson: item.baseSnapshotJson,
        });

        if ('status' in res && res.status === 'exists') {
          throw new Error(
            'Ya existe un informe remoto para ese mes. Reimporta y confirma el reemplazo si deseas sobrescribirlo.'
          );
        }

        const serverReport = 'report' in res ? res.report : undefined;
        const itemConflicts = 'conflictsDetected' in res ? res.conflictsDetected ?? 0 : 0;
        conflictsDetected += itemConflicts;

        if (serverReport) {
          await db.generalStatsReports.put({
            reportKey: serverReport.reportKey,
            stationKey: serverReport.stationKey,
            stationName: serverReport.stationName,
            month: serverReport.month,
            year: serverReport.year,
            sourceFileName: serverReport.sourceFileName,
            zones: serverReport.zones,
            topWorks: serverReport.topWorks,
            topAuthors: serverReport.topAuthors,
            topInterpreters: serverReport.topInterpreters,
            topGenres: serverReport.topGenres,
            importedByUsername: serverReport.importedByUsername,
            importedByMode: serverReport.importedByMode,
            syncStatus: 'synced',
            syncError: null,
            createdAt: serverReport.createdAt,
            updatedAt: serverReport.updatedAt,
          });
        } else {
          await db.generalStatsReports.update(item.reportKey, {
            syncStatus: 'synced',
            syncError: null,
          });
        }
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
          attempts: (item.attempts || 0) + 1,
          lastError: msg,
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
          detail: { synced, conflictsDetected, source: 'general' },
        })
      );
    }

    return { synced, failed, conflictsDetected };
  })();

  try {
    return await flushPromise;
  } finally {
    flushPromise = null;
  }
}

/**
 * Delta-pulls remote Generales reports from Convex into IndexedDB:
 * transfers ONLY new, modified, or deleted reports instead of downloading all tables repeatedly,
 * while preserving any local pending offline edits/deletes.
 */
export async function pullRemoteGeneralStats(
  sessionToken: string,
  stationName: string,
  mode: 'user' | 'specialist'
): Promise<CachedGeneralStatsReport[]> {
  if (sessionToken && convexClient && navigator.onLine) {
    try {
      await flushGeneralStatsSyncQueue(sessionToken);

      const localRows = await listLocalGeneralStatsForStation(stationName);
      const clientVersions = localRows.map((r) => ({
        reportKey: r.reportKey,
        updatedAt: r.updatedAt,
      }));

      const delta = await convexClient.query(api.estadisticas.pullGeneralStatsDelta, {
        sessionToken,
        stationName,
        mode,
        clientVersions,
      });

      const pendingKeys = new Set(
        (await db.generalStatsSyncQueue.toArray()).map((q) => q.reportKey)
      );

      if (delta.upserts.length > 0 || delta.deletedKeys.length > 0) {
        await db.transaction('rw', db.generalStatsReports, async () => {
          for (const key of delta.deletedKeys) {
            if (!pendingKeys.has(key)) {
              await db.generalStatsReports.delete(key);
            }
          }
          for (const r of delta.upserts) {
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
        });
      }
    } catch {
      // Keep working seamlessly with local cached reports offline
    }
  }

  return listLocalGeneralStatsForStation(stationName);
}

/**
 * Delta-pulls remote Generales reports across all official stations for Specialist mode,
 * preserving any local pending offline edits/deletes.
 */
export async function pullRemoteAllGeneralStats(
  sessionToken: string
): Promise<CachedGeneralStatsReport[]> {
  if (sessionToken && convexClient && navigator.onLine) {
    try {
      await flushGeneralStatsSyncQueue(sessionToken);

      const localRows = await listLocalAllGeneralStats();
      const clientVersions = localRows.map((r) => ({
        reportKey: r.reportKey,
        updatedAt: r.updatedAt,
      }));

      const delta = await convexClient.query(api.estadisticas.pullGeneralStatsDelta, {
        sessionToken,
        mode: 'specialist',
        clientVersions,
      });

      const pendingKeys = new Set(
        (await db.generalStatsSyncQueue.toArray()).map((q) => q.reportKey)
      );

      if (delta.upserts.length > 0 || delta.deletedKeys.length > 0) {
        await db.transaction('rw', db.generalStatsReports, async () => {
          for (const key of delta.deletedKeys) {
            if (!pendingKeys.has(key)) {
              await db.generalStatsReports.delete(key);
            }
          }
          for (const r of delta.upserts) {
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
 * 1) Persists immediately to IndexedDB + persistent sync queue (retaining original synced base)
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
  conflictsDetected?: number;
  backupResult: { success: boolean; reason: string; folderName?: string };
}> {
  const officialStation = resolveOfficialStation(params.stationName) || params.stationName;
  const stationKey = toStationKey(officialStation);
  const reportKey = buildGeneralReportKey(officialStation, params.year, params.month);
  const existing = await db.generalStatsReports.get(reportKey);
  const existingQueue = await db.generalStatsSyncQueue.get(reportKey);
  const now = new Date().toISOString();

  // Preserve the original synced server baseline across multiple consecutive offline edits
  let baseUpdatedAt = existingQueue?.baseUpdatedAt;
  let baseSnapshotJson = existingQueue?.baseSnapshotJson;
  if (!baseUpdatedAt && existing && existing.syncStatus === 'synced') {
    baseUpdatedAt = existing.updatedAt;
    baseSnapshotJson = buildReportContentSnapshotJson(existing);
  }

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

  const queuedOffline =
    Boolean(existingQueue?.queuedOffline) ||
    (typeof navigator !== 'undefined' ? !navigator.onLine : false);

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
      queuedOffline,
      baseUpdatedAt,
      baseSnapshotJson,
      queuedAt: now,
      attempts: 0,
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
    const flushRes = await flushGeneralStatsSyncQueue(params.sessionToken);
    const refreshed = await db.generalStatsReports.get(reportKey);
    if (refreshed) {
      return {
        report: refreshed,
        syncStatus: refreshed.syncStatus,
        syncError: refreshed.syncError,
        conflictsDetected: flushRes.conflictsDetected,
        backupResult,
      };
    }
  }

  return {
    report: record,
    syncStatus: 'pending',
    syncError: null,
    conflictsDetected: 0,
    backupResult,
  };
}

export interface ExistingReportMatchInfo {
  reportKey: string;
  stationName: string;
  month: number;
  year: number;
  updatedAt: string;
  importedByUsername: string;
  source: 'local' | 'remote';
}

export async function checkExistingGeneralReportsBatch(params: {
  sessionToken: string;
  mode: 'user' | 'specialist';
  items: Array<{ stationName: string; year: number; month: number }>;
}): Promise<Map<string, ExistingReportMatchInfo>> {
  const resultMap = new Map<string, ExistingReportMatchInfo>();
  if (params.items.length === 0) return resultMap;

  const uniqueKeys = new Map<string, { stationName: string; year: number; month: number }>();
  for (const it of params.items) {
    const official = resolveOfficialStation(it.stationName) || it.stationName;
    const key = buildGeneralReportKey(official, it.year, it.month);
    if (!uniqueKeys.has(key)) {
      uniqueKeys.set(key, { stationName: official, year: it.year, month: it.month });
    }
  }

  const localMatches = await db.generalStatsReports.bulkGet(Array.from(uniqueKeys.keys()));
  const missingRemoteChecks: Array<{ stationName: string; year: number; month: number }> = [];

  Array.from(uniqueKeys.entries()).forEach(([key, meta], idx) => {
    const local = localMatches[idx];
    if (local) {
      resultMap.set(key, {
        reportKey: local.reportKey,
        stationName: local.stationName,
        month: local.month,
        year: local.year,
        updatedAt: local.updatedAt,
        importedByUsername: local.importedByUsername,
        source: 'local',
      });
    } else {
      missingRemoteChecks.push(meta);
    }
  });

  if (
    missingRemoteChecks.length > 0 &&
    params.sessionToken &&
    convexClient &&
    typeof navigator !== 'undefined' &&
    navigator.onLine
  ) {
    try {
      const remoteRes = await convexClient.query(
        api.estadisticas.checkGeneralReportsBatchExists,
        {
          sessionToken: params.sessionToken,
          items: missingRemoteChecks,
          mode: params.mode,
        }
      );
      for (const row of remoteRes) {
        if (row.exists) {
          resultMap.set(row.reportKey, {
            reportKey: row.reportKey,
            stationName: row.stationName,
            month: row.month,
            year: row.year,
            updatedAt: row.updatedAt,
            importedByUsername: row.importedByUsername,
            source: 'remote',
          });
        }
      }
    } catch {
      // Offline-first: ignore remote check failure
    }
  }

  return resultMap;
}

export interface BatchSaveGeneralReportInput {
  stationName: string;
  month: number;
  year: number;
  sourceFileName: string;
  zones: ZoneRow[];
  topWorks: TopWorkRow[];
  topAuthors: TopAuthorRow[];
  topInterpreters: TopInterpreterRow[];
  topGenres: TopGenreRow[];
  confirmReplace: boolean;
}

export async function saveGeneralStatsReportsBatchOfflineFirst(params: {
  sessionToken: string;
  mode: 'user' | 'specialist';
  importedByUsername: string;
  items: BatchSaveGeneralReportInput[];
}): Promise<{
  savedReports: CachedGeneralStatsReport[];
  syncedCount: number;
  pendingCount: number;
  errorCount: number;
  firstError: string | null;
  conflictsDetected: number;
  backupResult: { success: boolean; reason: string; folderName?: string };
}> {
  if (params.items.length === 0) {
    return {
      savedReports: [],
      syncedCount: 0,
      pendingCount: 0,
      errorCount: 0,
      firstError: null,
      conflictsDetected: 0,
      backupResult: { success: false, reason: 'empty' },
    };
  }

  const nowBaseMs = Date.now();
  const isOffline = typeof navigator !== 'undefined' ? !navigator.onLine : false;

  const keys = params.items.map((it) => {
    const official = resolveOfficialStation(it.stationName) || it.stationName;
    return buildGeneralReportKey(official, it.year, it.month);
  });

  const [existingReports, existingQueues] = await Promise.all([
    db.generalStatsReports.bulkGet(keys),
    db.generalStatsSyncQueue.bulkGet(keys),
  ]);

  const records: CachedGeneralStatsReport[] = [];
  const queueEntries: GeneralStatsSyncQueueItem[] = [];

  for (let i = 0; i < params.items.length; i += 1) {
    const item = params.items[i];
    const officialStation = resolveOfficialStation(item.stationName) || item.stationName;
    const stationKey = toStationKey(officialStation);
    const reportKey = keys[i];
    const existing = existingReports[i];
    const existingQueue = existingQueues[i];
    const ts = new Date(nowBaseMs + i).toISOString();

    let baseUpdatedAt = existingQueue?.baseUpdatedAt;
    let baseSnapshotJson = existingQueue?.baseSnapshotJson;
    if (!baseUpdatedAt && existing && existing.syncStatus === 'synced') {
      baseUpdatedAt = existing.updatedAt;
      baseSnapshotJson = buildReportContentSnapshotJson(existing);
    }

    const record: CachedGeneralStatsReport = {
      reportKey,
      stationKey,
      stationName: officialStation,
      month: item.month,
      year: item.year,
      sourceFileName: item.sourceFileName,
      zones: item.zones,
      topWorks: item.topWorks,
      topAuthors: item.topAuthors,
      topInterpreters: item.topInterpreters,
      topGenres: item.topGenres,
      importedByUsername: params.importedByUsername,
      importedByMode: params.mode,
      syncStatus: 'pending',
      syncError: null,
      createdAt: existing?.createdAt || ts,
      updatedAt: ts,
    };

    records.push(record);
    queueEntries.push({
      reportKey,
      stationKey,
      stationName: officialStation,
      month: item.month,
      year: item.year,
      action: 'upsert' as const,
      mode: params.mode,
      confirmReplace: item.confirmReplace,
      queuedOffline: Boolean(existingQueue?.queuedOffline) || isOffline,
      baseUpdatedAt,
      baseSnapshotJson,
      queuedAt: ts,
      attempts: 0,
      lastError: null,
    });
  }

  await db.transaction('rw', db.generalStatsReports, db.generalStatsSyncQueue, async () => {
    await db.generalStatsReports.bulkPut(records);
    await db.generalStatsSyncQueue.bulkPut(queueEntries);
  });

  const backupResult = await backupGeneralStatsToFolder(params.mode).catch(() => ({
    success: false,
    reason: 'error',
  }));

  let conflictsDetected = 0;
  if (params.sessionToken && !isOffline && convexClient) {
    const flushRes = await flushGeneralStatsSyncQueue(params.sessionToken);
    conflictsDetected = flushRes.conflictsDetected;
  }

  const refreshed = await db.generalStatsReports.bulkGet(keys);
  const finalReports = refreshed.map((r, idx) => r || records[idx]);

  let syncedCount = 0;
  let pendingCount = 0;
  let errorCount = 0;
  let firstError: string | null = null;
  for (const r of finalReports) {
    if (r.syncStatus === 'synced') syncedCount += 1;
    else if (r.syncStatus === 'error') {
      errorCount += 1;
      if (!firstError && r.syncError) firstError = r.syncError;
    } else pendingCount += 1;
  }

  return {
    savedReports: finalReports,
    syncedCount,
    pendingCount,
    errorCount,
    firstError,
    conflictsDetected,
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
      attempts: 0,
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
