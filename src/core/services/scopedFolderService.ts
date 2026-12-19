import { getSetting, setSetting } from '../db/database';

export type FolderScope = 'user' | 'specialist' | 'admin';

interface DirectoryPickerOptions {
  id?: string;
  mode?: 'read' | 'readwrite';
}

interface PermissionDescriptorLike {
  mode?: 'read' | 'readwrite';
}

interface DirectoryHandleExt extends FileSystemDirectoryHandle {
  queryPermission?: (desc?: PermissionDescriptorLike) => Promise<PermissionState>;
  requestPermission?: (desc?: PermissionDescriptorLike) => Promise<PermissionState>;
}

interface WindowWithFS extends Window {
  showDirectoryPicker?: (options?: DirectoryPickerOptions) => Promise<FileSystemDirectoryHandle>;
}

export const SCOPE_LABELS: Record<FolderScope, string> = {
  user: 'Usuario',
  specialist: 'Especialista',
  admin: 'Administrador',
};

function getHandleKey(scope: FolderScope): string {
  if (scope === 'user') return 'directoryHandle';
  return `directoryHandle_${scope}`;
}

function getNameKey(scope: FolderScope): string {
  if (scope === 'user') return 'configuredFolderName';
  return `configuredFolderName_${scope}`;
}

function getSkipKey(scope: FolderScope): string {
  return `srg_folder_skip_${scope}`;
}

export function hasScopedFolderSessionSkip(scope: FolderScope): boolean {
  try {
    return sessionStorage.getItem(getSkipKey(scope)) === 'true';
  } catch {
    return false;
  }
}

export function setScopedFolderSessionSkip(scope: FolderScope, skip: boolean): void {
  try {
    if (skip) sessionStorage.setItem(getSkipKey(scope), 'true');
    else sessionStorage.removeItem(getSkipKey(scope));
  } catch {
    // ignore
  }
}

export interface ScopedDirectoryStatus {
  state: 'valid' | 'needs_permission' | 'unconfigured' | 'unsupported';
  supported: boolean;
  folderName: string | null;
  pendingFolderName: string | null;
  statusMessage?: string;
}

export function supportsScopedDirectoryPicker(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof (window as WindowWithFS).showDirectoryPicker === 'function';
}

async function checkIsSameAsOtherScope(
  scope: FolderScope,
  candidate: FileSystemDirectoryHandle
): Promise<FolderScope | null> {
  const otherScopes: FolderScope[] = (['user', 'specialist', 'admin'] as FolderScope[]).filter(
    (s) => s !== scope
  );
  const candExt = candidate as DirectoryHandleExt;

  for (const other of otherScopes) {
    const otherHandle = await getSetting<FileSystemDirectoryHandle | null>(
      getHandleKey(other),
      null
    );
    if (!otherHandle) continue;
    try {
      if (typeof candExt.isSameEntry === 'function') {
        const same = await candExt.isSameEntry(otherHandle);
        if (same) return other;
      } else if (otherHandle.name === candidate.name) {
        return other;
      }
    } catch {
      // Ignore stale handles from other scopes
    }
  }
  return null;
}

async function verifyWritable(
  handle: FileSystemDirectoryHandle
): Promise<{ writable: boolean; error?: string }> {
  const tempName = '.srg_musica_permiso.tmp';
  try {
    const fh = await handle.getFileHandle(tempName, { create: true });
    const w = await fh.createWritable();
    await w.write('ok');
    await w.close();
    if (typeof handle.removeEntry === 'function') {
      await handle.removeEntry(tempName).catch(() => undefined);
    }
    return { writable: true };
  } catch (err) {
    const e = err as DOMException;
    return {
      writable: false,
      error:
        e?.name === 'NotAllowedError'
          ? 'No se concedió permiso de escritura en la carpeta.'
          : 'No se pudo escribir en la carpeta seleccionada.',
    };
  }
}

