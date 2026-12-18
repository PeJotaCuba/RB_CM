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

export class SrgMusicaCacheDB extends Dexie {
  settings!: EntityTable<SettingEntry, 'key'>;
  cachedWorkspaces!: EntityTable<CachedWorkspace, 'userId'>;
  syncQueue!: EntityTable<SyncQueueEntry, 'id'>;
  auditLog!: EntityTable<AuditLogEntry, 'id'>;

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
