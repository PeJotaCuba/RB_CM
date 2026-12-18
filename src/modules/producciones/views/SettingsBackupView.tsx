import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  FolderCheck,
  FolderKey,
  FolderOpen,
  HardDriveDownload,
  Monitor,
  Moon,
  RefreshCw,
  Save,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { PWAInstallButton } from '../../../core/components/PWAInstallButton';
import { useToast } from '../../../core/components/ToastProvider';
import {
  fieldClassName,
  PageHeader,
  RBButton,
  SurfaceCard,
} from '../../../core/components/ui';
import { LinkedDevicesCard } from '../../../core/components/LinkedDevicesCard';
import { PasswordChangeCard } from '../../../core/components/PasswordChangeCard';
import { useAuth } from '../../../core/context/AuthContext';
import { setSetting } from '../../../core/db/database';
import { remoteClearAllDeliveries } from '../../../core/services/workspaceDataStore';
import { useOnlineStatus } from '../../../core/hooks/useOnlineStatus';
import { usePWAInstall } from '../../../core/hooks/usePWAInstall';
import {
  runAutoBackupNow,
  setAutoBackupEnabled,
  type AutoBackupStateStatus,
} from '../../../core/services/autoBackupService';
import {
  AUTO_BACKUP_FILENAME,
  createFullBackupPayload,
  markBackupCompleted,
  restoreBackup,
  validateAndPreviewBackup,
} from '../../../core/services/backupService';
import {
  clearDefaultDirectory,
  getDirectoryStatus,
  recoverDirectoryPermission,
  selectDefaultDirectory,
  smartExportFile,
  type DirectoryStatus,
} from '../../../core/services/fileExportService';
import type { BackupPreview, DeliveryRecord, Program, ThemePreference } from '../../../core/types';
import { cn } from '../../../core/utils/cn';
import { buildMonthlyCsv } from '../services/csvExportService';
import { seedSampleDeliveriesForMonth } from '../services/deliveryService';
import { getTodayKey, MONTH_NAMES_ES } from '../utils/scheduleUtils';

interface SettingsBackupViewProps {
  stationName: string;
  onStationNameChange: (name: string) => Promise<void>;
  theme: ThemePreference;
  onThemeChange: (theme: ThemePreference) => void;
  lastBackupAt: string | null;
  lastModifiedAt: string | null;
  autoBackupEnabled: boolean;
  lastAutoBackupAt: string | null;
  autoBackupStatus: AutoBackupStateStatus;
  autoBackupError: string | null;
  programs: Program[];
  deliveries: DeliveryRecord[];
}

