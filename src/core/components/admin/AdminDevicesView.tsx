import React, { useMemo, useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import {
  CheckCircle2,
  Loader2,
  Monitor,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
  Unlink,
  Users,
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
  isSpecialist: boolean;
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

interface UserDeviceSummary {
  userId: string;
  username: string;
  displayName: string;
  stationName: string;
  role: 'admin' | 'user';
  isSpecialist: boolean;
  active: boolean;
  mobileCount: number;
  desktopCount: number;
  maxMobileDevices: number;
  maxDesktopDevices: number;
  customMaxMobileDevices?: number;
  customMaxDesktopDevices?: number;
  usesCustomDeviceLimits?: boolean;
  lastSeenAt: string | null;
}

const LIMIT_OPTIONS = [2, 3, 4, 5] as const;

function parseConvexError(err: unknown, fallback: string): string {
  const data =
    err && typeof err === 'object' && 'data' in err
      ? (err as { data?: unknown }).data
      : undefined;
  if (typeof data === 'string' && data.trim()) return data.trim();
  if (err instanceof Error) {
    return (
      err.message
        .replace(/^\[CONVEX[^\]]*\]\s*/i, '')
        .replace(/\[Request ID:[^\]]*\]\s*/i, '')
        .replace(/^(Server Error|Uncaught ConvexError:?)\s*/i, '')
        .trim() || fallback
    );
  }
  return fallback;
}

