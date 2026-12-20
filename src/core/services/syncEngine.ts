import { api } from '../../../convex/_generated/api';
import {
  db,
  getCachedWorkspace,
  saveCachedWorkspace,
  setSetting,
} from '../db/database';
import type {
  AuthUser,
  DeliveryRecord,
  DeliveryStatus,
  FrequencyType,
  Program,
  RolePermissions,
  SyncQueueEntry,
  SyncStatusState,
  WorkspaceUserSettings,
} from '../types';
import { DEFAULT_USER_ROLE_PERMISSIONS } from '../types';
import { scheduleAutoBackup } from './autoBackupService';
import { convexClient } from './convexClient';
import { generateUuid, getOrCreateDeviceDescriptor } from './deviceIdentity';

type WorkspaceListener = (snapshot: {
  programs: Program[];
  deliveries: DeliveryRecord[];
  settings: WorkspaceUserSettings;
  permissions: RolePermissions;
}) => void;

type SyncStatusListener = (status: SyncStatusState) => void;
type DeviceRevokedListener = () => void;

const DEFAULT_SYNC_DEBOUNCE_MS = 2500;
const PASSIVE_PULL_COOLDOWN_MS = 45_000;

let activeUser: AuthUser | null = null;
let activeSessionToken = '';
let activePermissions: RolePermissions = DEFAULT_USER_ROLE_PERMISSIONS;
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let isFlushing = false;
let rerunFlush = false;
let lastAttemptedFlushAt = 0;
let consecutiveFailures = 0;

let currentSyncStatus: SyncStatusState = {
  phase: 'idle',
  pendingCount: 0,
  lastSyncAt: null,
  lastError: null,
};

let memoryPrograms: Program[] = [];
let memoryDeliveries: DeliveryRecord[] = [];
let memorySettings: WorkspaceUserSettings = {
  stationName: 'SRG Música',
  theme: 'light',
  onboardingCompleted: false,
  mondayAckWeek: '',
  lastBackupAt: '',
  updatedAt: new Date(0).toISOString(),
};

const workspaceListeners = new Set<WorkspaceListener>();
const syncStatusListeners = new Set<SyncStatusListener>();
const revokedListeners = new Set<DeviceRevokedListener>();

function emitWorkspace(): void {
  const activePrograms = memoryPrograms
    .filter((p) => !p.deletedAt)
    .sort((a, b) => (a.orderIndex || 0) - (b.orderIndex || 0));
  const activeDeliveries = memoryDeliveries.filter((d) => !d.deletedAt);

  for (const listener of workspaceListeners) {
    listener({
      programs: activePrograms,
      deliveries: activeDeliveries,
      settings: memorySettings,
      permissions: activePermissions,
    });
  }
}

function emitSyncStatus(patch?: Partial<SyncStatusState>): void {
  if (patch) {
    currentSyncStatus = { ...currentSyncStatus, ...patch };
  }
  for (const listener of syncStatusListeners) {
    listener(currentSyncStatus);
  }
}

export function subscribeWorkspace(listener: WorkspaceListener): () => void {
  workspaceListeners.add(listener);
  return () => workspaceListeners.delete(listener);
}

export function subscribeSyncStatus(listener: SyncStatusListener): () => void {
  syncStatusListeners.add(listener);
  listener(currentSyncStatus);
  return () => syncStatusListeners.delete(listener);
}

export function subscribeDeviceRevoked(listener: DeviceRevokedListener): () => void {
  revokedListeners.add(listener);
  return () => revokedListeners.delete(listener);
}

export function getSyncStatus(): SyncStatusState {
  return currentSyncStatus;
}

export function getMemoryWorkspace() {
  return {
    programs: memoryPrograms.filter((p) => !p.deletedAt),
    deliveries: memoryDeliveries.filter((d) => !d.deletedAt),
    settings: memorySettings,
    permissions: activePermissions,
  };
}

export function configureSyncContext(params: {
  user: AuthUser | null;
  sessionToken: string;
  permissions?: RolePermissions;
}): void {
  activeUser = params.user;
  activeSessionToken = params.sessionToken;
  if (params.permissions) {
    activePermissions = params.permissions;
  }
}

