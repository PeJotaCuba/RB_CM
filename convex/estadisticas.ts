import { ConvexError, v } from 'convex/values';
import type { Id } from './_generated/dataModel';
import type { MutationCtx } from './_generated/server';
import { mutation, query } from './_generated/server';
import { appendAuditLog, requireProductionUser, requireSpecialist } from './lib/auth';
import {
  RADIO_BAYAMO_STATION_KEY,
  applyGeneralReportConflictResolution,
  applyValidationConflictResolution,
  mergeBayamoGeneralReport,
  mergeBayamoValidationConfig,
  type DetectedFieldConflict,
  type GeneralReportSnapshot,
  type ValidationConfigSnapshot,
} from './lib/bayamoConflicts';
import {
  OFFICIAL_STATIONS,
  RADIO_BAYAMO_STATION,
  normalizeStationKey,
  resolveOfficialStation,
} from './lib/stations';

const MONTH_NAMES_ES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const zoneRowValidator = v.object({
  no: v.string(),
  zona: v.string(),
  cantidadObras: v.union(v.number(), v.null()),
  porcientoObras: v.union(v.number(), v.null()),
  cantidadAutores: v.union(v.number(), v.null()),
  porcientoAutores: v.union(v.number(), v.null()),
  cantidadInterpretes: v.union(v.number(), v.null()),
  porcientoInterpretes: v.union(v.number(), v.null()),
});

const topWorkRowValidator = v.object({
  no: v.string(),
  titulo: v.string(),
  interprete: v.string(),
  nacInterprete: v.string(),
  autor: v.string(),
  nacAutor: v.string(),
  frecuencia: v.union(v.number(), v.null()),
});

const topAuthorRowValidator = v.object({
  no: v.string(),
  autor: v.string(),
  nac: v.string(),
  cantidad: v.union(v.number(), v.null()),
  frecuencia: v.union(v.number(), v.null()),
});

const topInterpreterRowValidator = v.object({
  no: v.string(),
  interprete: v.string(),
  nac: v.string(),
  cantidad: v.union(v.number(), v.null()),
  frecuencia: v.union(v.number(), v.null()),
});

const topGenreRowValidator = v.object({
  no: v.string(),
  genero: v.string(),
  nac: v.string(),
  cantidad: v.union(v.number(), v.null()),
  frecuencia: v.union(v.number(), v.null()),
});

function toStationId(name: string): string {
  return normalizeStationKey(name).replace(/\s+/g, '_');
}

function buildReportKey(stationKey: string, year: number, month: number): string {
  return `${stationKey}::${year}-${String(month).padStart(2, '0')}`;
}

function mapGeneralReportRow(r: {
  _id: Id<'generalStatsReports'>;
  stationKey: string;
  stationName: string;
  month: number;
  year: number;
  sourceFileName: string;
  zones: GeneralReportSnapshot['zones'];
  topWorks: GeneralReportSnapshot['topWorks'];
  topAuthors: GeneralReportSnapshot['topAuthors'];
  topInterpreters: GeneralReportSnapshot['topInterpreters'];
  topGenres: GeneralReportSnapshot['topGenres'];
  importedByUsername: string;
  importedByMode: 'user' | 'specialist';
  createdAt: string;
  updatedAt: string;
}) {
  return {
    id: r._id,
    reportKey: buildReportKey(r.stationKey, r.year, r.month),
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
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

function assertAuthorizedStation(
  user: { role: 'admin' | 'user'; isSpecialist?: boolean; stationName?: string },
  requestedStation: string,
  requestedMode?: 'user' | 'specialist'
): { stationKey: string; stationName: string; mode: 'user' | 'specialist' } {
  const officialRequested = resolveOfficialStation(requestedStation);
  if (!officialRequested) {
    throw new ConvexError('La emisora indicada no pertenece a las seis emisoras oficiales.');
  }

  const isSpecialistAccount = Boolean(user.isSpecialist && user.role !== 'admin');
  const userOfficial = resolveOfficialStation(user.stationName);

  if (requestedMode === 'specialist') {
    if (!isSpecialistAccount) {
      throw new ConvexError('Acceso restringido: esta cuenta no tiene permisos de Especialista.');
    }
    return {
      stationKey: toStationId(officialRequested),
      stationName: officialRequested,
      mode: 'specialist',
    };
  }

  // Standard user mode (or unspecified): only own station unless specialist explicitly targets another station
  if (!userOfficial || userOfficial !== officialRequested) {
    if (isSpecialistAccount && requestedMode !== 'user') {
      return {
        stationKey: toStationId(officialRequested),
        stationName: officialRequested,
        mode: 'specialist',
      };
    }
    throw new ConvexError(
      'Solo puedes consultar o registrar informes correspondientes a tu propia emisora.'
    );
  }

  return {
    stationKey: toStationId(officialRequested),
    stationName: officialRequested,
    mode: isSpecialistAccount && requestedMode !== 'user' ? 'specialist' : 'user',
  };
}

const MAX_REVISIONS_PER_ENTITY = 8;

async function recordBayamoRevision(
  ctx: MutationCtx,
  params: {
    entityType: 'general_report' | 'validation_config';
    entityKey: string;
    versionUpdatedAt: string;
    snapshot: unknown;
    actorUsername: string;
    actorMode: 'user' | 'specialist' | 'resolution';
  }
) {
  const existingRev = await ctx.db
    .query('bayamoRevisions')
    .withIndex('by_entity_version', (q) =>
      q.eq('entityKey', params.entityKey).eq('versionUpdatedAt', params.versionUpdatedAt)
    )
    .first();
  if (!existingRev) {
    await ctx.db.insert('bayamoRevisions', {
      entityType: params.entityType,
      entityKey: params.entityKey,
      versionUpdatedAt: params.versionUpdatedAt,
      snapshotJson: JSON.stringify(params.snapshot),
      actorUsername: params.actorUsername,
      actorMode: params.actorMode,
      recordedAt: new Date().toISOString(),
    });
  }

  const allRevs = await ctx.db
    .query('bayamoRevisions')
    .withIndex('by_entity_recorded', (q) => q.eq('entityKey', params.entityKey))
    .order('desc')
    .collect();
  if (allRevs.length > MAX_REVISIONS_PER_ENTITY) {
    for (const stale of allRevs.slice(MAX_REVISIONS_PER_ENTITY)) {
      await ctx.db.delete(stale._id);
    }
  }
}

async function resolveBaseSnapshot<T>(
  ctx: MutationCtx,
  entityKey: string,
  baseUpdatedAt?: string,
  fallbackBaseJson?: string
): Promise<T | null> {
  if (baseUpdatedAt) {
    const rev = await ctx.db
      .query('bayamoRevisions')
      .withIndex('by_entity_version', (q) =>
        q.eq('entityKey', entityKey).eq('versionUpdatedAt', baseUpdatedAt)
      )
      .first();
    if (rev?.snapshotJson) {
      try {
        return JSON.parse(rev.snapshotJson) as T;
      } catch {
        // ignore corrupt revision JSON
      }
    }
  }
  if (fallbackBaseJson) {
    try {
      return JSON.parse(fallbackBaseJson) as T;
    } catch {
      return null;
    }
  }
  return null;
}

async function upsertBayamoConflicts(
  ctx: MutationCtx,
  params: {
    entityType: 'general_report' | 'validation_config';
    entityKey: string;
    entityLabel: string;
    conflicts: DetectedFieldConflict[];
    now: string;
  }
): Promise<number> {
  for (const c of params.conflicts) {
    const conflictKey = `${params.entityType}::${params.entityKey}::${c.fieldPath}`;
    const existingConflict = await ctx.db
      .query('bayamoSyncConflicts')
      .withIndex('by_conflictKey', (q) => q.eq('conflictKey', conflictKey))
      .first();

    const docFields = {
      conflictKey,
      stationKey: RADIO_BAYAMO_STATION_KEY,
      entityType: params.entityType,
      entityKey: params.entityKey,
      entityLabel: params.entityLabel,
      fieldPath: c.fieldPath,
      fieldLabel: c.fieldLabel,
      baseValueJson: c.baseValueJson,
      officialValueJson: c.officialValueJson,
      officialDisplay: c.officialDisplay,
      officialByUsername: c.officialByUsername,
      officialUpdatedAt: c.officialUpdatedAt,
      proposedValueJson: c.proposedValueJson,
      proposedDisplay: c.proposedDisplay,
      proposedByUsername: c.proposedByUsername,
      proposedUpdatedAt: c.proposedUpdatedAt,
      reviewRequested: false,
      requestedAt: undefined,
      requestedByUsername: undefined,
      status: 'pending' as const,
      resolution: undefined,
      resolvedByUsername: undefined,
      resolvedAt: undefined,
      updatedAt: params.now,
    };

    if (existingConflict) {
      await ctx.db.patch(existingConflict._id, docFields);
    } else {
      await ctx.db.insert('bayamoSyncConflicts', {
        ...docFields,
        createdAt: params.now,
      });
    }
  }
  return params.conflicts.length;
}

/**
 * Returns the statistics scope available to any standard production user.
 * Regular users only see their own station.
 */
export const getMyStatisticsScope = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    const { user } = await requireProductionUser(ctx, args.sessionToken);
    const official = resolveOfficialStation(user.stationName);
    const stationName = official || (user.stationName || 'SRG Música').trim() || 'SRG Música';
    return {
      mode: 'user' as const,
      stationId: toStationId(stationName) || 'emisora_principal',
      stationName,
      isSpecialist: Boolean(user.isSpecialist && user.role !== 'admin'),
    };
  },
});

