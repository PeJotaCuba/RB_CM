import React, { useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { Loader2, Monitor, Smartphone, Unlink } from 'lucide-react';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { useAuth } from '../context/AuthContext';
import type { LinkedDeviceSummary } from '../types';
import { useToast } from './ToastProvider';
import { RBButton, SurfaceCard } from './ui';

function formatLastSeen(iso?: string): string {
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

export const LinkedDevicesCard: React.FC = () => {
  const { sessionToken, isOfflineSession } = useAuth();
  const { showToast } = useToast();
  const [unlinkingId, setUnlinkingId] = useState<string | null>(null);

  const devices = useQuery(
    api.auth.listMyDevices,
    sessionToken && !isOfflineSession ? { sessionToken } : 'skip'
  ) as LinkedDeviceSummary[] | undefined;

  const myLimits = useQuery(
    api.auth.getMyDeviceLimits,
    sessionToken && !isOfflineSession ? { sessionToken } : 'skip'
  ) as
    | {
        isUnlimited: boolean;
        maxMobileDevices: number | null;
        maxDesktopDevices: number | null;
        usesCustomDeviceLimits: boolean;
      }
    | undefined;

  const unlinkMut = useMutation(api.auth.unlinkMyDevice);

  const activeDevices = (devices || []).filter((d) => d.status === 'active');
  const mobileCount = activeDevices.filter((d) => d.deviceType === 'mobile').length;
  const desktopCount = activeDevices.filter((d) => d.deviceType === 'desktop').length;
  const maxMobileLabel = myLimits?.isUnlimited ? '∞' : String(myLimits?.maxMobileDevices ?? 2);
  const maxDesktopLabel = myLimits?.isUnlimited ? '∞' : String(myLimits?.maxDesktopDevices ?? 2);

  const handleUnlink = async (dev: LinkedDeviceSummary) => {
    setUnlinkingId(dev.id);
    try {
      await unlinkMut({
        sessionToken,
        targetDeviceRecordId: dev.id as Id<'devices'>,
      });
      showToast({
        title: 'Equipo desvinculado',
        description: `"${dev.label}" ya no ocupa cupo en tu cuenta.`,
        variant: 'info',
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message.replace(/^\[CONVEX[^\]]*\]\s*/i, '').trim()
          : 'No se pudo desvincular el equipo.';
      showToast({
        title: 'Error al desvincular',
        description: msg,
        variant: 'error',
      });
    } finally {
      setUnlinkingId(null);
    }
  };

  return (
    <SurfaceCard className="p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
            Mis dispositivos vinculados
          </h3>
          <p className="text-xs text-[#5B708F] dark:text-slate-400 mt-0.5">
            {myLimits?.isUnlimited
              ? 'Tu cuenta de administrador no tiene límite de equipos vinculados.'
              : `Tu cuenta autoriza hasta ${maxMobileLabel} móviles y ${maxDesktopLabel} computadoras. Reabrir en el mismo equipo no ocupa otro cupo.`}
          </p>
        </div>
        {!isOfflineSession && devices && (
          <div className="flex items-center gap-3 text-xs font-mono font-semibold text-[#1E4178] dark:text-blue-300">
            <span>
              Móviles: {myLimits?.isUnlimited ? mobileCount : `${mobileCount}/${maxMobileLabel}`}
            </span>
            <span>
              PCs: {myLimits?.isUnlimited ? desktopCount : `${desktopCount}/${maxDesktopLabel}`}
            </span>
          </div>
        )}
      </div>

      {isOfflineSession ? (
        <p className="text-xs text-[#6E809B] dark:text-slate-400">
          Sin conexión: tus cambios siguen guardándose localmente. Conéctate para administrar equipos vinculados.
        </p>
      ) : !devices ? (
        <div className="flex items-center text-xs text-[#5B708F]">
          <Loader2 className="h-3.5 w-3.5 animate-spin mr-2" />
          Consultando dispositivos...
        </div>
      ) : activeDevices.length === 0 ? (
        <p className="text-xs text-[#6E809B] dark:text-slate-400">
          No hay equipos activos registrados aún.
        </p>
      ) : (
        <div className="space-y-2.5">
          {activeDevices.map((dev) => (
            <div
              key={dev.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DCE4EF] dark:border-slate-700 bg-[#F7FAFE] dark:bg-slate-800/50 p-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#25589D]/12 text-[#25589D] dark:text-blue-300">
                  {dev.deviceType === 'mobile' ? (
                    <Smartphone className="h-4 w-4" />
                  ) : (
                    <Monitor className="h-4 w-4" />
                  )}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#153057] dark:text-slate-100 truncate">
                    {dev.label}
                    {dev.isCurrent && (
                      <span className="ml-2 text-[11px] font-bold text-[#25589D] dark:text-blue-400">
                        (Este equipo)
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-[#5B708F] dark:text-slate-400">
                    Última conexión: {formatLastSeen(dev.lastSeenAt)}
                  </p>
                </div>
              </div>

              {!dev.isCurrent && (
                <RBButton
                  variant="dangerOutline"
                  size="sm"
                  disabled={Boolean(unlinkingId)}
                  onClick={() => void handleUnlink(dev)}
                >
                  {unlinkingId === dev.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Unlink className="h-3.5 w-3.5" />
                  )}
                  Desvincular
                </RBButton>
              )}
            </div>
          ))}
        </div>
      )}
    </SurfaceCard>
  );
};
