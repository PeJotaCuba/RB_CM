import { api } from '../../../../convex/_generated/api';
import {
  RADIO_BAYAMO_STATION,
  resolveOfficialStation,
} from '../../../../convex/lib/stations';
import {
  db,
  type BayamoConflictRequestQueueItem,
  type CachedBayamoConflict,
} from '../../../core/db/database';
import { convexClient } from '../../../core/services/convexClient';

export function isRadioBayamoEligible(
  stationName: string | undefined,
  isSpecialistAccount?: boolean
): boolean {
  if (isSpecialistAccount) return true;
  return resolveOfficialStation(stationName) === RADIO_BAYAMO_STATION;
}

export async function listLocalBayamoConflicts(options?: {
  entityKey?: string;
  entityType?: 'general_report' | 'validation_config';
  includeResolved?: boolean;
}): Promise<CachedBayamoConflict[]> {
  let rows = await db.bayamoConflicts.toArray();
  if (!options?.includeResolved) {
    rows = rows.filter((r) => r.status === 'pending');
  }
  if (options?.entityType) {
    rows = rows.filter((r) => r.entityType === options.entityType);
  }
  if (options?.entityKey) {
    rows = rows.filter((r) => r.entityKey === options.entityKey);
  }
  rows.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
    if (a.reviewRequested !== b.reviewRequested) return a.reviewRequested ? -1 : 1;
    return (b.updatedAt || '').localeCompare(a.updatedAt || '');
  });
  return rows;
}

export async function listQueuedConflictRequestKeys(): Promise<Set<string>> {
  const rows = await db.bayamoConflictRequestQueue.toArray();
  return new Set(rows.map((r) => r.conflictKey));
}

let flushConflictRequestsPromise: Promise<{ sent: number; failed: number }> | null = null;

export async function flushBayamoConflictRequestsQueue(
  sessionToken: string
): Promise<{ sent: number; failed: number }> {
  if (!sessionToken || !convexClient || !navigator.onLine) {
    return { sent: 0, failed: 0 };
  }
  if (flushConflictRequestsPromise) return flushConflictRequestsPromise;

  flushConflictRequestsPromise = (async () => {
    const queue = await db.bayamoConflictRequestQueue.toArray();
    if (queue.length === 0) return { sent: 0, failed: 0 };

    let sent = 0;
    let failed = 0;

    for (const item of queue) {
      try {
        const res = await convexClient.mutation(
          api.estadisticas.requestBayamoConflictResolution,
          {
            sessionToken,
            conflictKey: item.conflictKey,
            requestedAt: item.queuedAt,
          }
        );

        await db.transaction(
          'rw',
          db.bayamoConflictRequestQueue,
          db.bayamoConflicts,
          async () => {
            await db.bayamoConflictRequestQueue.delete(item.conflictKey);
            const cached = await db.bayamoConflicts.get(item.conflictKey);
            if (cached) {
              if (res.alreadyResolved) {
                await db.bayamoConflicts.update(item.conflictKey, {
                  status: 'resolved',
                  reviewRequested: true,
                });
              } else {
                await db.bayamoConflicts.update(item.conflictKey, {
                  reviewRequested: true,
                  requestedAt: res.requestedAt || item.queuedAt,
                });
              }
            }
          }
        );
        sent += 1;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'No se pudo enviar la solicitud de resolución.';
        await db.bayamoConflictRequestQueue.update(item.conflictKey, {
          attempts: (item.attempts || 0) + 1,
          lastError: msg,
        });
        failed += 1;
      }
    }

    return { sent, failed };
  })();

  try {
    return await flushConflictRequestsPromise;
  } finally {
    flushConflictRequestsPromise = null;
  }
}

