import React, { useMemo, useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import {
  CheckCircle2,
  Edit3,
  KeyRound,
  Loader2,
  Monitor,
  Phone,
  Plus,
  Search,
  Shield,
  Smartphone,
  Sparkles,
  UserCheck,
  UserPlus,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import {
  OFFICIAL_STATIONS,
  RADIO_BAYAMO_STATION,
  getStationAvailabilityMap,
  resolveOfficialStation,
} from '../../../convex/lib/stations';
import { useAuth } from '../context/AuthContext';
import type { ManagedUserSummary, UserRole } from '../types';
import { useToast } from './ToastProvider';
import { fieldClassName, PageHeader, RBButton, SurfaceCard } from './ui';

type AccountProfile = 'user' | 'specialist' | 'admin';

interface UserFormState {
  id?: string;
  username: string;
  email: string;
  phone: string;
  displayName: string;
  stationName: string;
  role: UserRole;
  isSpecialist: boolean;
  password: string;
  useGlobalDeviceLimits: boolean;
  maxMobileDevices: number;
  maxDesktopDevices: number;
}

const EMPTY_FORM: UserFormState = {
  username: '',
  email: '',
  phone: '',
  displayName: '',
  stationName: '',
  role: 'user',
  isSpecialist: false,
  password: '',
  useGlobalDeviceLimits: true,
  maxMobileDevices: 2,
  maxDesktopDevices: 2,
};

function extractConvexErrorMessage(err: unknown, fallback: string): string {
  const data =
    err && typeof err === 'object' && 'data' in err
      ? (err as { data?: unknown }).data
      : undefined;
  if (typeof data === 'string' && data.trim()) {
    return data.trim();
  }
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

export const UsersAdminView: React.FC = () => {
  const { user: currentUser, sessionToken, isOfflineSession } = useAuth();
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<UserFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [resetTarget, setResetTarget] = useState<ManagedUserSummary | null>(null);
  const [newPin, setNewPin] = useState('');
  const [resetting, setResetting] = useState(false);

  const users = useQuery(
    api.users.listUsers,
    sessionToken && currentUser?.role === 'admin' && !isOfflineSession
      ? { sessionToken }
      : 'skip'
  ) as ManagedUserSummary[] | undefined;

  const createUserMut = useMutation(api.users.createUser);
  const updateUserMut = useMutation(api.users.updateUser);
  const resetPasswordMut = useMutation(api.users.resetUserPassword);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = users || [];
    if (!q) return list;
    return list.filter(
      (u) =>
        u.username.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.phone || '').toLowerCase().includes(q) ||
        u.stationName.toLowerCase().includes(q)
    );
  }, [users, search]);

  const stationAvailability = useMemo(
    () => getStationAvailabilityMap(users || [], form.id),
    [users, form.id]
  );

  const existingOtherSpecialist = useMemo(
    () =>
      (users || []).find(
        (u) => u.id !== form.id && u.role === 'user' && Boolean(u.isSpecialist)
      ) || null,
    [users, form.id]
  );

  const firstAvailableStationForRegular = useMemo(() => {
    for (const station of OFFICIAL_STATIONS) {
      if (stationAvailability.get(station)?.availableForRegular) {
        return station;
      }
    }
    return '';
  }, [stationAvailability]);

  const currentProfile: AccountProfile =
    form.role === 'admin' ? 'admin' : form.isSpecialist ? 'specialist' : 'user';

  const handleProfileChange = (profile: AccountProfile) => {
    if (profile === 'admin') {
      setForm((prev) => ({
        ...prev,
        role: 'admin',
        isSpecialist: false,
        stationName: 'SRG Música',
      }));
      return;
    }
    if (profile === 'specialist') {
      setForm((prev) => ({
        ...prev,
        role: 'user',
        isSpecialist: true,
        stationName: RADIO_BAYAMO_STATION,
      }));
      return;
    }
    setForm((prev) => {
      const currentOfficial = resolveOfficialStation(prev.stationName);
      const keepCurrent =
        currentOfficial && stationAvailability.get(currentOfficial)?.availableForRegular;
      return {
        ...prev,
        role: 'user',
        isSpecialist: false,
        stationName: keepCurrent ? currentOfficial : firstAvailableStationForRegular,
      };
    });
  };

  const openCreate = () => {
    const availMap = getStationAvailabilityMap(users || []);
    const defaultStation =
      OFFICIAL_STATIONS.find((s) => availMap.get(s)?.availableForRegular) || '';
    setForm({
      ...EMPTY_FORM,
      stationName: defaultStation,
    });
    setModalOpen(true);
  };

  const openEdit = (u: ManagedUserSummary) => {
    const official = u.role === 'user' ? resolveOfficialStation(u.stationName) : null;
    setForm({
      id: u.id,
      username: u.username,
      email: u.email || '',
      phone: u.phone || '',
      displayName: u.displayName,
      stationName: u.role === 'admin' ? 'SRG Música' : official || u.stationName || '',
      role: u.role,
      isSpecialist: u.role === 'admin' ? false : Boolean(u.isSpecialist),
      password: '',
      useGlobalDeviceLimits: !u.usesCustomDeviceLimits,
      maxMobileDevices: u.maxMobileDevices || 2,
      maxDesktopDevices: u.maxDesktopDevices || 2,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.role === 'user' && !form.stationName.trim()) {
      showToast({
        title: 'Emisora requerida',
        description: 'Selecciona una emisora disponible de la lista oficial.',
        variant: 'error',
      });
      return;
    }
    setSaving(true);
    try {
      const stationToSave =
        form.role === 'admin'
          ? 'SRG Música'
          : form.isSpecialist
          ? RADIO_BAYAMO_STATION
          : form.stationName.trim();
      if (form.id) {
        await updateUserMut({
          sessionToken,
          targetUserId: form.id as Id<'users'>,
          displayName: form.displayName.trim(),
          email: form.email.trim() || undefined,
          phone: form.phone.trim() || undefined,
          stationName: stationToSave,
          role: form.role,
          isSpecialist: form.role === 'admin' ? false : form.isSpecialist,
          maxMobileDevices:
            form.role === 'admin' || form.useGlobalDeviceLimits ? null : form.maxMobileDevices,
          maxDesktopDevices:
            form.role === 'admin' || form.useGlobalDeviceLimits ? null : form.maxDesktopDevices,
        });
        showToast({
          title: 'Usuario actualizado',
          description: `Se guardaron los cambios de ${form.displayName}.`,
          variant: 'success',
        });
      } else {
        await createUserMut({
          sessionToken,
          username: form.username.trim(),
          email: form.email.trim() || undefined,
          phone: form.phone.trim() || undefined,
          displayName: form.displayName.trim(),
          stationName: stationToSave,
          role: form.role,
          isSpecialist: form.role === 'admin' ? false : form.isSpecialist,
          password: form.password.trim(),
          maxMobileDevices:
            form.role === 'admin' || form.useGlobalDeviceLimits ? null : form.maxMobileDevices,
          maxDesktopDevices:
            form.role === 'admin' || form.useGlobalDeviceLimits ? null : form.maxDesktopDevices,
        });
        showToast({
          title: 'Usuario creado',
          description:
            form.role === 'admin'
              ? `Cuenta administradora "${form.username.trim()}" creada correctamente.`
              : `Cuenta "${form.username.trim()}" lista en ${stationToSave}.`,
          variant: 'success',
        });
      }
      setModalOpen(false);
    } catch (err) {
      const msg = extractConvexErrorMessage(err, 'Error al guardar el usuario.');
      showToast({
        title: 'No se pudo guardar',
        description: msg,
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (target: ManagedUserSummary) => {
    try {
      await updateUserMut({
        sessionToken,
        targetUserId: target.id as Id<'users'>,
        active: !target.active,
      });
      showToast({
        title: target.active ? 'Usuario desactivado' : 'Usuario reactivado',
        description: `La cuenta "${target.username}" ahora está ${target.active ? 'inactiva' : 'activa'}.`,
        variant: 'success',
      });
    } catch (err) {
      const msg = extractConvexErrorMessage(err, 'No se pudo cambiar el estado.');
      showToast({
        title: 'Acción no permitida',
        description: msg,
        variant: 'error',
      });
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetting(true);
    try {
      await resetPasswordMut({
        sessionToken,
        targetUserId: resetTarget.id as Id<'users'>,
        newPassword: newPin.trim(),
      });
      showToast({
        title: 'PIN / Contraseña restablecida',
        description: `Se actualizó la clave de acceso de "${resetTarget.username}".`,
        variant: 'success',
      });
      setResetTarget(null);
      setNewPin('');
    } catch (err) {
      const msg = extractConvexErrorMessage(err, 'No se pudo restablecer la clave.');
      showToast({
        title: 'Error al restablecer',
        description: msg,
        variant: 'error',
      });
    } finally {
      setResetting(false);
    }
  };

  if (currentUser?.role !== 'admin') {
    return (
      <div className="rounded-xl border border-[#DCE4EF] bg-white p-8 text-center">
        <Shield className="mx-auto h-10 w-10 text-[#A33737] mb-3" />
        <p className="font-display text-base font-bold text-[#153057]">
          Acceso restringido
        </p>
        <p className="text-sm text-[#5B708F] mt-1">
          Solo el administrador puede gestionar las cuentas de SRG Música.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Gestión de usuarios"
        subtitle="Administra cuentas con nombre completo, usuario, móvil, correo electrónico y emisora."
        actions={
          <RBButton variant="primary" size="md" onClick={openCreate} disabled={isOfflineSession}>
            <Plus className="h-4 w-4" />
            Nuevo usuario
          </RBButton>
        }
      />

      {isOfflineSession && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Estás sin conexión. Conéctate a internet para listar o administrar usuarios.
        </div>
      )}

      <SurfaceCard className="overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 border-b border-[#E5ECF6]">
          <div>
            <h3 className="font-display text-base font-bold text-[#153057]">
              Cuentas registradas
            </h3>
            <p className="text-xs text-[#5B708F] mt-0.5">
              Cada usuario trabaja con su propia emisora sin afectar a las demás.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7D90AD]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nombre, móvil o emisora..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#D4DFEE] bg-[#FAFBFD] text-xs text-[#153057] placeholder:text-[#96A6BD] focus:outline-none focus:ring-2 focus:ring-[#25589D]/25"
            />
          </div>
        </div>

        {!users && !isOfflineSession ? (
          <div className="flex items-center justify-center py-12 text-sm text-[#5B708F]">
            <Loader2 className="h-4 w-4 animate-spin mr-2" />
            Cargando usuarios...
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center text-sm text-[#5B708F]">
            <Users className="mx-auto h-8 w-8 text-[#96A6BD] mb-2" />
            No se encontraron cuentas que coincidan con la búsqueda.
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#EEF3FA]">
              {filtered.map((u) => {
                const isSelf = u.id === currentUser?.id;
                return (
                  <div key={u.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-[#153057] truncate">
                          {u.displayName}
                          {isSelf && (
                            <span className="ml-1.5 text-[11px] font-medium text-[#25589D]">
                              (tú)
                            </span>
                          )}
                        </p>
                        <p className="text-xs font-mono text-[#6E809B]">@{u.username}</p>
                        <p className="text-xs font-medium text-[#1F3556] mt-0.5 truncate">
                          {u.stationName}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10.5px] font-semibold ${
                            u.role === 'admin'
                              ? 'bg-[#E9F0FA] text-[#1E4178]'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {u.role === 'admin' ? 'Admin' : 'Usuario'}
                        </span>
                        {u.isSpecialist && u.role !== 'admin' && (
                          <span className="inline-flex items-center gap-0.5 rounded-md bg-[#FBECEC] px-2 py-0.5 text-[10px] font-semibold text-[#A33737]">
                            <Sparkles className="h-2.5 w-2.5" />
                            Especialista
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#E5ECF6] bg-[#F7FAFE] p-2.5 text-[11px] text-[#314A6E]">
                      <div className="min-w-0">
                        <p className="text-[#7D90AD]">Contacto</p>
                        <p className="truncate font-medium">{u.phone || '—'}</p>
                        <p className="truncate text-[#6E809B]">{u.email || '—'}</p>
                      </div>
                      <div>
                        <p className="text-[#7D90AD]">
                          Equipos activos{' '}
                          {u.role !== 'admin' && u.usesCustomDeviceLimits && (
                            <span className="text-amber-700 font-semibold">· Pers.</span>
                          )}
                        </p>
                        <p className="font-mono font-semibold">
                          {u.role === 'admin'
                            ? `Móvil: ${u.mobileDeviceCount}`
                            : `Móvil: ${u.mobileDeviceCount}/${u.maxMobileDevices}`}
                        </p>
                        <p className="font-mono font-semibold">
                          {u.role === 'admin'
                            ? `PC: ${u.desktopDeviceCount}`
                            : `PC: ${u.desktopDeviceCount}/${u.maxDesktopDevices}`}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold ${
                          u.active ? 'text-[#1E6B4B]' : 'text-[#A33737]'
                        }`}
                      >
                        {u.active ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" /> Activo
                          </>
                        ) : (
                          <>
                            <UserX className="h-3.5 w-3.5" /> Inactivo
                          </>
                        )}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(u)}
                          title="Editar usuario"
                          className="inline-flex h-9 px-3 items-center gap-1 rounded-lg border border-[#DCE4EF] text-xs font-semibold text-[#25589D] hover:bg-[#EDF3FB]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResetTarget(u);
                            setNewPin('');
                          }}
                          title="Restablecer contraseña o PIN"
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DCE4EF] text-[#1E4178] hover:bg-[#EDF3FB]"
                        >
                          <KeyRound className="h-4 w-4" />
                        </button>
                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() => void handleToggleActive(u)}
                            title={u.active ? 'Desactivar cuenta' : 'Reactivar cuenta'}
                            className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border ${
                              u.active
                                ? 'border-[#EBCACA] text-[#A33737] hover:bg-[#FDF2F2]'
                                : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                            }`}
                          >
                            {u.active ? (
                              <UserX className="h-4 w-4" />
                            ) : (
                              <UserCheck className="h-4 w-4" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5ECF6] bg-[#F7FAFE] text-[11px] font-semibold uppercase tracking-wider text-[#5B708F]">
                    <th className="py-3 px-4">Nombre y usuario</th>
                    <th className="py-3 px-4">Contacto</th>
                    <th className="py-3 px-4">Emisora</th>
                    <th className="py-3 px-4">Rol</th>
                    <th className="py-3 px-4 text-center">Móviles</th>
                    <th className="py-3 px-4 text-center">PCs</th>
                    <th className="py-3 px-4">Estado</th>
                    <th className="py-3 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF3FA] text-sm">
                  {filtered.map((u) => {
                    const isSelf = u.id === currentUser?.id;
                    return (
                      <tr
                        key={u.id}
                        className="hover:bg-[#F8FBFF] transition-colors"
                      >
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[#153057]">
                            {u.displayName}
                            {isSelf && (
                              <span className="ml-2 text-[11px] font-medium text-[#25589D]">
                                (tú)
                              </span>
                            )}
                          </p>
                          <p className="text-xs font-mono text-[#6E809B]">@{u.username}</p>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#314A6E]">
                          <p className="inline-flex items-center gap-1">
                            <Phone className="h-3 w-3 text-[#7D90AD]" />
                            {u.phone || '—'}
                          </p>
                          <p className="text-[#6E809B] mt-0.5">{u.email || '—'}</p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-sm font-medium text-[#1F3556]">
                            {u.stationName}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-col items-start gap-1">
                            <span
                              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold ${
                                u.role === 'admin'
                                  ? 'bg-[#E9F0FA] text-[#1E4178]'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {u.role === 'admin' ? 'Administrador' : 'Usuario'}
                            </span>
                            {u.isSpecialist && u.role !== 'admin' && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-[#FBECEC] px-2 py-0.5 text-[11px] font-semibold text-[#A33737]">
                                <Sparkles className="h-3 w-3" />
                                Especialista
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-center font-mono text-xs text-[#314A6E]">
                          {u.role === 'admin' ? (
                            u.mobileDeviceCount
                          ) : (
                            <span>
                              {u.mobileDeviceCount}/{u.maxMobileDevices}
                              {u.usesCustomDeviceLimits && (
                                <span
                                  title="Cupo personalizado"
                                  className="ml-1 text-[10px] font-sans font-bold text-amber-700"
                                >
                                  *
                                </span>
                              )}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center font-mono text-xs text-[#314A6E]">
                          {u.role === 'admin' ? (
                            u.desktopDeviceCount
                          ) : (
                            <span>
                              {u.desktopDeviceCount}/{u.maxDesktopDevices}
                              {u.usesCustomDeviceLimits && (
                                <span
                                  title="Cupo personalizado"
                                  className="ml-1 text-[10px] font-sans font-bold text-amber-700"
                                >
                                  *
                                </span>
                              )}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-semibold ${
                              u.active ? 'text-[#1E6B4B]' : 'text-[#A33737]'
                            }`}
                          >
                            {u.active ? (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5" /> Activo
                              </>
                            ) : (
                              <>
                                <UserX className="h-3.5 w-3.5" /> Inactivo
                              </>
                            )}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEdit(u)}
                              title="Editar usuario"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DCE4EF] text-[#25589D] hover:bg-[#EDF3FB] transition-colors cursor-pointer"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setResetTarget(u);
                                setNewPin('');
                              }}
                              title="Restablecer contraseña o PIN"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DCE4EF] text-[#1E4178] hover:bg-[#EDF3FB] transition-colors cursor-pointer"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                            </button>
                            {!isSelf && (
                              <button
                                type="button"
                                onClick={() => void handleToggleActive(u)}
                                title={u.active ? 'Desactivar cuenta' : 'Reactivar cuenta'}
                                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                                  u.active
                                    ? 'border-[#EBCACA] text-[#A33737] hover:bg-[#FDF2F2]'
                                    : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                                }`}
                              >
                                {u.active ? (
                                  <UserX className="h-3.5 w-3.5" />
                                ) : (
                                  <UserCheck className="h-3.5 w-3.5" />
                                )}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </SurfaceCard>

      {/* Modal Crear / Editar Usuario */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2342]/60 p-4 backdrop-blur-xs"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-2xl border border-[#DCE4EF] bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-start justify-between gap-3 bg-[#1E4178] px-5 py-4 text-white">
              <div>
                <h3 className="font-display text-base font-bold">
                  {form.id ? 'Editar cuenta de usuario' : 'Crear nuevo usuario'}
                </h3>
                <p className="text-xs text-blue-100/85 mt-0.5">
                  {form.id
                    ? 'Actualiza los datos de contacto, emisora y rol de la cuenta.'
                    : 'Completa los datos personales, de contacto y la emisora asignada.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Cerrar"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#153057] mb-1">
                    Nombre completo *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.displayName}
                    onChange={(e) => setForm((prev) => ({ ...prev, displayName: e.target.value }))}
                    placeholder="ej. María López"
                    className={fieldClassName}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#153057] mb-1">
                    Nombre de usuario {form.id ? '' : '*'}
                  </label>
                  <input
                    type="text"
                    required={!form.id}
                    disabled={Boolean(form.id)}
                    value={form.username}
                    onChange={(e) => setForm((prev) => ({ ...prev, username: e.target.value }))}
                    placeholder="ej. emisora.norte"
                    className={`${fieldClassName} disabled:bg-slate-100 disabled:text-slate-500`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#153057] mb-1">
                    Número de móvil
                  </label>
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
                    placeholder="ej. +53 5 123 4567"
                    className={fieldClassName}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#153057] mb-1">
                    Correo electrónico
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
                    placeholder="correo@ejemplo.com"
                    className={fieldClassName}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#153057] mb-1">
                    Rol / Perfil
                  </label>
                  <select
                    value={currentProfile}
                    disabled={form.id === currentUser?.id}
                    onChange={(e) => handleProfileChange(e.target.value as AccountProfile)}
                    className={`${fieldClassName} disabled:bg-slate-100 disabled:text-slate-500`}
                  >
                    <option value="user">Usuario estándar</option>
                    <option
                      value="specialist"
                      disabled={Boolean(existingOtherSpecialist)}
                    >
                      {existingOtherSpecialist
                        ? `Especialista (ocupado por @${existingOtherSpecialist.username})`
                        : 'Especialista (CMKX Radio Bayamo)'}
                    </option>
                    <option value="admin">Administrador</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#153057] mb-1">
                    Emisora {form.role === 'user' ? '*' : ''}
                  </label>
                  {form.role === 'admin' ? (
                    <input
                      type="text"
                      disabled
                      value="SRG Música (Administración general)"
                      className={`${fieldClassName} bg-slate-100 text-slate-500`}
                    />
                  ) : form.isSpecialist ? (
                    <select
                      disabled
                      value={RADIO_BAYAMO_STATION}
                      className={`${fieldClassName} bg-slate-100 text-slate-600`}
                    >
                      <option value={RADIO_BAYAMO_STATION}>{RADIO_BAYAMO_STATION}</option>
                    </select>
                  ) : (
                    <select
                      required
                      value={form.stationName}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, stationName: e.target.value }))
                      }
                      className={fieldClassName}
                    >
                      <option value="">Selecciona una emisora...</option>
                      {OFFICIAL_STATIONS.map((station) => {
                        const info = stationAvailability.get(station);
                        const available = Boolean(info?.availableForRegular);
                        let suffix = '';
                        if (info?.regularUser) {
                          suffix = ` — Ocupada (@${info.regularUser.username})`;
                        } else if (info?.isBayamo && info.specialistUser) {
                          suffix = ` — Disponible (Especialista: @${info.specialistUser.username})`;
                        }
                        return (
                          <option key={station} value={station} disabled={!available}>
                            {station}
                            {suffix}
                          </option>
                        );
                      })}
                    </select>
                  )}
                </div>
              </div>

              {form.role === 'user' && (
                <>
                  <div className="rounded-xl border border-[#DCE4EF] bg-[#F7FAFE] p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#153057]">
                        Cupo de dispositivos autorizados
                      </span>
                      <select
                        value={form.useGlobalDeviceLimits ? 'global' : 'custom'}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            useGlobalDeviceLimits: e.target.value === 'global',
                          }))
                        }
                        className="h-8 rounded-lg border border-[#CBD8EC] bg-white px-2.5 text-xs font-semibold text-[#153057]"
                      >
                        <option value="global">Usar límite global</option>
                        <option value="custom">Personalizado (2 a 5)</option>
                      </select>
                    </div>
                    {!form.useGlobalDeviceLimits ? (
                      <div className="grid grid-cols-2 gap-3 pt-1">
                        <div>
                          <label className="flex items-center gap-1 text-[11px] font-semibold text-[#465B7C] mb-1">
                            <Smartphone className="h-3.5 w-3.5 text-[#25589D]" />
                            Móviles
                          </label>
                          <div className="grid grid-cols-4 gap-1">
                            {[2, 3, 4, 5].map((num) => (
                              <button
                                key={num}
                                type="button"
                                onClick={() =>
                                  setForm((prev) => ({ ...prev, maxMobileDevices: num }))
                                }
                                className={`h-8 rounded-md border text-xs font-mono font-bold transition-colors cursor-pointer ${
                                  form.maxMobileDevices === num
                                    ? 'border-[#25589D] bg-[#25589D] text-white'
                                    : 'border-[#D4DFEE] bg-white text-[#153057] hover:bg-[#EEF4FC]'
                                }`}
                              >
                                {num}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div>
                          <label className="flex items-center gap-1 text-[11px] font-semibold text-[#465B7C] mb-1">
                            <Monitor className="h-3.5 w-3.5 text-[#25589D]" />
                            PC
                          </label>
                          <div className="grid grid-cols-4 gap-1">
                            {[2, 3, 4, 5].map((num) => (
                              <button
                                key={num}
                                type="button"
                                onClick={() =>
                                  setForm((prev) => ({ ...prev, maxDesktopDevices: num }))
                                }
                                className={`h-8 rounded-md border text-xs font-mono font-bold transition-colors cursor-pointer ${
                                  form.maxDesktopDevices === num
                                    ? 'border-[#25589D] bg-[#25589D] text-white'
                                    : 'border-[#D4DFEE] bg-white text-[#153057] hover:bg-[#EEF4FC]'
                                }`}
                              >
                                {num}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#5B708F]">
                        Hereda el cupo global configurado en la sección <strong>Dispositivos</strong>.
                      </p>
                    )}
                  </div>

                  <p className="text-[11px] leading-relaxed text-[#5B708F] bg-[#F7FAFE] border border-[#E5ECF6] rounded-lg px-3 py-2">
                    Cada emisora admite <strong>1 usuario</strong>.{' '}
                    <strong>{RADIO_BAYAMO_STATION}</strong> es la excepción: admite al{' '}
                    <strong>único Especialista</strong> del sistema y a <strong>1 usuario</strong> de
                    producción adicional.
                  </p>
                </>
              )}

              {!form.id && (
                <div>
                  <label className="block text-xs font-semibold text-[#153057] mb-1">
                    Contraseña / PIN inicial *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={4}
                    value={form.password}
                    onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
                    placeholder="Mínimo 4 caracteres o dígitos"
                    className={fieldClassName}
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <RBButton variant="secondary" type="button" onClick={() => setModalOpen(false)}>
                  <X className="h-4 w-4" />
                  Cancelar
                </RBButton>
                <RBButton variant="primary" type="submit" disabled={saving}>
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <UserPlus className="h-4 w-4" />
                  )}
                  {form.id ? 'Guardar cambios' : 'Crear usuario'}
                </RBButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Restablecer PIN / Contraseña */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2342]/60 p-4 backdrop-blur-xs"
          onClick={() => setResetTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#DCE4EF] bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 bg-[#1E4178] px-5 py-4 text-white">
              <div>
                <h3 className="font-display text-base font-bold">
                  Restablecer contraseña / PIN
                </h3>
                <p className="text-xs text-blue-100/85 mt-0.5">
                  Nueva clave para &quot;{resetTarget.username}&quot;. Sus otras sesiones se cerrarán.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                aria-label="Cerrar"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleResetPassword} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#153057] mb-1">
                  Nueva contraseña o PIN *
                </label>
                <input
                  type="text"
                  required
                  minLength={4}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder="Mínimo 4 caracteres o dígitos"
                  className={fieldClassName}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <RBButton variant="secondary" type="button" onClick={() => setResetTarget(null)}>
                  Cancelar
                </RBButton>
                <RBButton variant="primary" type="submit" disabled={resetting}>
                  {resetting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <KeyRound className="h-4 w-4" />
                  )}
                  Actualizar clave
                </RBButton>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
