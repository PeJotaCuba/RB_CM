import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Check,
  Copy,
  FileDown,
  FileText,
  FolderOpen,
  MessageCircle,
  Share2,
  Upload,
  X,
} from 'lucide-react';
import {
  AUDIT_CATEGORY_LABELS,
  buildAdminAuditPdfFilename,
  buildAuditWhatsAppText,
  buildWhatsAppShareUrl,
  generateAdminAuditPdfBlob,
} from '../../services/adminAuditPdfService';
import {
  AUDIT_ARCHIVE_PREFIX,
  parseArchivedAuditPayload,
  type ArchivedAuditFilePayload,
} from '../../services/adminStorageService';
import {
  listScopedDirectoryJsonFiles,
  readScopedDirectoryJsonFile,
  type ScopedDirectoryFileInfo,
} from '../../services/scopedFolderService';
import type { AdminRealtimeAuditEntry, AuditCategory } from '../../types';
import { useToast } from '../ToastProvider';
import { RBButton } from '../ui';

type PeriodKey = 'today' | '7d' | '30d' | 'all';
type SourceMode = 'current' | 'archived';

const PERIOD_LABELS: Record<PeriodKey, string> = {
  today: 'Hoy',
  '7d': 'Últimos 7 días',
  '30d': 'Últimos 30 días',
  all: 'Todo el historial',
};