/**
 * Strictly server-verified endpoint for Specialist mode.
 * Returns the 6 official stations plus "Todas las emisoras" without exposing
 * any user credentials, PINs, or production records.
 */
export const getSpecialistStations = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    await requireSpecialist(ctx, args.sessionToken);
    const users = await ctx.db.query('users').collect();

    const assignedSet = new Set<string>();
    for (const u of users) {
      if (u.role !== 'user' || !u.active) continue;
      const official = resolveOfficialStation(u.stationName);
      if (official) assignedSet.add(official);
    }

    const stations = OFFICIAL_STATIONS.map((name) => ({
      id: toStationId(name),
      name,
      configured: assignedSet.has(name),
    }));

    return {
      isSpecialist: true as const,
      totalStations: OFFICIAL_STATIONS.length,
      stations,
      allOption: {
        id: 'all',
        name: 'Todas las emisoras',
      },
    };
  },
});

/**
 * Lightweight existence metadata check for monthly DOCX import.
 * Does NOT return any of the 5 statistical tables or full station history.
 */
export const checkGeneralReportExists = query({
  args: {
    sessionToken: v.string(),
    stationName: v.string(),
    month: v.number(),
    year: v.number(),
    mode: v.optional(v.union(v.literal('user'), v.literal('specialist'))),
  },
  handler: async (ctx, args) => {
    const { user } = await requireProductionUser(ctx, args.sessionToken);
    const auth = assertAuthorizedStation(user, args.stationName, args.mode);
    const month = Math.trunc(args.month);
    const year = Math.trunc(args.year);
    if (!Number.isFinite(month) || month < 1 || month > 12 || !Number.isFinite(year)) {
      return { exists: false as const };
    }

    const existing = await ctx.db
      .query('generalStatsReports')
      .withIndex('by_station_year_month', (q) =>
        q.eq('stationKey', auth.stationKey).eq('year', year).eq('month', month)
      )
      .first();

    if (!existing) {
      return { exists: false as const };
    }

    return {
      exists: true as const,
      reportKey: buildReportKey(existing.stationKey, existing.year, existing.month),
      stationName: existing.stationName,
      month: existing.month,
      year: existing.year,
      updatedAt: existing.updatedAt,
      importedByUsername: existing.importedByUsername,
      importedByMode: existing.importedByMode,
    };
  },
});

