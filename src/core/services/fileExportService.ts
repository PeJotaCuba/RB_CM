import { getSetting, setSetting } from '../db/database';

interface FilePickerAcceptType {
  description?: string;
  accept: Record<string, string[]>;
}

interface SaveFilePickerOptions {
  suggestedName?: string;
  types?: FilePickerAcceptType[];
}

interface DirectoryPickerOptions {
  id?: string;
  mode?: 'read' | 'readwrite';
}

interface PermissionDescriptorLike {
  mode?: 'read' | 'readwrite';
}

interface DirectoryHandleWithExtensions extends FileSystemDirectoryHandle {
  queryPermission?: (desc?: PermissionDescriptorLike) => Promise<PermissionState>;
  requestPermission?: (desc?: PermissionDescriptorLike) => Promise<PermissionState>;
}

interface WindowWithFS extends Window {
  showDirectoryPicker?: (options?: DirectoryPickerOptions) => Promise<FileSystemDirectoryHandle>;
  showSaveFilePicker?: (options?: SaveFilePickerOptions) => Promise<FileSystemFileHandle>;
}

export type DirectoryValidationState =
  | 'valid'
  | 'needs_permission'
  | 'unconfigured'
  | 'unsupported';

export interface DirectoryStatus {
  state: DirectoryValidationState;
  supportedDirectoryPicker: boolean;
  supportedSavePicker: boolean;
  hasConfiguredFolder: boolean;
  folderName: string | null;
  pendingFolderName: string | null;
  statusMessage?: string;
}

export type ExportMethod = 'directory' | 'picker' | 'download' | 'share';

export interface SmartExportResult {
  success: boolean;
  cancelled?: boolean;
  method: ExportMethod;
  locationLabel: string;
  message: string;
}

const DIR_HANDLE_KEY = 'directoryHandle';
const DIR_NAME_KEY = 'configuredFolderName';
const FALLBACK_ACK_KEY = 'rb_local_fallback_ack';

export function supportsDirectoryPicker(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof (window as WindowWithFS).showDirectoryPicker === 'function';
}

export function supportsSaveFilePicker(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof (window as WindowWithFS).showSaveFilePicker === 'function';
}

