import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  FolderCheck,
  FolderOpen,
  HardDriveDownload,
  Monitor,
  Moon,
  RefreshCw,
  Save,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { PWAInstallButton } from '../../../core/components/PWAInstallButton';
import { useToast } from '../../../core/components/ToastProvider';
import { db, setSetting } from '../../../core/db/database';
import {
  createFullBackupPayload,
  markBackupCompleted,
  restoreBackup,
  validateAndPreviewBackup,
} from '../../../core/services/backupService';
import {
  clearDefaultDirectory,
  getDirectoryStatus,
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
  programs,
  deliveries,
}) => {
  const { showToast } = useToast();
  const [nameInput, setNameInput] = useState(stationName);
  const [dirStatus, setDirStatus] = useState<DirectoryStatus | null>(null);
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
    const clean = nameInput.trim() || 'RadioControl Musical';
    await onStationNameChange(clean);
    showToast({
      title: 'Nombre actualizado',
      description: `La emisora ahora se identifica como "${clean}".`,
      variant: 'success',
    });
  };

  const handleSelectFolder = async () => {
    const res = await selectDefaultDirectory();
    await refreshDirStatus();
    if (res.success) {
      showToast({
        title: 'Carpeta de trabajo guardada',
        description: `Los respaldos y PDFs se guardarán en "${res.folderName}".`,
        variant: 'success',
      });
    } else if (res.error) {
      showToast({
        title: 'No se vinculó carpeta fija',
        description: res.error,
        variant: 'info',
      });
    }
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
      description: 'Respaldo RadioControl (.json)',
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
    await db.deliveries.clear();
    await setSetting('lastModifiedAt', new Date().toISOString());
    setConfirmClearDeliveries(false);
    showToast({
      title: 'Entregas limpiadas',
      description: 'Se eliminaron las marcas de entregas conservando el catálogo de programas.',
      variant: 'warning',
    });
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Smart Backup Status Banner */}
      <section
        className={cn(
          'rounded-2xl border p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between',
          backupWarning.needsBackup
            ? 'border-amber-200 bg-amber-50/80 dark:border-amber-900/60 dark:bg-amber-950/30'
            : 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/60 dark:bg-emerald-950/30'
        )}
      >
        <div className="flex items-start gap-3">
          {backupWarning.needsBackup ? (
            <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          )}
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {backupWarning.message}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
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
        <button
          type="button"
          onClick={() => handleExportJsonBackup('auto')}
          className="inline-flex h-10 items-center gap-2 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0"
        >
          <HardDriveDownload className="h-4 w-4" />
          Respaldar ahora
        </button>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Station Identity & Theme */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              Identidad de la emisora y apariencia
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              El nombre configurado aparece en el menú lateral y en los encabezados PDF.
            </p>
          </div>

          <form onSubmit={handleSaveStationName} className="space-y-2">
            <label
              htmlFor="station-name-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Nombre de la emisora / aplicación
            </label>
            <div className="flex gap-2">
              <input
                id="station-name-input"
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                className="h-10 flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
              />
              <button
                type="submit"
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-indigo-600 px-4 text-xs font-semibold text-white hover:opacity-90"
              >
                <Save className="h-3.5 w-3.5" />
                Guardar
              </button>
            </div>
          </form>

          <div>
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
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
                  className={cn(
                    'flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold transition-colors',
                    theme === opt.id
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-300'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                  )}
                >
                  {opt.icon}
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-2">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Instalación Offline (PWA)
            </h3>
            <PWAInstallButton showStatusWhenUnavailable />
          </div>
        </section>

        {/* Local Folder Configuration (PC) */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Carpeta de trabajo en tu ordenador
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Guarda tus PDFs y respaldos directamente en la carpeta que elijas (sin ir por defecto a Descargas).
              </p>
            </div>
            {dirStatus?.hasConfiguredFolder ? (
              <FolderCheck className="h-6 w-6 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <FolderOpen className="h-6 w-6 text-slate-400 shrink-0" />
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Carpeta vinculada actual</p>
            <p className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
              {dirStatus?.hasConfiguredFolder
                ? dirStatus.folderName
                : 'Ninguna carpeta seleccionada'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSelectFolder}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors"
            >
              <FolderOpen className="h-4 w-4" />
              {dirStatus?.hasConfiguredFolder
                ? 'Cambiar carpeta en mi PC'
                : 'Seleccionar carpeta en mi PC'}
            </button>
            {dirStatus?.hasConfiguredFolder && (
              <button
                type="button"
                onClick={handleClearFolder}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Quitar carpeta
              </button>
            )}
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            Compatible con Chrome, Edge y Opera en PC. En Firefox o navegadores móviles donde la selección de carpeta no esté disponible, la aplicación utilizará automáticamente el selector de guardado o descarga estándar.
          </p>
        </section>
      </div>

      {/* Backup Export & Restore */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
            Respaldo y restauración de información
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Exporta copias de seguridad completas en formato JSON o hojas mensuales en CSV para Excel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => handleExportJsonBackup('auto')}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-slate-900 dark:bg-indigo-600 px-4 text-xs font-semibold text-white hover:opacity-90"
          >
            <Download className="h-4 w-4" />
            Exportar Respaldo Completo (.json)
          </button>

          {dirStatus?.supportedSavePicker && (
            <button
              type="button"
              onClick={() => handleExportJsonBackup('picker')}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <FolderOpen className="h-4 w-4" />
              Guardar respaldo en...
            </button>
          )}

          <button
            type="button"
            onClick={handleExportCurrentMonthCsv}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Exportar {MONTH_NAMES_ES[todayMonth - 1]} (.csv)
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileSelected}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 px-4 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-950"
          >
            <Upload className="h-4 w-4" />
            Restaurar desde respaldo (.json)
          </button>
        </div>

        {/* Backup Validation Preview */}
        {backupPreview && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
            {!backupPreview.valid ? (
              <div className="flex items-center justify-between gap-3 text-rose-600 dark:text-rose-400">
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
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Vista previa del respaldo
                  </h3>
                  <button
                    type="button"
                    onClick={() => setBackupPreview(null)}
                    className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    Cancelar
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <p className="text-slate-500">Emisora</p>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {backupPreview.stationName}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Programas</p>
                    <p className="font-mono font-semibold tabular-nums">
                      {backupPreview.programCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Registros</p>
                    <p className="font-mono font-semibold tabular-nums">
                      {backupPreview.deliveryCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Rango de fechas</p>
                    <p className="font-mono font-semibold tabular-nums">
                      {backupPreview.minDate && backupPreview.maxDate
                        ? `${backupPreview.minDate} al ${backupPreview.maxDate}`
                        : 'Sin registros'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <button
                    type="button"
                    disabled={restoring}
                    onClick={() => handleConfirmRestore('merge')}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Fusionar (conservar más recientes)
                  </button>
                  <button
                    type="button"
                    disabled={restoring}
                    onClick={() => handleConfirmRestore('replace')}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-3.5 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100"
                  >
                    Reemplazar todos los datos actuales
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Data Utilities */}
        <div className="border-t border-slate-100 dark:border-slate-800 pt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Database className="h-4 w-4" />
            <span>Base de datos local IndexedDB</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSeedSampleMonth}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cargar entregas de demostración ({MONTH_NAMES_ES[todayMonth - 1]})
            </button>
            <button
              type="button"
              onClick={() => setConfirmClearDeliveries(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-900 px-3 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Limpiar marcas de entrega
            </button>
          </div>
        </div>
      </section>

      {confirmClearDeliveries && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              Limpiar marcas de entrega
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              Se eliminarán los {deliveries.length} registros de entregas. El catálogo de programas se mantendrá intacto.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClearDeliveries(false)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleClearAllDeliveries}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Confirmar limpieza
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