export const checkGeneralReportsBatchExists = query({
  args: {
    sessionToken: v.string(),
    items: v.array(
      v.object({
        stationName: v.string(),
        month: v.number(),
        year: v.number(),
      })
    ),
    mode: v.optional(v.union(v.literal('user'), v.literal('specialist'))),
  },
  handler: async (ctx, args) => {
    const { user } = await requireProductionUser(ctx, args.sessionToken);
    const bounded = args.items.slice(0, 36);

    const results = await Promise.all(
      bounded.map(async (item) => {
        const auth = assertAuthorizedStation(user, item.stationName, args.mode);
        const month = Math.trunc(item.month);
        const year = Math.trunc(item.year);
        const reportKey = buildReportKey(auth.stationKey, year, month);
        if (!Number.isFinite(month) || month < 1 || month > 12 || !Number.isFinite(year)) {
          return {
            reportKey,
            stationName: auth.stationName,
            month,
            year,
            exists: false as const,
          };
        }

        const existing = await ctx.db
          .query('generalStatsReports')
          .withIndex('by_station_year_month', (q) =>
            q.eq('stationKey', auth.stationKey).eq('year', year).eq('month', month)
          )
          .first();

        if (!existing) {
          return {
            reportKey,
            stationName: auth.stationName,
            month,
            year,
            exists: false as const,
          };
        }

        return {
          reportKey,
          stationName: existing.stationName,
          month: existing.month,
          year: existing.year,
          exists: true as const,
          updatedAt: existing.updatedAt,
          importedByUsername: existing.importedByUsername,
          importedByMode: existing.importedByMode,
        };
      })
    );

    return results;
  },
});

/**
 * Delta pull for Generales reports.
 * Reuses local IndexedDB cache by transferring ONLY new, modified, or deleted report keys.
 */
export const pullGeneralStatsDelta = query({
  args: {
    sessionToken: v.string(),
    stationName: v.optional(v.string()),
    mode: v.optional(v.union(v.literal('user'), v.literal('specialist'))),
    clientVersions: v.array(
      v.object({
        reportKey: v.string(),
        updatedAt: v.string(),
      })
    ),
  },
  handler: async (ctx, args) => {
    const { user } = await requireProductionUser(ctx, args.sessionToken);
    const isSpecialistAccount = Boolean(user.isSpecialist && user.role !== 'admin');

    let scopedStationKey: string | null = null;
    let rows;
    if (args.stationName && args.stationName.trim()) {
      const auth = assertAuthorizedStation(user, args.stationName, args.mode);
      scopedStationKey = auth.stationKey;
      rows = await ctx.db
        .query('generalStatsReports')
        .withIndex('by_station', (q) => q.eq('stationKey', auth.stationKey))
        .collect();
    } else if (isSpecialistAccount && args.mode === 'specialist') {
      rows = await ctx.db.query('generalStatsReports').collect();
    } else {
      const ownOfficial = resolveOfficialStation(user.stationName);
      if (!ownOfficial) {
        return {
          upserts: [],
          deletedKeys: [],
          serverTime: new Date().toISOString(),
        };
      }
      scopedStationKey = toStationId(ownOfficial);
      rows = await ctx.db
        .query('generalStatsReports')
        .withIndex('by_station', (q) => q.eq('stationKey', scopedStationKey!))
        .collect();
    }

    const clientMap = new Map<string, string>();
    for (const item of args.clientVersions) {
      clientMap.set(item.reportKey, item.updatedAt);
    }

    const serverKeySet = new Set<string>();
    const upserts = [];

    for (const r of rows) {
      const key = buildReportKey(r.stationKey, r.year, r.month);
      serverKeySet.add(key);
      if (clientMap.get(key) !== r.updatedAt) {
        upserts.push(mapGeneralReportRow(r));
      }
    }

    const deletedKeys: string[] = [];
    for (const clientKey of clientMap.keys()) {
      if (scopedStationKey && !clientKey.startsWith(`${scopedStationKey}::`)) {
        continue;
      }
      if (!serverKeySet.has(clientKey)) {
        deletedKeys.push(clientKey);
      }
    }

    return {
      upserts,
      deletedKeys,
      serverTime: new Date().toISOString(),
    };
  },
});

/**
 * Lists saved monthly Generales statistics reports scoped strictly by user permissions.
 * Kept for compatibility; regular sync uses pullGeneralStatsDelta.
 */
export const listGeneralStatsReports = query({
  args: {
    sessionToken: v.string(),
    stationName: v.optional(v.string()),
    mode: v.optional(v.union(v.literal('user'), v.literal('specialist'))),
  },
  handler: async (ctx, args) => {
    const { user } = await requireProductionUser(ctx, args.sessionToken);
    const isSpecialistAccount = Boolean(user.isSpecialist && user.role !== 'admin');

    let rows;
    if (args.stationName && args.stationName.trim()) {
      const auth = assertAuthorizedStation(user, args.stationName, args.mode);
      rows = await ctx.db
        .query('generalStatsReports')
        .withIndex('by_station', (q) => q.eq('stationKey', auth.stationKey))
        .collect();
    } else if (isSpecialistAccount && args.mode === 'specialist') {
      rows = await ctx.db.query('generalStatsReports').collect();
    } else {
      const ownOfficial = resolveOfficialStation(user.stationName);
      if (!ownOfficial) return [];
      const ownKey = toStationId(ownOfficial);
      rows = await ctx.db
        .query('generalStatsReports')
        .withIndex('by_station', (q) => q.eq('stationKey', ownKey))
        .collect();
    }

    rows.sort((a, b) => {
      if (a.year !== b.year) return b.year - a.year;
      if (a.month !== b.month) return b.month - a.month;
      return a.stationName.localeCompare(b.stationName, 'es');
    });

    return rows.map(mapGeneralReportRow);
  },
});

/**
 * Inserts or updates a monthly Generales report per (station, month, year).
 * - Other 5 stations: preserves the exact overwrite confirmation flow (`confirmReplace`).
 * - CMKX Radio Bayamo only: executes 3-way merge on concurrent/cross-actor edits,
 *   preserving Especialista's value as the single official datum and recording
 *   incompatible Producción edits as proposals in `bayamoSyncConflicts`.
 */
