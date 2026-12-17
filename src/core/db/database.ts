import Dexie, { type EntityTable } from 'dexie';
import type {
  AuditLogEntry,
  DeliveryRecord,
  Program,
  SettingEntry,
} from '../types';

export class RadioControlDB extends Dexie {
  settings!: EntityTable<SettingEntry, 'key'>;
  programs!: EntityTable<Program, 'id'>;
  deliveries!: EntityTable<DeliveryRecord, 'id'>;
  auditLog!: EntityTable<AuditLogEntry, 'id'>;

  constructor() {
    super('RadioControlMusicalDB');

    this.version(1).stores({
      settings: 'key',
      programs: '++id, code, name, frequencyType, active, orderIndex, updatedAt',
      deliveries: '++id, &[programId+date], programId, date, status, updatedAt',
      auditLog: '++id, action, timestamp',
    });
  }
}

export const db = new RadioControlDB();

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await db.settings.get(key);
  if (!row || row.value === undefined) return fallback;
  return row.value as T;
}

export async function setSetting<T>(key: string, value: T): Promise<void> {
  await db.settings.put({ key, value });
}

export async function logAudit(action: string, details: string): Promise<void> {
  const timestamp = new Date().toISOString();
  await db.auditLog.add({ action, details, timestamp });
  await setSetting('lastModifiedAt', timestamp);
}