interface AdminAuditReportModalProps {
  open: boolean;
  onClose: () => void;
  entries: AdminRealtimeAuditEntry[];
  generatedByUsername: string;
  activeDevicesCount?: number;
  onRequestChangeAdminFolder?: () => void;
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('es-ES', {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  } catch {
    return iso;
  }
}

export const AdminAuditReportModal: React.FC<AdminAuditReportModalProps> = ({
  open,
  onClose,
  entries,
  generatedByUsername,
  activeDevicesCount,
  onRequestChangeAdminFolder,
}) => {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [sourceMode, setSourceMode] = useState<SourceMode>('current');
  const [period, setPeriod] = useState<PeriodKey>('all');
  const [category, setCategory] = useState<'all' | AuditCategory>('all');
  const [copied, setCopied] = useState(false);

  const [archiveFiles, setArchiveFiles] = useState<ScopedDirectoryFileInfo[]>([]);
  const [archiveFolderName, setArchiveFolderName] = useState<string | null>(null);
  const [archiveListError, setArchiveListError] = useState<string | null>(null);
  const [selectedArchiveName, setSelectedArchiveName] = useState<string>('');
  const [loadedArchive, setLoadedArchive] = useState<ArchivedAuditFilePayload | null>(null);
  const [loadingArchive, setLoadingArchive] = useState(false);

  useEffect(() => {
    if (!open || sourceMode !== 'archived') return;
    let active = true;
    setArchiveListError(null);
    void listScopedDirectoryJsonFiles('admin', AUDIT_ARCHIVE_PREFIX).then((res) => {
      if (!active) return;
      if (res.success) {
        setArchiveFiles(res.files);
        setArchiveFolderName(res.folderName || null);
        if (res.files.length > 0 && !selectedArchiveName) {
          setSelectedArchiveName(res.files[0].name);
        }
      } else {
        setArchiveFiles([]);
        setArchiveFolderName(res.folderName || null);
        setArchiveListError(
          res.reason === 'needs_permission'
            ? `Autoriza el permiso de lectura en la carpeta "${res.folderName}" para listar los archivos.`
            : 'Configura la carpeta de Administración o carga un archivo JSON manualmente.'
        );
      }
    });
    return () => {
      active = false;
    };
  }, [open, sourceMode, selectedArchiveName]);

  useEffect(() => {
    if (!open || sourceMode !== 'archived' || !selectedArchiveName) return;
    if (loadedArchive && loadedArchive.archivedByUsername && selectedArchiveName.startsWith('manual:')) {
      return;
    }
    let active = true;
    setLoadingArchive(true);
    void readScopedDirectoryJsonFile('admin', selectedArchiveName)
      .then((raw) => {
        if (!active) return;
        setLoadedArchive(parseArchivedAuditPayload(raw));
        setArchiveListError(null);
      })
      .catch((err) => {
        if (!active) return;
        setLoadedArchive(null);
        setArchiveListError(
          err instanceof Error ? err.message : 'No se pudo leer el archivo seleccionado.'
        );
      })
      .finally(() => {
        if (active) setLoadingArchive(false);
      });
    return () => {
      active = false;
    };
  }, [open, sourceMode, selectedArchiveName]);

  const activeSourceEntries =
    sourceMode === 'archived' ? loadedArchive?.events || [] : entries;

  const filteredEntries = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const cutoff =
      sourceMode === 'archived' || period === 'all'
        ? 0
        : period === 'today'
        ? startOfToday
        : period === '7d'
        ? now.getTime() - 7 * 24 * 60 * 60 * 1000
        : now.getTime() - 30 * 24 * 60 * 60 * 1000;

    return activeSourceEntries.filter((e) => {
      if (category !== 'all' && e.category !== category) return false;
      if (cutoff > 0) {
        const ts = new Date(e.timestamp).getTime();
        if (!Number.isNaN(ts) && ts < cutoff) return false;
      }
      return true;
    });
  }, [activeSourceEntries, sourceMode, period, category]);

  if (!open) return null;

  const periodLabel =
    sourceMode === 'archived'
      ? selectedArchiveName.replace(/^manual:/, '') || 'Jornada archivada'
      : PERIOD_LABELS[period];
  const categoryLabel =
    category === 'all' ? 'Todas' : AUDIT_CATEGORY_LABELS[category] || category;

  const reportOptions = {
    entries: filteredEntries,
    periodLabel,
    categoryLabel,
    generatedByUsername,
    activeDevicesCount: sourceMode === 'current' ? activeDevicesCount : undefined,
  };

  const whatsAppText = buildAuditWhatsAppText(reportOptions);
  const whatsAppUrl = buildWhatsAppShareUrl(whatsAppText);

  const authCount = filteredEntries.filter((e) => e.category === 'auth').length;
  const syncCount = filteredEntries.filter((e) => e.category === 'sync').length;
  const adminChangesCount = filteredEntries.filter((e) => e.source === 'admin').length;

  const handleManualFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseArchivedAuditPayload(JSON.parse(text));
      setLoadedArchive(parsed);
      setSelectedArchiveName(`manual:${file.name}`);
      setArchiveListError(null);
      showToast({
        title: 'Archivo cargado',
        description: `Se leyeron ${parsed.totalEvents} evento(s) de "${file.name}".`,
        variant: 'success',
      });
    } catch (err) {
      showToast({
        title: 'Archivo inválido',
        description:
          err instanceof Error ? err.message : 'Selecciona un JSON válido de auditoría.',
        variant: 'error',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleDownloadPdf = () => {
    try {
      const blob = generateAdminAuditPdfBlob(reportOptions);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = buildAdminAuditPdfFilename();
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast({
        title: 'Informe PDF descargado',
        description: `Se exportaron ${filteredEntries.length} evento(s) (${periodLabel}).`,
        variant: 'success',
      });
    } catch (err) {
      console.error('Error generando PDF de auditoría:', err);
      showToast({
        title: 'Error al generar PDF',
        description: 'No se pudo crear el archivo PDF. Inténtalo de nuevo.',
        variant: 'error',
      });
    }
  };

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(whatsAppText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      showToast({
        title: 'Resumen copiado',
        description: 'Puedes pegarlo directamente en WhatsApp u otro medio.',
        variant: 'success',
      });
    } catch {
      showToast({
        title: 'No se pudo copiar',
        description: 'Usa el botón de WhatsApp para compartir directamente.',
        variant: 'error',
      });
    }
  };

  const handleNativeShare = async () => {
    try {
      const blob = generateAdminAuditPdfBlob(reportOptions);
      const file = new File([blob], buildAdminAuditPdfFilename(), {
        type: 'application/pdf',
      });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: 'SRG Música · Informe de Auditoría',
          text: whatsAppText,
          files: [file],
        });
      } else if (navigator.share) {
        await navigator.share({
          title: 'SRG Música · Informe de Auditoría',
          text: whatsAppText,
        });
      }
    } catch {
      // Cancelled by user
    }
  };

  const supportsNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2342]/65 p-3 sm:p-5 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="audit-report-modal-title"
        className="w-[95vw] sm:w-[86vw] lg:w-[80vw] h-[90vh] lg:h-[80vh] max-w-6xl rounded-2xl border border-[#DCE4EF] bg-white shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 bg-gradient-to-r from-[#1E4178] to-[#25589D] px-4 sm:px-6 py-4 text-white shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
              <FileText className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2
                id="audit-report-modal-title"
                className="font-display text-base sm:text-lg font-bold leading-tight truncate"
              >
                Informe de auditoría administrativa
              </h2>
              <p className="text-xs text-blue-100 mt-0.5">
                Consulta la jornada actual o selecciona el JSON archivado de un día anterior
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar informe"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Source Mode + Filters */}
        <div className="flex flex-col gap-2.5 border-b border-[#E5ECF6] bg-[#F7FAFE] px-4 sm:px-6 py-3 shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="inline-flex rounded-xl border border-[#D4DFEE] bg-white p-1 self-start">
              <button
                type="button"
                onClick={() => setSourceMode('current')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  sourceMode === 'current'
                    ? 'bg-[#1E4178] text-white'
                    : 'text-[#465B7C] hover:bg-[#EDF3FB]'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                Jornada actual
              </button>
              <button
                type="button"
                onClick={() => setSourceMode('archived')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  sourceMode === 'archived'
                    ? 'bg-[#A33737] text-white'
                    : 'text-[#465B7C] hover:bg-[#FDF2F2]'
                }`}
              >
                <Archive className="h-3.5 w-3.5" />
                Jornada archivada
              </button>
            </div>

            <p className="text-xs font-semibold text-[#5B708F]">
              Mostrando <span className="text-[#153057]">{filteredEntries.length}</span> evento(s)
            </p>
          </div>

          {sourceMode === 'archived' ? (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              {archiveFiles.length > 0 && (
                <select
                  value={selectedArchiveName.startsWith('manual:') ? '' : selectedArchiveName}
                  onChange={(e) => {
                    if (e.target.value) setSelectedArchiveName(e.target.value);
                  }}
                  className="h-9 px-3 rounded-lg border border-[#D4DFEE] bg-white text-xs font-semibold text-[#153057] sm:min-w-[280px]"
                >
                  {archiveFiles.map((f) => (
                    <option key={f.name} value={f.name}>
                      {f.name}
                    </option>
                  ))}
                </select>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => void handleManualFileUpload(e)}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#D4DFEE] bg-white px-3 text-xs font-semibold text-[#1E4178] hover:bg-[#EDF3FB] cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                Abrir archivo JSON
              </button>

              {onRequestChangeAdminFolder && (
                <button
                  type="button"
                  onClick={onRequestChangeAdminFolder}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#D4DFEE] bg-white px-3 text-xs font-semibold text-[#465B7C] hover:bg-[#EDF3FB] cursor-pointer"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  {archiveFolderName ? `Carpeta: ${archiveFolderName}` : 'Elegir carpeta Admin'}
                </button>
              )}

              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as 'all' | AuditCategory)}
                className="h-9 px-3 rounded-lg border border-[#D4DFEE] bg-white text-xs font-semibold text-[#153057] sm:ml-auto"
              >
                <option value="all">Todas las categorías</option>
                <option value="auth">Sesiones</option>
                <option value="sync">Sincronización</option>
                <option value="device">Dispositivos</option>
                <option value="user">Usuarios</option>
                <option value="permissions">Permisos</option>
                <option value="security">Seguridad</option>
                <option value="activity">Actividad</option>
              </select>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={period}
                onChange={(e) => setPeriod(e.target.value as PeriodKey)}
                className="h-9 px-3 rounded-lg border border-[#D4DFEE] bg-white text-xs font-semibold text-[#153057]"
              >
                <option value="all">Todo lo acumulado</option>
                <option value="today">Hoy</option>
                <option value="7d">Últimos 7 días</option>
                <option value="30d">Últimos 30 días</option>
              </select>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as 'all' | AuditCategory)}
                className="h-9 px-3 rounded-lg border border-[#D4DFEE] bg-white text-xs font-semibold text-[#153057]"
              >
                <option value="all">Todas las categorías</option>
                <option value="auth">Sesiones</option>
                <option value="sync">Sincronización</option>
                <option value="device">Dispositivos</option>
                <option value="user">Usuarios</option>
                <option value="permissions">Permisos</option>
                <option value="security">Seguridad</option>
                <option value="activity">Actividad</option>
              </select>
            </div>
          )}

          {sourceMode === 'archived' && archiveListError && (
            <p className="text-xs font-medium text-[#A33737]">{archiveListError}</p>
          )}
        </div>

        {/* Scrollable Report Preview */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 bg-[#FAFBFD]">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-[#DCE4EF] bg-white p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5B708F]">
                Total eventos
              </p>
              <p className="mt-1 font-display text-2xl font-bold text-[#153057] tabular-nums">
                {filteredEntries.length}
              </p>
            </div>
            <div className="rounded-xl border border-[#DCE4EF] bg-white p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5B708F]">
                Sesiones
              </p>
              <p className="mt-1 font-display text-2xl font-bold text-[#25589D] tabular-nums">
                {authCount}
              </p>
            </div>
            <div className="rounded-xl border border-[#DCE4EF] bg-white p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5B708F]">
                Sincronizaciones
              </p>
              <p className="mt-1 font-display text-2xl font-bold text-[#1E6B4B] tabular-nums">
                {syncCount}
              </p>
            </div>
            <div className="rounded-xl border border-[#DCE4EF] bg-white p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5B708F]">
                Cambios admin.
              </p>
              <p className="mt-1 font-display text-2xl font-bold text-[#A33737] tabular-nums">
                {adminChangesCount}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[#DCE4EF] bg-white overflow-hidden">
            {loadingArchive ? (
              <div className="py-12 px-4 text-center text-sm text-[#5B708F]">
                Leyendo archivo JSON de la carpeta de Administración...
              </div>
            ) : filteredEntries.length === 0 ? (
              <div className="py-12 px-4 text-center text-sm text-[#5B708F]">
                {sourceMode === 'archived' && !loadedArchive
                  ? 'Selecciona una jornada archivada desde la carpeta de Administración o abre un archivo JSON.'
                  : 'No hay eventos registrados para los filtros seleccionados.'}
              </div>
            ) : (
              <>
                <div className="md:hidden divide-y divide-[#EEF3FA]">
                  {filteredEntries.map((log) => (
                    <div key={log.id} className="p-3.5 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#153057]">{log.actionLabel}</span>
                        <span className="font-mono text-[11px] text-[#6E809B]">
                          {formatDateTime(log.timestamp)}
                        </span>
                      </div>
                      <p className="text-[#25589D] font-medium">
                        {log.actorDisplayName} (@{log.actorUsername}) · {log.stationName}
                      </p>
                      <p className="text-[#465B7C] leading-relaxed">{log.details}</p>
                    </div>
                  ))}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#E5ECF6] bg-[#F7FAFE] text-[11px] font-semibold uppercase tracking-wider text-[#5B708F]">
                        <th className="py-2.5 px-4">Fecha y hora</th>
                        <th className="py-2.5 px-4">Usuario / Rol</th>
                        <th className="py-2.5 px-4">Categoría</th>
                        <th className="py-2.5 px-4">Acción</th>
                        <th className="py-2.5 px-4">Detalle</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF3FA]">
                      {filteredEntries.map((log) => {
                        const roleText =
                          log.actorRole === 'admin'
                            ? 'Admin'
                            : log.isSpecialist
                            ? 'Especialista'
                            : 'Usuario';
                        return (
                          <tr key={log.id} className="hover:bg-[#F8FBFF]">
                            <td className="py-2.5 px-4 font-mono text-[#465B7C] whitespace-nowrap">
                              {formatDateTime(log.timestamp)}
                            </td>
                            <td className="py-2.5 px-4 whitespace-nowrap">
                              <span className="font-semibold text-[#153057]">
                                {log.actorDisplayName}
                              </span>{' '}
                              <span className="text-[#6E809B]">
                                (@{log.actorUsername} · {roleText})
                              </span>
                            </td>
                            <td className="py-2.5 px-4 text-[#314A6E] whitespace-nowrap">
                              {AUDIT_CATEGORY_LABELS[log.category]}
                            </td>
                            <td className="py-2.5 px-4 font-semibold text-[#25589D] whitespace-nowrap">
                              {log.actionLabel}
                            </td>
                            <td className="py-2.5 px-4 text-[#465B7C]">{log.details}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Sticky Action Footer */}
        <div className="border-t border-[#E5ECF6] bg-white px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopySummary()}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#D4DFEE] bg-[#F7FAFE] px-3.5 text-xs font-semibold text-[#153057] hover:bg-[#ECF2FB] transition-colors cursor-pointer"
            >
              {copied ? <Check className="h-4 w-4 text-[#1E6B4B]" /> : <Copy className="h-4 w-4" />}
              {copied ? 'Copiado' : 'Copiar resumen'}
            </button>
            {supportsNativeShare && (
              <button
                type="button"
                onClick={() => void handleNativeShare()}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#D4DFEE] bg-[#F7FAFE] px-3.5 text-xs font-semibold text-[#153057] hover:bg-[#ECF2FB] transition-colors cursor-pointer"
              >
                <Share2 className="h-4 w-4" />
                Compartir
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <a
              href={whatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#1E6B4B] px-4 text-xs font-semibold text-white hover:bg-[#17553B] transition-colors"
            >
              <MessageCircle className="h-4 w-4" />
              Compartir por WhatsApp
            </a>
            <RBButton
              variant="primary"
              size="md"
              onClick={handleDownloadPdf}
              className="h-10"
            >
              <FileDown className="h-4 w-4" />
              Descargar PDF
            </RBButton>
          </div>
        </div>
      </div>
    </div>
  );
};