export function hasLocalFallbackAcknowledged(): boolean {
  try {
    return localStorage.getItem(FALLBACK_ACK_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setLocalFallbackAcknowledged(acknowledged: boolean): void {
  try {
    if (acknowledged) {
      localStorage.setItem(FALLBACK_ACK_KEY, 'true');
    } else {
      localStorage.removeItem(FALLBACK_ACK_KEY);
    }
  } catch {
    // ignore
  }
}

async function verifyDirectoryReachable(handle: FileSystemDirectoryHandle): Promise<boolean> {
  try {
    if (typeof handle.values === 'function') {
      const iter = handle.values();
      await iter.next();
    }
    return true;
  } catch {
    return false;
  }
}

async function verifyDirectoryWritable(
  handle: FileSystemDirectoryHandle
): Promise<{ writable: boolean; error?: string }> {
  const testFileName = '.rbcontrol_permiso_escritura.tmp';
  try {
    const fileHandle = await handle.getFileHandle(testFileName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write('ok');
    await writable.close();
    if (typeof handle.removeEntry === 'function') {
      await handle.removeEntry(testFileName).catch(() => undefined);
    }
    return { writable: true };
  } catch (err) {
    const e = err as DOMException;
    return {
      writable: false,
      error:
        e?.name === 'NotAllowedError'
          ? 'El navegador no concedió permiso de escritura en la carpeta.'
          : 'No se pudo escribir en la carpeta seleccionada. Comprueba que no sea de solo lectura.',
    };
  }
}

export async function getDirectoryStatus(): Promise<DirectoryStatus> {
  const supportedDirectory = supportsDirectoryPicker();
  const supportedSave = supportsSaveFilePicker();
  const handle = await getSetting<FileSystemDirectoryHandle | null>(DIR_HANDLE_KEY, null);

  if (!supportedDirectory && !handle) {
    return {
      state: 'unsupported',
      supportedDirectoryPicker: false,
      supportedSavePicker: supportedSave,
      hasConfiguredFolder: false,
      folderName: null,
      pendingFolderName: null,
      statusMessage:
        'Este navegador no permite vincular una carpeta fija del sistema. Puedes guardar o descargar los PDF y respaldos JSON localmente sin internet.',
    };
  }

  if (!handle) {
    return {
      state: supportedDirectory ? 'unconfigured' : 'unsupported',
      supportedDirectoryPicker: supportedDirectory,
      supportedSavePicker: supportedSave,
      hasConfiguredFolder: false,
      folderName: null,
      pendingFolderName: null,
    };
  }

  const extHandle = handle as DirectoryHandleWithExtensions;
  let permission: PermissionState = 'granted';
  try {
    if (typeof extHandle.queryPermission === 'function') {
      permission = await extHandle.queryPermission({ mode: 'readwrite' });
    }
  } catch {
    await clearDefaultDirectory();
    return {
      state: supportedDirectory ? 'unconfigured' : 'unsupported',
      supportedDirectoryPicker: supportedDirectory,
      supportedSavePicker: supportedSave,
      hasConfiguredFolder: false,
      folderName: null,
      pendingFolderName: null,
      statusMessage: 'La carpeta guardada anteriormente ya no está disponible.',
    };
  }

  if (permission === 'granted') {
    const reachable = await verifyDirectoryReachable(handle);
    if (!reachable) {
      await clearDefaultDirectory();
      return {
        state: supportedDirectory ? 'unconfigured' : 'unsupported',
        supportedDirectoryPicker: supportedDirectory,
        supportedSavePicker: supportedSave,
        hasConfiguredFolder: false,
        folderName: null,
        pendingFolderName: null,
        statusMessage: 'No se encontró la carpeta anterior en el dispositivo. Elige una nueva.',
      };
    }

    return {
      state: 'valid',
      supportedDirectoryPicker: supportedDirectory,
      supportedSavePicker: supportedSave,
      hasConfiguredFolder: true,
      folderName: handle.name,
      pendingFolderName: null,
    };
  }

  // Permission was lost ('prompt' or 'denied') — never mark as configured until recovered!
  return {
    state: 'needs_permission',
    supportedDirectoryPicker: supportedDirectory,
    supportedSavePicker: supportedSave,
    hasConfiguredFolder: false,
    folderName: null,
    pendingFolderName: handle.name,
    statusMessage:
      permission === 'denied'
        ? `Se revocó el permiso de escritura para "${handle.name}". Recupera el permiso o elige otra carpeta.`
        : `El navegador necesita confirmar el acceso a la carpeta "${handle.name}".`,
  };
}

export async function recoverDirectoryPermission(): Promise<{
  success: boolean;
  folderName?: string;
  error?: string;
}> {
  const handle = await getSetting<FileSystemDirectoryHandle | null>(DIR_HANDLE_KEY, null);
  if (!handle) {
    return { success: false, error: 'No hay una carpeta previa registrada.' };
  }

  try {
    const extHandle = handle as DirectoryHandleWithExtensions;
    if (typeof extHandle.requestPermission === 'function') {
      const perm = await extHandle.requestPermission({ mode: 'readwrite' });
      if (perm !== 'granted') {
        return {
          success: false,
          error: 'No se concedió permiso de escritura para la carpeta.',
        };
      }
    }

    const writeCheck = await verifyDirectoryWritable(handle);
    if (!writeCheck.writable) {
      await clearDefaultDirectory();
      return {
        success: false,
        error: writeCheck.error || 'La carpeta no permite escritura.',
      };
    }

    setLocalFallbackAcknowledged(false);
    await setSetting(DIR_NAME_KEY, handle.name);
    return { success: true, folderName: handle.name };
  } catch (err) {
    const errorObj = err as DOMException;
    if (errorObj?.name === 'NotFoundError') {
      await clearDefaultDirectory();
      return {
        success: false,
        error: 'La carpeta ya no existe en esa ubicación. Selecciona otra carpeta.',
      };
    }
    return {
      success: false,
      error: errorObj?.message || 'No se pudo recuperar el permiso de la carpeta.',
    };
  }
}

export async function selectDefaultDirectory(): Promise<{
  success: boolean;
  folderName?: string;
  blockedByBrowser?: boolean;
  cancelled?: boolean;
  error?: string;
}> {
  const win = window as WindowWithFS;
  if (!win.showDirectoryPicker) {
    return {
      success: false,
      blockedByBrowser: true,
      error:
        'Tu navegador no permite vincular una carpeta fija (disponible en Chrome, Edge y Opera en escritorio). Puedes guardar o descargar los PDF y JSON localmente sin internet.',
    };
  }

  try {
    const handle = await win.showDirectoryPicker({
      id: 'rbcontrol_exports',
      mode: 'readwrite',
    });

    // Enforce distinct folders between User, Specialist, and Admin modes
    const handleExt = handle as DirectoryHandleWithExtensions & {
      isSameEntry?: (other: FileSystemHandle) => Promise<boolean>;
    };
    const otherScopes: Array<{ key: string; label: string }> = [
      { key: 'directoryHandle_specialist', label: 'Especialista' },
      { key: 'directoryHandle_admin', label: 'Administrador' },
    ];
    for (const other of otherScopes) {
      const otherHandle = await getSetting<FileSystemDirectoryHandle | null>(other.key, null);
      if (!otherHandle) continue;
      try {
        const isSame =
          typeof handleExt.isSameEntry === 'function'
            ? await handleExt.isSameEntry(otherHandle)
            : otherHandle.name === handle.name;
        if (isSame) {
          return {
            success: false,
            error: `Esta carpeta ya está asignada al modo ${other.label}. Selecciona una carpeta distinta para el modo Usuario.`,
          };
        }
      } catch {
        // ignore stale handles
      }
    }

    const permHandle = handle as DirectoryHandleWithExtensions;
    if (permHandle.requestPermission) {
      const perm = await permHandle.requestPermission({ mode: 'readwrite' });
      if (perm !== 'granted') {
        return {
          success: false,
          error: 'No se concedió permiso de escritura para esa carpeta.',
        };
      }
    }

    // Verify the chosen directory is genuinely writable before marking it configured
    const writeCheck = await verifyDirectoryWritable(handle);
    if (!writeCheck.writable) {
      return {
        success: false,
        error: writeCheck.error || 'No se pudo escribir en la carpeta elegida.',
      };
    }

    await setSetting(DIR_HANDLE_KEY, handle);
    await setSetting(DIR_NAME_KEY, handle.name);
    setLocalFallbackAcknowledged(false);
    return { success: true, folderName: handle.name };
  } catch (err) {
    const errorObj = err as DOMException;
    if (errorObj?.name === 'AbortError') {
      return { success: false, cancelled: true, error: 'Selección cancelada.' };
    }
    if (errorObj?.name === 'SecurityError' || errorObj?.name === 'NotAllowedError') {
      return {
        success: false,
        blockedByBrowser: true,
        error:
          'Este navegador o entorno restringe el acceso directo a carpetas. Puedes guardar o descargar los PDF y respaldos JSON localmente sin internet.',
      };
    }
    return {
      success: false,
      error: errorObj?.message || 'No se pudo acceder a la carpeta seleccionada.',
    };
  }
}

export async function clearDefaultDirectory(): Promise<void> {
  await setSetting(DIR_HANDLE_KEY, null);
  await setSetting(DIR_NAME_KEY, null);
}

async function verifyDirectoryWritePermission(
  handle: FileSystemDirectoryHandle
): Promise<boolean> {
  const permHandle = handle as DirectoryHandleWithExtensions;
  if (!permHandle.queryPermission) return true;
  const current = await permHandle.queryPermission({ mode: 'readwrite' });
  if (current === 'granted') return true;
  if (permHandle.requestPermission) {
    const requested = await permHandle.requestPermission({ mode: 'readwrite' });
    return requested === 'granted';
  }
  return false;
}

export async function saveToDefaultDirectory(
  filename: string,
  blob: Blob
): Promise<{ success: boolean; folderName?: string; error?: string }> {
  const handle = await getSetting<FileSystemDirectoryHandle | null>(DIR_HANDLE_KEY, null);
  if (!handle) {
    return { success: false, error: 'No hay carpeta predeterminada configurada.' };
  }

  try {
    const granted = await verifyDirectoryWritePermission(handle);
    if (!granted) {
      return { success: false, error: 'Permiso de escritura denegado en la carpeta configurada.' };
    }
    const fileHandle = await handle.getFileHandle(filename, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(blob);
    await writable.close();
    return { success: true, folderName: handle.name };
  } catch (err) {
    const errorObj = err as Error;
    return {
      success: false,
      error: errorObj?.message || 'Error al escribir en la carpeta configurada.',
    };
  }
}

export type SilentDirectorySaveReason =
  | 'ok'
  | 'unconfigured'
  | 'needs_permission'
  | 'write_error';

export async function saveToDefaultDirectorySilent(
  filename: string,
  blob: Blob
): Promise<{
  success: boolean;
  reason: SilentDirectorySaveReason;
  folderName?: string;
  error?: string;
}> {
  const handle = await getSetting<FileSystemDirectoryHandle | null>(DIR_HANDLE_KEY, null);
  if (!handle) {
    return { success: false, reason: 'unconfigured' };
  }

  try {
    const extHandle = handle as DirectoryHandleWithExtensions;
    if (typeof extHandle.queryPermission === 'function') {
      const permission = await extHandle.queryPermission({ mode: 'readwrite' });
      if (permission !== 'granted') {
        return {
          success: false,
          reason: 'needs_permission',
          folderName: handle.name,
          error: 'Permiso pendiente para escribir en la carpeta.',
        };
      }
    }

    const fileHandle = await handle.getFileHandle(filename, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(blob);
    await writable.close();
    return { success: true, reason: 'ok', folderName: handle.name };
  } catch (err) {
    const errorObj = err as Error;
    return {
      success: false,
      reason: 'write_error',
      folderName: handle.name,
      error: errorObj?.message || 'No se pudo sobrescribir el archivo en la carpeta.',
    };
  }
}

export async function saveWithFilePicker(
  filename: string,
  blob: Blob,
  mimeType: string,
  description: string,
  extensions: string[]
): Promise<{ success: boolean; cancelled?: boolean; fileName?: string; error?: string }> {
  const win = window as WindowWithFS;
  if (!win.showSaveFilePicker) {
    return { success: false, error: 'El selector "Guardar en..." no está soportado en este navegador.' };
  }

  try {
    const fileHandle = await win.showSaveFilePicker({
      suggestedName: filename,
      types: [
        {
          description,
          accept: {
            [mimeType]: extensions,
          },
        },
      ],
    });
    const writable = await fileHandle.createWritable();
    await writable.write(blob);
    await writable.close();
    return { success: true, fileName: fileHandle.name || filename };
  } catch (err) {
    const errorObj = err as DOMException;
    if (errorObj?.name === 'AbortError') {
      return { success: false, cancelled: true };
    }
    return { success: false, error: errorObj?.message || 'No se pudo guardar el archivo.' };
  }
}

export function downloadStandardFallback(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  setTimeout(() => {
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }, 1000);
}

export async function shareFileIfMobile(
  filename: string,
  blob: Blob,
  mimeType: string,
  title: string
): Promise<boolean> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false;
  }
  try {
    const file = new File([blob], filename, { type: mimeType });
    if (navigator.canShare && !navigator.canShare({ files: [file] })) {
      return false;
    }
    await navigator.share({
      title,
      files: [file],
    });
    return true;
  } catch {
    return false;
  }
}

export async function smartExportFile(options: {
  filename: string;
  blob: Blob;
  mimeType: string;
  description: string;
  extensions: string[];
  mode?: 'auto' | 'picker' | 'download' | 'share';
}): Promise<SmartExportResult> {
  const { filename, blob, mimeType, description, extensions, mode = 'auto' } = options;

  if (mode === 'share') {
    const shared = await shareFileIfMobile(filename, blob, mimeType, description);
    if (shared) {
      return {
        success: true,
        method: 'share',
        locationLabel: 'Menú compartir',
        message: `Archivo "${filename}" compartido correctamente.`,
      };
    }
  }

  if (mode === 'picker') {
    const picked = await saveWithFilePicker(filename, blob, mimeType, description, extensions);
    if (picked.success) {
      return {
        success: true,
        method: 'picker',
        locationLabel: picked.fileName || filename,
        message: `Guardado en la ubicación elegida como "${picked.fileName || filename}".`,
      };
    }
    if (picked.cancelled) {
      return {
        success: false,
        cancelled: true,
        method: 'picker',
        locationLabel: '',
        message: 'Guardado cancelado.',
      };
    }
    downloadStandardFallback(filename, blob);
    return {
      success: true,
      method: 'download',
      locationLabel: 'Descarga del navegador',
      message: `Descargado localmente como "${filename}" (el navegador no permitió abrir el selector nativo).`,
    };
  }

  if (mode === 'auto') {
    const handle = await getSetting<FileSystemDirectoryHandle | null>(DIR_HANDLE_KEY, null);
    if (handle) {
      const saved = await saveToDefaultDirectory(filename, blob);
      if (saved.success) {
        return {
          success: true,
          method: 'directory',
          locationLabel: saved.folderName || handle.name || 'Carpeta configurada',
          message: `Archivo "${filename}" guardado en la carpeta "${saved.folderName || handle.name}".`,
        };
      }
    }

    if (supportsSaveFilePicker()) {
      const picked = await saveWithFilePicker(filename, blob, mimeType, description, extensions);
      if (picked.success) {
        return {
          success: true,
          method: 'picker',
          locationLabel: picked.fileName || filename,
          message: `Guardado correctamente como "${picked.fileName || filename}".`,
        };
      }
      if (picked.cancelled) {
        return {
          success: false,
          cancelled: true,
          method: 'picker',
          locationLabel: '',
          message: 'Exportación cancelada.',
        };
      }
    }
  }

  downloadStandardFallback(filename, blob);
  return {
    success: true,
    method: 'download',
    locationLabel: 'Descargas del navegador',
    message: `Archivo "${filename}" guardado localmente en tu dispositivo.`,
  };
}
