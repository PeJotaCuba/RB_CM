import React, { useMemo, useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import {
  CheckCircle2,
  Loader2,
  Monitor,
  Search,
  ShieldAlert,
  Smartphone,
  Unlink,
  X,
} from 'lucide-react';
import { api } from '../../../../convex/_generated/api';
import type { Id } from '../../../../convex/_generated/dataModel';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../ToastProvider';
import { PageHeader, RBButton, SurfaceCard } from '../ui';

interface AdminDeviceRow {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  stationName: string;
  userRole: 'admin' | 'user';
  deviceId: string;
  deviceType: 'mobile' | 'desktop';
  label: string;
  platformHint: string;
  status: 'active' | 'revoked';
  registeredAt: string;
  lastSeenAt: string;
  lastSyncAt?: string;
  lastSyncStatus: 'ok' | 'pending' | 'error' | 'never';
  pendingChangesCount: number;
  lastSyncError: string;
  revokedAt?: string;
  revokedByUsername?: string;
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('es-ES', {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  } catch {
    return iso;
  }
}

export const AdminDevicesView: React.FC = () => {
  const { sessionToken, isOfflineSession } = useAuth();
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'revoked'>('active');
  const [typeFilter, setTypeFilter] = useState<'all' | 'mobile' | 'desktop'>('all');
  const [revokeTarget, setRevokeTarget] = useState<AdminDeviceRow | null>(null);
  const [revoking, setRevoking] = useState(false);

  const devices = useQuery(
    api.admin.listAllDevices,
    sessionToken && !isOfflineSession ? { sessionToken } : 'skip'
  ) as AdminDeviceRow[] | undefined;

  const revokeDeviceMut = useMutation(api.admin.revokeDeviceAccess);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (devices || []).filter((d) => {
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (typeFilter !== 'all' && d.deviceType !== typeFilter) return false;
      if (!q) return true;
      return (
        d.username.toLowerCase().includes(q) ||
        d.displayName.toLowerCase().includes(q) ||
        d.label.toLowerCase().includes(q) ||
        d.stationName.toLowerCase().includes(q)
      );
    });
  }, [devices, search, statusFilter, typeFilter]);

  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    try {
      await revokeDeviceMut({
        sessionToken,
        deviceRecordId: revokeTarget.id as Id<'devices'>,
      });
      showToast({
        title: 'Acceso revocado',
        description: `El equipo "${revokeTarget.label}" de @${revokeTarget.username} quedó desvinculado y se registró en auditoría.`,
        variant: 'success',
      });
      setRevokeTarget(null);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message.replace(/^\[CONVEX[^\]]*\]\s*/i, '').trim()
          : 'No se pudo revocar el acceso.';
      showToast({
        title: 'Error al revocar',
        description: msg,
        variant: 'error',
      });
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Dispositivos vinculados"
        subtitle="Supervisa los móviles y computadoras autorizados por usuario (límite: 2 móviles y 2 computadoras) y revoca accesos cuando sea necesario."
      />

      {isOfflineSession && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
          Sin conexión: conéctate a internet para consultar o revocar dispositivos.
        </div>
      )}

      <SurfaceCard className="overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-5 py-4 border-b border-[#E5ECF6] dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'revoked')}
              className="h-9 px-3 rounded-lg border border-[#D4DFEE] dark:border-slate-700 bg-[#FAFBFD] dark:bg-slate-800 text-xs font-medium text-[#153057] dark:text-slate-100"
            >
              <option value="active">Activos</option>
              <option value="revoked">Revocados</option>
              <option value="all">Todos los estados</option>
            </select>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | 'mobile' | 'desktop')}
              className="h-9 px-3 rounded-lg border border-[#D4DFEE] dark:border-slate-700 bg-[#FAFBFD] dark:bg-slate-800 text-xs font-medium text-[#153057] dark:text-slate-100"
            >
              <option value="all">Todos los tipos</option>
              <option value="mobile">Móviles</option>
              <option value="desktop">Computadoras</option>
            </select>
          </div>
          <div className="relative w-full md:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7D90AD]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar usuario o equipo..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#D4DFEE] dark:border-slate-700 bg-[#FAFBFD] dark:bg-slate-800 text-xs text-[#153057] dark:text-slate-100"
            />
          </div>
        </div>

        {!devices && !isOfflineSession ? (
          <div className="flex items-center justify-center py-12 text-sm text-[#5B708F]">
            <Loader2 className="h-4 w-4 animate-spin mr-2" />
            Cargando dispositivos...
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center text-sm text-[#5B708F] dark:text-slate-400">
            No se encontraron dispositivos con los filtros seleccionados.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5ECF6] dark:border-slate-800 bg-[#F7FAFE] dark:bg-slate-900/60 text-[11px] font-semibold uppercase tracking-wider text-[#5B708F] dark:text-slate-400">
                  <th className="py-3 px-4">Usuario</th>
                  <th className="py-3 px-4">Equipo</th>
                  <th className="py-3 px-4">Tipo</th>
                  <th className="py-3 px-4">Última conexión</th>
                  <th className="py-3 px-4">Estado</th>
                  <th className="py-3 px-4 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF3FA] dark:divide-slate-800/70 text-sm">
                {filtered.map((dev) => (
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
                      <p className="font-medium text-[#1F3556] dark:text-slate-200">{dev.label}</p>
                      <p className="text-xs text-[#6E809B] dark:text-slate-400">
                        Autorizado: {formatDateTime(dev.registeredAt)}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#314A6E] dark:text-slate-300">
                        {dev.deviceType === 'mobile' ? (
                          <>
                            <Smartphone className="h-3.5 w-3.5 text-[#25589D]" /> Móvil
                          </>
                        ) : (
                          <>
                            <Monitor className="h-3.5 w-3.5 text-[#25589D]" /> Computadora
                          </>
                        )}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#465B7C] dark:text-slate-300 font-mono">
                      {formatDateTime(dev.lastSeenAt)}
                    </td>
                    <td className="py-3 px-4">
                      {dev.status === 'active' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E6B4B] dark:text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Activo
                        </span>
                      ) : (
                        <div>
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#A33737] dark:text-red-400">
                            <ShieldAlert className="h-3.5 w-3.5" /> Revocado
                          </span>
                          {dev.revokedByUsername && (
                            <p className="text-[11px] text-[#6E809B] dark:text-slate-400">
                              Por @{dev.revokedByUsername} · {formatDateTime(dev.revokedAt)}
                            </p>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {dev.status === 'active' && (
                        <RBButton
                          variant="dangerOutline"
                          size="sm"
                          disabled={isOfflineSession}
                          onClick={() => setRevokeTarget(dev)}
                        >
                          <Unlink className="h-3.5 w-3.5" />
                          Revocar acceso
                        </RBButton>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SurfaceCard>

      {revokeTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2342]/60 p-4 backdrop-blur-xs"
          onClick={() => !revoking && setRevokeTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#DCE4EF] dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 bg-[#A33737] px-5 py-4 text-white">
              <div>
                <h3 className="font-display text-base font-bold">Revocar acceso al equipo</h3>
                <p className="text-xs text-red-100 mt-0.5">
                  Esta acción se registrará en el historial de auditoría.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !revoking && setRevokeTarget(null)}
                aria-label="Cerrar"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-sm text-[#314A6E] dark:text-slate-300">
              <p>
                ¿Deseas desvincular el equipo <strong>{revokeTarget.label}</strong> de{' '}
                <strong>@{revokeTarget.username}</strong>?
              </p>
              <p className="text-xs text-[#647894] dark:text-slate-400">
                Su sesión activa se cerrará y no podrá volver a sincronizar con Convex hasta que
                vuelva a iniciar sesión. Los respaldos locales guardados en ese equipo no se
                borran.
              </p>
              <div className="flex justify-end gap-2 pt-1">
                <RBButton
                  variant="secondary"
                  size="md"
                  onClick={() => setRevokeTarget(null)}
                  disabled={revoking}
                >
                  Cancelar
                </RBButton>
                <RBButton
                  variant="dangerOutline"
                  size="md"
                  disabled={revoking}
                  onClick={() => void handleConfirmRevoke()}
                >
                  {revoking ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Unlink className="h-4 w-4" />
                  )}
                  Confirmar revocación
                </RBButton>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