export const upsertGeneralStatsReport = mutation({
  args: {
    sessionToken: v.string(),
    stationName: v.string(),
    mode: v.optional(v.union(v.literal('user'), v.literal('specialist'))),
    month: v.number(),
    year: v.number(),
    sourceFileName: v.string(),
    zones: v.array(zoneRowValidator),
    topWorks: v.array(topWorkRowValidator),
    topAuthors: v.array(topAuthorRowValidator),
    topInterpreters: v.array(topInterpreterRowValidator),
    topGenres: v.array(topGenreRowValidator),
    confirmReplace: v.optional(v.boolean()),
    isOfflineSync: v.optional(v.boolean()),
    deviceId: v.optional(v.string()),
    clientUpdatedAt: v.optional(v.string()),
    baseUpdatedAt: v.optional(v.string()),
    baseSnapshotJson: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user } = await requireProductionUser(ctx, args.sessionToken);
    const auth = assertAuthorizedStation(user, args.stationName, args.mode);

    const month = Math.trunc(args.month);
    const year = Math.trunc(args.year);
    if (!Number.isFinite(month) || month < 1 || month > 12) {
      throw new ConvexError('El mes del informe debe estar entre 1 y 12.');
    }
    if (!Number.isFinite(year) || year < 2000 || year > 2100) {
      throw new ConvexError('El año del informe no es válido (2000–2100).');
    }

    const totalRows =
      args.zones.length +
      args.topWorks.length +
      args.topAuthors.length +
      args.topInterpreters.length +
      args.topGenres.length;
    if (totalRows === 0) {
      throw new ConvexError('El informe no contiene filas en ninguna de las cinco tablas.');
    }

    if (
      args.zones.length > 200 ||
      args.topWorks.length > 1000 ||
      args.topAuthors.length > 1000 ||
      args.topInterpreters.length > 1000 ||
      args.topGenres.length > 1000
    ) {
      throw new ConvexError('El informe excede el tamaño máximo permitido por tabla.');
    }

    const cleanFileName = args.sourceFileName.trim().slice(0, 180) || 'informe.docx';
    const reportKey = buildReportKey(auth.stationKey, year, month);
    const existing = await ctx.db
      .query('generalStatsReports')
      .withIndex('by_station_year_month', (q) =>
        q.eq('stationKey', auth.stationKey).eq('year', year).eq('month', month)
      )
      .first();

    const isBayamo = auth.stationKey === RADIO_BAYAMO_STATION_KEY;
    const allowBayamoOfflineCrossActorMerge = Boolean(
      existing && isBayamo && args.isOfflineSync && existing.importedByMode !== auth.mode
    );

    if (existing && !args.confirmReplace && !allowBayamoOfflineCrossActorMerge) {
      return {
        status: 'exists' as const,
        existingId: existing._id,
        stationName: existing.stationName,
        month: existing.month,
        year: existing.year,
        updatedAt: existing.updatedAt,
        importedByUsername: existing.importedByUsername,
      };
    }

    const now = args.clientUpdatedAt || new Date().toISOString();
    const monthLabel = MONTH_NAMES_ES[month - 1] || String(month);

    if (!existing) {
      const docFields = {
        stationKey: auth.stationKey,
        stationName: auth.stationName,
        month,
        year,
        sourceFileName: cleanFileName,
        zones: args.zones,
        topWorks: args.topWorks,
        topAuthors: args.topAuthors,
        topInterpreters: args.topInterpreters,
        topGenres: args.topGenres,
        importedByUserId: user._id,
        importedByUsername: user.username,
        importedByMode: auth.mode,
        lastDeviceId: args.deviceId,
        createdAt: now,
        updatedAt: now,
      };
      const newId = await ctx.db.insert('generalStatsReports', docFields);

      if (isBayamo) {
        await recordBayamoRevision(ctx, {
          entityType: 'general_report',
          entityKey: reportKey,
          versionUpdatedAt: now,
          snapshot: {
            sourceFileName: cleanFileName,
            zones: args.zones,
            topWorks: args.topWorks,
            topAuthors: args.topAuthors,
            topInterpreters: args.topInterpreters,
            topGenres: args.topGenres,
          },
          actorUsername: user.username,
          actorMode: auth.mode,
        });
      }

      await appendAuditLog(
        ctx,
        user._id,
        'stats_general_imported',
        `Importó informe Generales de ${auth.stationName} (${monthLabel} ${year}) desde "${cleanFileName}" — Zonas: ${args.zones.length}, Obras: ${args.topWorks.length}, Autores: ${args.topAuthors.length}, Intérpretes: ${args.topInterpreters.length}, Géneros: ${args.topGenres.length}.`
      );

      const createdDoc = await ctx.db.get(newId);
      return {
        status: 'created' as const,
        id: newId,
        reportKey,
        stationKey: auth.stationKey,
        stationName: auth.stationName,
        month,
        year,
        updatedAt: now,
        conflictsDetected: 0,
        report: createdDoc ? mapGeneralReportRow(createdDoc) : undefined,
      };
    }

    // Check Radio Bayamo-only 3-way merge & conflict handling
    const hasConcurrentOrCrossActorEdit =
      isBayamo &&
      ((Boolean(args.baseUpdatedAt) && args.baseUpdatedAt !== existing.updatedAt) ||
        (!args.baseUpdatedAt && existing.importedByMode !== auth.mode));

    if (hasConcurrentOrCrossActorEdit) {
      const baseSnapshot = await resolveBaseSnapshot<GeneralReportSnapshot>(
        ctx,
        reportKey,
        args.baseUpdatedAt,
        args.baseSnapshotJson
      );

      const mergeResult = mergeBayamoGeneralReport({
        base: baseSnapshot,
        existing: {
          sourceFileName: existing.sourceFileName,
          zones: existing.zones,
          topWorks: existing.topWorks,
          topAuthors: existing.topAuthors,
          topInterpreters: existing.topInterpreters,
          topGenres: existing.topGenres,
        },
        existingActor: {
          mode: existing.importedByMode,
          username: existing.importedByUsername,
          updatedAt: existing.updatedAt,
        },
        incoming: {
          sourceFileName: cleanFileName,
          zones: args.zones,
          topWorks: args.topWorks,
          topAuthors: args.topAuthors,
          topInterpreters: args.topInterpreters,
          topGenres: args.topGenres,
        },
        incomingActor: {
          mode: auth.mode,
          username: user.username,
          updatedAt: now,
        },
      });

      const serverMergeNow = new Date().toISOString();
      if (mergeResult.anyChangeToOfficial) {
        const officialMode =
          existing.importedByMode === 'specialist' || auth.mode === 'specialist'
            ? 'specialist'
            : auth.mode;
        const officialUserId =
          officialMode === 'specialist' && auth.mode !== 'specialist'
            ? existing.importedByUserId
            : user._id;
        const officialUsername =
          officialMode === 'specialist' && auth.mode !== 'specialist'
            ? existing.importedByUsername
            : user.username;

        await ctx.db.patch(existing._id, {
          sourceFileName: mergeResult.merged.sourceFileName,
          zones: mergeResult.merged.zones,
          topWorks: mergeResult.merged.topWorks,
          topAuthors: mergeResult.merged.topAuthors,
          topInterpreters: mergeResult.merged.topInterpreters,
          topGenres: mergeResult.merged.topGenres,
          importedByUserId: officialUserId,
          importedByUsername: officialUsername,
          importedByMode: officialMode,
          lastDeviceId: args.deviceId,
          updatedAt: serverMergeNow,
        });

        await recordBayamoRevision(ctx, {
          entityType: 'general_report',
          entityKey: reportKey,
          versionUpdatedAt: serverMergeNow,
          snapshot: mergeResult.merged,
          actorUsername: officialUsername,
          actorMode: officialMode,
        });
      }

      if (mergeResult.conflicts.length > 0) {
        await upsertBayamoConflicts(ctx, {
          entityType: 'general_report',
          entityKey: reportKey,
          entityLabel: `${auth.stationName} · ${monthLabel} ${year}`,
          conflicts: mergeResult.conflicts,
          now: serverMergeNow,
        });
      }

      await appendAuditLog(
        ctx,
        user._id,
        'stats_general_replaced',
        `Sincronizó cambios Generales de ${auth.stationName} (${monthLabel} ${year})${
          mergeResult.conflicts.length > 0
            ? ` con ${mergeResult.conflicts.length} conflicto(s) en revisión (valor del Especialista conservado como oficial)`
            : ' (fusión automática sin conflictos)'
        }.`
      );

      const refreshed = await ctx.db.get(existing._id);
      return {
        status: 'replaced' as const,
        id: existing._id,
        reportKey,
        stationKey: auth.stationKey,
        stationName: auth.stationName,
        month,
        year,
        updatedAt: refreshed?.updatedAt || existing.updatedAt,
        conflictsDetected: mergeResult.conflicts.length,
        report: refreshed ? mapGeneralReportRow(refreshed) : undefined,
      };
    }

    // Standard single-writer replace (non-Bayamo stations or sequential edit from latest version)
    const docFields = {
      stationKey: auth.stationKey,
      stationName: auth.stationName,
      month,
      year,
      sourceFileName: cleanFileName,
      zones: args.zones,
      topWorks: args.topWorks,
      topAuthors: args.topAuthors,
      topInterpreters: args.topInterpreters,
      topGenres: args.topGenres,
      importedByUserId: user._id,
      importedByUsername: user.username,
      importedByMode: auth.mode,
      lastDeviceId: args.deviceId,
      updatedAt: now,
    };

    await ctx.db.patch(existing._id, docFields);
    if (isBayamo) {
      await recordBayamoRevision(ctx, {
        entityType: 'general_report',
        entityKey: reportKey,
        versionUpdatedAt: now,
        snapshot: {
          sourceFileName: cleanFileName,
          zones: args.zones,
          topWorks: args.topWorks,
          topAuthors: args.topAuthors,
          topInterpreters: args.topInterpreters,
          topGenres: args.topGenres,
        },
        actorUsername: user.username,
        actorMode: auth.mode,
      });
    }

    await appendAuditLog(
      ctx,
      user._id,
      'stats_general_replaced',
      `Reemplazó informe Generales de ${auth.stationName} (${monthLabel} ${year}) desde "${cleanFileName}" — Zonas: ${args.zones.length}, Obras: ${args.topWorks.length}, Autores: ${args.topAuthors.length}, Intérpretes: ${args.topInterpreters.length}, Géneros: ${args.topGenres.length}.`
    );

    const updatedDoc = await ctx.db.get(existing._id);
    return {
      status: 'replaced' as const,
      id: existing._id,
      reportKey,
      stationKey: auth.stationKey,
      stationName: auth.stationName,
      month,
      year,
      updatedAt: now,
      conflictsDetected: 0,
      report: updatedDoc ? mapGeneralReportRow(updatedDoc) : undefined,
    };
  },
});