export async function hydrateWorkspaceFromCache(user: AuthUser): Promise<{
  programs: Program[];
  deliveries: DeliveryRecord[];
  settings: WorkspaceUserSettings;
  permissions: RolePermissions;
  pendingCount: number;
  lastSyncAt: string | null;
}> {
  const cached = await getCachedWorkspace(user.id);
  const pendingCount = await db.syncQueue.where('userId').equals(user.id).count();

  memoryPrograms = cached?.programs ? [...cached.programs] : [];
  memoryDeliveries = cached?.deliveries ? [...cached.deliveries] : [];
  memorySettings = cached?.settings || {
    stationName: user.stationName || 'SRG Música',
    theme: 'light',
    onboardingCompleted: false,
    mondayAckWeek: '',
    lastBackupAt: '',
    updatedAt: new Date(0).toISOString(),
  };
  activePermissions = cached?.permissions || activePermissions || DEFAULT_USER_ROLE_PERMISSIONS;

  emitWorkspace();
  emitSyncStatus({
    phase:
      typeof navigator !== 'undefined' && !navigator.onLine
        ? 'offline'
        : pendingCount > 0
          ? 'idle'
          : 'synced',
    pendingCount,
    lastSyncAt: cached?.lastSyncAt || null,
    lastError: cached?.lastSyncError || null,
  });

  return {
    programs: memoryPrograms.filter((p) => !p.deletedAt),
    deliveries: memoryDeliveries.filter((d) => !d.deletedAt),
    settings: memorySettings,
    permissions: activePermissions,
    pendingCount,
    lastSyncAt: cached?.lastSyncAt || null,
  };
}

async function persistMemoryAndMarkModified(): Promise<void> {
  if (!activeUser) return;
  const now = new Date().toISOString();
  const prev = await getCachedWorkspace(activeUser.id);
  await saveCachedWorkspace({
    userId: activeUser.id,
    user: activeUser,
    programs: memoryPrograms,
    deliveries: memoryDeliveries,
    settings: memorySettings,
    permissions: activePermissions,
    lastPulledAt: prev?.lastPulledAt,
    lastSyncAt: prev?.lastSyncAt,
    lastSyncError: prev?.lastSyncError,
    syncedAt: now,
  });
  await setSetting('lastModifiedAt', now);
  emitWorkspace();
  scheduleAutoBackup(900);
}

async function upsertQueueEntriesBatch(
  entries: Array<Omit<SyncQueueEntry, 'id' | 'attempts'>>
): Promise<void> {
  if (entries.length === 0) return;
  const userId = entries[0].userId;

  await db.transaction('rw', db.syncQueue, async () => {
    for (const entry of entries) {
      const existing = await db.syncQueue
        .where('[userId+entityType+entityKey]')
        .equals([entry.userId, entry.entityType, entry.entityKey])
        .first();

      if (existing?.id) {
        await db.syncQueue.update(existing.id, {
          op: entry.op,
          payload: entry.payload,
          updatedAt: entry.updatedAt,
          deviceId: entry.deviceId,
          attempts: 0,
          lastError: undefined,
        });
      } else {
        await db.syncQueue.add({
          ...entry,
          attempts: 0,
        });
      }
    }
  });

  const pendingCount = await db.syncQueue.where('userId').equals(userId).count();
  emitSyncStatus({
    pendingCount,
    phase:
      typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : currentSyncStatus.phase,
  });
}

async function upsertQueueEntry(entry: Omit<SyncQueueEntry, 'id' | 'attempts'>): Promise<void> {
  await upsertQueueEntriesBatch([entry]);
}

function scheduleFlush(delayMs = DEFAULT_SYNC_DEBOUNCE_MS): void {
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    void flushSyncNow({ force: true });
  }, delayMs);
}

export function hasPendingProductionTimer(): boolean {
  return syncTimer !== null;
}

/** Generate a monotonic ISO timestamp so rapid edits on the same device always beat prior ones */
function nextTimestamp(prev?: string): string {
  const nowMs = Date.now();
  const prevMs = prev ? Date.parse(prev) : 0;
  const safeMs = Number.isFinite(prevMs) && prevMs >= nowMs ? prevMs + 1 : nowMs;
  return new Date(safeMs).toISOString();
}

