import React, { useMemo, useState } from 'react';
import { useQuery } from 'convex/react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  FileText,
  FolderOpen,
  History,
  Loader2,
  Monitor,
  RefreshCw,
  Search,
  Smartphone,
} from 'lucide-react';
import { api } from '../../../../convex/_generated/api';
import { useAuth } from '../../context/AuthContext';
import { AUDIT_CATEGORY_LABELS } from '../../services/adminAuditPdfService';
import { archiveAndClearAuditLogs } from '../../services/adminStorageService';
import type { AdminRealtimeAuditEntry, AuditCategory } from '../../types';
import { useToast } from '../ToastProvider';
import { PageHeader, RBButton, SurfaceCard } from '../ui';
import { AdminAuditReportModal } from './AdminAuditReportModal';

function formatDateTime(iso?: string | null): string {
  if (!iso) return 'Nunca';
  try {
    return new Date(iso).toLocaleString('es-ES', {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  } catch {
    return iso;
  }
}

function categoryBadgeClass(category: AuditCategory): string {
  switch (category) {
    case 'auth':
      return 'bg-[#E9F0FA] text-[#1E4178]';
    case 'sync':
      return 'bg-[#EBF7F1] text-[#1E6B4B]';
    case 'device':
      return 'bg-[#FBECEC] text-[#A33737]';
    case 'permissions':
      return 'bg-[#FDF4E5] text-[#8F5B0B]';
    case 'user':
      return 'bg-[#EEF2F8] text-[#314A6E]';
    case 'security':
      return 'bg-[#FBECEC] text-[#822828]';
    default:
      return 'bg-slate-100 text-slate-700';
  }
}

interface AdminSyncViewProps {
  adminFolderName?: string | null;
  onRequestChangeAdminFolder?: () => void;
}

export const AdminSyncView: React.FC<AdminSyncViewProps> = ({
  adminFolderName,
  onRequestChangeAdminFolder,
}) => {
  const { user, sessionToken, isOfflineSession } = useAuth();
  const { showToast } = useToast();
  const [showRevoked, setShowRevoked] = useState(false);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditCategory, setAuditCategory] = useState<'all' | AuditCategory>('all');
  const [reportOpen, setReportOpen] = useState(false);
  const [archiving, setArchiving] = useState(false);

  const overview = useQuery(
    api.admin.getSyncOverview,
    sessionToken && !isOfflineSession ? { sessionToken } : 'skip'
  );
  const realtimeLogs = useQuery(
    api.admin.listRealtimeAuditLogs,
    sessionToken && !isOfflineSession ? { sessionToken, limit: 200 } : 'skip'
  ) as AdminRealtimeAuditEntry[] | undefined;
  const archiveStatus = useQuery(
    api.admin.getAuditArchiveStatus,
    sessionToken && !isOfflineSession ? { sessionToken } : 'skip'
  );

  const handleManualArchiveAndClear = async () => {
    if (!sessionToken || archiving) return;
    setArchiving(true);
    try {
      const res = await archiveAndClearAuditLogs(sessionToken, user?.username || 'admin');
      if (res.success && res.reason === 'empty') {
        showToast({
          title: 'Sin eventos para archivar',
          description: 'El registro de auditoría actual está vacío.',
          variant: 'info',
        });
        return;
      }
      if (res.success) {
        showToast({
          title: 'Auditoría archivada y limpiada',
          description: `Se guardaron ${res.eventCount ?? 0} eventos en "${res.filename}" y se liberó el registro en la nube.`,
          variant: 'success',
        });
        return;
      }
      if (res.reason === 'unconfigured' || res.reason === 'needs_permission') {
        showToast({
          title: 'Carpeta de Administración requerida',
          description:
            'Selecciona o autoriza tu carpeta exclusiva de Administración para guardar el archivo JSON antes de limpiar el registro.',
          variant: 'error',
        });
        onRequestChangeAdminFolder?.();
        return;
      }
      showToast({
        title: 'No se pudo archivar',
        description: res.error || 'No se eliminó ningún dato de la nube.',
        variant: 'error',
      });
    } finally {
      setArchiving(false);
    }
  };

  const visibleDevices = useMemo(() => {
    const list = overview?.devices || [];
    return showRevoked ? list : list.filter((d) => d.status === 'active');
  }, [overview, showRevoked]);

  const filteredLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return (realtimeLogs || []).filter((log) => {
      if (auditCategory !== 'all' && log.category !== auditCategory) return false;
      if (!q) return true;
      return (
        log.actorUsername.toLowerCase().includes(q) ||
        log.actorDisplayName.toLowerCase().includes(q) ||
        log.stationName.toLowerCase().includes(q) ||
        log.actionLabel.toLowerCase().includes(q) ||
        log.details.toLowerCase().includes(q)
      );
    });
  }, [realtimeLogs, auditSearch, auditCategory]);

  const revokedCount = overview?.summary.totalRevokedDevices ?? 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Estado de sincronización"
        subtitle="Supervisión técnica por equipo y registro en tiempo real de las acciones de cada usuario (sin mostrar contenido de producciones)."
      />

      {isOfflineSession && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Sin conexión: conéctate a internet para actualizar el estado de sincronización.
        </div>
      )}

      {overview && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
          <SurfaceCard className="p-3.5 sm:p-4">
            <p className="text-xs font-semibold text-[#5B708F]">Equipos activos</p>
            <p className="mt-1 font-display text-2xl font-bold text-[#153057] tabular-nums">
              {overview.summary.totalActiveDevices}
            </p>
          </SurfaceCard>
          <SurfaceCard className="p-3.5 sm:p-4">
            <p className="text-xs font-semibold text-[#5B708F]">Al día</p>
            <p className="mt-1 font-display text-2xl font-bold text-[#1E6B4B] tabular-nums">
              {overview.summary.syncedRecentlyCount}
            </p>
          </SurfaceCard>
          <SurfaceCard className="p-3.5 sm:p-4">
            <p className="text-xs font-semibold text-[#5B708F]">Cambios pendientes</p>
            <p className="mt-1 font-display text-2xl font-bold text-[#25589D] tabular-nums">
              {overview.summary.totalPendingChanges}
            </p>
          </SurfaceCard>
          <SurfaceCard className="p-3.5 sm:p-4">
            <p className="text-xs font-semibold text-[#5B708F]">Equipos con error</p>
            <p className="mt-1 font-display text-2xl font-bold text-[#A33737] tabular-nums">
              {overview.summary.devicesWithErrors}
            </p>
          </SurfaceCard>
        </div>
      )}

      {/* Sync per device (Active only by default) */}
      <SurfaceCard className="overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-[#E5ECF6] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <RefreshCw className="h-4 w-4 text-[#25589D] shrink-0" />
            <h3 className="font-display text-base font-bold text-[#153057]">
              Sincronización por dispositivo
            </h3>
          </div>
          {revokedCount > 0 && (
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#5B708F] cursor-pointer">
              <input
                type="checkbox"
                checked={showRevoked}
                onChange={(e) => setShowRevoked(e.target.checked)}
                className="h-4 w-4 rounded border-[#B7C7DF] accent-[#25589D]"
              />
              Mostrar revocados ({revokedCount})
            </label>
          )}
        </div>

        {!overview && !isOfflineSession ? (
          <div className="flex items-center justify-center py-12 text-sm text-[#5B708F]">
            <Loader2 className="h-4 w-4 animate-spin mr-2" />
            Consultando estado de equipos...
          </div>
        ) : visibleDevices.length === 0 ? (
          <div className="py-10 text-center text-sm text-[#5B708F] px-4">
            No hay dispositivos activos registrados aún.
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#EEF3FA]">
              {visibleDevices.map((dev) => (
                <div key={dev.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#ECF2FB] text-[#25589D]">
                        {dev.deviceType === 'mobile' ? (
                          <Smartphone className="h-4 w-4" />
                        ) : (
                          <Monitor className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#153057] truncate">
                          {dev.displayName}
                        </p>
                        <p className="text-xs text-[#6E809B] truncate">
                          {dev.label} · @{dev.username}
                        </p>
                      </div>
                    </div>
                    {dev.status === 'revoked' ? (
                      <span className="shrink-0 text-xs font-semibold text-[#7D90AD]">
                        Revocado
                      </span>
                    ) : dev.lastSyncStatus === 'ok' ? (
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#1E6B4B]">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Al día
                      </span>
                    ) : dev.lastSyncStatus === 'error' ? (
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#A33737]">
                        <AlertTriangle className="h-3.5 w-3.5" /> Error
                      </span>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#25589D]">
                        <Clock className="h-3.5 w-3.5" /> Pendiente
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px] rounded-lg bg-[#F7FAFE] border border-[#E5ECF6] p-2.5">
                    <div>
                      <p className="text-[#7D90AD]">Última sinc.</p>
                      <p className="font-mono font-medium text-[#314A6E]">
                        {formatDateTime(dev.lastSyncAt)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#7D90AD]">Pendientes</p>
                      <p className="font-mono font-bold text-[#153057]">
                        {dev.pendingChangesCount}
                      </p>
                    </div>
                  </div>
                  {dev.lastSyncError && (
                    <p className="text-[11px] text-[#A33737] bg-[#FBECEC] rounded-lg px-2.5 py-1.5">
                      {dev.lastSyncError}
                    </p>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5ECF6] bg-[#F7FAFE] text-[11px] font-semibold uppercase tracking-wider text-[#5B708F]">
                    <th className="py-3 px-4">Usuario / Emisora</th>
                    <th className="py-3 px-4">Equipo</th>
                    <th className="py-3 px-4">Última sincronización</th>
                    <th className="py-3 px-4 text-center">Pendientes</th>
                    <th className="py-3 px-4">Estado</th>
                    <th className="py-3 px-4">Último error técnico</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF3FA] text-sm">
                  {visibleDevices.map((dev) => (
                    <tr key={dev.id} className="hover:bg-[#F8FBFF]">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#153057]">{dev.displayName}</p>
                        <p className="text-xs text-[#6E809B]">
                          @{dev.username} · {dev.stationName}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#314A6E]">
                          {dev.deviceType === 'mobile' ? (
                            <Smartphone className="h-3.5 w-3.5 text-[#25589D]" />
                          ) : (
                            <Monitor className="h-3.5 w-3.5 text-[#25589D]" />
                          )}
                          {dev.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-[#465B7C]">
                        {formatDateTime(dev.lastSyncAt)}
                      </td>
                      <td className="py-3 px-4 text-center text-xs font-mono font-semibold text-[#314A6E]">
                        {dev.pendingChangesCount}
                      </td>
                      <td className="py-3 px-4">
                        {dev.status === 'revoked' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#7D90AD]">
                            Revocado
                          </span>
                        ) : dev.lastSyncStatus === 'ok' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E6B4B]">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Al día
                          </span>
                        ) : dev.lastSyncStatus === 'error' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#A33737]">
                            <AlertTriangle className="h-3.5 w-3.5" /> Error
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#25589D]">
                            <Clock className="h-3.5 w-3.5" /> Pendiente
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#6E809B] max-w-xs truncate">
                        {dev.lastSyncError || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </SurfaceCard>

      {/* Real-time Unified Audit Log */}
      <SurfaceCard className="overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-[#E5ECF6] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <History className="h-4 w-4 text-[#25589D] shrink-0" />
              <div className="min-w-0">
                <h3 className="font-display text-base font-bold text-[#153057] truncate">
                  Auditoría administrativa
                </h3>
                <p className="text-[11px] text-[#5B708F]">
                  Registro en tiempo real · rotación automática a JSON cada 24 horas en la carpeta Admin
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <RBButton
                variant="secondary"
                size="sm"
                disabled={
                  archiving ||
                  isOfflineSession ||
                  !archiveStatus ||
                  archiveStatus.totalEvents === 0
                }
                onClick={() => void handleManualArchiveAndClear()}
                className="min-h-[38px]"
              >
                {archiving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Archive className="h-4 w-4" />
                )}
                <span className="hidden sm:inline">Archivar y limpiar</span>
                <span className="sm:hidden">Archivar</span>
              </RBButton>
              <RBButton
                variant="primary"
                size="sm"
                disabled={!realtimeLogs || isOfflineSession}
                onClick={() => setReportOpen(true)}
                className="min-h-[38px]"
              >
                <FileText className="h-4 w-4" />
                <span className="hidden sm:inline">Generar informe</span>
                <span className="sm:hidden">Informe</span>
              </RBButton>
            </div>
          </div>

          {archiveStatus && !isOfflineSession && (
            <div
              className={`rounded-xl border px-3 py-2 text-[11px] flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                archiveStatus.readyFor24hRotation && !adminFolderName
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : 'border-[#DCE4EF] bg-[#F7FAFE] text-[#465B7C]'
              }`}
            >
              <div className="flex items-center gap-2 flex-wrap">
                {archiveStatus.readyFor24hRotation && !adminFolderName ? (
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                ) : (
                  <Clock className="h-3.5 w-3.5 text-[#25589D] shrink-0" />
                )}
                <span>
                  <strong className="font-semibold text-[#153057]">
                    {archiveStatus.totalEvents}
                  </strong>{' '}
                  {archiveStatus.totalEvents === 1 ? 'evento acumulado' : 'eventos acumulados'}
                  {archiveStatus.oldestTimestamp
                    ? ` · más antiguo: hace ${archiveStatus.ageHours} h (${formatDateTime(
                        archiveStatus.oldestTimestamp
                      )})`
                    : ''}
                  {archiveStatus.readyFor24hRotation && !adminFolderName
                    ? ' · Listo para rotación de 24 h: autoriza la carpeta Admin para guardar el JSON antes de limpiar.'
                    : ''}
                </span>
              </div>
              {onRequestChangeAdminFolder && (
                <button
                  type="button"
                  onClick={onRequestChangeAdminFolder}
                  className="inline-flex items-center gap-1.5 font-semibold text-[#25589D] hover:underline shrink-0 cursor-pointer self-start sm:self-auto"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  {adminFolderName ? `Carpeta: ${adminFolderName}` : 'Configurar carpeta Admin'}
                </button>
              )}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <select
              value={auditCategory}
              onChange={(e) => setAuditCategory(e.target.value as 'all' | AuditCategory)}
              className="h-9 px-3 rounded-lg border border-[#D4DFEE] bg-[#FAFBFD] text-xs font-medium text-[#153057]"
            >
              <option value="all">Todas las acciones</option>
              <option value="auth">Sesiones (entrada/salida)</option>
              <option value="sync">Sincronización</option>
              <option value="device">Dispositivos</option>
              <option value="user">Usuarios</option>
              <option value="permissions">Permisos</option>
              <option value="security">Seguridad</option>
              <option value="activity">Otra actividad</option>
            </select>
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7D90AD]" />
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Filtrar usuario, emisora o acción..."
                className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#D4DFEE] bg-[#FAFBFD] text-xs text-[#153057] placeholder:text-[#8A9BB5]"
              />
            </div>
          </div>
        </div>

        {!realtimeLogs && !isOfflineSession ? (
          <div className="flex items-center justify-center py-10 text-sm text-[#5B708F]">
            <Loader2 className="h-4 w-4 animate-spin mr-2" />
            Cargando registro en tiempo real...
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="py-10 text-center text-sm text-[#5B708F] px-4">
            Sin eventos registrados para el filtro seleccionado.
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#EEF3FA]">
              {filteredLogs.map((log) => (
                <div key={log.id} className="p-4 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-semibold ${categoryBadgeClass(
                        log.category
                      )}`}
                    >
                      {log.actionLabel}
                    </span>
                    <span className="font-mono text-[11px] text-[#6E809B]">
                      {formatDateTime(log.timestamp)}
                    </span>
                  </div>
                  <p className="font-semibold text-[#153057]">
                    {log.actorDisplayName}{' '}
                    <span className="font-mono font-normal text-[#6E809B]">
                      @{log.actorUsername}
                    </span>
                  </p>
                  <p className="text-[#465B7C] leading-relaxed">{log.details}</p>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto max-h-[520px] overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-10">
                  <tr className="border-b border-[#E5ECF6] bg-[#F7FAFE] text-[11px] font-semibold uppercase tracking-wider text-[#5B708F]">
                    <th className="py-3 px-4">Fecha y hora</th>
                    <th className="py-3 px-4">Usuario / Rol</th>
                    <th className="py-3 px-4">Categoría</th>
                    <th className="py-3 px-4">Acción</th>
                    <th className="py-3 px-4">Detalle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF3FA] text-xs">
                  {filteredLogs.map((log) => {
                    const roleTag =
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
                          <p className="font-semibold text-[#153057]">{log.actorDisplayName}</p>
                          <p className="text-[11px] text-[#6E809B]">
                            @{log.actorUsername} · {roleTag}
                          </p>
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-semibold ${categoryBadgeClass(
                              log.category
                            )}`}
                          >
                            {AUDIT_CATEGORY_LABELS[log.category]}
                          </span>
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
      </SurfaceCard>

      <AdminAuditReportModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        entries={realtimeLogs || []}
        generatedByUsername={user?.username || 'admin'}
        activeDevicesCount={overview?.summary.totalActiveDevices}
        onRequestChangeAdminFolder={onRequestChangeAdminFolder}
      />
    </div>
  );
};
