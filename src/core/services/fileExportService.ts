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

interface DirectoryHandleWithPermissions extends FileSystemDirectoryHandle {
  queryPermission?: (desc?: PermissionDescriptorLike) => Promise<PermissionState>;
  requestPermission?: (desc?: PermissionDescriptorLike) => Promise<PermissionState>;
}

interface WindowWithFS extends Window {
  showDirectoryPicker?: (options?: DirectoryPickerOptions) => Promise<FileSystemDirectoryHandle>;
  showSaveFilePicker?: (options?: SaveFilePickerOptions) => Promise<FileSystemFileHandle>;
}

export interface DirectoryStatus {
  supportedDirectoryPicker: boolean;
  supportedSavePicker: boolean;
  hasConfiguredFolder: boolean;
  folderName: string | null;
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

export function supportsDirectoryPicker(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof (window as WindowWithFS).showDirectoryPicker === 'function';
}

export function supportsSaveFilePicker(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof (window as WindowWithFS).showSaveFilePicker === 'function';
}

export async function getDirectoryStatus(): Promise<DirectoryStatus> {
  const handle = await getSetting<FileSystemDirectoryHandle | null>(DIR_HANDLE_KEY, null);
  const storedName = await getSetting<string | null>(DIR_NAME_KEY, null);
  return {
    supportedDirectoryPicker: supportsDirectoryPicker(),
    supportedSavePicker: supportsSaveFilePicker(),
    hasConfiguredFolder: Boolean(handle),
    folderName: handle?.name || storedName || null,
  };
}

export async function selectDefaultDirectory(): Promise<{
  success: boolean;
  folderName?: string;
  error?: string;
}> {
  const win = window as WindowWithFS;
  if (!win.showDirectoryPicker) {
    return {
      success: false,
      error:
        'Tu navegador no permite vincular una carpeta fija (disponible en Chrome, Edge y Opera en escritorio). Puedes usar "Guardar en..." o descarga directa.',
    };
  }

  try {
    const handle = await win.showDirectoryPicker({
      id: 'radiocontrol_exports',
      mode: 'readwrite',
    });
    const permHandle = handle as DirectoryHandleWithPermissions;
    if (permHandle.requestPermission) {
      const perm = await permHandle.requestPermission({ mode: 'readwrite' });
      if (perm !== 'granted') {
        return {
          success: false,
          error: 'No se concedió permiso de escritura para esa carpeta.',
        };
      }
    }
    await setSetting(DIR_HANDLE_KEY, handle);
    await setSetting(DIR_NAME_KEY, handle.name);
    return { success: true, folderName: handle.name };
  } catch (err) {
    const errorObj = err as DOMException;
    if (errorObj?.name === 'AbortError') {
      return { success: false, error: 'Selección cancelada por el usuario.' };
    }
    if (errorObj?.name === 'SecurityError') {
      return {
        success: false,
        error:
          'El entorno actual restringe el acceso directo a carpetas desde esta vista. Se usará descarga estándar automáticamente.',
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
  const permHandle = handle as DirectoryHandleWithPermissions;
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
    // Fallback transparentemente si el picker falla por seguridad o falta de soporte
    downloadStandardFallback(filename, blob);
    return {
      success: true,
      method: 'download',
      locationLabel: 'Descarga del navegador',
      message: `Descargado como "${filename}" (el navegador no permitió abrir el selector nativo).`,
    };
  }

  if (mode === 'auto') {
    const dirStatus = await getDirectoryStatus();
    if (dirStatus.hasConfiguredFolder) {
      const saved = await saveToDefaultDirectory(filename, blob);
      if (saved.success) {
        return {
          success: true,
          method: 'directory',
          locationLabel: saved.folderName || dirStatus.folderName || 'Carpeta configurada',
          message: `Archivo "${filename}" guardado en la carpeta "${saved.folderName || dirStatus.folderName}".`,
        };
      }
    }

    // If no default folder is set, try Save File Picker on desktop if supported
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
    message: `Archivo "${filename}" descargado en tu dispositivo.`,
  };
}