function formatDateTime(iso?: string | null): string {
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
  const [selectedUserId, setSelectedUserId] = useState<string>('all');
  const [revokeTarget, setRevokeTarget] = useState<AdminDeviceRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminDeviceRow | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [reactivatingId, setReactivatingId] = useState<string | null>(null);

  // Global device limits state
  const [globalMobileDraft, setGlobalMobileDraft] = useState<number>(2);
  const [globalDesktopDraft, setGlobalDesktopDraft] = useState<number>(2);
  const [clearOverridesDraft, setClearOverridesDraft] = useState(false);
  const [savingGlobalLimits, setSavingGlobalLimits] = useState(false);
  const [globalSyncedKey, setGlobalSyncedKey] = useState<string>('');

  // Per-user device limit modal state
  const [limitUserTarget, setLimitUserTarget] = useState<UserDeviceSummary | null>(null);
  const [userUseGlobal, setUserUseGlobal] = useState(true);
  const [userMobileDraft, setUserMobileDraft] = useState<number>(2);
  const [userDesktopDraft, setUserDesktopDraft] = useState<number>(2);
  const [savingUserLimits, setSavingUserLimits] = useState(false);

  const overview = useQuery(
    api.admin.getDevicesOverview,
    sessionToken && !isOfflineSession ? { sessionToken } : 'skip'
  ) as
    | {
        limits: {
          maxMobileDevices: number;
          maxDesktopDevices: number;
          minLimit?: number;
          maxLimit?: number;
          customUsersCount?: number;
          updatedAt?: string;
          updatedByUsername?: string;
        };
        userSummaries: UserDeviceSummary[];
        devices: AdminDeviceRow[];
      }
    | undefined;

  const revokeDeviceMut = useMutation(api.admin.revokeDeviceAccess);
  const deleteDeviceMut = useMutation(api.admin.deleteDeviceRecord);
  const reactivateDeviceMut = useMutation(api.admin.reactivateDeviceAccess);
  const updateGlobalLimitsMut = useMutation(api.admin.updateGlobalDeviceLimits);
  const updateUserLimitsMut = useMutation(api.admin.updateUserDeviceLimits);

  React.useEffect(() => {
    if (!overview?.limits) return;
    const key = `${overview.limits.maxMobileDevices}:${overview.limits.maxDesktopDevices}:${overview.limits.updatedAt || ''}`;
    if (key !== globalSyncedKey) {
      setGlobalMobileDraft(overview.limits.maxMobileDevices);
      setGlobalDesktopDraft(overview.limits.maxDesktopDevices);
      setGlobalSyncedKey(key);
    }
  }, [overview?.limits, globalSyncedKey]);

  const handleSaveGlobalLimits = async () => {
    if (!sessionToken) return;
    setSavingGlobalLimits(true);
    try {
      const res = (await updateGlobalLimitsMut({
        sessionToken,
        maxMobileDevices: globalMobileDraft,
        maxDesktopDevices: globalDesktopDraft,
        clearUserOverrides: clearOverridesDraft,
      })) as { clearedOverridesCount?: number };
      const clearedNote =
        clearOverridesDraft && (res.clearedOverridesCount ?? 0) > 0
          ? ` Se restablecieron ${res.clearedOverridesCount} usuarios con cupo personalizado.`
          : '';
      showToast({
        title: 'Límite global actualizado',
        description: `Ahora el cupo general es de ${globalMobileDraft} móviles y ${globalDesktopDraft} PC.${clearedNote}`,
        variant: 'success',
      });
      setClearOverridesDraft(false);
    } catch (err) {
      showToast({
        title: 'No se pudo actualizar',
        description: parseConvexError(err, 'No se pudo guardar el límite global.'),
        variant: 'error',
      });
    } finally {
      setSavingGlobalLimits(false);
    }
  };

  const openUserLimitsModal = (u: UserDeviceSummary) => {
    setLimitUserTarget(u);
    const hasCustom = Boolean(u.usesCustomDeviceLimits);
    setUserUseGlobal(!hasCustom);
    setUserMobileDraft(u.maxMobileDevices);
    setUserDesktopDraft(u.maxDesktopDevices);
  };

  const handleSaveUserLimits = async () => {
    if (!sessionToken || !limitUserTarget) return;
    setSavingUserLimits(true);
    try {
      await updateUserLimitsMut({
        sessionToken,
        targetUserId: limitUserTarget.userId as Id<'users'>,
        useGlobal: userUseGlobal,
        maxMobileDevices: userUseGlobal ? null : userMobileDraft,
        maxDesktopDevices: userUseGlobal ? null : userDesktopDraft,
      });
      showToast({
        title: 'Cupo de usuario actualizado',
        description: userUseGlobal
          ? `@${limitUserTarget.username} ahora usa el límite global.`
          : `@${limitUserTarget.username}: ${userMobileDraft} móviles y ${userDesktopDraft} PC.`,
        variant: 'success',
      });
      setLimitUserTarget(null);
    } catch (err) {
      showToast({
        title: 'No se pudo actualizar',
        description: parseConvexError(err, 'No se pudo guardar el cupo del usuario.'),
        variant: 'error',
      });
    } finally {
      setSavingUserLimits(false);
    }
  };

  const filteredDevices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (overview?.devices || []).filter((d) => {
      if (selectedUserId !== 'all' && d.userId !== selectedUserId) return false;
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (typeFilter !== 'all' && d.deviceType !== typeFilter) return false;
      if (!q) return true;
      return (
        d.username.toLowerCase().includes(q) ||
        d.displayName.toLowerCase().includes(q) ||
        d.label.toLowerCase().includes(q) ||
        d.stationName.toLowerCase().includes(q) ||
        d.platformHint.toLowerCase().includes(q)
      );
    });
  }, [overview, search, statusFilter, typeFilter, selectedUserId]);

  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    try {
      await revokeDeviceMut({
        sessionToken,
        deviceRecordId: revokeTarget.id as Id<'devices'>,
      });
      showToast({
        title: 'Equipo desactivado',
        description: `Se desactivó "${revokeTarget.label}" de @${revokeTarget.username} y se liberó su cupo.`,
        variant: 'success',
      });
      setRevokeTarget(null);
    } catch (err) {
      const data =
        err && typeof err === 'object' && 'data' in err
          ? (err as { data?: unknown }).data
          : undefined;
      const msg =
        typeof data === 'string' && data.trim()
          ? data.trim()
          : err instanceof Error
          ? err.message
              .replace(/^\[CONVEX[^\]]*\]\s*/i, '')
              .replace(/\[Request ID:[^\]]*\]\s*/i, '')
              .replace(/^(Server Error|Uncaught ConvexError:?)\s*/i, '')
              .trim()
          : 'No se pudo desactivar el equipo.';
      showToast({ title: 'Error', description: msg, variant: 'error' });
    } finally {
      setRevoking(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteDeviceMut({
        sessionToken,
        deviceRecordId: deleteTarget.id as Id<'devices'>,
      });
      showToast({
        title: 'Equipo eliminado',
        description: `Se eliminó definitivamente "${deleteTarget.label}" de @${deleteTarget.username}.`,
        variant: 'success',
      });
      setDeleteTarget(null);
    } catch (err) {
      const data =
        err && typeof err === 'object' && 'data' in err
          ? (err as { data?: unknown }).data
          : undefined;
      const msg =
        typeof data === 'string' && data.trim()
          ? data.trim()
          : err instanceof Error
          ? err.message
              .replace(/^\[CONVEX[^\]]*\]\s*/i, '')
              .replace(/\[Request ID:[^\]]*\]\s*/i, '')
              .replace(/^(Server Error|Uncaught ConvexError:?)\s*/i, '')
              .trim()
          : 'No se pudo eliminar el equipo.';
      showToast({ title: 'Error al eliminar', description: msg, variant: 'error' });
    } finally {
      setDeleting(false);
    }
  };

  const handleReactivate = async (dev: AdminDeviceRow) => {
    setReactivatingId(dev.id);
    try {
      await reactivateDeviceMut({
        sessionToken,
        deviceRecordId: dev.id as Id<'devices'>,
      });
      showToast({
        title: 'Equipo reactivado',
        description: `"${dev.label}" de @${dev.username} vuelve a estar autorizado.`,
        variant: 'success',
      });
    } catch (err) {
      const data =
        err && typeof err === 'object' && 'data' in err
          ? (err as { data?: unknown }).data
          : undefined;
      const msg =
        typeof data === 'string' && data.trim()
          ? data.trim()
          : err instanceof Error
          ? err.message
              .replace(/^\[CONVEX[^\]]*\]\s*/i, '')
              .replace(/\[Request ID:[^\]]*\]\s*/i, '')
              .replace(/^(Server Error|Uncaught ConvexError:?)\s*/i, '')
              .trim()
          : 'No se pudo reactivar el equipo.';
      showToast({ title: 'No se pudo reactivar', description: msg, variant: 'error' });
    } finally {
      setReactivatingId(null);
    }
  };

  const globalLimitsChanged =
    Boolean(overview?.limits) &&
    (globalMobileDraft !== overview?.limits.maxMobileDevices ||
      globalDesktopDraft !== overview?.limits.maxDesktopDevices ||
      clearOverridesDraft);

  const customUsersCount = overview?.limits.customUsersCount ?? 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Dispositivos registrados"
        subtitle="Configura cuántos móviles y PC puede registrar cada cuenta (de 2 a 5 por tipo), de forma global o usuario por usuario. Solo el administrador puede desactivar, eliminar o ampliar cupos."
      />

      {isOfflineSession && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Sin conexión: conéctate a internet para consultar o modificar dispositivos y cupos.
        </div>
      )}

      {/* Global device limits control */}
      {overview && (
        <SurfaceCard className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[#153057]">
                <SlidersHorizontal className="h-4 w-4 text-[#25589D]" />
                Límite global de dispositivos
              </h3>
              <p className="text-xs text-[#5B708F] mt-0.5">
                Se aplica automáticamente a todos los usuarios sin cupo personalizado. Mínimo 2 y máximo 5 por tipo.
              </p>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-[#5B708F]">
              <span className="rounded-md bg-[#EEF4FC] px-2 py-1 font-semibold text-[#1E4178]">
                Actual: {overview.limits.maxMobileDevices} móviles · {overview.limits.maxDesktopDevices} PC
              </span>
              {customUsersCount > 0 && (
                <span className="rounded-md bg-amber-50 border border-amber-200 px-2 py-1 font-semibold text-amber-800">
                  {customUsersCount} personalizado{customUsersCount === 1 ? '' : 's'}
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto] gap-3 items-end">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-[#153057] mb-1.5">
                <Smartphone className="h-3.5 w-3.5 text-[#25589D]" />
                Máximo de móviles (global)
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {LIMIT_OPTIONS.map((num) => (
                  <button
                    key={num}
                    type="button"
                    disabled={isOfflineSession || savingGlobalLimits}
                    onClick={() => setGlobalMobileDraft(num)}
                    className={`h-9 rounded-lg border text-sm font-mono font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                      globalMobileDraft === num
                        ? 'border-[#25589D] bg-[#25589D] text-white'
                        : 'border-[#D4DFEE] bg-[#FAFBFD] text-[#153057] hover:border-[#25589D]/60 hover:bg-[#EEF4FC]'
                    }`}
                  >
                    {num}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-[#153057] mb-1.5">
                <Monitor className="h-3.5 w-3.5 text-[#25589D]" />
                Máximo de PC (global)
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {LIMIT_OPTIONS.map((num) => (
                  <button
                    key={num}
                    type="button"
                    disabled={isOfflineSession || savingGlobalLimits}
                    onClick={() => setGlobalDesktopDraft(num)}
                    className={`h-9 rounded-lg border text-sm font-mono font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                      globalDesktopDraft === num
                        ? 'border-[#25589D] bg-[#25589D] text-white'
                        : 'border-[#D4DFEE] bg-[#FAFBFD] text-[#153057] hover:border-[#25589D]/60 hover:bg-[#EEF4FC]'
                    }`}
                  >
                    {num}
                  </button>
                ))}
              </div>
            </div>

            <RBButton
              variant="primary"
              size="md"
              disabled={isOfflineSession || savingGlobalLimits || !globalLimitsChanged}
              onClick={() => void handleSaveGlobalLimits()}
              className="w-full lg:w-auto min-h-[38px]"
            >
              {savingGlobalLimits ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Guardar global
            </RBButton>
          </div>

          {customUsersCount > 0 && (
            <label className="flex items-start gap-2 text-xs text-[#465B7C] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={clearOverridesDraft}
                onChange={(e) => setClearOverridesDraft(e.target.checked)}
                disabled={isOfflineSession || savingGlobalLimits}
                className="mt-0.5 h-4 w-4 rounded border-[#B6C7E2] text-[#25589D] focus:ring-[#25589D]/30"
              />
              <span>
                Aplicar también a los <strong>{customUsersCount}</strong> usuario
                {customUsersCount === 1 ? '' : 's'} con cupo personalizado (restablecer al límite global).
              </span>
            </label>
          )}

          <p className="text-[11px] text-[#6E809B]">
            Reducir un cupo no desconecta equipos ya activos; solo impide registrar o reactivar equipos adicionales mientras el usuario iguale o supere el nuevo límite.
          </p>
        </SurfaceCard>
      )}

      {/* Per-user quota cards */}
      {overview && overview.userSummaries.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[#153057]">
              <Users className="h-4 w-4 text-[#25589D]" />
              Cupos por usuario
            </h3>
            {selectedUserId !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedUserId('all')}
                className="text-xs font-semibold text-[#25589D] hover:underline cursor-pointer"
              >
                Ver todos los usuarios
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {overview.userSummaries.map((u) => {
              const isSelected = selectedUserId === u.userId;
              const isAdmin = u.role === 'admin';
              const isCustom = Boolean(!isAdmin && u.usesCustomDeviceLimits);
              return (
                <div
                  key={u.userId}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedUserId(isSelected ? 'all' : u.userId)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedUserId(isSelected ? 'all' : u.userId);
                    }
                  }}
                  className={`text-left rounded-xl border p-4 transition-all cursor-pointer ${
                    isSelected
                      ? 'border-[#25589D] bg-[#EEF4FC] ring-2 ring-[#25589D]/20'
                      : 'border-[#DCE4EF] bg-white hover:border-[#B6C7E2] hover:bg-[#F9FBFE]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-[#153057] truncate">
                        {u.displayName}
                      </p>
                      <p className="text-xs text-[#6E809B] truncate">
                        @{u.username} · {u.stationName}
                      </p>
                    </div>
                    {isAdmin ? (
                      <span className="shrink-0 rounded-md bg-[#E9F0FA] px-2 py-0.5 text-[10px] font-semibold text-[#1E4178]">
                        Admin
                      </span>
                    ) : u.isSpecialist ? (
                      <span className="shrink-0 inline-flex items-center gap-0.5 rounded-md bg-[#FBECEC] px-2 py-0.5 text-[10px] font-semibold text-[#A33737]">
                        <Sparkles className="h-2.5 w-2.5" />
                        Especialista
                      </span>
                    ) : (
                      <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                        Usuario
                      </span>
                    )}
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <div className="rounded-lg border border-[#E5ECF6] bg-[#F7FAFE] px-2.5 py-2">
                      <div className="flex items-center justify-between text-[11px] text-[#5B708F]">
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Smartphone className="h-3.5 w-3.5 text-[#25589D]" />
                          Móviles
                        </span>
                        <span className="font-mono font-bold text-[#153057]">
                          {isAdmin ? u.mobileCount : `${u.mobileCount}/${u.maxMobileDevices}`}
                        </span>
                      </div>
                      {!isAdmin && (
                        <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#DCE4F0] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              u.mobileCount >= u.maxMobileDevices ? 'bg-[#A33737]' : 'bg-[#25589D]'
                            }`}
                            style={{
                              width: `${Math.min(100, (u.mobileCount / u.maxMobileDevices) * 100)}%`,
                            }}
                          />
                        </div>
                      )}
                    </div>

                    <div className="rounded-lg border border-[#E5ECF6] bg-[#F7FAFE] px-2.5 py-2">
                      <div className="flex items-center justify-between text-[11px] text-[#5B708F]">
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Monitor className="h-3.5 w-3.5 text-[#25589D]" />
                          PC
                        </span>
                        <span className="font-mono font-bold text-[#153057]">
                          {isAdmin ? u.desktopCount : `${u.desktopCount}/${u.maxDesktopDevices}`}
                        </span>
                      </div>
                      {!isAdmin && (
                        <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#DCE4F0] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              u.desktopCount >= u.maxDesktopDevices ? 'bg-[#A33737]' : 'bg-[#25589D]'
                            }`}
                            style={{
                              width: `${Math.min(100, (u.desktopCount / u.maxDesktopDevices) * 100)}%`,
                            }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-[#6E809B]">
                    <span className="truncate">
                      Última: <span className="font-mono">{formatDateTime(u.lastSeenAt)}</span>
                    </span>
                    {!isAdmin && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            isCustom
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {isCustom ? 'Personalizado' : 'Global'}
                        </span>
                        <button
                          type="button"
                          disabled={isOfflineSession}
                          onClick={(e) => {
                            e.stopPropagation();
                            openUserLimitsModal(u);
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-[#CBD8EC] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#25589D] hover:bg-[#EDF3FB] disabled:opacity-50 cursor-pointer"
                        >
                          <SlidersHorizontal className="h-3 w-3" />
                          Ajustar
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Devices list */}
      <SurfaceCard className="overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-4 sm:px-5 py-4 border-b border-[#E5ECF6]">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'revoked')}
              className="h-10 sm:h-9 px-3 rounded-lg border border-[#D4DFEE] bg-[#FAFBFD] text-xs font-medium text-[#153057]"
            >
              <option value="active">Activos</option>
              <option value="revoked">Revocados</option>
              <option value="all">Todos los estados</option>
            </select>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | 'mobile' | 'desktop')}
              className="h-10 sm:h-9 px-3 rounded-lg border border-[#D4DFEE] bg-[#FAFBFD] text-xs font-medium text-[#153057]"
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
              className="w-full h-10 sm:h-9 pl-9 pr-3 rounded-lg border border-[#D4DFEE] bg-[#FAFBFD] text-xs text-[#153057] placeholder:text-[#8A9BB5]"
            />
          </div>
        </div>

        {!overview && !isOfflineSession ? (
          <div className="flex items-center justify-center py-12 text-sm text-[#5B708F]">
            <Loader2 className="h-4 w-4 animate-spin mr-2" />
            Cargando dispositivos...
          </div>
        ) : filteredDevices.length === 0 ? (
          <div className="py-12 text-center text-sm text-[#5B708F] px-4">
            No se encontraron dispositivos con los filtros seleccionados.
          </div>
        ) : (
          <>
            {/* Mobile Card Layout */}
            <div className="md:hidden divide-y divide-[#EEF3FA]">
              {filteredDevices.map((dev) => (
                <div key={dev.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#ECF2FB] text-[#25589D]">
                        {dev.deviceType === 'mobile' ? (
                          <Smartphone className="h-4 w-4" />
                        ) : (
                          <Monitor className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-[#153057] truncate">
                          {dev.label}
                        </p>
                        <p className="text-xs text-[#6E809B] truncate">
                          {dev.displayName} (@{dev.username})
                        </p>
                        <p className="text-[11px] text-[#7D90AD] truncate">{dev.stationName}</p>
                      </div>
                    </div>
                    {dev.status === 'active' ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#EBF7F1] px-2 py-0.5 text-[11px] font-semibold text-[#1E6B4B]">
                        <CheckCircle2 className="h-3 w-3" /> Activo
                      </span>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#FBECEC] px-2 py-0.5 text-[11px] font-semibold text-[#A33737]">
                        <ShieldAlert className="h-3 w-3" /> Revocado
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px] rounded-lg bg-[#F7FAFE] border border-[#E5ECF6] p-2.5">
                    <div>
                      <p className="text-[#7D90AD]">Registrado</p>
                      <p className="font-mono font-medium text-[#314A6E]">
                        {formatDateTime(dev.registeredAt)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#7D90AD]">Última conexión</p>
                      <p className="font-mono font-medium text-[#314A6E]">
                        {formatDateTime(dev.lastSeenAt)}
                      </p>
                    </div>
                  </div>

                  {dev.status === 'revoked' && dev.revokedByUsername && (
                    <p className="text-[11px] text-[#6E809B]">
                      Revocado por @{dev.revokedByUsername} · {formatDateTime(dev.revokedAt)}
                    </p>
                  )}

                  <div className="flex items-center gap-2">
                    {dev.status === 'active' ? (
                      <RBButton
                        variant="secondary"
                        size="sm"
                        disabled={isOfflineSession}
                        onClick={() => setRevokeTarget(dev)}
                        className="flex-1 min-h-[40px]"
                      >
                        <Unlink className="h-3.5 w-3.5" />
                        Desactivar
                      </RBButton>
                    ) : (
                      <RBButton
                        variant="secondary"
                        size="sm"
                        disabled={isOfflineSession || reactivatingId === dev.id}
                        onClick={() => void handleReactivate(dev)}
                        className="flex-1 min-h-[40px]"
                      >
                        {reactivatingId === dev.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RotateCcw className="h-3.5 w-3.5" />
                        )}
                        Reactivar
                      </RBButton>
                    )}
                    <RBButton
                      variant="dangerOutline"
                      size="sm"
                      disabled={isOfflineSession}
                      onClick={() => setDeleteTarget(dev)}
                      className="min-h-[40px] px-3"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Eliminar
                    </RBButton>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table Layout */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5ECF6] bg-[#F7FAFE] text-[11px] font-semibold uppercase tracking-wider text-[#5B708F]">
                    <th className="py-3 px-4">Usuario</th>
                    <th className="py-3 px-4">Equipo</th>
                    <th className="py-3 px-4">Tipo</th>
                    <th className="py-3 px-4">Última conexión</th>
                    <th className="py-3 px-4">Última sinc.</th>
                    <th className="py-3 px-4">Estado</th>
                    <th className="py-3 px-4 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF3FA] text-sm">
                  {filteredDevices.map((dev) => (
                    <tr key={dev.id} className="hover:bg-[#F8FBFF]">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#153057]">{dev.displayName}</p>
                        <p className="text-xs text-[#6E809B]">
                          @{dev.username} · {dev.stationName}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-[#1F3556]">{dev.label}</p>
                        <p className="text-xs text-[#6E809B]">
                          Registrado: {formatDateTime(dev.registeredAt)}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#314A6E]">
                          {dev.deviceType === 'mobile' ? (
                            <>
                              <Smartphone className="h-3.5 w-3.5 text-[#25589D]" /> Móvil
                            </>
                          ) : (
                            <>
                              <Monitor className="h-3.5 w-3.5 text-[#25589D]" /> PC
                            </>
                          )}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#465B7C] font-mono">
                        {formatDateTime(dev.lastSeenAt)}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#465B7C] font-mono">
                        {dev.lastSyncAt ? formatDateTime(dev.lastSyncAt) : '—'}
                      </td>
                      <td className="py-3 px-4">
                        {dev.status === 'active' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E6B4B]">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Activo
                          </span>
                        ) : (
                          <div>
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#A33737]">
                              <ShieldAlert className="h-3.5 w-3.5" /> Revocado
                            </span>
                            {dev.revokedByUsername && (
                              <p className="text-[11px] text-[#6E809B]">
                                Por @{dev.revokedByUsername} · {formatDateTime(dev.revokedAt)}
                              </p>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {dev.status === 'active' ? (
                            <RBButton
                              variant="secondary"
                              size="sm"
                              disabled={isOfflineSession}
                              onClick={() => setRevokeTarget(dev)}
                            >
                              <Unlink className="h-3.5 w-3.5" />
                              Desactivar
                            </RBButton>
                          ) : (
                            <RBButton
                              variant="secondary"
                              size="sm"
                              disabled={isOfflineSession || reactivatingId === dev.id}
                              onClick={() => void handleReactivate(dev)}
                            >
                              {reactivatingId === dev.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <RotateCcw className="h-3.5 w-3.5" />
                              )}
                              Reactivar
                            </RBButton>
                          )}
                          <button
                            type="button"
                            disabled={isOfflineSession}
                            onClick={() => setDeleteTarget(dev)}
                            title="Eliminar equipo definitivamente"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#EBCACA] text-[#A33737] hover:bg-[#FDF2F2] disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </SurfaceCard>

      {revokeTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2342]/60 p-4 backdrop-blur-xs"
          onClick={() => !revoking && setRevokeTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#DCE4EF] bg-white shadow-2xl overflow-hidden"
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
            <div className="p-5 space-y-4 text-sm text-[#314A6E]">
              <p>
                ¿Deseas desvincular el equipo <strong>{revokeTarget.label}</strong> de{' '}
                <strong>@{revokeTarget.username}</strong>?
              </p>
              <p className="text-xs text-[#647894]">
                Su sesión activa se cerrará y no podrá volver a sincronizar hasta iniciar sesión
                nuevamente. Los respaldos locales guardados en ese equipo no se borran.
              </p>
              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-1">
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

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2342]/60 p-4 backdrop-blur-xs"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#DCE4EF] bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 bg-[#A33737] px-5 py-4 text-white">
              <div>
                <h3 className="font-display text-base font-bold">Eliminar equipo definitivamente</h3>
                <p className="text-xs text-red-100 mt-0.5">
                  Libera el cupo del usuario y cierra cualquier sesión de ese dispositivo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !deleting && setDeleteTarget(null)}
                aria-label="Cerrar"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-sm text-[#314A6E]">
              <p>
                ¿Seguro que deseas eliminar <strong>{deleteTarget.label}</strong> de{' '}
                <strong>@{deleteTarget.username}</strong>?
              </p>
              <p className="text-xs text-[#647894]">
                Esta acción quita el registro del servidor y permite al usuario registrar un nuevo
                equipo en su lugar respetando su cupo configurado.
              </p>
              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-1">
                <RBButton
                  variant="secondary"
                  size="md"
                  onClick={() => setDeleteTarget(null)}
                  disabled={deleting}
                >
                  Cancelar
                </RBButton>
                <RBButton
                  variant="dangerOutline"
                  size="md"
                  disabled={deleting}
                  onClick={() => void handleConfirmDelete()}
                >
                  {deleting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}
                  Eliminar equipo
                </RBButton>
              </div>
            </div>
          </div>
        </div>
      )}

      {limitUserTarget && overview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2342]/60 p-4 backdrop-blur-xs"
          onClick={() => !savingUserLimits && setLimitUserTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#DCE4EF] bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 bg-[#1E4178] px-5 py-4 text-white">
              <div>
                <h3 className="font-display text-base font-bold">Ajustar cupo de dispositivos</h3>
                <p className="text-xs text-blue-100/85 mt-0.5">
                  {limitUserTarget.displayName} (@{limitUserTarget.username}) · {limitUserTarget.stationName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => !savingUserLimits && setLimitUserTarget(null)}
                aria-label="Cerrar"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#E5ECF6] bg-[#F7FAFE] p-3 text-xs text-[#314A6E]">
                <div>
                  <span className="text-[#6E809B]">Móviles activos</span>
                  <p className="font-mono font-bold text-sm text-[#153057]">
                    {limitUserTarget.mobileCount}
                  </p>
                </div>
                <div>
                  <span className="text-[#6E809B]">PC activos</span>
                  <p className="font-mono font-bold text-sm text-[#153057]">
                    {limitUserTarget.desktopCount}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <label className="flex items-start gap-2.5 rounded-xl border border-[#DCE4EF] p-3 cursor-pointer hover:bg-[#F8FBFF]">
                  <input
                    type="radio"
                    name="limitMode"
                    checked={userUseGlobal}
                    onChange={() => setUserUseGlobal(true)}
                    className="mt-0.5 text-[#25589D]"
                  />
                  <div className="text-xs">
                    <p className="font-semibold text-[#153057]">Usar límite global</p>
                    <p className="text-[#5B708F]">
                      Actualmente {overview.limits.maxMobileDevices} móviles y {overview.limits.maxDesktopDevices} PC. Se actualizará automáticamente si cambia el global.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 rounded-xl border border-[#DCE4EF] p-3 cursor-pointer hover:bg-[#F8FBFF]">
                  <input
                    type="radio"
                    name="limitMode"
                    checked={!userUseGlobal}
                    onChange={() => setUserUseGlobal(false)}
                    className="mt-0.5 text-[#25589D]"
                  />
                  <div className="text-xs">
                    <p className="font-semibold text-[#153057]">Cupo personalizado (2 a 5)</p>
                    <p className="text-[#5B708F]">
                      Define límites independientes solo para este usuario.
                    </p>
                  </div>
                </label>
              </div>

              {!userUseGlobal && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                  <div>
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-[#153057] mb-1.5">
                      <Smartphone className="h-3.5 w-3.5 text-[#25589D]" />
                      Móviles
                    </label>
                    <div className="grid grid-cols-4 gap-1.5">
                      {LIMIT_OPTIONS.map((num) => (
                        <button
                          key={num}
                          type="button"
                          onClick={() => setUserMobileDraft(num)}
                          className={`h-9 rounded-lg border text-sm font-mono font-bold transition-colors cursor-pointer ${
                            userMobileDraft === num
                              ? 'border-[#25589D] bg-[#25589D] text-white'
                              : 'border-[#D4DFEE] bg-[#FAFBFD] text-[#153057] hover:border-[#25589D]/60 hover:bg-[#EEF4FC]'
                          }`}
                        >
                          {num}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-[#153057] mb-1.5">
                      <Monitor className="h-3.5 w-3.5 text-[#25589D]" />
                      PC
                    </label>
                    <div className="grid grid-cols-4 gap-1.5">
                      {LIMIT_OPTIONS.map((num) => (
                        <button
                          key={num}
                          type="button"
                          onClick={() => setUserDesktopDraft(num)}
                          className={`h-9 rounded-lg border text-sm font-mono font-bold transition-colors cursor-pointer ${
                            userDesktopDraft === num
                              ? 'border-[#25589D] bg-[#25589D] text-white'
                              : 'border-[#D4DFEE] bg-[#FAFBFD] text-[#153057] hover:border-[#25589D]/60 hover:bg-[#EEF4FC]'
                          }`}
                        >
                          {num}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {((userUseGlobal
                ? limitUserTarget.mobileCount > overview.limits.maxMobileDevices ||
                  limitUserTarget.desktopCount > overview.limits.maxDesktopDevices
                : limitUserTarget.mobileCount > userMobileDraft ||
                  limitUserTarget.desktopCount > userDesktopDraft)) && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                  El usuario tiene más equipos activos que el nuevo cupo. No se desconectarán automáticamente, pero no podrá agregar otros hasta liberar espacio.
                </p>
              )}

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2">
                <RBButton
                  variant="secondary"
                  size="md"
                  onClick={() => setLimitUserTarget(null)}
                  disabled={savingUserLimits}
                >
                  Cancelar
                </RBButton>
                <RBButton
                  variant="primary"
                  size="md"
                  disabled={savingUserLimits}
                  onClick={() => void handleSaveUserLimits()}
                >
                  {savingUserLimits ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Guardar cupo
                </RBButton>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