/**
 * Specialist-only mutation to permanently delete a specific monthly Generales
 * report for a given station, month, and year. Logs the deletion in auditLogs.
 */
export const deleteGeneralStatsReport = mutation({
  args: {
    sessionToken: v.string(),
    stationName: v.string(),
    month: v.number(),
    year: v.number(),
  },
  handler: async (ctx, args) => {
    const { user } = await requireSpecialist(ctx, args.sessionToken);
    const officialStation = resolveOfficialStation(args.stationName);
    if (!officialStation) {
      throw new ConvexError('La emisora indicada no pertenece a las seis emisoras oficiales.');
    }

    const month = Math.trunc(args.month);
    const year = Math.trunc(args.year);
    if (!Number.isFinite(month) || month < 1 || month > 12) {
      throw new ConvexError('El mes del informe debe estar entre 1 y 12.');
    }
    if (!Number.isFinite(year) || year < 2000 || year > 2100) {
      throw new ConvexError('El año del informe no es válido (2000–2100).');
    }

    const stationKey = toStationId(officialStation);
    const reportKey = buildReportKey(stationKey, year, month);
    const existing = await ctx.db
      .query('generalStatsReports')
      .withIndex('by_station_year_month', (q) =>
        q.eq('stationKey', stationKey).eq('year', year).eq('month', month)
      )
      .first();

    if (!existing) {
      return {
        ok: true,
        deleted: false,
        reportKey,
      };
    }

    await ctx.db.delete(existing._id);

    // Close any open conflicts tied to this deleted Bayamo report
    if (stationKey === RADIO_BAYAMO_STATION_KEY) {
      const openConflicts = await ctx.db
        .query('bayamoSyncConflicts')
        .withIndex('by_entity_status', (q) =>
          q.eq('entityKey', reportKey).eq('status', 'pending')
        )
        .collect();
      const now = new Date().toISOString();
      for (const c of openConflicts) {
        await ctx.db.patch(c._id, {
          status: 'resolved',
          resolution: 'keep_specialist',
          resolvedByUsername: user.username,
          resolvedAt: now,
          updatedAt: now,
        });
      }
    }

    const monthLabel = MONTH_NAMES_ES[month - 1] || String(month);
    await appendAuditLog(
      ctx,
      user._id,
      'stats_general_deleted',
      `Eliminó informe Generales de ${officialStation} (${monthLabel} ${year}) — archivo previo: "${existing.sourceFileName}".`
    );

    return {
      ok: true,
      deleted: true,
      reportKey,
      stationName: officialStation,
      month,
      year,
    };
  },
});