export async function pullRemoteBayamoConflicts(
  sessionToken: string,
  includeResolved = false
): Promise<{
  eligible: boolean;
  canResolve: boolean;
  conflicts: CachedBayamoConflict[];
}> {
  if (!sessionToken || !convexClient || !navigator.onLine) {
    return {
      eligible: true,
      canResolve: false,
      conflicts: await listLocalBayamoConflicts({ includeResolved }),
    };
  }

  try {
    await flushBayamoConflictRequestsQueue(sessionToken);

    const res = await convexClient.query(api.estadisticas.listBayamoConflicts, {
      sessionToken,
      includeResolved,
    });

    if (!res.eligible) {
      await db.bayamoConflicts.clear();
      return { eligible: false, canResolve: false, conflicts: [] };
    }

    const mapped: CachedBayamoConflict[] = res.conflicts.map((c) => ({
      conflictKey: c.conflictKey,
      stationKey: c.stationKey,
      entityType: c.entityType,
      entityKey: c.entityKey,
      entityLabel: c.entityLabel,
      fieldPath: c.fieldPath,
      fieldLabel: c.fieldLabel,
      officialDisplay: c.officialDisplay,
      officialByUsername: c.officialByUsername,
      officialUpdatedAt: c.officialUpdatedAt,
      proposedDisplay: c.proposedDisplay,
      proposedByUsername: c.proposedByUsername,
      proposedUpdatedAt: c.proposedUpdatedAt,
      reviewRequested: c.reviewRequested,
      requestedAt: c.requestedAt,
      requestedByUsername: c.requestedByUsername,
      status: c.status,
      resolution: c.resolution,
      resolvedByUsername: c.resolvedByUsername,
      resolvedAt: c.resolvedAt,
      updatedAt: c.updatedAt,
    }));

    await db.transaction('rw', db.bayamoConflicts, async () => {
      if (includeResolved) {
        await db.bayamoConflicts.clear();
      } else {
        await db.bayamoConflicts.where('status').equals('pending').delete();
      }
      if (mapped.length > 0) {
        await db.bayamoConflicts.bulkPut(mapped);
      }
    });

    return {
      eligible: true,
      canResolve: res.canResolve,
      conflicts: mapped,
    };
  } catch {
    return {
      eligible: true,
      canResolve: false,
      conflicts: await listLocalBayamoConflicts({ includeResolved }),
    };
  }
}

export async function requestBayamoConflictResolutionOfflineFirst(params: {
  sessionToken: string;
  conflictKey: string;
  username: string;
}): Promise<{
  status: 'sent' | 'queued_offline';
}> {
  const existingConflict = await db.bayamoConflicts.get(params.conflictKey);
  if (existingConflict?.reviewRequested) {
    return { status: 'sent' };
  }

  const existingQueued = await db.bayamoConflictRequestQueue.get(params.conflictKey);
  const now = new Date().toISOString();

  if (!existingQueued) {
    const queueEntry: BayamoConflictRequestQueueItem = {
      conflictKey: params.conflictKey,
      queuedAt: now,
      attempts: 0,
      lastError: null,
    };
    await db.bayamoConflictRequestQueue.put(queueEntry);
  }

  if (params.sessionToken && convexClient && navigator.onLine) {
    const flushRes = await flushBayamoConflictRequestsQueue(params.sessionToken);
    const stillQueued = await db.bayamoConflictRequestQueue.get(params.conflictKey);
    if (!stillQueued && flushRes.failed === 0) {
      if (existingConflict) {
        await db.bayamoConflicts.update(params.conflictKey, {
          reviewRequested: true,
          requestedAt: existingConflict.requestedAt || now,
          requestedByUsername: existingConflict.requestedByUsername || params.username,
        });
      }
      return { status: 'sent' };
    }
  }

  return { status: 'queued_offline' };
}

export async function resolveBayamoConflictOnServer(params: {
  sessionToken: string;
  conflictKey: string;
  decision: 'keep_specialist' | 'apply_production';
}): Promise<{
  ok: boolean;
  entityType: 'general_report' | 'validation_config';
  entityKey: string;
}> {
  if (!params.sessionToken || !convexClient) {
    throw new Error('No hay conexión configurada con el servidor.');
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error(
      'Necesitas conexión a internet para registrar la resolución definitiva del Especialista.'
    );
  }

  const res = await convexClient.mutation(api.estadisticas.resolveBayamoConflict, {
    sessionToken: params.sessionToken,
    conflictKey: params.conflictKey,
    decision: params.decision,
  });

  await db.bayamoConflictRequestQueue.delete(params.conflictKey);
  const cached = await db.bayamoConflicts.get(params.conflictKey);
  if (cached) {
    await db.bayamoConflicts.update(params.conflictKey, {
      status: 'resolved',
      resolution: params.decision,
      resolvedAt: res.updatedAt || new Date().toISOString(),
    });
  }

  return {
    ok: res.ok,
    entityType: res.entityType,
    entityKey: res.entityKey,
  };
}