export async function getScopedDirectoryStatus(
  scope: FolderScope
): Promise<ScopedDirectoryStatus> {
  const supported = supportsScopedDirectoryPicker();
  const handle = await getSetting<FileSystemDirectoryHandle | null>(getHandleKey(scope), null);

  if (!supported && !handle) {
    return {
      state: 'unsupported',
      supported: false,
      folderName: null,
      pendingFolderName: null,
      statusMessage:
        'Este navegador no permite vincular una carpeta fija del sistema. Puedes descargar o cargar los JSON manualmente cuando lo necesites.',
    };
  }

  if (!handle) {
    return {
      state: supported ? 'unconfigured' : 'unsupported',
      supported,
      folderName: null,
      pendingFolderName: null,
    };
  }

  const ext = handle as DirectoryHandleExt;
  let perm: PermissionState = 'granted';
  try {
    if (typeof ext.queryPermission === 'function') {
      perm = await ext.queryPermission({ mode: 'readwrite' });
    }
  } catch {
    await clearScopedDirectory(scope);
    return {
      state: supported ? 'unconfigured' : 'unsupported',
      supported,
      folderName: null,
      pendingFolderName: null,
      statusMessage: 'La carpeta anterior ya no está disponible.',
    };
  }

  if (perm === 'granted') {
    return {
      state: 'valid',
      supported,
      folderName: handle.name,
      pendingFolderName: null,
    };
  }

  return {
    state: 'needs_permission',
    supported,
    folderName: null,
    pendingFolderName: handle.name,
    statusMessage: `Confirma el permiso de escritura para la carpeta "${handle.name}".`,
  };
}

export async function recoverScopedDirectoryPermission(scope: FolderScope): Promise<{
  success: boolean;
  folderName?: string;
  error?: string;
}> {
  const handle = await getSetting<FileSystemDirectoryHandle | null>(getHandleKey(scope), null);
  if (!handle) {
    return { success: false, error: 'No hay carpeta previa registrada.' };
  }
  try {
    const ext = handle as DirectoryHandleExt;
    if (typeof ext.requestPermission === 'function') {
      const perm = await ext.requestPermission({ mode: 'readwrite' });
      if (perm !== 'granted') {
        return { success: false, error: 'Permiso de escritura denegado.' };
      }
    }
    const writeCheck = await verifyWritable(handle);
    if (!writeCheck.writable) {
      return { success: false, error: writeCheck.error };
    }
    await setSetting(getNameKey(scope), handle.name);
    setScopedFolderSessionSkip(scope, false);
    return { success: true, folderName: handle.name };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'No se pudo recuperar el permiso.',
    };
  }
}

export async function selectScopedDirectory(scope: FolderScope): Promise<{
  success: boolean;
  folderName?: string;
  cancelled?: boolean;
  error?: string;
}> {
  const win = window as WindowWithFS;
  if (!win.showDirectoryPicker) {
    return {
      success: false,
      error:
        'Tu navegador no permite vincular una carpeta fija del sistema (disponible en Chrome, Edge y Opera en escritorio).',
    };
  }

  try {
    const handle = await win.showDirectoryPicker({
      id: `srg_musica_${scope}`,
      mode: 'readwrite',
    });

    const conflictingScope = await checkIsSameAsOtherScope(scope, handle);
    if (conflictingScope) {
      return {
        success: false,
        error: `Esta carpeta ya está asignada al modo ${SCOPE_LABELS[conflictingScope]}. Por seguridad, selecciona una carpeta distinta para ${SCOPE_LABELS[scope]}.`,
      };
    }

    const ext = handle as DirectoryHandleExt;
    if (typeof ext.requestPermission === 'function') {
      const perm = await ext.requestPermission({ mode: 'readwrite' });
      if (perm !== 'granted') {
        return {
          success: false,
          error: 'No se concedió permiso de escritura para esa carpeta.',
        };
      }
    }

    const writeCheck = await verifyWritable(handle);
    if (!writeCheck.writable) {
      return { success: false, error: writeCheck.error };
    }

    await setSetting(getHandleKey(scope), handle);
    await setSetting(getNameKey(scope), handle.name);
    setScopedFolderSessionSkip(scope, false);
    return { success: true, folderName: handle.name };
  } catch (err) {
    const e = err as DOMException;
    if (e?.name === 'AbortError') {
      return { success: false, cancelled: true };
    }
    return {
      success: false,
      error: e?.message || 'No se pudo seleccionar la carpeta.',
    };
  }
}

