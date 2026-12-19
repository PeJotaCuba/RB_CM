import { ConvexError, v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { appendAuditLog, requireProductionUser, requireSpecialist } from './lib/auth';
import {
  OFFICIAL_STATIONS,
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
 * Strictly server-verified endpoint for Specialist mode (RB César account flag).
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
 * Lists saved monthly Generales statistics reports scoped strictly by user permissions.
 * - Regular user: only their own station.
 * - Specialist: selected official station (or all stations if omitted).
 * - Admin: rejected.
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

    return rows.map((r) => ({
      id: r._id,
      reportKey: `${r.stationKey}::${r.year}-${String(r.month).padStart(2, '0')}`,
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
    }));
  },
});

/**
 * Inserts or replaces (only when confirmReplace=true) a single monthly Generales report
 * per (station, month, year). Never duplicates and strictly verifies permissions server-side.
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
    deviceId: v.optional(v.string()),
    clientUpdatedAt: v.optional(v.string()),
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

    // Defensive cap against oversized payloads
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
    const existing = await ctx.db
      .query('generalStatsReports')
      .withIndex('by_station_year_month', (q) =>
        q.eq('stationKey', auth.stationKey).eq('year', year).eq('month', month)
      )
      .first();

    if (existing && !args.confirmReplace) {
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

    const monthLabel = MONTH_NAMES_ES[month - 1] || String(month);

    if (existing) {
      await ctx.db.patch(existing._id, docFields);
      await appendAuditLog(
        ctx,
        user._id,
        'stats_general_replaced',
        `Reemplazó informe Generales de ${auth.stationName} (${monthLabel} ${year}) desde "${cleanFileName}" — Zonas: ${args.zones.length}, Obras: ${args.topWorks.length}, Autores: ${args.topAuthors.length}, Intérpretes: ${args.topInterpreters.length}, Géneros: ${args.topGenres.length}.`
      );
      return {
        status: 'replaced' as const,
        id: existing._id,
        reportKey: `${auth.stationKey}::${year}-${String(month).padStart(2, '0')}`,
        stationKey: auth.stationKey,
        stationName: auth.stationName,
        month,
        year,
        updatedAt: now,
      };
    }

    const newId = await ctx.db.insert('generalStatsReports', {
      ...docFields,
      createdAt: now,
    });
    await appendAuditLog(
      ctx,
      user._id,
      'stats_general_imported',
      `Importó informe Generales de ${auth.stationName} (${monthLabel} ${year}) desde "${cleanFileName}" — Zonas: ${args.zones.length}, Obras: ${args.topWorks.length}, Autores: ${args.topAuthors.length}, Intérpretes: ${args.topInterpreters.length}, Géneros: ${args.topGenres.length}.`
    );

    return {
      status: 'created' as const,
      id: newId,
      reportKey: `${auth.stationKey}::${year}-${String(month).padStart(2, '0')}`,
      stationKey: auth.stationKey,
      stationName: auth.stationName,
      month,
      year,
      updatedAt: now,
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
    const reportKey = `${stationKey}::${year}-${String(month).padStart(2, '0')}`;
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
 * Lists signature validation configs scoped by user permissions:
 * - Specialist: provincial config ('Sistema de la Radio en Granma') + all 6 official stations.
 * - Regular station user: only their own station config.
 * - Admin: rejected.
 */
export const listValidationConfigs = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    const { user } = await requireProductionUser(ctx, args.sessionToken);
    const isSpecialistAccount = Boolean(user.isSpecialist && user.role !== 'admin');

    const rows = await ctx.db.query('statsValidationConfigs').collect();
    if (isSpecialistAccount) {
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
    }

    const ownOfficial = resolveOfficialStation(user.stationName);
    if (!ownOfficial) return [];
    const ownKey = toStationId(ownOfficial);
    return rows
      .filter((r) => r.scopeKey === ownKey)
      .map((r) => ({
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
 * Admins are rejected. Logs changes in auditLogs.
 */
export const upsertValidationConfig = mutation({
  args: {
    sessionToken: v.string(),
    scopeKey: v.string(),
    scopeLabel: v.string(),
    specialistName: v.string(),
    specialistRole: v.string(),
    programmingChiefName: v.string(),
    programmingChiefRole: v.string(),
    clientUpdatedAt: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user } = await requireProductionUser(ctx, args.sessionToken);
    const isSpecialistAccount = Boolean(user.isSpecialist && user.role !== 'admin');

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
    };
  },
});
