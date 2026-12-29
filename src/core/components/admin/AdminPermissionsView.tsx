import React, { useEffect, useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { CheckCircle2, Loader2, Lock, Save, ShieldCheck, Sparkles, UserCheck } from 'lucide-react';
import { api } from '../../../../convex/_generated/api';
import { useAuth } from '../../context/AuthContext';
import type { RolePermissions, SpecialistRolePermissions } from '../../types';
import { useToast } from '../ToastProvider';
import { PageHeader, RBButton, SurfaceCard } from '../ui';

interface UserPermissionItemDef {
  key: keyof Pick<
    RolePermissions,
    | 'registerDeliveries'
    | 'manageCatalog'
    | 'exportReports'
    | 'manageBackups'
    | 'viewAnalytics'
    | 'manageOwnPin'
  >;
  label: string;
  description: string;
}

interface SpecialistPermissionItemDef {
  key: keyof Pick<
    SpecialistRolePermissions,
    | 'viewAllStations'
    | 'viewGeneralStats'
    | 'viewIncidentalStats'
    | 'viewInstrumentalStats'
    | 'exportStatsReports'
    | 'switchWorkspaceMode'
    | 'manageOwnPin'
  >;
  label: string;
  description: string;
}

const USER_PERMISSION_ITEMS: UserPermissionItemDef[] = [
  {
    key: 'registerDeliveries',
    label: 'Registrar y editar entregas musicales',
    description: 'Permite marcar entregadas, pendientes o sin emisión en Agenda y Control mensual.',
  },
  {
    key: 'manageCatalog',
    label: 'Gestionar catálogo de programas',
    description: 'Permite crear, editar, reordenar, archivar y eliminar programas propios.',
  },
  {
    key: 'exportReports',
    label: 'Generar reportes PDF y CSV',
    description: 'Habilita la exportación de informes completos, solo pendientes y reportes semanales.',
  },
  {
    key: 'manageBackups',
    label: 'Exportar y restaurar respaldos JSON',
    description: 'Permite restaurar o fusionar copias de seguridad JSON en el espacio del usuario.',
  },
  {
    key: 'viewAnalytics',
    label: 'Consultar estadísticas e indicadores',
    description: 'Habilita los gráficos de evolución diaria, cumplimiento y comparativas por frecuencia.',
  },
  {
    key: 'manageOwnPin',
    label: 'Cambiar su propia contraseña / PIN',
    description: 'Permite que cada usuario actualice su clave de acceso sin depender del administrador.',
  },
];

const SPECIALIST_PERMISSION_ITEMS: SpecialistPermissionItemDef[] = [
  {
    key: 'viewAllStations',
    label: 'Consultar las 6 emisoras y "Todas las emisoras"',
    description: 'Permite seleccionar cada emisora por separado y la vista consolidada general.',
  },
  {
    key: 'viewGeneralStats',
    label: 'Estadísticas musicales · Generales',
    description: 'Acceso al apartado general dentro del módulo Estadísticas musicales.',
  },
  {
    key: 'viewIncidentalStats',
    label: 'Estadísticas musicales · Incidental',
    description: 'Acceso al apartado de música incidental en la vista de Especialista.',
  },
  {
    key: 'viewInstrumentalStats',
    label: 'Estadísticas musicales · Instrumental',
    description: 'Acceso al apartado de música instrumental en la vista de Especialista.',
  },
  {
    key: 'exportStatsReports',
    label: 'Exportar informes de estadísticas',
    description: 'Habilita la generación futura de reportes consolidados por emisora o globales.',
  },
  {
    key: 'switchWorkspaceMode',
    label: 'Alternar entre modo Usuario y Especialista',
    description: 'Muestra el botón de cambio de vista exclusivo para la cuenta de Especialista.',
  },
  {
    key: 'manageOwnPin',
    label: 'Cambiar su propia contraseña / PIN',
    description: 'Permite al especialista actualizar su propia clave de acceso.',
  },
];

export const AdminPermissionsView: React.FC = () => {
  const { sessionToken, isOfflineSession } = useAuth();
  const { showToast } = useToast();

  const data = useQuery(
    api.admin.getRolePermissions,
    sessionToken && !isOfflineSession ? { sessionToken } : 'skip'
  );

  const updateUserMut = useMutation(api.admin.updateUserRolePermissions);
  const updateSpecialistMut = useMutation(api.admin.updateSpecialistRolePermissions);

  const [userDraft, setUserDraft] = useState<Record<UserPermissionItemDef['key'], boolean>>({
    registerDeliveries: true,
    manageCatalog: true,
    exportReports: true,
    manageBackups: true,
    viewAnalytics: true,
    manageOwnPin: true,
  });

  const [specialistDraft, setSpecialistDraft] = useState<
    Record<SpecialistPermissionItemDef['key'], boolean>
  >({
    viewAllStations: true,
    viewGeneralStats: true,
    viewIncidentalStats: true,
    viewInstrumentalStats: true,
    exportStatsReports: true,
    switchWorkspaceMode: true,
    manageOwnPin: true,
  });

  const [savingUser, setSavingUser] = useState(false);
  const [savingSpecialist, setSavingSpecialist] = useState(false);

  useEffect(() => {
    if (data?.user) {
      setUserDraft({
        registerDeliveries: data.user.registerDeliveries,
        manageCatalog: data.user.manageCatalog,
        exportReports: data.user.exportReports,
        manageBackups: data.user.manageBackups,
        viewAnalytics: data.user.viewAnalytics,
        manageOwnPin: data.user.manageOwnPin,
      });
    }
    if (data?.specialist) {
      setSpecialistDraft({
        viewAllStations: data.specialist.viewAllStations,
        viewGeneralStats: data.specialist.viewGeneralStats,
        viewIncidentalStats: data.specialist.viewIncidentalStats,
        viewInstrumentalStats: data.specialist.viewInstrumentalStats,
        exportStatsReports: data.specialist.exportStatsReports,
        switchWorkspaceMode: data.specialist.switchWorkspaceMode,
        manageOwnPin: data.specialist.manageOwnPin,
      });
    }
  }, [data]);

  const handleSaveUser = async () => {
    setSavingUser(true);
    try {
      await updateUserMut({
        sessionToken,
        ...userDraft,
      });
      showToast({
        title: 'Permisos guardados',
        description:
          'Los permisos del rol Usuario de producción se actualizaron y quedaron en auditoría.',
        variant: 'success',
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message.replace(/^\[CONVEX[^\]]*\]\s*/i, '').trim()
          : 'No se pudieron actualizar los permisos.';
      showToast({
        title: 'Error al guardar permisos',
        description: msg,
        variant: 'error',
      });
    } finally {
      setSavingUser(false);
    }
  };

  const handleSaveSpecialist = async () => {
    setSavingSpecialist(true);
    try {
      await updateSpecialistMut({
        sessionToken,
        ...specialistDraft,
      });
      showToast({
        title: 'Permisos guardados',
        description:
          'Los permisos del rol Especialista se actualizaron y quedaron en auditoría.',
        variant: 'success',
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message.replace(/^\[CONVEX[^\]]*\]\s*/i, '').trim()
          : 'No se pudieron actualizar los permisos.';
      showToast({
        title: 'Error al guardar permisos',
        description: msg,
        variant: 'error',
      });
    } finally {
      setSavingSpecialist(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Permisos por rol"
        subtitle="Configura las funciones de Usuario de producción y Especialista. El rol Administrador permanece bloqueado por seguridad."
      />

      {isOfflineSession && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Sin conexión: conéctate a internet para consultar o modificar los permisos por rol.
        </div>
      )}

      {!data && !isOfflineSession ? (
        <SurfaceCard className="p-10 flex items-center justify-center text-sm text-[#5B708F]">
          <Loader2 className="h-4 w-4 animate-spin mr-2" />
          Cargando configuración de permisos...
        </SurfaceCard>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
          {/* 1. Production User Role */}
          <SurfaceCard className="overflow-hidden">
            <div className="px-4 sm:px-5 py-4 border-b border-[#E5ECF6] bg-[#F7FAFE] space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E9F0FA] text-[#1E4178]">
                    <UserCheck className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-bold text-[#153057]">
                      Usuario de producción
                    </h3>
                    <p className="text-xs text-[#5B708F]">
                      Cuentas operativas en cada emisora.
                    </p>
                  </div>
                </div>
              </div>
              {data?.user.updatedByUsername && (
                <p className="text-[11px] text-[#6E809B]">
                  Último cambio: <strong>@{data.user.updatedByUsername}</strong> ·{' '}
                  {new Date(data.user.updatedAt).toLocaleString('es-ES', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </p>
              )}
            </div>

            <div className="divide-y divide-[#EEF3FA]">
              {USER_PERMISSION_ITEMS.map((item) => {
                const enabled = userDraft[item.key];
                return (
                  <label
                    key={item.key}
                    className="flex items-start justify-between gap-3 px-4 sm:px-5 py-3.5 hover:bg-[#F8FBFF] cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#153057]">{item.label}</p>
                      <p className="text-xs text-[#5B708F] mt-0.5 leading-relaxed">
                        {item.description}
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={enabled}
                      disabled={isOfflineSession}
                      onChange={(e) =>
                        setUserDraft((prev) => ({ ...prev, [item.key]: e.target.checked }))
                      }
                      className="mt-1 h-5 w-5 rounded border-[#B7C7DF] accent-[#25589D] shrink-0 cursor-pointer"
                    />
                  </label>
                );
              })}
            </div>

            <div className="border-t border-[#E5ECF6] bg-[#FAFBFD] px-4 sm:px-5 py-3.5">
              <RBButton
                variant="primary"
                size="md"
                disabled={savingUser || isOfflineSession || !data}
                onClick={() => void handleSaveUser()}
                className="w-full min-h-[42px]"
              >
                {savingUser ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Guardar permisos de Usuario
              </RBButton>
            </div>
          </SurfaceCard>

          {/* 2. Specialist Role */}
          <SurfaceCard className="overflow-hidden border-[#E5C9C9]">
            <div className="px-4 sm:px-5 py-4 border-b border-[#F1DFDF] bg-[#FDF6F6] space-y-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FBECEC] text-[#A33737]">
                  <Sparkles className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="font-display text-base font-bold text-[#153057]">Especialista</h3>
                  <p className="text-xs text-[#6E5656]">
                    Exclusivo para cuentas autorizadas (ej. RB César).
                  </p>
                </div>
              </div>
              {data?.specialist?.updatedByUsername && (
                <p className="text-[11px] text-[#7D6565]">
                  Último cambio: <strong>@{data.specialist.updatedByUsername}</strong> ·{' '}
                  {new Date(data.specialist.updatedAt).toLocaleString('es-ES', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </p>
              )}
            </div>

            <div className="divide-y divide-[#F4ECEC]">
              {SPECIALIST_PERMISSION_ITEMS.map((item) => {
                const enabled = specialistDraft[item.key];
                return (
                  <label
                    key={item.key}
                    className="flex items-start justify-between gap-3 px-4 sm:px-5 py-3.5 hover:bg-[#FFF9F9] cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#153057]">{item.label}</p>
                      <p className="text-xs text-[#5B708F] mt-0.5 leading-relaxed">
                        {item.description}
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={enabled}
                      disabled={isOfflineSession}
                      onChange={(e) =>
                        setSpecialistDraft((prev) => ({
                          ...prev,
                          [item.key]: e.target.checked,
                        }))
                      }
                      className="mt-1 h-5 w-5 rounded border-[#D4B6B6] accent-[#A33737] shrink-0 cursor-pointer"
                    />
                  </label>
                );
              })}
            </div>

            <div className="border-t border-[#F1DFDF] bg-[#FCF7F7] px-4 sm:px-5 py-3.5">
              <RBButton
                variant="dangerOutline"
                size="md"
                disabled={savingSpecialist || isOfflineSession || !data}
                onClick={() => void handleSaveSpecialist()}
                className="w-full min-h-[42px]"
              >
                {savingSpecialist ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Guardar permisos de Especialista
              </RBButton>
            </div>
          </SurfaceCard>

          {/* 3. Locked Admin Role */}
          <SurfaceCard className="p-5 space-y-4">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1E4178]/10 text-[#1E4178]">
                <Lock className="h-5 w-5" />
              </span>
              <div>
                <h3 className="font-display text-base font-bold text-[#153057]">Administrador</h3>
                <p className="text-xs text-[#5B708F] mt-0.5">
                  Rol bloqueado · separación estricta entre gestión y producción.
                </p>
              </div>
            </div>

            <div className="space-y-2.5 text-xs text-[#314A6E]">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#1E6B4B] shrink-0 mt-0.5" />
                <span>Crear, editar y desactivar cuentas de usuario y sus PINs</span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#1E6B4B] shrink-0 mt-0.5" />
                <span>Supervisar dispositivos vinculados y revocar accesos</span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#1E6B4B] shrink-0 mt-0.5" />
                <span>Configurar permisos de Usuario y Especialista</span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#1E6B4B] shrink-0 mt-0.5" />
                <span>Supervisar sincronización y auditoría en tiempo real</span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#1E6B4B] shrink-0 mt-0.5" />
                <span>Generar y compartir informes PDF y WhatsApp de auditoría</span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#1E6B4B] shrink-0 mt-0.5" />
                <span>Cambiar su propia contraseña / PIN</span>
              </div>

              <div className="pt-3 border-t border-[#E5ECF6] flex items-start gap-2 text-[#A33737] font-semibold leading-relaxed">
                <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  Bloqueado en servidor: el administrador no puede crear, editar, eliminar ni
                  visualizar producciones musicales, ni asumir privilegios de Especialista.
                </span>
              </div>
            </div>

            {data?.limits && (
              <div className="rounded-xl border border-[#DCE4EF] bg-[#F7FAFE] p-3.5 text-xs text-[#465B7C]">
                <p className="font-bold text-[#153057] mb-1">Cupo global de dispositivos</p>
                <p>
                  Hasta <strong>{data.limits.maxMobileDevices} móviles</strong> y{' '}
                  <strong>{data.limits.maxDesktopDevices} computadoras</strong> por usuario
                  (rango permitido: 2 a 5 por tipo). Puedes ajustarlo globalmente o por usuario
                  en <strong>Dispositivos</strong>.
                </p>
              </div>
            )}
          </SurfaceCard>
        </div>
      )}
    </div>
  );
};