const PROVINCIAL_SCOPE_KEY = 'provincial_granma';
const PROVINCIAL_SCOPE_LABEL = 'Sistema de la Radio en Granma';

/**
 * Lists signature validation configs scoped by user permissions.
 * Uses indexed point lookup (`by_scopeKey`) for regular users.
 */
export const listValidationConfigs = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    const { user } = await requireProductionUser(ctx, args.sessionToken);
    const isSpecialistAccount = Boolean(user.isSpecialist && user.role !== 'admin');

    const rows = isSpecialistAccount
      ? await ctx.db.query('statsValidationConfigs').collect()
      : await (async () => {
          const ownOfficial = resolveOfficialStation(user.stationName);
          if (!ownOfficial) return [];
          const ownKey = toStationId(ownOfficial);
          return ctx.db
            .query('statsValidationConfigs')
            .withIndex('by_scopeKey', (q) => q.eq('scopeKey', ownKey))
            .collect();
        })();

    return rows.map((r) => ({
      scopeKey: r.scopeKey,
      scopeLabel: r.scopeLabel,
      specialistName: r.specialistName,
      specialistRole: r.specialistRole,
      programmingChiefName: r.programmingChiefName,
      programmingChiefRole: r.programmingChiefRole,
      updatedByUsername: r.updatedByUsername,
      updatedAt: r.updatedAt,
    }));
  },
});

/**
 * Creates or updates signature validation metadata for either:
 * - 'provincial_granma' ('Sistema de la Radio en Granma') — Specialist only
 * - One of the 6 official stations — that station's user OR Specialist
 * For CMKX Radio Bayamo only, applies 3-way conflict resolution preserving Especialista as official.
 */
export const upsertValidationConfig = mutation({
  args: {
    sessionToken: v.string(),
    scopeKey: v.string(),
    scopeLabel: v.string(),
    mode: v.optional(v.union(v.literal('user'), v.literal('specialist'))),
    specialistName: v.string(),
    specialistRole: v.string(),
    programmingChiefName: v.string(),
    programmingChiefRole: v.string(),
    clientUpdatedAt: v.optional(v.string()),
    baseUpdatedAt: v.optional(v.string()),
    baseSnapshotJson: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user } = await requireProductionUser(ctx, args.sessionToken);
    const isSpecialistAccount = Boolean(user.isSpecialist && user.role !== 'admin');
    const actorMode: 'user' | 'specialist' =
      isSpecialistAccount && args.mode !== 'user' ? 'specialist' : 'user';

    const rawKey = args.scopeKey.trim();
    let canonicalKey: string;
    let canonicalLabel: string;

    if (rawKey === PROVINCIAL_SCOPE_KEY) {
      if (!isSpecialistAccount) {
        throw new ConvexError(
          'Acceso restringido: solo el Especialista puede configurar los datos de validación provinciales.'
        );
      }
      canonicalKey = PROVINCIAL_SCOPE_KEY;
      canonicalLabel = PROVINCIAL_SCOPE_LABEL;
    } else {
      const targetOfficial =
        resolveOfficialStation(args.scopeLabel) ||
        OFFICIAL_STATIONS.find((s) => toStationId(s) === rawKey) ||
        null;
      if (!targetOfficial) {
        throw new ConvexError('La emisora indicada no pertenece a las seis emisoras oficiales.');
      }
      const userOfficial = resolveOfficialStation(user.stationName);
      if (!isSpecialistAccount && (!userOfficial || userOfficial !== targetOfficial)) {
        throw new ConvexError(
          'Solo puedes modificar los datos de validación correspondientes a tu propia emisora.'
        );
      }
      canonicalKey = toStationId(targetOfficial);
      canonicalLabel = targetOfficial;
    }

    const specialistName = args.specialistName.trim().slice(0, 120);
    const specialistRole = (args.specialistRole.trim() || 'Especialista en Música').slice(0, 100);
    const programmingChiefName = args.programmingChiefName.trim().slice(0, 120);
    const programmingChiefRole = (
      args.programmingChiefRole.trim() || 'Jefe de Programación'
    ).slice(0, 100);
    const now = args.clientUpdatedAt || new Date().toISOString();

    const existing = await ctx.db
      .query('statsValidationConfigs')
      .withIndex('by_scopeKey', (q) => q.eq('scopeKey', canonicalKey))
      .first();

    const isBayamo = canonicalKey === RADIO_BAYAMO_STATION_KEY;

    if (
      existing &&
      isBayamo &&
      ((Boolean(args.baseUpdatedAt) && args.baseUpdatedAt !== existing.updatedAt) ||
        (!args.baseUpdatedAt && existing.updatedByUsername !== user.username))
    ) {
      const baseSnapshot = await resolveBaseSnapshot<ValidationConfigSnapshot>(
        ctx,
        canonicalKey,
        args.baseUpdatedAt,
        args.baseSnapshotJson
      );

      const mergeResult = mergeBayamoValidationConfig({
        base: baseSnapshot,
        existing: {
          specialistName: existing.specialistName,
          specialistRole: existing.specialistRole,
          programmingChiefName: existing.programmingChiefName,
          programmingChiefRole: existing.programmingChiefRole,
        },
        existingActor: {
          username: existing.updatedByUsername,
          updatedAt: existing.updatedAt,
          assumeSpecialistIfUnknown: existing.updatedByUsername !== user.username,
        },
        incoming: {
          specialistName,
          specialistRole,
          programmingChiefName,
          programmingChiefRole,
        },
        incomingActor: {
          mode: actorMode,
          username: user.username,
          updatedAt: now,
        },
      });

      const serverMergeNow = new Date().toISOString();
      if (mergeResult.anyChangeToOfficial) {
        const nextOfficialUser =
          actorMode === 'specialist' ? user.username : existing.updatedByUsername;
        const nextOfficialUserId =
          actorMode === 'specialist' ? user._id : existing.updatedByUserId;

        await ctx.db.patch(existing._id, {
          specialistName: mergeResult.merged.specialistName,
          specialistRole: mergeResult.merged.specialistRole,
          programmingChiefName: mergeResult.merged.programmingChiefName,
          programmingChiefRole: mergeResult.merged.programmingChiefRole,
          updatedByUserId: nextOfficialUserId,
          updatedByUsername: nextOfficialUser,
          updatedAt: serverMergeNow,
        });

        await recordBayamoRevision(ctx, {
          entityType: 'validation_config',
          entityKey: canonicalKey,
          versionUpdatedAt: serverMergeNow,
          snapshot: mergeResult.merged,
          actorUsername: nextOfficialUser,
          actorMode,
        });
      }

      if (mergeResult.conflicts.length > 0) {
        await upsertBayamoConflicts(ctx, {
          entityType: 'validation_config',
          entityKey: canonicalKey,
          entityLabel: `Datos de validación · ${canonicalLabel}`,
          conflicts: mergeResult.conflicts,
          now: serverMergeNow,
        });
      }

      await appendAuditLog(
        ctx,
        user._id,
        'stats_validation_updated',
        `Sincronizó datos de validación de "${canonicalLabel}"${
          mergeResult.conflicts.length > 0
            ? ` con ${mergeResult.conflicts.length} conflicto(s) en revisión`
            : ' (fusión automática sin conflictos)'
        }.`
      );

      const refreshed = await ctx.db.get(existing._id);
      return {
        ok: true,
        scopeKey: canonicalKey,
        scopeLabel: canonicalLabel,
        specialistName: refreshed?.specialistName ?? mergeResult.merged.specialistName,
        specialistRole: refreshed?.specialistRole ?? mergeResult.merged.specialistRole,
        programmingChiefName:
          refreshed?.programmingChiefName ?? mergeResult.merged.programmingChiefName,
        programmingChiefRole:
          refreshed?.programmingChiefRole ?? mergeResult.merged.programmingChiefRole,
        updatedByUsername: refreshed?.updatedByUsername ?? existing.updatedByUsername,
        updatedAt: refreshed?.updatedAt ?? existing.updatedAt,
        conflictsDetected: mergeResult.conflicts.length,
      };
    }

    const fields = {
      scopeKey: canonicalKey,
      scopeLabel: canonicalLabel,
      specialistName,
      specialistRole,
      programmingChiefName,
      programmingChiefRole,
      updatedByUserId: user._id,
      updatedByUsername: user.username,
      updatedAt: now,
    };

    if (existing) {
      await ctx.db.patch(existing._id, fields);
    } else {
      await ctx.db.insert('statsValidationConfigs', fields);
    }

    if (isBayamo) {
      await recordBayamoRevision(ctx, {
        entityType: 'validation_config',
        entityKey: canonicalKey,
        versionUpdatedAt: now,
        snapshot: {
          specialistName,
          specialistRole,
          programmingChiefName,
          programmingChiefRole,
        },
        actorUsername: user.username,
        actorMode,
      });
    }

    await appendAuditLog(
      ctx,
      user._id,
      'stats_validation_updated',
      `Actualizó datos de validación de "${canonicalLabel}" — Jefe de Programación: "${programmingChiefName || 'Sin definir'}" (${programmingChiefRole}), Especialista/Coord.: "${specialistName || 'Sin definir'}" (${specialistRole}).`
    );

    return {
      ok: true,
      scopeKey: canonicalKey,
      scopeLabel: canonicalLabel,
      specialistName,
      specialistRole,
      programmingChiefName,
      programmingChiefRole,
      updatedByUsername: user.username,
      updatedAt: now,
      conflictsDetected: 0,
    };
  },
});

