import React from 'react';
import { useQuery } from 'convex/react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  History,
  Loader2,
  Monitor,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import { api } from '../../../../convex/_generated/api';
import { useAuth } from '../../context/AuthContext';
import { PageHeader, SurfaceCard } from '../ui';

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

export const AdminSyncView: React.FC = () => {
  const { sessionToken, isOfflineSession } = useAuth();

  const overview = useQuery(
    api.admin.getSyncOverview,
    sessionToken && !isOfflineSession ? { sessionToken } : 'skip'
  );
  const auditLogs = useQuery(
    api.admin.listAdminAuditLogs,
    sessionToken && !isOfflineSession ? { sessionToken } : 'skip'
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Estado de sincronización"
        subtitle="Supervisión técnica por equipo y registro de cambios administrativos (sin mostrar contenido de las producciones)."
      />

      {isOfflineSession && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
          Sin conexión: conéctate a internet para actualizar el estado de sincronización.
        </div>
      )}

      {overview && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <SurfaceCard className="p-4">
            <p className="text-xs font-semibold text-[#5B708F] dark:text-slate-400">
              Equipos activos
            </p>
            <p className="mt-1 font-display text-2xl font-bold text-[#153057] dark:text-white tabular-nums">
              {overview.summary.totalActiveDevices}
            </p>
          </SurfaceCard>
          <SurfaceCard className="p-4">
            <p className="text-xs font-semibold text-[#5B708F] dark:text-slate-400">
              Al día
            </p>
            <p className="mt-1 font-display text-2xl font-bold text-[#1E6B4B] dark:text-emerald-400 tabular-nums">
              {overview.summary.syncedRecentlyCount}
            </p>
          </SurfaceCard>
          <SurfaceCard className="p-4">
            <p className="text-xs font-semibold text-[#5B708F] dark:text-slate-400">
              Cambios pendientes
            </p>
            <p className="mt-1 font-display text-2xl font-bold text-[#25589D] dark:text-blue-400 tabular-nums">
              {overview.summary.totalPendingChanges}
            </p>
          </SurfaceCard>
          <SurfaceCard className="p-4">
            <p className="text-xs font-semibold text-[#5B708F] dark:text-slate-400">
              Equipos con error
            </p>
            <p className="mt-1 font-display text-2xl font-bold text-[#A33737] dark:text-red-400 tabular-nums">
              {overview.summary.devicesWithErrors}
            </p>
          </SurfaceCard>
        </div>
      )}

      <SurfaceCard className="overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5ECF6] dark:border-slate-800 flex items-center gap-2">
          <RefreshCw className="h-4 w-4 text-[#25589D]" />
          <h3 className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
            Sincronización por dispositivo
          </h3>
        </div>

        {!overview && !isOfflineSession ? (
          <div className="flex items-center justify-center py-12 text-sm text-[#5B708F]">
            <Loader2 className="h-4 w-4 animate-spin mr-2" />
            Consultando estado de equipos...
          </div>
        ) : (overview?.devices || []).length === 0 ? (
          <div className="py-10 text-center text-sm text-[#5B708F] dark:text-slate-400">
            Aún no hay dispositivos sincronizados.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5ECF6] dark:border-slate-800 bg-[#F7FAFE] dark:bg-slate-900/60 text-[11px] font-semibold uppercase tracking-wider text-[#5B708F] dark:text-slate-400">
                  <th className="py-3 px-4">Usuario / Emisora</th>
                  <th className="py-3 px-4">Equipo</th>
                  <th className="py-3 px-4">Última sincronización</th>
                  <th className="py-3 px-4 text-center">Pendientes</th>
                  <th className="py-3 px-4">Estado</th>
                  <th className="py-3 px-4">Último error técnico</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF3FA] dark:divide-slate-800/70 text-sm">
                {(overview?.devices || []).map((dev) => (
                  <tr key={dev.id} className="hover:bg-[#F8FBFF] dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#153057] dark:text-slate-100">
                        {dev.displayName}
                      </p>
                      <p className="text-xs text-[#6E809B] dark:text-slate-400">
                        @{dev.username} · {dev.stationName}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#314A6E] dark:text-slate-200">
                        {dev.deviceType === 'mobile' ? (
                          <Smartphone className="h-3.5 w-3.5 text-[#25589D]" />
                        ) : (
                          <Monitor className="h-3.5 w-3.5 text-[#25589D]" />
                        )}
                        {dev.label}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-[#465B7C] dark:text-slate-300">
                      {formatDateTime(dev.lastSyncAt)}
                    </td>
                    <td className="py-3 px-4 text-center text-xs font-mono font-semibold text-[#314A6E] dark:text-slate-200">
                      {dev.pendingChangesCount}
                    </td>
                    <td className="py-3 px-4">
                      {dev.status === 'revoked' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#7D90AD]">
                          Revocado
                        </span>
                      ) : dev.lastSyncStatus === 'ok' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E6B4B] dark:text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Al día
                        </span>
                      ) : dev.lastSyncStatus === 'error' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#A33737] dark:text-red-400">
                          <AlertTriangle className="h-3.5 w-3.5" /> Error
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#25589D] dark:text-blue-400">
                          <Clock className="h-3.5 w-3.5" /> Pendiente
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#6E809B] dark:text-slate-400 max-w-xs truncate">
                      {dev.lastSyncError || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SurfaceCard>

      {/* Admin Audit Log */}
      <SurfaceCard className="overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5ECF6] dark:border-slate-800 flex items-center gap-2">
          <History className="h-4 w-4 text-[#25589D]" />
          <h3 className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
            Auditoría administrativa (permisos, usuarios y accesos revocados)
          </h3>
        </div>
        {(auditLogs || []).length === 0 ? (
          <div className="py-10 text-center text-sm text-[#5B708F] dark:text-slate-400">
            Sin eventos administrativos registrados aún.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5ECF6] dark:border-slate-800 bg-[#F7FAFE] dark:bg-slate-900/60 text-[11px] font-semibold uppercase tracking-wider text-[#5B708F] dark:text-slate-400">
                  <th className="py-3 px-4">Fecha y hora</th>
                  <th className="py-3 px-4">Responsable</th>
                  <th className="py-3 px-4">Objetivo</th>
                  <th className="py-3 px-4">Detalle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF3FA] dark:divide-slate-800/70 text-xs">
                {(auditLogs || []).map((log) => (
                  <tr key={log.id} className="hover:bg-[#F8FBFF] dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono text-[#465B7C] dark:text-slate-300 whitespace-nowrap">
                      {formatDateTime(log.timestamp)}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-[#153057] dark:text-slate-100 whitespace-nowrap">
                      @{log.actorUsername}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-[#25589D] dark:text-blue-400 whitespace-nowrap">
                      {log.targetLabel}
                    </td>
                    <td className="py-2.5 px-4 text-[#465B7C] dark:text-slate-300">
                      {log.details}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SurfaceCard>
    </div>
  );
};
