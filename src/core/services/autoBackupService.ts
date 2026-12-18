import { getSetting, setSetting } from '../db/database';
import { AUTO_BACKUP_FILENAME, createFullBackupPayload } from './backupService';
import { saveToDefaultDirectorySilent } from './fileExportService';

export type AutoBackupStateStatus =
  | 'idle'
  | 'saved'
  | 'needs_permission'
  | 'unconfigured'
  | 'error'
  | 'disabled';

const AUTO_BACKUP_ENABLED_KEY = 'autoBackupEnabled';
const LAST_AUTO_BACKUP_AT_KEY = 'lastAutoBackupAt';
const AUTO_BACKUP_STATUS_KEY = 'autoBackupStatus';
const AUTO_BACKUP_ERROR_KEY = 'autoBackupError';

let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let isRunning = false;
let rerunPending = false;

export async function isAutoBackupEnabled(): Promise<boolean> {
  return getSetting<boolean>(AUTO_BACKUP_ENABLED_KEY, true);
}

export async function setAutoBackupEnabled(enabled: boolean): Promise<void> {
  await setSetting(AUTO_BACKUP_ENABLED_KEY, enabled);
  if (!enabled) {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    await setSetting<AutoBackupStateStatus>(AUTO_BACKUP_STATUS_KEY, 'disabled');
    await setSetting(AUTO_BACKUP_ERROR_KEY, '');
  } else {
    await runAutoBackupNow();
  }
}

async function executeAutoBackupPass(): Promise<{
  success: boolean;
  status: AutoBackupStateStatus;
  folderName?: string;
  error?: string;
}> {
  const enabled = await isAutoBackupEnabled();
  if (!enabled) {
    await setSetting<AutoBackupStateStatus>(AUTO_BACKUP_STATUS_KEY, 'disabled');
    return { success: false, status: 'disabled' };
  }

  try {
    const { filename, blob } = await createFullBackupPayload(AUTO_BACKUP_FILENAME);
    const saveRes = await saveToDefaultDirectorySilent(filename, blob);

    if (saveRes.success) {
      const now = new Date().toISOString();
      await setSetting(LAST_AUTO_BACKUP_AT_KEY, now);
      await setSetting('lastBackupAt', now);
      await setSetting<AutoBackupStateStatus>(AUTO_BACKUP_STATUS_KEY, 'saved');
      await setSetting(AUTO_BACKUP_ERROR_KEY, '');
      return {
        success: true,
        status: 'saved',
        folderName: saveRes.folderName,
      };
    }

    if (saveRes.reason === 'needs_permission') {
      await setSetting<AutoBackupStateStatus>(AUTO_BACKUP_STATUS_KEY, 'needs_permission');
      await setSetting(AUTO_BACKUP_ERROR_KEY, saveRes.error || '');
      return {
        success: false,
        status: 'needs_permission',
        folderName: saveRes.folderName,
        error: saveRes.error,
      };
    }

    if (saveRes.reason === 'unconfigured') {
      await setSetting<AutoBackupStateStatus>(AUTO_BACKUP_STATUS_KEY, 'unconfigured');
      await setSetting(AUTO_BACKUP_ERROR_KEY, '');
      return {
        success: false,
        status: 'unconfigured',
      };
    }

    await setSetting<AutoBackupStateStatus>(AUTO_BACKUP_STATUS_KEY, 'error');
    await setSetting(AUTO_BACKUP_ERROR_KEY, saveRes.error || 'Error al guardar respaldo automático.');
    return {
      success: false,
      status: 'error',
      folderName: saveRes.folderName,
      error: saveRes.error,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error inesperado al generar respaldo automático.';
    await setSetting<AutoBackupStateStatus>(AUTO_BACKUP_STATUS_KEY, 'error');
    await setSetting(AUTO_BACKUP_ERROR_KEY, message);
    return {
      success: false,
      status: 'error',
      error: message,
    };
  }
}

export async function runAutoBackupNow(): Promise<{
  success: boolean;
  status: AutoBackupStateStatus;
  folderName?: string;
  error?: string;
}> {
  if (isRunning) {
    rerunPending = true;
    return { success: false, status: 'idle' };
  }

  isRunning = true;
  let lastResult: {
    success: boolean;
    status: AutoBackupStateStatus;
    folderName?: string;
    error?: string;
  } = { success: false, status: 'idle' };

  try {
    do {
      rerunPending = false;
      lastResult = await executeAutoBackupPass();
    } while (rerunPending);
  } finally {
    isRunning = false;
  }

  return lastResult;
}

export function scheduleAutoBackup(delayMs = 550): void {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
  }
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void runAutoBackupNow();
  }, delayMs);
}

export function flushPendingAutoBackup(): void {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
    void runAutoBackupNow();
  }
}
