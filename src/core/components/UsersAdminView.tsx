import React, { useMemo, useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import {
  CheckCircle2,
  Edit3,
  KeyRound,
  Loader2,
  Plus,
  Search,
  Shield,
  UserCheck,
  UserPlus,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { useAuth } from '../context/AuthContext';
import type { ManagedUserSummary, UserRole } from '../types';
import { useToast } from './ToastProvider';
import { fieldClassName, PageHeader, RBButton, SurfaceCard } from './ui';

interface UserFormState {
  id?: string;
  username: string;
  email: string;
  displayName: string;
  stationName: string;
  role: UserRole;
  password: string;
  seedDefaultCatalog: boolean;
}

const EMPTY_FORM: UserFormState = {
  username: '',
  email: '',
  displayName: '',
  stationName: 'SRG Música',
  role: 'user',
  password: '',
  seedDefaultCatalog: false,
};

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
        u.stationName.toLowerCase().includes(q)
    );
  }, [users, search]);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (u: ManagedUserSummary) => {
    setForm({
      id: u.id,
      username: u.username,
      email: u.email || '',
      displayName: u.displayName,
      stationName: u.stationName || 'SRG Música',
      role: u.role,
      password: '',
      seedDefaultCatalog: false,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (form.id) {
        await updateUserMut({
          sessionToken,
          targetUserId: form.id as Id<'users'>,
          displayName: form.displayName.trim(),
          email: form.email.trim() || undefined,
          stationName: form.stationName.trim() || 'SRG Música',
          role: form.role,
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
          displayName: form.displayName.trim(),
          stationName: form.stationName.trim() || 'SRG Música',
          role: form.role,
          password: form.password.trim(),
          seedDefaultCatalog: form.seedDefaultCatalog,
        });
        showToast({
          title: 'Usuario creado',
          description: form.seedDefaultCatalog
            ? `Cuenta "${form.username.trim()}" lista con el catálogo base.`
            : `Cuenta "${form.username.trim()}" lista con catálogo vacío para su emisora.`,
          variant: 'success',
        });
      }
      setModalOpen(false);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message.replace(/^\[CONVEX[^\]]*\]\s*/i, '').trim()
          : 'Error al guardar el usuario.';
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
      const msg =
        err instanceof Error
          ? err.message.replace(/^\[CONVEX[^\]]*\]\s*/i, '').trim()
          : 'No se pudo cambiar el estado.';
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
      const msg =
        err instanceof Error
          ? err.message.replace(/^\[CONVEX[^\]]*\]\s*/i, '').trim()
          : 'No se pudo restablecer la clave.';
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
      <div className="rounded-xl border border-[#DCE4EF] dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
        <Shield className="mx-auto h-10 w-10 text-[#A33737] mb-3" />
        <p className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
          Acceso restringido
        </p>
        <p className="text-sm text-[#5B708F] dark:text-slate-400 mt-1">
          Solo el administrador puede gestionar las cuentas de SRG Música.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Gestión de usuarios"
        subtitle="Crea cuentas aisladas para cada emisora, administra permisos y restablece contraseñas o PIN."
        actions={
          <RBButton variant="primary" size="md" onClick={openCreate} disabled={isOfflineSession}>
            <Plus className="h-4 w-4" />
            Nuevo usuario
          </RBButton>
        }
      />

      {isOfflineSession && (
        <div className="rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
          Estás sin conexión. Conéctate a internet para listar o administrar usuarios.
        </div>
      )}

      <SurfaceCard className="overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 border-b border-[#E5ECF6] dark:border-slate-800">
          <div>
            <h3 className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
              Cuentas registradas
            </h3>
            <p className="text-xs text-[#5B708F] dark:text-slate-400 mt-0.5">
              Cada usuario dispone de su propio catálogo de programas y registros de entrega.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7D90AD]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar usuario o emisora..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#D4DFEE] dark:border-slate-700 bg-[#FAFBFD] dark:bg-slate-800 text-xs text-[#153057] dark:text-slate-100 placeholder:text-[#96A6BD] focus:outline-none focus:ring-2 focus:ring-[#25589D]/25"
            />
          </div>
        </div>

        {!users && !isOfflineSession ? (
          <div className="flex items-center justify-center py-12 text-sm text-[#5B708F]">
            <Loader2 className="h-4 w-4 animate-spin mr-2" />
            Cargando usuarios...
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center text-sm text-[#5B708F] dark:text-slate-400">
            <Users className="mx-auto h-8 w-8 text-[#96A6BD] mb-2" />
            No se encontraron cuentas que coincidan con la búsqueda.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5ECF6] dark:border-slate-800 bg-[#F7FAFE] dark:bg-slate-900/60 text-[11px] font-semibold uppercase tracking-wider text-[#5B708F] dark:text-slate-400">
                  <th className="py-3 px-4">Usuario</th>
                  <th className="py-3 px-4">Emisora / Nombre</th>
                  <th className="py-3 px-4">Rol</th>
                  <th className="py-3 px-4 text-center">Móviles</th>
                  <th className="py-3 px-4 text-center">Computadoras</th>
                  <th className="py-3 px-4">Estado</th>
                  <th className="py-3 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF3FA] dark:divide-slate-800/70 text-sm">
                {filtered.map((u) => {
                  const isSelf = u.id === currentUser?.id;
                  return (
                    <tr
                      key={u.id}
                      className="hover:bg-[#F8FBFF] dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#153057] dark:text-slate-100">
                          {u.username}
                          {isSelf && (
                            <span className="ml-2 text-[11px] font-medium text-[#25589D] dark:text-blue-400">
                              (tú)
                            </span>
                          )}
                        </p>
                        {u.email && (
                          <p className="text-xs text-[#6E809B] dark:text-slate-400">{u.email}</p>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-[#1F3556] dark:text-slate-200">
                          {u.displayName}
                        </p>
                        <p className="text-xs text-[#6E809B] dark:text-slate-400">
                          {u.stationName}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold ${
                            u.role === 'admin'
                              ? 'bg-[#E9F0FA] text-[#1E4178] dark:bg-blue-950/60 dark:text-blue-300'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {u.role === 'admin' ? 'Administrador' : 'Usuario'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center font-mono text-xs text-[#314A6E] dark:text-slate-300">
                        {u.mobileDeviceCount}/{u.maxMobileDevices}
                      </td>
                      <td className="py-3 px-4 text-center font-mono text-xs text-[#314A6E] dark:text-slate-300">
                        {u.desktopDeviceCount}/{u.maxDesktopDevices}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-semibold ${
                            u.active
                              ? 'text-[#1E6B4B] dark:text-emerald-400'
                              : 'text-[#A33737] dark:text-red-400'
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
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DCE4EF] dark:border-slate-700 text-[#25589D] dark:text-blue-300 hover:bg-[#EDF3FB] dark:hover:bg-slate-800 transition-colors cursor-pointer"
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
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DCE4EF] dark:border-slate-700 text-[#1E4178] dark:text-slate-200 hover:bg-[#EDF3FB] dark:hover:bg-slate-800 transition-colors cursor-pointer"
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
                                  ? 'border-[#EBCACA] dark:border-red-900/50 text-[#A33737] dark:text-red-400 hover:bg-[#FDF2F2] dark:hover:bg-red-950/40'
                                  : 'border-emerald-200 dark:border-emerald-900/50 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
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
        )}
      </SurfaceCard>

      {/* Modal Crear / Editar Usuario */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2342]/60 p-4 backdrop-blur-xs"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-[#DCE4EF] dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 bg-[#1E4178] px-5 py-4 text-white">
              <div>
                <h3 className="font-display text-base font-bold">
                  {form.id ? 'Editar cuenta de usuario' : 'Crear nuevo usuario'}
                </h3>
                <p className="text-xs text-blue-100/85 mt-0.5">
                  {form.id
                    ? 'Actualiza los datos visibles y el rol de la cuenta.'
                    : 'Las cuentas nuevas comienzan con catálogo vacío para cargar su propia emisora.'}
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

            <form onSubmit={handleSave} className="p-5 space-y-4">
              {!form.id && (
                <div>
                  <label className="block text-xs font-semibold text-[#153057] dark:text-slate-200 mb-1">
                    Nombre de usuario *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.username}
                    onChange={(e) => setForm((prev) => ({ ...prev, username: e.target.value }))}
                    placeholder="ej. emisora.norte"
                    className={fieldClassName}
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#153057] dark:text-slate-200 mb-1">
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
                  <label className="block text-xs font-semibold text-[#153057] dark:text-slate-200 mb-1">
                    Correo electrónico (opcional)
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
                  <label className="block text-xs font-semibold text-[#153057] dark:text-slate-200 mb-1">
                    Nombre de la emisora / espacio
                  </label>
                  <input
                    type="text"
                    value={form.stationName}
                    onChange={(e) => setForm((prev) => ({ ...prev, stationName: e.target.value }))}
                    placeholder="SRG Música"
                    className={fieldClassName}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#153057] dark:text-slate-200 mb-1">
                    Rol
                  </label>
                  <select
                    value={form.role}
                    disabled={form.id === currentUser?.id}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, role: e.target.value as UserRole }))
                    }
                    className={fieldClassName}
                  >
                    <option value="user">Usuario estándar</option>
                    <option value="admin">Administrador</option>
                  </select>
                </div>
              </div>

              {!form.id && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-[#153057] dark:text-slate-200 mb-1">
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
                  <label className="flex items-start gap-2.5 rounded-lg border border-[#DCE4EF] dark:border-slate-700 bg-[#F7FAFE] dark:bg-slate-800/50 p-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.seedDefaultCatalog}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, seedDefaultCatalog: e.target.checked }))
                      }
                      className="mt-0.5 rounded border-[#B7C7DF]"
                    />
                    <span className="text-xs text-[#314A6E] dark:text-slate-300 leading-relaxed">
                      <strong>Cargar catálogo de ejemplo (29 programas).</strong> Si lo dejas
                      desmarcado, el usuario empezará vacío para cargar los programas de su emisora.
                    </span>
                  </label>
                </>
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
            className="w-full max-w-md rounded-2xl border border-[#DCE4EF] dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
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
                <label className="block text-xs font-semibold text-[#153057] dark:text-slate-200 mb-1">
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