/**
 * Lists Radio Bayamo synchronization conflicts (pending + optionally recent resolved).
 * Restricted strictly to CMKX Radio Bayamo Producción user or the Especialista.
 */
export const listBayamoConflicts = query({
  args: {
    sessionToken: v.string(),
    includeResolved: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { user } = await requireProductionUser(ctx, args.sessionToken);
    const isSpecialistAccount = Boolean(user.isSpecialist && user.role !== 'admin');
    const isBayamoUser = resolveOfficialStation(user.stationName) === RADIO_BAYAMO_STATION;

    if (!isSpecialistAccount && !isBayamoUser) {
      return {
        eligible: false as const,
        canResolve: false as const,
        conflicts: [],
      };
    }

    const pendingRows = await ctx.db
      .query('bayamoSyncConflicts')
      .withIndex('by_station_status', (q) =>
        q.eq('stationKey', RADIO_BAYAMO_STATION_KEY).eq('status', 'pending')
      )
      .collect();

    let allRows = pendingRows;
    if (args.includeResolved) {
      const resolvedRows = await ctx.db
        .query('bayamoSyncConflicts')
        .withIndex('by_station_status', (q) =>
          q.eq('stationKey', RADIO_BAYAMO_STATION_KEY).eq('status', 'resolved')
        )
        .collect();
      resolvedRows.sort((a, b) => (b.resolvedAt || b.updatedAt).localeCompare(a.resolvedAt || a.updatedAt));
      allRows = [...pendingRows, ...resolvedRows.slice(0, 15)];
    }

    allRows.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
      if (a.reviewRequested !== b.reviewRequested) return a.reviewRequested ? -1 : 1;
      return (b.updatedAt || '').localeCompare(a.updatedAt || '');
    });

    return {
      eligible: true as const,
      canResolve: isSpecialistAccount,
      conflicts: allRows.map((c) => ({
        id: c._id,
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
      })),
    };
  },
});

/**
 * Idempotent mutation called by Radio Bayamo Producción (or when flushing offline requests)
 * to notify the Especialista that a specific conflict needs resolution.
 */
