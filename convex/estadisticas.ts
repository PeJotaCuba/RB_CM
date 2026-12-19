import { v } from 'convex/values';
import { query } from './_generated/server';
import { requireProductionUser, requireSpecialist } from './lib/auth';
import {
  OFFICIAL_STATIONS,
  normalizeStationKey,
  resolveOfficialStation,
} from './lib/stations';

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
      stationId: normalizeStationKey(stationName).replace(/\s+/g, '_') || 'emisora_principal',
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
      id: normalizeStationKey(name).replace(/\s+/g, '_'),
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
