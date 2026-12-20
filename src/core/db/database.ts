import Dexie, { type EntityTable } from 'dexie';
import type {
  AuditLogEntry,
  AuthUser,
  DeliveryRecord,
  Program,
  RolePermissions,
  SettingEntry,
  SyncQueueEntry,
  WorkspaceUserSettings,
} from '../types';

export interface CachedWorkspace {
  userId: string;
  user: AuthUser;
  programs: Program[];
  deliveries: DeliveryRecord[];
  settings: WorkspaceUserSettings;
  permissions?: RolePermissions;
  lastPulledAt?: string;
  lastSyncAt?: string;
  lastSyncError?: string | null;
  syncedAt: string;
}

export interface CachedGeneralStatsReport {
  reportKey: string; // `${stationKey}::${year}-${MM}`
  stationKey: string;
  stationName: string;
  month: number;
  year: number;
  sourceFileName: string;
  zones: Array<{
    no: string;
    zona: string;
    cantidadObras: number | null;
    porcientoObras: number | null;
    cantidadAutores: number | null;
    porcientoAutores: number | null;
    cantidadInterpretes: number | null;
    porcientoInterpretes: number | null;
  }>;
  topWorks: Array<{
    no: string;
    titulo: string;
    interprete: string;
    nacInterprete: string;
    autor: string;
    nacAutor: string;
    frecuencia: number | null;
  }>;
  topAuthors: Array<{
    no: string;
    autor: string;
    nac: string;
    cantidad: number | null;
    frecuencia: number | null;
  }>;
  topInterpreters: Array<{
    no: string;
    interprete: string;
    nac: string;
    cantidad: number | null;
    frecuencia: number | null;
  }>;
  topGenres: Array<{
    no: string;
    genero: string;
    nac: string;
    cantidad: number | null;
    frecuencia: number | null;
  }>;
  importedByUsername: string;
  importedByMode: 'user' | 'specialist';
  syncStatus: 'synced' | 'pending' | 'error';
  syncError?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GeneralStatsSyncQueueItem {
  reportKey: string;
  stationKey: string;
  stationName?: string;
  month?: number;
  year?: number;
  action?: 'upsert' | 'delete';
  mode: 'user' | 'specialist';
  confirmReplace: boolean;
  queuedOffline?: boolean;
  baseUpdatedAt?: string;
  baseSnapshotJson?: string;
  queuedAt: string;
  attempts?: number;
  lastError?: string | null;
}

export interface CachedValidationConfig {
  scopeKey: string; // 'provincial_granma' OR stationKey
  scopeLabel: string; // 'Sistema de la Radio en Granma' OR official station name
  specialistName: string; // Bottom-right signature
  specialistRole: string; // e.g. 'Especialista en Música' / 'Coordinador Musical'
  programmingChiefName: string; // Bottom-left signature
  programmingChiefRole: string; // Default: 'Jefe de Programación'
  updatedByUsername: string;
  updatedAt: string;
  syncStatus: 'synced' | 'pending' | 'error';
  syncError?: string | null;
  pendingMode?: 'user' | 'specialist';
  baseUpdatedAt?: string;
  baseSnapshotJson?: string;
}

export interface CachedBayamoConflict {
  conflictKey: string;
  stationKey: string;
  entityType: 'general_report' | 'validation_config';
  entityKey: string;
  entityLabel: string;
  fieldPath: string;
  fieldLabel: string;
  officialDisplay: string;
  officialByUsername: string;
  officialUpdatedAt: string;
  proposedDisplay: string;
  proposedByUsername: string;
  proposedUpdatedAt: string;
  reviewRequested: boolean;
  requestedAt?: string;
  requestedByUsername?: string;
  status: 'pending' | 'resolved';
  resolution?: 'keep_specialist' | 'apply_production';
  resolvedByUsername?: string;
  resolvedAt?: string;
  updatedAt: string;
}

export interface BayamoConflictRequestQueueItem {
  conflictKey: string;
  queuedAt: string;
  attempts: number;
  lastError?: string | null;
}

export class SrgMusicaCacheDB extends Dexie {
  settings!: EntityTable<SettingEntry, 'key'>;
  cachedWorkspaces!: EntityTable<CachedWorkspace, 'userId'>;
  syncQueue!: EntityTable<SyncQueueEntry, 'id'>;
  auditLog!: EntityTable<AuditLogEntry, 'id'>;
  generalStatsReports!: EntityTable<CachedGeneralStatsReport, 'reportKey'>;
  generalStatsSyncQueue!: EntityTable<GeneralStatsSyncQueueItem, 'reportKey'>;
  statsValidationConfigs!: EntityTable<CachedValidationConfig, 'scopeKey'>;
  bayamoConflicts!: EntityTable<CachedBayamoConflict, 'conflictKey'>;
  bayamoConflictRequestQueue!: EntityTable<BayamoConflictRequestQueueItem, 'conflictKey'>;