export async function clearScopedDirectory(scope: FolderScope): Promise<void> {
  await setSetting(getHandleKey(scope), null);
  await setSetting(getNameKey(scope), null);
}

export async function saveToScopedDirectorySilent(
  scope: FolderScope,
  filename: string,
  blob: Blob
): Promise<{
  success: boolean;
  reason: 'ok' | 'unconfigured' | 'needs_permission' | 'write_error';
  folderName?: string;
  error?: string;
}> {
  const handle = await getSetting<FileSystemDirectoryHandle | null>(getHandleKey(scope), null);
  if (!handle) {
    return { success: false, reason: 'unconfigured' };
  }
  try {
    const ext = handle as DirectoryHandleExt;
    if (typeof ext.queryPermission === 'function') {
      const perm = await ext.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted') {
        return {
          success: false,
          reason: 'needs_permission',
          folderName: handle.name,
          error: 'Permiso pendiente para escribir en la carpeta.',
        };
      }
    }
    const fh = await handle.getFileHandle(filename, { create: true });
    const writable = await fh.createWritable();
    await writable.write(blob);
    await writable.close();
    return { success: true, reason: 'ok', folderName: handle.name };
  } catch (err) {
    return {
      success: false,
      reason: 'write_error',
      folderName: handle.name,
      error: err instanceof Error ? err.message : 'Error escribiendo archivo en la carpeta.',
    };
  }
}

export interface ScopedDirectoryFileInfo {
  name: string;
  lastModified: number;
  size: number;
}

export async function listScopedDirectoryJsonFiles(
  scope: FolderScope,
  prefix: string
): Promise<{
  success: boolean;
  files: ScopedDirectoryFileInfo[];
  folderName?: string;
  reason?: 'unconfigured' | 'needs_permission' | 'error';
  error?: string;
}> {
  const handle = await getSetting<FileSystemDirectoryHandle | null>(getHandleKey(scope), null);
  if (!handle) {
    return { success: false, files: [], reason: 'unconfigured' };
  }
  try {
    const ext = handle as DirectoryHandleExt;
    if (typeof ext.queryPermission === 'function') {
      const perm = await ext.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted') {
        return {
          success: false,
          files: [],
          folderName: handle.name,
          reason: 'needs_permission',
        };
      }
    }

    const files: ScopedDirectoryFileInfo[] = [];
    if (typeof ext.entries === 'function') {
      for await (const [name, entry] of ext.entries()) {
        if (entry.kind === 'file' && name.startsWith(prefix) && name.endsWith('.json')) {
          try {
            const fh = entry as FileSystemFileHandle;
            const file = await fh.getFile();
            files.push({
              name,
              lastModified: file.lastModified,
              size: file.size,
            });
          } catch {
            files.push({ name, lastModified: 0, size: 0 });
          }
        }
      }
    }
    files.sort((a, b) => b.name.localeCompare(a.name));
    return { success: true, files, folderName: handle.name };
  } catch (err) {
    return {
      success: false,
      files: [],
      folderName: handle.name,
      reason: 'error',
      error: err instanceof Error ? err.message : 'No se pudo leer la carpeta.',
    };
  }
}

export async function readScopedDirectoryJsonFile<T = unknown>(
  scope: FolderScope,
  filename: string
): Promise<T> {
  const handle = await getSetting<FileSystemDirectoryHandle | null>(getHandleKey(scope), null);
  if (!handle) {
    throw new Error('No hay carpeta configurada.');
  }
  const fh = await handle.getFileHandle(filename, { create: false });
  const file = await fh.getFile();
  const text = await file.text();
  return JSON.parse(text) as T;
}