export const SettingsBackupView: React.FC<SettingsBackupViewProps> = ({
  stationName,
  onStationNameChange,
  theme,
  onThemeChange,
  lastBackupAt,
  lastModifiedAt,
  autoBackupEnabled,
  lastAutoBackupAt,
  autoBackupStatus,
  autoBackupError,
  programs,
  deliveries,
}) => {
  const { permissions } = useAuth();
  const { showToast } = useToast();
  const isOnline = useOnlineStatus();
  const { swReady: liveSwReady } = usePWAInstall();
  const [nameInput, setNameInput] = useState(stationName);
  const [dirStatus, setDirStatus] = useState<DirectoryStatus | null>(null);
  const [swReady, setSwReady] = useState(false);
  const [storagePersisted, setStoragePersisted] = useState<boolean | null>(null);
  const [backupPreview, setBackupPreview] = useState<BackupPreview | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [confirmClearDeliveries, setConfirmClearDeliveries] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const todayKey = getTodayKey();
  const [todayYear, todayMonth] = todayKey.split('-').map(Number);

  useEffect(() => {
    setNameInput(stationName);
  }, [stationName]);

  const refreshDirStatus = async () => {
    const status = await getDirectoryStatus();
    setDirStatus(status);
  };

  useEffect(() => {
    refreshDirStatus();

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistration()
        .then((reg) => {
          setSwReady(Boolean(reg && (reg.active || reg.waiting || reg.installing)));
        })
        .catch(() => setSwReady(false));
    }

    if (typeof navigator !== 'undefined' && navigator.storage?.persisted) {
      navigator.storage
        .persisted()
        .then((persisted) => setStoragePersisted(persisted))
        .catch(() => setStoragePersisted(null));
    }
  }, []);

  const backupWarning = React.useMemo(() => {
    if (!lastBackupAt) {
      return {
        needsBackup: deliveries.length > 0,
        message: 'Aún no has realizado un respaldo en este dispositivo.',
      };
    }
    const lastMs = new Date(lastBackupAt).getTime();
    const daysSince = Math.floor((Date.now() - lastMs) / (1000 * 60 * 60 * 24));
    const hasUnsavedChanges =
      Boolean(lastModifiedAt) && new Date(lastModifiedAt!).getTime() > lastMs;

    if (daysSince >= 7) {
      return {
        needsBackup: true,
        message: `Han pasado ${daysSince} días desde tu último respaldo.`,
      };
    }
    if (hasUnsavedChanges) {
      return {
        needsBackup: true,
        message: 'Hay cambios registrados posteriores al último respaldo.',
      };
    }
    return {
      needsBackup: false,
      message: 'Tus datos están respaldados recientemente.',
    };
  }, [lastBackupAt, lastModifiedAt, deliveries.length]);

  const handleSaveStationName = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = nameInput.trim() || 'SRG Música';
    await onStationNameChange(clean);
    showToast({
      title: 'Nombre actualizado',
      description: `La aplicación ahora muestra "${clean}".`,
      variant: 'success',
    });
  };

  const handleSelectFolder = async () => {
    const res = await selectDefaultDirectory();
    await refreshDirStatus();
    if (res.success) {
      await runAutoBackupNow();
      showToast({
        title: 'Carpeta de trabajo guardada',
        description: `Los PDFs y "${AUTO_BACKUP_FILENAME}" se actualizarán automáticamente en "${res.folderName}".`,
        variant: 'success',
      });
    } else if (res.error) {
      showToast({
        title: res.blockedByBrowser ? 'Acceso directo a carpetas no permitido' : 'No se vinculó carpeta fija',
        description: res.error,
        variant: res.blockedByBrowser ? 'warning' : 'info',
      });
    }
  };

  const handleRecoverFolder = async () => {
    const res = await recoverDirectoryPermission();
    await refreshDirStatus();
    if (res.success) {
      await runAutoBackupNow();
      showToast({
        title: 'Permiso recuperado',
        description: `La carpeta "${res.folderName}" vuelve a recibir respaldos automáticos y PDFs.`,
        variant: 'success',
      });
    } else if (res.error) {
      showToast({
        title: 'No se pudo recuperar el permiso',
        description: res.error,
        variant: 'warning',
      });
    }
  };

  const handleToggleAutoBackup = async (nextEnabled: boolean) => {
    await setAutoBackupEnabled(nextEnabled);
    showToast({
      title: nextEnabled ? 'Respaldo automático activado' : 'Respaldo automático pausado',
      description: nextEnabled
        ? `Cada cambio sobrescribirá "${AUTO_BACKUP_FILENAME}" en tu carpeta seleccionada.`
        : 'Solo se generarán copias JSON cuando uses los botones manuales.',
      variant: 'info',
    });
  };

  const handleClearFolder = async () => {
    await clearDefaultDirectory();
    await refreshDirStatus();
    showToast({
      title: 'Carpeta desvinculada',
      description: 'Se preguntará ubicación o se usará descarga al exportar.',
      variant: 'info',
    });
  };

  const handleExportJsonBackup = async (mode: 'auto' | 'picker' | 'download') => {
    const { filename, blob } = await createFullBackupPayload();
    const res = await smartExportFile({
      filename,
      blob,
      mimeType: 'application/json',
      description: 'Respaldo SRG Música (.json)',
      extensions: ['.json'],
      mode,
    });
    if (res.success) {
      await markBackupCompleted();
      showToast({
        title: 'Respaldo exportado',
        description: res.message,
        variant: 'success',
      });
    }
  };

  const handleExportCurrentMonthCsv = async () => {
    const { filename, blob } = buildMonthlyCsv({
      year: todayYear,
      month: todayMonth,
      programs,
      deliveries,
    });
    const res = await smartExportFile({
      filename,
      blob,
      mimeType: 'text/csv;charset=utf-8',
      description: 'Archivo CSV para Excel',
      extensions: ['.csv'],
      mode: 'auto',
    });
    if (res.success) {
      showToast({
        title: 'CSV exportado',
        description: res.message,
        variant: 'success',
      });
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const preview = validateAndPreviewBackup(text);
    setBackupPreview(preview);
    e.target.value = '';
  };

  const handleConfirmRestore = async (mode: 'replace' | 'merge') => {
    if (!backupPreview?.valid || !backupPreview.backup) return;
    setRestoring(true);
    try {
      const result = await restoreBackup(backupPreview.backup, mode);
      setBackupPreview(null);
      showToast({
        title: mode === 'replace' ? 'Respaldo restaurado' : 'Respaldo fusionado',
        description: `${result.programsImported} programas y ${result.deliveriesImported} registros procesados.`,
        variant: 'success',
      });
    } finally {
      setRestoring(false);
    }
  };

  const handleSeedSampleMonth = async () => {
    const count = await seedSampleDeliveriesForMonth(todayYear, todayMonth);
    showToast({
      title: 'Datos de ejemplo cargados',
      description: `Se generaron ${count} entregas de prueba en ${MONTH_NAMES_ES[todayMonth - 1]} ${todayYear}.`,
      variant: 'success',
    });
  };

  const handleClearAllDeliveries = async () => {
    await remoteClearAllDeliveries();
    await setSetting('lastModifiedAt', new Date().toISOString());
    setConfirmClearDeliveries(false);
    showToast({
      title: 'Entregas limpiadas',
      description: 'Se eliminaron las marcas de entregas conservando el catálogo de programas.',
      variant: 'warning',
    });
  };

  return (
    <div className="space-y-5 max-w-5xl">
      <PageHeader
        title="Respaldos y configuración"
        subtitle="Gestión de respaldos, carpeta local, contraseña/PIN y preferencias de SRG Música"
        actions={
          permissions.manageBackups ? (
            <RBButton
              variant="primary"
              size="md"
              onClick={() => handleExportJsonBackup('auto')}
              data-guide-key="settings-quick-backup"
              data-guide-title="Respaldar ahora"
              data-guide-tip="Guarda de inmediato una copia completa (.json) con toda la base de datos local."
            >
              <HardDriveDownload className="h-4 w-4" />
              Respaldar ahora
            </RBButton>
          ) : undefined
        }
      />

      {permissions.manageOwnPin && <PasswordChangeCard />}

      <LinkedDevicesCard />

      {/* Smart Backup Status Banner */}
      <section
        className={cn(
          'rounded-2xl border p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between',
          backupWarning.needsBackup
            ? 'border-[#E5BEBE] bg-[#FBECEC] dark:border-red-900/60 dark:bg-red-950/30'
            : 'border-[#B4CBE8] bg-[#ECF2FB] dark:border-blue-900/60 dark:bg-blue-950/30'
        )}
      >
        <div className="flex items-start gap-3">
          {backupWarning.needsBackup ? (
            <AlertTriangle className="h-5 w-5 text-[#A33737] dark:text-red-400 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="h-5 w-5 text-[#25589D] dark:text-blue-400 shrink-0 mt-0.5" />
          )}
          <div>
            <p className="text-sm font-bold text-[#153057] dark:text-slate-100">
              {backupWarning.message}
            </p>
            <p className="text-xs text-[#465B7C] dark:text-slate-400 mt-0.5">
              Último respaldo:{' '}
              {lastBackupAt
                ? new Date(lastBackupAt).toLocaleString('es-ES', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })
                : 'Nunca'}{' '}
              · {programs.length} programas · {deliveries.length} registros guardados localmente
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Identity & Appearance */}
        <SurfaceCard className="p-5 space-y-5">
          <div>
            <h2 className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
              Identidad y apariencia
            </h2>
            <p className="text-xs text-[#556987] dark:text-slate-400 mt-0.5">
              El nombre configurado aparece en el menú lateral y en los encabezados PDF.
            </p>
          </div>

          <form onSubmit={handleSaveStationName} className="space-y-2">
            <label
              htmlFor="station-name-input"
              className="block text-xs font-semibold text-[#1B3861] dark:text-slate-300"
            >
              Nombre de la aplicación / emisora
            </label>
            <div className="flex gap-2">
              <input
                id="station-name-input"
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                className={cn(fieldClassName, 'flex-1')}
              />
              <RBButton
                type="submit"
                variant="primary"
                size="md"
                data-guide-key="settings-save-name"
                data-guide-title="Guardar nombre"
                data-guide-tip="Actualiza el título de la emisora o aplicación que aparece en el menú lateral y los PDF."
              >
                <Save className="h-3.5 w-3.5" />
                Guardar
              </RBButton>
            </div>
          </form>

          <div>
            <span className="block text-xs font-semibold text-[#1B3861] dark:text-slate-300 mb-2">
              Tema de interfaz
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'light', label: 'Claro', icon: <Sun className="h-4 w-4" /> },
                  { id: 'dark', label: 'Oscuro', icon: <Moon className="h-4 w-4" /> },
                  { id: 'system', label: 'Sistema', icon: <Monitor className="h-4 w-4" /> },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onThemeChange(opt.id)}
                  data-guide-key="settings-theme-choice"
                  data-guide-title="Elegir tema visual"
                  data-guide-tip="Selecciona modo claro, oscuro o automático según la configuración de tu equipo."
                  className={cn(
                    'flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold transition-colors',
                    theme === opt.id
                      ? 'border-[#25589D] bg-[#E6EEF9] text-[#1E4178] dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-200'
                      : 'border-[#DCE4F0] dark:border-slate-800 hover:bg-[#F8FAFD] dark:hover:bg-slate-800'
                  )}
                >
                  {opt.icon}
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-[#EDF2FA] dark:border-slate-800 pt-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[#1B3861] dark:text-slate-300">
                Instalación y uso sin internet (PWA)
              </h3>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#25589D] dark:text-blue-400">
                <ShieldCheck className="h-3.5 w-3.5" />
                {swReady || liveSwReady ? 'Caché offline lista' : 'Preparando caché...'}
              </span>
            </div>
            <PWAInstallButton showStatusWhenUnavailable showMobileGuide />
            <div className="rounded-xl border border-[#DCE4F0] dark:border-slate-800 bg-[#F4F7FC] dark:bg-slate-950/60 p-3 text-[11px] text-[#465B7C] dark:text-slate-400 space-y-1">
              <p>
                <strong>Estado actual:</strong> {isOnline ? 'En línea' : 'Sin conexión (operando en modo local)'} ·{' '}
                {storagePersisted ? 'Almacenamiento persistente protegido' : 'IndexedDB local activo'}
              </p>
              <p>
                Todos los registros, consultas, informes PDF y respaldos JSON funcionan sin servidor ni CDN tras la carga inicial.
              </p>
            </div>
          </div>
        </SurfaceCard>

        {/* Local Folder Configuration */}
        <SurfaceCard className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
                Carpeta de trabajo en tu dispositivo
              </h2>
              <p className="text-xs text-[#556987] dark:text-slate-400 mt-0.5">
                Guarda tus PDFs y respaldos JSON directamente en la carpeta que elijas sin depender de internet.
              </p>
            </div>
            {dirStatus?.state === 'valid' ? (
              <FolderCheck className="h-6 w-6 text-[#25589D] dark:text-blue-400 shrink-0" />
            ) : dirStatus?.state === 'needs_permission' ? (
              <FolderKey className="h-6 w-6 text-[#A33737] dark:text-red-400 shrink-0" />
            ) : (
              <FolderOpen className="h-6 w-6 text-[#7E90AC] shrink-0" />
            )}
          </div>

          <div
            className={cn(
              'rounded-xl border p-4',
              dirStatus?.state === 'needs_permission'
                ? 'border-[#E5BEBE] bg-[#FBECEC] dark:border-red-900/60 dark:bg-red-950/30'
                : dirStatus?.state === 'unsupported'
                ? 'border-[#E5BEBE]/80 bg-[#FDF4F4] dark:border-red-900/40 dark:bg-red-950/20'
                : 'border-[#DCE4F0] dark:border-slate-800 bg-[#F4F7FC] dark:bg-slate-950/60'
            )}
          >
            <p className="text-xs text-[#556987] dark:text-slate-400">
              {dirStatus?.state === 'needs_permission'
                ? 'Carpeta pendiente de recuperación de permiso'
                : dirStatus?.state === 'unsupported'
                ? 'Modo de guardado en este navegador'
                : 'Carpeta vinculada actual'}
            </p>
            <p className="mt-1 font-mono text-sm font-semibold text-[#153057] dark:text-slate-100">
              {dirStatus?.state === 'valid'
                ? dirStatus.folderName
                : dirStatus?.state === 'needs_permission'
                ? `${dirStatus.pendingFolderName} (permiso pendiente)`
                : dirStatus?.state === 'unsupported'
                ? 'Descarga / guardado local estándar (sin carpeta fija)'
                : 'Ninguna carpeta configurada'}
            </p>
            {dirStatus?.statusMessage && dirStatus.state !== 'valid' && (
              <p className="mt-1.5 text-xs text-[#822828] dark:text-red-300 leading-relaxed">
                {dirStatus.statusMessage}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {dirStatus?.state === 'needs_permission' && (
              <RBButton
                variant="primary"
                size="md"
                onClick={handleRecoverFolder}
                data-guide-key="settings-folder-recover"
                data-guide-title="Recuperar permiso de carpeta"
                data-guide-tip="Restablece el acceso de escritura para continuar guardando PDFs y respaldos automáticos ahí."
              >
                <RefreshCw className="h-4 w-4" />
                Recuperar permiso de «{dirStatus.pendingFolderName}»
              </RBButton>
            )}

            {dirStatus?.supportedDirectoryPicker && (
              <RBButton
                variant={dirStatus?.state === 'needs_permission' ? 'secondary' : 'primary'}
                size="md"
                onClick={handleSelectFolder}
                data-guide-key="settings-folder-select"
                data-guide-title="Elegir o cambiar carpeta"
                data-guide-tip="Selecciona la carpeta local donde se guardarán tus reportes PDF y el respaldo JSON automático."
              >
                <FolderOpen className="h-4 w-4" />
                {dirStatus?.state === 'valid'
                  ? 'Cambiar carpeta'
                  : dirStatus?.state === 'needs_permission'
                  ? 'Elegir otra carpeta'
                  : 'Elegir carpeta'}
              </RBButton>
            )}

            {(dirStatus?.state === 'valid' || dirStatus?.state === 'needs_permission') && (
              <RBButton
                variant="secondary"
                size="md"
                onClick={handleClearFolder}
                data-guide-key="settings-folder-clear"
                data-guide-title="Quitar carpeta vinculada"
                data-guide-tip="Desvincula la carpeta fija para exportar archivos mediante descarga estándar."
              >
                Quitar carpeta
              </RBButton>
            )}
          </div>

          <p className="text-[11px] text-[#556987] dark:text-slate-400 leading-relaxed">
            Compatible con Chrome, Edge y Opera en escritorio. En Firefox, Safari o navegadores móviles que no permiten acceso directo a carpetas, los PDFs y respaldos JSON se descargan o comparten localmente sin internet.
          </p>
        </SurfaceCard>
      </div>

      {/* Backup Export & Restore */}
      <SurfaceCard className="p-5 space-y-5">
        <div>
          <h2 className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
            Respaldo y restauración de información
          </h2>
          <p className="text-xs text-[#556987] dark:text-slate-400 mt-0.5">
            Genera respaldos manuales cuando quieras o mantén actualizado el respaldo automático JSON en segundo plano.
          </p>
        </div>

        {/* Automatic Background Backup Box */}
        <div
          className={cn(
            'rounded-xl border p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between',
            !autoBackupEnabled
              ? 'border-[#DCE4F0] bg-[#F4F7FC] dark:border-slate-800 dark:bg-slate-950/60'
              : dirStatus?.state === 'valid' && autoBackupStatus !== 'error'
              ? 'border-[#B4CBE8] bg-[#ECF2FB] dark:border-blue-900/60 dark:bg-blue-950/30'
              : 'border-[#E5BEBE] bg-[#FDF4F4] dark:border-red-900/50 dark:bg-red-950/20'
          )}
        >
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-[#153057] dark:text-slate-100">
                Respaldo automático en segundo plano
              </span>
              <span
                className={cn(
                  'rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold',
                  !autoBackupEnabled
                    ? 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    : dirStatus?.state === 'valid' && autoBackupStatus !== 'error'
                    ? 'bg-[#25589D] text-white'
                    : 'bg-[#FBECEC] text-[#A33737] dark:bg-red-950 dark:text-red-300'
                )}
              >
                {!autoBackupEnabled
                  ? 'Pausado'
                  : dirStatus?.state === 'valid' && autoBackupStatus !== 'error'
                  ? 'Activo'
                  : dirStatus?.state === 'needs_permission'
                  ? 'Requiere permiso'
                  : 'Sin carpeta fija'}
              </span>
            </div>
            <p className="text-xs text-[#465B7C] dark:text-slate-300 leading-relaxed">
              {!autoBackupEnabled ? (
                'El guardado automático está desactivado. Puedes seguir creando copias manuales en cualquier momento.'
              ) : dirStatus?.state === 'valid' ? (
                <>
                  Cada dato nuevo o cambio sobrescribe automáticamente{' '}
                  <span className="font-mono font-semibold text-[#153057] dark:text-slate-100">
                    {AUTO_BACKUP_FILENAME}
                  </span>{' '}
                  en <span className="font-semibold">{dirStatus.folderName}</span>.
                </>
              ) : dirStatus?.state === 'needs_permission' ? (
                `Recupera el permiso de «${dirStatus.pendingFolderName}» para reanudar la sobrescritura automática de ${AUTO_BACKUP_FILENAME}.`
              ) : (
                `Para sobrescribir ${AUTO_BACKUP_FILENAME} en segundo plano elige una carpeta compatible; mientras tanto usa «Exportar Respaldo Completo (.json)».`
              )}
            </p>
            {autoBackupEnabled && lastAutoBackupAt && (
              <p className="text-[11px] text-[#556987] dark:text-slate-400">
                Última copia automática:{' '}
                {new Date(lastAutoBackupAt).toLocaleString('es-ES', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </p>
            )}
            {autoBackupEnabled && autoBackupStatus === 'error' && autoBackupError && (
              <p className="text-[11px] font-medium text-[#A33737] dark:text-red-400">
                {autoBackupError}
              </p>
            )}
          </div>

          <label className="inline-flex items-center gap-2 shrink-0 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoBackupEnabled}
              onChange={(e) => void handleToggleAutoBackup(e.target.checked)}
              data-guide-key="settings-auto-backup-toggle"
              data-guide-title="Respaldo automático en segundo plano"
              data-guide-tip="Cuando está activo, cada cambio sobrescribe automáticamente el archivo de respaldo JSON en tu carpeta."
              className="h-4 w-4 rounded border-[#CBD7EA] text-[#25589D] focus:ring-[#25589D]"
            />
            <span className="text-xs font-semibold text-[#1B3861] dark:text-slate-200">
              {autoBackupEnabled ? 'Activado' : 'Activar'}
            </span>
          </label>
        </div>

        {permissions.manageBackups ? (
          <div className="flex flex-wrap items-center gap-2.5">
            <RBButton
              variant="primary"
              size="md"
              onClick={() => handleExportJsonBackup('auto')}
              data-guide-key="settings-export-json"
              data-guide-title="Exportar respaldo completo (.json)"
              data-guide-tip="Genera una copia fechada de toda la información para guardarla como archivo histórico."
            >
              <Download className="h-4 w-4" />
              Exportar Respaldo Completo (.json)
            </RBButton>

            {dirStatus?.supportedSavePicker && (
              <RBButton
                variant="secondary"
                size="md"
                onClick={() => handleExportJsonBackup('picker')}
                data-guide-key="settings-export-picker"
                data-guide-title="Guardar respaldo en otra ruta"
                data-guide-tip="Elige manualmente dónde guardar este archivo de respaldo JSON."
              >
                <FolderOpen className="h-4 w-4 text-[#25589D]" />
                Guardar respaldo en...
              </RBButton>
            )}

            <RBButton
              variant="secondary"
              size="md"
              onClick={handleExportCurrentMonthCsv}
              data-guide-key="settings-export-csv"
              data-guide-title="Exportar mes actual a CSV"
              data-guide-tip="Genera una hoja de cálculo CSV del mes en curso para abrir en Excel o LibreOffice."
            >
              <FileSpreadsheet className="h-4 w-4 text-[#25589D]" />
              Exportar {MONTH_NAMES_ES[todayMonth - 1]} (.csv)
            </RBButton>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileSelected}
              className="hidden"
            />
            <RBButton
              variant="secondary"
              size="md"
              onClick={() => fileInputRef.current?.click()}
              data-guide-key="settings-restore-json"
              data-guide-title="Restaurar respaldo (.json)"
              data-guide-tip="Carga un archivo JSON guardado previamente para recuperar o fusionar programas y entregas."
              className="border-[#B4CBE8] bg-[#ECF2FB] text-[#1E4178] hover:bg-[#D9E6F7]"
            >
              <Upload className="h-4 w-4 text-[#25589D]" />
              Restaurar desde respaldo (.json)
            </RBButton>
          </div>
        ) : (
          <p className="rounded-xl border border-[#DCE4F0] dark:border-slate-800 bg-[#F4F7FC] dark:bg-slate-950/60 px-3.5 py-2.5 text-xs text-[#556987] dark:text-slate-400">
            El administrador ha restringido la exportación/restauración manual de respaldos para tu rol. El respaldo automático local sigue protegiendo tus cambios.
          </p>
        )}

        {/* Backup Validation Preview */}
        {backupPreview && (
          <div className="rounded-xl border border-[#DCE4F0] dark:border-slate-700 bg-[#F4F7FC] dark:bg-slate-950 p-4 space-y-3">
            {!backupPreview.valid ? (
              <div className="flex items-center justify-between gap-3 text-[#A33737] dark:text-red-400">
                <p className="text-xs font-semibold">{backupPreview.error}</p>
                <button
                  type="button"
                  onClick={() => setBackupPreview(null)}
                  className="text-xs underline"
                >
                  Cerrar
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#153057] dark:text-slate-100">
                    Vista previa del respaldo
                  </h3>
                  <button
                    type="button"
                    onClick={() => setBackupPreview(null)}
                    className="text-xs text-[#556987] hover:text-[#153057] dark:hover:text-slate-200"
                  >
                    Cancelar
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <p className="text-[#556987]">Emisora</p>
                    <p className="font-semibold text-[#1B3861] dark:text-slate-100">
                      {backupPreview.stationName}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#556987]">Programas</p>
                    <p className="font-mono font-semibold tabular-nums">
                      {backupPreview.programCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#556987]">Registros</p>
                    <p className="font-mono font-semibold tabular-nums">
                      {backupPreview.deliveryCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#556987]">Rango de fechas</p>
                    <p className="font-mono font-semibold tabular-nums">
                      {backupPreview.minDate && backupPreview.maxDate
                        ? `${backupPreview.minDate} al ${backupPreview.maxDate}`
                        : 'Sin registros'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <RBButton
                    variant="primary"
                    size="sm"
                    disabled={restoring}
                    onClick={() => handleConfirmRestore('merge')}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Fusionar (conservar más recientes)
                  </RBButton>
                  <RBButton
                    variant="dangerOutline"
                    size="sm"
                    disabled={restoring}
                    onClick={() => handleConfirmRestore('replace')}
                  >
                    Reemplazar todos los datos actuales
                  </RBButton>
                </div>
              </>
            )}
          </div>
        )}

        {/* Data Utilities */}
        <div className="border-t border-[#EDF2FA] dark:border-slate-800 pt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-[#556987] dark:text-slate-400">
            <Database className="h-4 w-4 text-[#25589D]" />
            <span>Sincronización en tiempo real + caché offline · SRG Música</span>
          </div>
          {permissions.registerDeliveries && (
            <div className="flex flex-wrap items-center gap-2">
              <RBButton
                variant="secondary"
                size="sm"
                onClick={handleSeedSampleMonth}
                data-guide-key="settings-seed-demo"
                data-guide-title="Cargar entregas de ejemplo"
                data-guide-tip="Rellena datos de prueba en el mes actual para explorar las estadísticas y reportes rápidamente."
              >
                Cargar entregas de demostración ({MONTH_NAMES_ES[todayMonth - 1]})
              </RBButton>
              <RBButton
                variant="dangerOutline"
                size="sm"
                onClick={() => setConfirmClearDeliveries(true)}
                data-guide-key="settings-clear-deliveries"
                data-guide-title="Limpiar marcas de entrega"
                data-guide-tip="Borra todas las entregas marcadas manteniendo intacto tu catálogo de programas."
              >
                <Trash2 className="h-3.5 w-3.5" />
                Limpiar marcas de entrega
              </RBButton>
            </div>
          )}
        </div>
      </SurfaceCard>

      {confirmClearDeliveries && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2342]/55 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-[#DCE4F0] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl">
            <h3 className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
              Limpiar marcas de entrega
            </h3>
            <p className="mt-2 text-sm text-[#3F5475] dark:text-slate-300">
              Se eliminarán los {deliveries.length} registros de entregas. El catálogo de programas se mantendrá intacto.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <RBButton
                variant="secondary"
                size="sm"
                onClick={() => setConfirmClearDeliveries(false)}
              >
                Cancelar
              </RBButton>
              <RBButton variant="danger" size="sm" onClick={handleClearAllDeliveries}>
                Confirmar limpieza
              </RBButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
