export const RADIO_BAYAMO_STATION = 'CMKX Radio Bayamo' as const;

export const OFFICIAL_STATIONS = [
  'CMKX Radio Bayamo',
  'CMDF Radio Granma',
  'CMNL Radio Ciudad Monumento',
  'CMNA Radio Portada de la Libertad',
  'CMND Radio Jiguaní',
  'CMNG Radio Sierra Maestra',
] as const;

export type OfficialStationName = (typeof OFFICIAL_STATIONS)[number];

export function normalizeStationKey(name?: string | null): string {
  return (name || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const STATION_KEY_MAP = new Map<string, OfficialStationName>(
  OFFICIAL_STATIONS.map((station) => [normalizeStationKey(station), station])
);

// Legacy alias support for accounts created before callsigns were added
STATION_KEY_MAP.set(normalizeStationKey('Radio Bayamo'), RADIO_BAYAMO_STATION);
STATION_KEY_MAP.set(normalizeStationKey('Radio Granma'), 'CMDF Radio Granma');
STATION_KEY_MAP.set(normalizeStationKey('Radio Ciudad Monumento'), 'CMNL Radio Ciudad Monumento');
STATION_KEY_MAP.set(
  normalizeStationKey('Radio Portada de la Libertad'),
  'CMNA Radio Portada de la Libertad'
);
STATION_KEY_MAP.set(normalizeStationKey('Radio Jiguaní'), 'CMND Radio Jiguaní');
STATION_KEY_MAP.set(normalizeStationKey('Radio Sierra Maestra'), 'CMNG Radio Sierra Maestra');

export function resolveOfficialStation(raw?: string | null): OfficialStationName | null {
  const key = normalizeStationKey(raw);
  if (!key) return null;
  return STATION_KEY_MAP.get(key) ?? null;
}

export function isRadioBayamoStation(raw?: string | null): boolean {
  return resolveOfficialStation(raw) === RADIO_BAYAMO_STATION;
}

export interface StationSlotUserLike {
  _id?: string;
  id?: string;
  username: string;
  role: 'admin' | 'user';
  isSpecialist?: boolean;
  stationName?: string;
  active?: boolean;
}

export interface StationAvailability {
  station: OfficialStationName;
  isBayamo: boolean;
  specialistUser: StationSlotUserLike | null;
  regularUser: StationSlotUserLike | null;
  availableForRegular: boolean;
  availableForSpecialist: boolean;
}

export function getStationAvailabilityMap(
  users: StationSlotUserLike[],
  excludeUserId?: string
): Map<OfficialStationName, StationAvailability> {
  const map = new Map<OfficialStationName, StationAvailability>();
  for (const station of OFFICIAL_STATIONS) {
    map.set(station, {
      station,
      isBayamo: station === RADIO_BAYAMO_STATION,
      specialistUser: null,
      regularUser: null,
      availableForRegular: true,
      availableForSpecialist: station === RADIO_BAYAMO_STATION,
    });
  }

  for (const u of users) {
    const uid = u._id ?? u.id;
    if (excludeUserId && uid === excludeUserId) continue;
    if (u.role !== 'user') continue;
    const official = resolveOfficialStation(u.stationName);
    if (!official) continue;
    const entry = map.get(official);
    if (!entry) continue;
    if (u.isSpecialist) {
      if (!entry.specialistUser) entry.specialistUser = u;
    } else if (!entry.regularUser) {
      entry.regularUser = u;
    }
  }

  const anySpecialistExists = users.some((u) => {
    const uid = u._id ?? u.id;
    if (excludeUserId && uid === excludeUserId) return false;
    return u.role === 'user' && Boolean(u.isSpecialist);
  });

  for (const entry of map.values()) {
    entry.availableForRegular = !entry.regularUser;
    entry.availableForSpecialist = entry.isBayamo && !anySpecialistExists;
  }

  return map;
}
