import { api } from '../../../convex/_generated/api';
import { convexClient } from './convexClient';
import { logAudit } from '../db/database';
import {
  flushSyncNow,
  getMemoryWorkspace,
  localBulkImportPrograms,
  localBulkSetDeliveries,
  localClearAllDeliveries,
  localDeleteProgram,
  localSetDeliveryStatus,
  localSwapProgramOrder,
  localUpdateSettings,
  localUpsertProgram,
} from './syncEngine';
import type {
  DeliveryRecord,
  DeliveryStatus,
  FrequencyType,
  Program,
  ThemePreference,
} from '../types';

let activeSessionToken = '';

export function setActiveSessionToken(token: string): void {
  activeSessionToken = token;
}

export function getActiveSessionToken(): string {
  return activeSessionToken;
}

export function syncActiveWorkspaceSnapshot(_snapshot: {
  programs: Program[];
  deliveries: DeliveryRecord[];
  stationName: string;
  theme: ThemePreference;
}): void {
  // Memory workspace is owned by syncEngine for strict offline-first consistency.
}

export function getActiveWorkspaceSnapshot() {
  const mem = getMemoryWorkspace();
  return {
    programs: mem.programs,
    deliveries: mem.deliveries,
    stationName: mem.settings.stationName || 'SRG Música',
    theme: mem.settings.theme || 'light',
  };
}

export function ensureOnlineClient(): NonNullable<typeof convexClient> {
  if (!convexClient) {
    throw new Error('No hay conexión configurada con el servidor de SRG Música.');
  }
  if (!activeSessionToken) {
    throw new Error('Debes iniciar sesión para realizar esta operación.');
  }
  return convexClient;
}

export async function remoteUpsertProgram(input: {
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
}) {
  const res = await localUpsertProgram(input);
  await logAudit(input.id ? 'program_update' : 'program_create', input.name);
  return res;
}

export async function remoteDeleteProgram(id: string, name: string) {
  await localDeleteProgram(id);
  await logAudit('program_delete', name);
}

export async function remoteSwapProgramOrder(firstId: string, secondId: string) {
  await localSwapProgramOrder(firstId, secondId);
}

export async function remoteBulkImportPrograms(
  items: Array<{
    existingId?: string;
    name: string;
    frequencyType: FrequencyType;
    daysOfWeek: number[];
    isSpecial: boolean;
  }>
): Promise<{ added: number; updated: number; synced: boolean }> {
  const res = await localBulkImportPrograms(items);
  const total = res.added + res.updated;
  if (total > 0) {
    await logAudit('program_import_text', `Importación TXT: ${res.added} nuevos, ${res.updated} actualizados`);
  }
  const flushRes =
    typeof navigator !== 'undefined' && navigator.onLine
      ? await flushSyncNow({ force: true })
      : { ok: false };
  return {
    added: res.added,
    updated: res.updated,
    synced: Boolean(flushRes.ok),
  };
}

export async function remoteSetDeliveryStatus(
  programId: string,
  date: string,
  status: DeliveryStatus | null,
  note?: string
) {
  await localSetDeliveryStatus(programId, date, status, note);
  return { ok: true, status };
}

export async function remoteToggleDelivery(programId: string, date: string) {
  const existing = getMemoryWorkspace().deliveries.find(
    (d) => (d.programClientId === programId || d.programId === programId) && d.date === date
  );
  const nextStatus: DeliveryStatus = existing?.status === 'delivered' ? 'pending' : 'delivered';
  await localSetDeliveryStatus(programId, date, nextStatus, existing?.note);
  return { status: nextStatus };
}

export async function remoteBulkSetDeliveries(
  programIds: string[],
  date: string,
  status: DeliveryStatus | null
) {
  await localBulkSetDeliveries(programIds, date, status);
  return { updated: programIds.length };
}

export async function remoteClearAllDeliveries() {
  const deleted = await localClearAllDeliveries();
  return { deleted };
}

export async function remoteSeedSampleDeliveries(year: number, month: number, upToDay: number) {
  const client = ensureOnlineClient();
  const res = await client.mutation(api.producciones.seedSampleDeliveries, {
    sessionToken: activeSessionToken,
    year,
    month,
    upToDay,
  });
  await flushSyncNow();
  return res.count;
}

export async function remoteUpdateUserSettings(patch: {
  stationName?: string;
  theme?: ThemePreference;
  onboardingCompleted?: boolean;
  mondayAckWeek?: string;
  lastBackupAt?: string;
}) {
  await localUpdateSettings(patch);
  return patch;
}