export async function localUpsertProgram(input: {
  id?: string;
  code: string;
  name: string;
  frequencyType: FrequencyType;
  daysOfWeek: number[];
  isSpecial: boolean;
  scheduleTime?: string;
  responsible?: string;
  notes?: string;
  active: boolean;
}): Promise<Program> {
  if (!activeUser || activeUser.role === 'admin') {
    throw new Error('Solo cuentas de producción pueden modificar programas.');
  }
  const device = getOrCreateDeviceDescriptor();
  const existingIdx = input.id
    ? memoryPrograms.findIndex((p) => p.id === input.id || p.clientId === input.id)
    : -1;
  const existing = existingIdx >= 0 ? memoryPrograms[existingIdx] : undefined;
  const sharedId = existing?.clientId || existing?.id || input.id || generateUuid();
  const now = nextTimestamp(existing?.updatedAt);

  const maxOrder = memoryPrograms.reduce(
    (acc, p) => (p.deletedAt ? acc : Math.max(acc, p.orderIndex || 0)),
    0
  );
  const orderIndex = existing ? existing.orderIndex : maxOrder + 1;

  const updatedProgram: Program = {
    id: sharedId,
    clientId: sharedId,
    code: input.code.trim() || existing?.code || `PRG-${String(orderIndex).padStart(3, '0')}`,
    name: input.name.trim(),
    frequencyType: input.frequencyType,
    daysOfWeek: [...input.daysOfWeek],
    isSpecial: input.isSpecial,
    scheduleTime: (input.scheduleTime || '').trim(),
    responsible: (input.responsible || '').trim(),
    notes: (input.notes || '').trim(),
    active: input.active,
    orderIndex,
    deletedAt: undefined,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  if (existingIdx >= 0) {
    memoryPrograms = memoryPrograms.map((p, idx) => (idx === existingIdx ? updatedProgram : p));
  } else {
    memoryPrograms = [...memoryPrograms, updatedProgram];
  }

  await persistMemoryAndMarkModified();
  await upsertQueueEntry({
    userId: activeUser.id,
    entityType: 'program',
    entityKey: sharedId,
    op: 'upsert',
    payload: {
      clientId: sharedId,
      code: updatedProgram.code,
      name: updatedProgram.name,
      frequencyType: updatedProgram.frequencyType,
      daysOfWeek: updatedProgram.daysOfWeek,
      isSpecial: updatedProgram.isSpecial,
      scheduleTime: updatedProgram.scheduleTime,
      responsible: updatedProgram.responsible,
      notes: updatedProgram.notes,
      active: updatedProgram.active,
      orderIndex: updatedProgram.orderIndex,
      createdAt: updatedProgram.createdAt,
      updatedAt: updatedProgram.updatedAt,
    },
    updatedAt: now,
    deviceId: device.deviceId,
  });

  scheduleFlush();
  return updatedProgram;
}

export async function localBulkImportPrograms(
  items: Array<{
    existingId?: string;
    name: string;
    frequencyType: FrequencyType;
    daysOfWeek: number[];
    isSpecial: boolean;
  }>
): Promise<{ added: number; updated: number }> {
  if (!activeUser || activeUser.role === 'admin') {
    throw new Error('Solo cuentas de producción pueden modificar programas.');
  }
  if (items.length === 0) {
    return { added: 0, updated: 0 };
  }

  const device = getOrCreateDeviceDescriptor();
  const nextList = [...memoryPrograms];
  let maxOrder = nextList.reduce(
    (acc, p) => (p.deletedAt ? acc : Math.max(acc, p.orderIndex || 0)),
    0
  );

  const queueEntries: Array<Omit<SyncQueueEntry, 'id' | 'attempts'>> = [];
  let added = 0;
  let updated = 0;
  let lastTs = '';

  for (const item of items) {
    const cleanName = item.name.trim();
    if (!cleanName) continue;

    const existingIdx = item.existingId
      ? nextList.findIndex(
          (p) => !p.deletedAt && (p.id === item.existingId || p.clientId === item.existingId)
        )
      : -1;
    const existing = existingIdx >= 0 ? nextList[existingIdx] : undefined;

    const ts = nextTimestamp(
      existing?.updatedAt && existing.updatedAt > lastTs ? existing.updatedAt : lastTs || undefined
    );
    lastTs = ts;

    if (existing) {
      const sharedId = existing.clientId || existing.id || generateUuid();
      const updatedProgram: Program = {
        ...existing,
        id: sharedId,
        clientId: sharedId,
        name: cleanName,
        frequencyType: item.frequencyType,
        daysOfWeek: item.isSpecial ? [] : [...item.daysOfWeek],
        isSpecial: item.isSpecial,
        active: true,
        deletedAt: undefined,
        updatedAt: ts,
      };
      nextList[existingIdx] = updatedProgram;
      queueEntries.push({
        userId: activeUser.id,
        entityType: 'program',
        entityKey: sharedId,
        op: 'upsert',
        payload: {
          clientId: sharedId,
          code: updatedProgram.code,
          name: updatedProgram.name,
          frequencyType: updatedProgram.frequencyType,
          daysOfWeek: updatedProgram.daysOfWeek,
          isSpecial: updatedProgram.isSpecial,
          scheduleTime: updatedProgram.scheduleTime || '',
          responsible: updatedProgram.responsible || '',
          notes: updatedProgram.notes || '',
          active: updatedProgram.active,
          orderIndex: updatedProgram.orderIndex,
          createdAt: updatedProgram.createdAt,
          updatedAt: updatedProgram.updatedAt,
        },
        updatedAt: ts,
        deviceId: device.deviceId,
      });
      updated += 1;
    } else {
      maxOrder += 1;
      const sharedId = generateUuid();
      const createdProgram: Program = {
        id: sharedId,
        clientId: sharedId,
        code: `PRG-${String(maxOrder).padStart(3, '0')}`,
        name: cleanName,
        frequencyType: item.frequencyType,
        daysOfWeek: item.isSpecial ? [] : [...item.daysOfWeek],
        isSpecial: item.isSpecial,
        scheduleTime: '',
        responsible: '',
        notes: '',
        active: true,
        orderIndex: maxOrder,
        deletedAt: undefined,
        createdAt: ts,
        updatedAt: ts,
      };
      nextList.push(createdProgram);
      queueEntries.push({
        userId: activeUser.id,
        entityType: 'program',
        entityKey: sharedId,
        op: 'upsert',
        payload: {
          clientId: sharedId,
          code: createdProgram.code,
          name: createdProgram.name,
          frequencyType: createdProgram.frequencyType,
          daysOfWeek: createdProgram.daysOfWeek,
          isSpecial: createdProgram.isSpecial,
          scheduleTime: '',
          responsible: '',
          notes: '',
          active: true,
          orderIndex: createdProgram.orderIndex,
          createdAt: createdProgram.createdAt,
          updatedAt: createdProgram.updatedAt,
        },
        updatedAt: ts,
        deviceId: device.deviceId,
      });
      added += 1;
    }
  }

  if (queueEntries.length === 0) {
    return { added: 0, updated: 0 };
  }

  memoryPrograms = nextList;
  await persistMemoryAndMarkModified();
  await upsertQueueEntriesBatch(queueEntries);
  scheduleFlush(250);
  return { added, updated };
}

export async function localSwapProgramOrder(firstId: string, secondId: string): Promise<void> {
  if (!activeUser || activeUser.role === 'admin') return;
  const first = memoryPrograms.find((p) => p.id === firstId || p.clientId === firstId);
  const second = memoryPrograms.find((p) => p.id === secondId || p.clientId === secondId);
  if (!first || !second) return;

  const device = getOrCreateDeviceDescriptor();
  const orderA = first.orderIndex;
  const orderB = second.orderIndex;
  const tsA = nextTimestamp(first.updatedAt);
  const tsB = nextTimestamp(second.updatedAt);

  const nextA: Program = { ...first, orderIndex: orderB, updatedAt: tsA };
  const nextB: Program = { ...second, orderIndex: orderA, updatedAt: tsB };

  memoryPrograms = memoryPrograms.map((p) =>
    p.clientId === first.clientId || p.id === first.id
      ? nextA
      : p.clientId === second.clientId || p.id === second.id
        ? nextB
        : p
  );

  await persistMemoryAndMarkModified();
  await upsertQueueEntriesBatch(
    [nextA, nextB].map((item) => {
      const cid = item.clientId || item.id!;
      return {
        userId: activeUser!.id,
        entityType: 'program' as const,
        entityKey: cid,
        op: 'upsert' as const,
        payload: {
          clientId: cid,
          code: item.code,
          name: item.name,
          frequencyType: item.frequencyType,
          daysOfWeek: item.daysOfWeek,
          isSpecial: item.isSpecial,
          scheduleTime: item.scheduleTime || '',
          responsible: item.responsible || '',
          notes: item.notes || '',
          active: item.active,
          orderIndex: item.orderIndex,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
        },
        updatedAt: item.updatedAt,
        deviceId: device.deviceId,
      };
    })
  );

  scheduleFlush();
}

export async function localDeleteProgram(programId: string): Promise<void> {
  if (!activeUser || activeUser.role === 'admin') return;
  const target = memoryPrograms.find((p) => p.id === programId || p.clientId === programId);
  if (!target) return;

  const device = getOrCreateDeviceDescriptor();
  const cid = target.clientId || target.id || programId;
  const now = nextTimestamp(target.updatedAt);

  const tombstonedProgram: Program = {
    ...target,
    deletedAt: now,
    updatedAt: now,
  };
  memoryPrograms = memoryPrograms.map((p) =>
    p.id === target.id || p.clientId === cid ? tombstonedProgram : p
  );

  const batchEntries: Array<Omit<SyncQueueEntry, 'id' | 'attempts'>> = [
    {
      userId: activeUser.id,
      entityType: 'program',
      entityKey: cid,
      op: 'delete',
      payload: {
        clientId: cid,
        code: target.code,
        name: target.name,
        frequencyType: target.frequencyType,
        daysOfWeek: target.daysOfWeek,
        isSpecial: target.isSpecial,
        scheduleTime: target.scheduleTime || '',
        responsible: target.responsible || '',
        notes: target.notes || '',
        active: false,
        orderIndex: target.orderIndex,
        createdAt: target.createdAt,
        updatedAt: now,
        deletedAt: now,
      },
      updatedAt: now,
      deviceId: device.deviceId,
    },
  ];

  // Also tombstone deliveries associated with this program in a single memory & Dexie batch
  const relatedDeliveries = memoryDeliveries.filter(
    (d) => (d.programClientId === cid || d.programId === cid) && !d.deletedAt
  );
  if (relatedDeliveries.length > 0) {
    const nextDeliveriesMap = new Map<string, string>();
    for (const del of relatedDeliveries) {
      const delKey = `${cid}__${del.date}`;
      const dTs = nextTimestamp(del.updatedAt);
      nextDeliveriesMap.set(delKey, dTs);
      batchEntries.push({
        userId: activeUser.id,
        entityType: 'delivery',
        entityKey: delKey,
        op: 'delete',
        payload: {
          clientId: delKey,
          programClientId: cid,
          date: del.date,
          status: del.status,
          note: del.note || '',
          updatedAt: dTs,
          deletedAt: dTs,
        },
        updatedAt: dTs,
        deviceId: device.deviceId,
      });
    }
    memoryDeliveries = memoryDeliveries.map((d) => {
      if (d.programClientId === cid || d.programId === cid) {
        const delKey = `${cid}__${d.date}`;
        const dTs = nextDeliveriesMap.get(delKey) || nextTimestamp(d.updatedAt);
        return { ...d, deletedAt: dTs, updatedAt: dTs };
      }
      return d;
    });
  }

  await persistMemoryAndMarkModified();
  await upsertQueueEntriesBatch(batchEntries);
  scheduleFlush();
}

function buildDeliveryMutation(
  programId: string,
  date: string,
  status: DeliveryStatus | null,
  note: string | undefined,
  deviceId: string,
  userId: string,
  deliveriesList: DeliveryRecord[],
  deliveriesIdxByKey: Map<string, number>
): {
  nextRecord: DeliveryRecord;
  existingIdx: number;
  queueEntry: Omit<SyncQueueEntry, 'id' | 'attempts'>;
} {
  const prog = memoryPrograms.find((p) => p.id === programId || p.clientId === programId);
  const progClientId = prog?.clientId || prog?.id || programId;
  const naturalKey = `${progClientId}__${date}`;
  const existingIdx = deliveriesIdxByKey.get(naturalKey) ?? -1;
  const existing = existingIdx >= 0 ? deliveriesList[existingIdx] : undefined;
  const now = nextTimestamp(existing?.updatedAt);
  const cleanNote = note !== undefined ? note.trim() : existing?.note || '';

  if (status === null) {
    const tombstone: DeliveryRecord = {
      id: naturalKey,
      clientId: naturalKey,
      programId: progClientId,
      programClientId: progClientId,
      date,
      status: existing?.status || 'pending',
      note: '',
      deletedAt: now,
      updatedAt: now,
    };
    return {
      nextRecord: tombstone,
      existingIdx,
      queueEntry: {
        userId,
        entityType: 'delivery',
        entityKey: naturalKey,
        op: 'delete',
        payload: {
          clientId: naturalKey,
          programClientId: progClientId,
          date,
          status: tombstone.status,
          note: '',
          updatedAt: now,
          deletedAt: now,
        },
        updatedAt: now,
        deviceId,
      },
    };
  }

  const record: DeliveryRecord = {
    id: naturalKey,
    clientId: naturalKey,
    programId: progClientId,
    programClientId: progClientId,
    date,
    status,
    note: cleanNote,
    deletedAt: undefined,
    updatedAt: now,
  };
  return {
    nextRecord: record,
    existingIdx,
    queueEntry: {
      userId,
      entityType: 'delivery',
      entityKey: naturalKey,
      op: 'upsert',
      payload: {
        clientId: naturalKey,
        programClientId: progClientId,
        date,
        status,
        note: cleanNote,
        updatedAt: now,
      },
      updatedAt: now,
      deviceId,
    },
  };
}

export async function localSetDeliveryStatus(
  programId: string,
  date: string,
  status: DeliveryStatus | null,
  note?: string
): Promise<void> {
  if (!activeUser || activeUser.role === 'admin') {
    throw new Error('Solo cuentas de producción pueden registrar entregas.');
  }
  const device = getOrCreateDeviceDescriptor();
  const prog = memoryPrograms.find((p) => p.id === programId || p.clientId === programId);
  const progClientId = prog?.clientId || prog?.id || programId;
  const naturalKey = `${progClientId}__${date}`;
  const idxMap = new Map<string, number>();
  const existingIdx = memoryDeliveries.findIndex(
    (d) =>
      (d.programClientId === progClientId || d.programId === progClientId) && d.date === date
  );
  if (existingIdx >= 0) idxMap.set(naturalKey, existingIdx);

  const built = buildDeliveryMutation(
    programId,
    date,
    status,
    note,
    device.deviceId,
    activeUser.id,
    memoryDeliveries,
    idxMap
  );

  if (built.existingIdx >= 0) {
    memoryDeliveries = memoryDeliveries.map((d, i) =>
      i === built.existingIdx ? built.nextRecord : d
    );
  } else {
    memoryDeliveries = [...memoryDeliveries, built.nextRecord];
  }

  await persistMemoryAndMarkModified();
  await upsertQueueEntry(built.queueEntry);
  scheduleFlush();
}

export async function localBulkSetDeliveries(
  programIds: string[],
  date: string,
  status: DeliveryStatus | null
): Promise<void> {
  if (!activeUser || activeUser.role === 'admin' || programIds.length === 0) return;
  const device = getOrCreateDeviceDescriptor();
  const nextList = [...memoryDeliveries];
  const idxMap = new Map<string, number>();
  nextList.forEach((d, i) => {
    idxMap.set(`${d.programClientId || d.programId}__${d.date}`, i);
  });

  const queueEntries: Array<Omit<SyncQueueEntry, 'id' | 'attempts'>> = [];
  for (const pid of programIds) {
    const built = buildDeliveryMutation(
      pid,
      date,
      status,
      undefined,
      device.deviceId,
      activeUser.id,
      nextList,
      idxMap
    );
    if (built.existingIdx >= 0) {
      nextList[built.existingIdx] = built.nextRecord;
    } else {
      const key = `${built.nextRecord.programClientId || built.nextRecord.programId}__${date}`;
      idxMap.set(key, nextList.length);
      nextList.push(built.nextRecord);
    }
    queueEntries.push(built.queueEntry);
  }

  memoryDeliveries = nextList;
  await persistMemoryAndMarkModified();
  await upsertQueueEntriesBatch(queueEntries);
  scheduleFlush();
}

export async function localClearAllDeliveries(): Promise<number> {
  if (!activeUser || activeUser.role === 'admin') return 0;
  const active = memoryDeliveries.filter((d) => !d.deletedAt);
  if (active.length === 0) return 0;

  const device = getOrCreateDeviceDescriptor();
  const nextList = [...memoryDeliveries];
  const idxMap = new Map<string, number>();
  nextList.forEach((d, i) => {
    idxMap.set(`${d.programClientId || d.programId}__${d.date}`, i);
  });

  const queueEntries: Array<Omit<SyncQueueEntry, 'id' | 'attempts'>> = [];
  for (const d of active) {
    const pid = d.programClientId || d.programId;
    const built = buildDeliveryMutation(
      pid,
      d.date,
      null,
      '',
      device.deviceId,
      activeUser.id,
      nextList,
      idxMap
    );
    if (built.existingIdx >= 0) {
      nextList[built.existingIdx] = built.nextRecord;
    }
    queueEntries.push(built.queueEntry);
  }

  memoryDeliveries = nextList;
  await persistMemoryAndMarkModified();
  await upsertQueueEntriesBatch(queueEntries);
  scheduleFlush();
  return active.length;
}

export async function localUpdateSettings(patch: Partial<WorkspaceUserSettings>): Promise<void> {
  if (!activeUser || activeUser.role === 'admin') return;
  const device = getOrCreateDeviceDescriptor();
  const now = nextTimestamp(memorySettings.updatedAt);

  memorySettings = {
    ...memorySettings,
    ...patch,
    updatedAt: now,
  };

  await persistMemoryAndMarkModified();
  await upsertQueueEntry({
    userId: activeUser.id,
    entityType: 'settings',
    entityKey: 'user_settings',
    op: 'upsert',
    payload: {
      stationName: memorySettings.stationName,
      theme: memorySettings.theme,
      onboardingCompleted: memorySettings.onboardingCompleted,
      mondayAckWeek: memorySettings.mondayAckWeek || undefined,
      lastBackupAt: memorySettings.lastBackupAt || undefined,
      updatedAt: now,
    },
    updatedAt: now,
    deviceId: device.deviceId,
  });

  scheduleFlush();
}

export async function flushSyncNow(options?: { force?: boolean }): Promise<{
  ok: boolean;
  revoked?: boolean;
  error?: string;
}> {
  if (!activeUser || activeUser.role === 'admin' || !activeSessionToken || !convexClient) {
    return { ok: false };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const pendingCount = await db.syncQueue.where('userId').equals(activeUser.id).count();
    emitSyncStatus({ phase: 'offline', pendingCount });
    return { ok: false, error: 'Sin conexión a internet' };
  }

  const pendingPreCount = await db.syncQueue.where('userId').equals(activeUser.id).count();
  const elapsedMs = Date.now() - lastAttemptedFlushAt;

  // Throttle passive empty pulls (e.g. frequent window focus/visibility) when queue is empty
  if (!options?.force && pendingPreCount === 0 && elapsedMs < PASSIVE_PULL_COOLDOWN_MS) {
    return { ok: true };
  }

  // Respect exponential backoff on background retries when previous flush failed
  if (!options?.force && consecutiveFailures > 0) {
    const backoffMs = Math.min(120_000, 10_000 * 2 ** (consecutiveFailures - 1));
    if (elapsedMs < backoffMs) {
      return { ok: false };
    }
  }

  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }

  if (isFlushing) {
    rerunFlush = true;
    return { ok: true };
  }

  isFlushing = true;
  lastAttemptedFlushAt = Date.now();
  const currentUser = activeUser;
  const device = getOrCreateDeviceDescriptor();
  let finalResult: { ok: boolean; revoked?: boolean; error?: string } = { ok: true };

  try {
    do {
      rerunFlush = false;
      const pendingItems = await db.syncQueue.where('userId').equals(currentUser.id).toArray();
      emitSyncStatus({ phase: 'syncing', pendingCount: pendingItems.length, lastError: null });

      const cached = await getCachedWorkspace(currentUser.id);
      const programsPayload = pendingItems
        .filter((q) => q.entityType === 'program')
        .map((q) => q.payload as {
          clientId: string;
          code: string;
          name: string;
          frequencyType: FrequencyType;
          daysOfWeek: number[];
          isSpecial: boolean;
          scheduleTime?: string;
          responsible?: string;
          notes?: string;
          active: boolean;
          orderIndex: number;
          createdAt: string;
          updatedAt: string;
          deletedAt?: string;
        });

      const deliveriesPayload = pendingItems
        .filter((q) => q.entityType === 'delivery')
        .map((q) => q.payload as {
          clientId: string;
          programClientId: string;
          date: string;
          status: DeliveryStatus;
          note?: string;
          updatedAt: string;
          deletedAt?: string;
        });

      const settingsItem = pendingItems.find((q) => q.entityType === 'settings');
      const settingsPayload = settingsItem?.payload as
        | {
            stationName?: string;
            theme?: 'light' | 'dark' | 'system';
            onboardingCompleted?: boolean;
            mondayAckWeek?: string;
            lastBackupAt?: string;
            updatedAt: string;
          }
        | undefined;

      const res = await convexClient.mutation(api.sync.syncBatch, {
        sessionToken: activeSessionToken,
        deviceId: device.deviceId,
        lastPulledAt: cached?.lastPulledAt,
        programs: programsPayload,
        deliveries: deliveriesPayload,
        settings: settingsPayload,
      });

      consecutiveFailures = 0;

      // Remove only queue items that weren't modified again while the request was in flight
      const stillPendingKeys = new Set<string>();
      await db.transaction('rw', db.syncQueue, async () => {
        for (const item of pendingItems) {
          if (!item.id) continue;
          const fresh = await db.syncQueue.get(item.id);
          if (fresh && fresh.updatedAt <= item.updatedAt) {
            await db.syncQueue.delete(item.id);
          } else if (fresh) {
            stillPendingKeys.add(`${fresh.entityType}:${fresh.entityKey}`);
          }
        }
      });

      // Merge pulled delta into memory without clobbering still-pending newer local edits
      const progMap = new Map<string, Program>();
      for (const p of memoryPrograms) {
        progMap.set(p.clientId || p.id || '', p);
      }
      for (const remoteProg of res.delta.programs as Program[]) {
        const cid = remoteProg.clientId || remoteProg.id || '';
        if (!cid) continue;
        if (stillPendingKeys.has(`program:${cid}`)) continue;
        const local = progMap.get(cid);
        if (!local || (remoteProg.updatedAt || '') >= (local.updatedAt || '')) {
          progMap.set(cid, remoteProg);
        }
      }
      memoryPrograms = Array.from(progMap.values());

      const delMap = new Map<string, DeliveryRecord>();
      for (const d of memoryDeliveries) {
        const key = `${d.programClientId || d.programId}__${d.date}`;
        delMap.set(key, d);
      }
      for (const remoteDel of res.delta.deliveries as DeliveryRecord[]) {
        const key = `${remoteDel.programClientId || remoteDel.programId}__${remoteDel.date}`;
        if (stillPendingKeys.has(`delivery:${key}`)) continue;
        const local = delMap.get(key);
        if (!local || (remoteDel.updatedAt || '') >= (local.updatedAt || '')) {
          delMap.set(key, remoteDel);
        }
      }
      memoryDeliveries = Array.from(delMap.values());

      if (res.delta.settings && !stillPendingKeys.has('settings:user_settings')) {
        if ((res.delta.settings.updatedAt || '') >= (memorySettings.updatedAt || '')) {
          memorySettings = {
            stationName: res.delta.settings.stationName || 'SRG Música',
            theme: res.delta.settings.theme || 'light',
            onboardingCompleted: Boolean(res.delta.settings.onboardingCompleted),
            mondayAckWeek: res.delta.settings.mondayAckWeek || '',
            lastBackupAt: res.delta.settings.lastBackupAt || '',
            updatedAt: res.delta.settings.updatedAt,
          };
        }
      }

      if (res.permissions) {
        activePermissions = res.permissions as RolePermissions;
      }

      const remainingPending = await db.syncQueue.where('userId').equals(currentUser.id).count();
      await saveCachedWorkspace({
        userId: currentUser.id,
        user: currentUser,
        programs: memoryPrograms,
        deliveries: memoryDeliveries,
        settings: memorySettings,
        permissions: activePermissions,
        lastPulledAt: res.serverTime,
        lastSyncAt: res.serverTime,
        lastSyncError: null,
        syncedAt: res.serverTime,
      });

      emitWorkspace();
      emitSyncStatus({
        phase: remainingPending > 0 ? 'idle' : 'synced',
        pendingCount: remainingPending,
        lastSyncAt: res.serverTime,
        lastError: null,
      });

      if (
        res.appliedPrograms > 0 ||
        res.appliedDeliveries > 0 ||
        res.delta.programs.length > 0 ||
        res.delta.deliveries.length > 0
      ) {
        scheduleAutoBackup(800);
      }

      finalResult = { ok: true };
    } while (rerunFlush && typeof navigator !== 'undefined' && navigator.onLine);
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'No se pudo sincronizar';
    const cleanMsg = rawMsg.replace(/^\[CONVEX[^\]]*\]\s*/i, '').trim();

    if (rawMsg.includes('DEVICE_REVOKED')) {
      emitSyncStatus({
        phase: 'revoked',
        lastError: 'Este dispositivo fue desvinculado. Tus datos locales siguen a salvo.',
      });
      for (const listener of revokedListeners) listener();
      finalResult = { ok: false, revoked: true, error: cleanMsg };
    } else {
      consecutiveFailures += 1;
      const pendingItems = await db.syncQueue.where('userId').equals(currentUser.id).toArray();
      await db.transaction('rw', db.syncQueue, async () => {
        for (const item of pendingItems) {
          if (item.id) {
            await db.syncQueue.update(item.id, {
              attempts: (item.attempts || 0) + 1,
              lastError: cleanMsg,
            });
          }
        }
      });

      const pendingCount = pendingItems.length;
      const prev = await getCachedWorkspace(currentUser.id);
      if (prev) {
        await saveCachedWorkspace({
          ...prev,
          lastSyncError: cleanMsg,
        });
      }
      emitSyncStatus({
        phase: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error',
        pendingCount,
        lastError: cleanMsg,
      });
      try {
        await convexClient.mutation(api.sync.reportDeviceSyncTelemetry, {
          sessionToken: activeSessionToken,
          pendingChangesCount: pendingCount,
          status: 'error',
          errorMessage: cleanMsg,
        });
      } catch {
        // ignore telemetry failure when unreachable
      }
      finalResult = { ok: false, error: cleanMsg };
    }
  } finally {
    isFlushing = false;
  }

  return finalResult;
}

export async function clearLocalUserSyncQueue(userId: string): Promise<void> {
  await db.syncQueue.where('userId').equals(userId).delete();
}