export const requestBayamoConflictResolution = mutation({
  args: {
    sessionToken: v.string(),
    conflictKey: v.string(),
    requestedAt: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user } = await requireProductionUser(ctx, args.sessionToken);
    const isSpecialistAccount = Boolean(user.isSpecialist && user.role !== 'admin');
    const isBayamoUser = resolveOfficialStation(user.stationName) === RADIO_BAYAMO_STATION;

    if (!isSpecialistAccount && !isBayamoUser) {
      throw new ConvexError('Esta operación solo aplica a CMKX Radio Bayamo.');
    }

    const conflict = await ctx.db
      .query('bayamoSyncConflicts')
      .withIndex('by_conflictKey', (q) => q.eq('conflictKey', args.conflictKey))
      .first();

    if (!conflict) {
      return {
        ok: true,
        alreadyResolved: true,
        alreadyRequested: false,
      };
    }

    if (conflict.status === 'resolved') {
      return {
        ok: true,
        alreadyResolved: true,
        alreadyRequested: conflict.reviewRequested,
      };
    }

    if (conflict.reviewRequested) {
      return {
        ok: true,
        alreadyResolved: false,
        alreadyRequested: true,
        requestedAt: conflict.requestedAt,
      };
    }

    const now = args.requestedAt || new Date().toISOString();
    await ctx.db.patch(conflict._id, {
      reviewRequested: true,
      requestedAt: now,
      requestedByUsername: user.username,
      updatedAt: now,
    });

    await appendAuditLog(
      ctx,
      user._id,
      'bayamo_conflict_requested',
      `Solicitó resolución al Especialista en ${conflict.entityLabel} (${conflict.fieldLabel}).`
    );

    return {
      ok: true,
      alreadyResolved: false,
      alreadyRequested: false,
      requestedAt: now,
    };
  },
});

/**
 * Specialist-only mutation to resolve a single Radio Bayamo conflict.
 * - 'keep_specialist': preserves the current official value of the Especialista.
 * - 'apply_production': patches ONLY the conflicted field on the single official doc
 *   with Producción's proposal without overwriting newer edits to other fields.
 */
export const resolveBayamoConflict = mutation({
  args: {
    sessionToken: v.string(),
    conflictKey: v.string(),
    decision: v.union(v.literal('keep_specialist'), v.literal('apply_production')),
  },
  handler: async (ctx, args) => {
    const { user } = await requireSpecialist(ctx, args.sessionToken);

    const conflict = await ctx.db
      .query('bayamoSyncConflicts')
      .withIndex('by_conflictKey', (q) => q.eq('conflictKey', args.conflictKey))
      .first();

    if (!conflict) {
      throw new ConvexError('El registro de conflicto ya no existe.');
    }

    if (conflict.status === 'resolved') {
      return {
        ok: true,
        alreadyResolved: true,
        resolution: conflict.resolution,
        entityType: conflict.entityType,
        entityKey: conflict.entityKey,
      };
    }

    const now = new Date().toISOString();

    if (args.decision === 'apply_production') {
      if (conflict.entityType === 'general_report') {
        const [, ym] = conflict.entityKey.split('::');
        const [yrStr, moStr] = (ym || '').split('-');
        const year = Number.parseInt(yrStr || '', 10);
        const month = Number.parseInt(moStr || '', 10);
        if (Number.isFinite(year) && Number.isFinite(month)) {
          const doc = await ctx.db
            .query('generalStatsReports')
            .withIndex('by_station_year_month', (q) =>
              q.eq('stationKey', conflict.stationKey).eq('year', year).eq('month', month)
            )
            .first();

          if (doc) {
            const patchedSnapshot = applyGeneralReportConflictResolution(
              {
                sourceFileName: doc.sourceFileName,
                zones: doc.zones,
                topWorks: doc.topWorks,
                topAuthors: doc.topAuthors,
                topInterpreters: doc.topInterpreters,
                topGenres: doc.topGenres,
              },
              conflict.fieldPath,
              conflict.proposedValueJson
            );

            await ctx.db.patch(doc._id, {
              zones: patchedSnapshot.zones,
              topWorks: patchedSnapshot.topWorks,
              topAuthors: patchedSnapshot.topAuthors,
              topInterpreters: patchedSnapshot.topInterpreters,
              topGenres: patchedSnapshot.topGenres,
              updatedAt: now,
            });

            await recordBayamoRevision(ctx, {
              entityType: 'general_report',
              entityKey: conflict.entityKey,
              versionUpdatedAt: now,
              snapshot: patchedSnapshot,
              actorUsername: user.username,
              actorMode: 'resolution',
            });
          }
        }
      } else if (conflict.entityType === 'validation_config') {
        const doc = await ctx.db
          .query('statsValidationConfigs')
          .withIndex('by_scopeKey', (q) => q.eq('scopeKey', conflict.entityKey))
          .first();

        if (doc) {
          const patched = applyValidationConflictResolution(
            {
              specialistName: doc.specialistName,
              specialistRole: doc.specialistRole,
              programmingChiefName: doc.programmingChiefName,
              programmingChiefRole: doc.programmingChiefRole,
            },
            conflict.fieldPath,
            conflict.proposedValueJson
          );

          await ctx.db.patch(doc._id, {
            specialistName: patched.specialistName,
            specialistRole: patched.specialistRole,
            programmingChiefName: patched.programmingChiefName,
            programmingChiefRole: patched.programmingChiefRole,
            updatedByUserId: user._id,
            updatedByUsername: user.username,
            updatedAt: now,
          });

          await recordBayamoRevision(ctx, {
            entityType: 'validation_config',
            entityKey: conflict.entityKey,
            versionUpdatedAt: now,
            snapshot: patched,
            actorUsername: user.username,
            actorMode: 'resolution',
          });
        }
      }
    }

    await ctx.db.patch(conflict._id, {
      status: 'resolved',
      resolution: args.decision,
      resolvedByUsername: user.username,
      resolvedAt: now,
      updatedAt: now,
    });

    const decisionLabel =
      args.decision === 'apply_production'
        ? `Conservó propuesta de Producción ("${conflict.proposedDisplay}")`
        : `Conservó valor oficial del Especialista ("${conflict.officialDisplay}")`;

    await appendAuditLog(
      ctx,
      user._id,
      'bayamo_conflict_resolved',
      `Resolvió conflicto en ${conflict.entityLabel} (${conflict.fieldLabel}): ${decisionLabel}.`
    );

    return {
      ok: true,
      alreadyResolved: false,
      resolution: args.decision,
      entityType: conflict.entityType,
      entityKey: conflict.entityKey,
      updatedAt: now,
    };
  },
});