  constructor() {
    super('SrgMusicaDB');

    this.version(1).stores({
      settings: 'key',
      cachedWorkspaces: 'userId, syncedAt',
      auditLog: '++id, action, timestamp',
    });

    this.version(2).stores({
      settings: 'key',
      cachedWorkspaces: 'userId, syncedAt',
      syncQueue: '++id, userId, [userId+entityType+entityKey], updatedAt',
      auditLog: '++id, action, timestamp',
    });

    this.version(3).stores({
      settings: 'key',
      cachedWorkspaces: 'userId, syncedAt',
      syncQueue: '++id, userId, [userId+entityType+entityKey], updatedAt',
      auditLog: '++id, action, timestamp',
      generalStatsReports: 'reportKey, stationKey, [stationKey+year+month], syncStatus, updatedAt',
      generalStatsSyncQueue: 'reportKey, stationKey, queuedAt',
    });

    this.version(4).stores({
      settings: 'key',
      cachedWorkspaces: 'userId, syncedAt',
      syncQueue: '++id, userId, [userId+entityType+entityKey], updatedAt',
      auditLog: '++id, action, timestamp',
      generalStatsReports: 'reportKey, stationKey, [stationKey+year+month], syncStatus, updatedAt',
      generalStatsSyncQueue: 'reportKey, stationKey, queuedAt',
      statsValidationConfigs: 'scopeKey, syncStatus, updatedAt',
    });

    this.version(5).stores({
      settings: 'key',
      cachedWorkspaces: 'userId, syncedAt',
      syncQueue: '++id, userId, [userId+entityType+entityKey], updatedAt',
      auditLog: '++id, action, timestamp',
      generalStatsReports: 'reportKey, stationKey, [stationKey+year+month], syncStatus, updatedAt',
      generalStatsSyncQueue: 'reportKey, stationKey, queuedAt',
      statsValidationConfigs: 'scopeKey, syncStatus, updatedAt',
      bayamoConflicts: 'conflictKey, entityKey, entityType, status, reviewRequested, updatedAt',
      bayamoConflictRequestQueue: 'conflictKey, queuedAt',
    });
  }
}

export const db = new SrgMusicaCacheDB();

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await db.settings.get(key);
  if (!row || row.value === undefined) return fallback;
  return row.value as T;
}

export async function setSetting<T>(key: string, value: T): Promise<void> {
  await db.settings.put({ key, value });
}

export async function saveCachedWorkspace(workspace: CachedWorkspace): Promise<void> {
  await db.cachedWorkspaces.put(workspace);
}

export async function getCachedWorkspace(userId: string): Promise<CachedWorkspace | undefined> {
  return db.cachedWorkspaces.get(userId);
}

export async function logAudit(action: string, details: string): Promise<void> {
  const timestamp = new Date().toISOString();
  await db.auditLog.add({ action, details, timestamp });
  await setSetting('lastModifiedAt', timestamp);
}
