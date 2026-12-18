import React, { useEffect, useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { CheckCircle2, Loader2, Lock, Save, ShieldCheck } from 'lucide-react';
import { api } from '../../../../convex/_generated/api';
import { useAuth } from '../../context/AuthContext';
import type { RolePermissions } from '../../types';
import { useToast } from '../ToastProvider';
import { PageHeader, RBButton, SurfaceCard } from '../ui';

interface PermissionItemDef {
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

const PERMISSION_ITEMS: PermissionItemDef[] = [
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

export const AdminPermissionsView: React.FC = () => {
  const { sessionToken, isOfflineSession } = useAuth();
  const { showToast } = useToast();

  const data = useQuery(
    api.admin.getRolePermissions,
    sessionToken && !isOfflineSession ? { sessionToken } : 'skip'
  );

  const updateMut = useMutation(api.admin.updateUserRolePermissions);
  const [draft, setDraft] = useState<Record<PermissionItemDef['key'], boolean>>({
    registerDeliveries: true,
    manageCatalog: true,
    exportReports: true,
    manageBackups: true,
    viewAnalytics: true,
    manageOwnPin: true,
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!data?.user) return;
    setDraft({
      registerDeliveries: data.user.registerDeliveries,
      manageCatalog: data.user.manageCatalog,
      exportReports: data.user.exportReports,
      manageBackups: data.user.manageBackups,
      viewAnalytics: data.user.viewAnalytics,
      manageOwnPin: data.user.manageOwnPin,
    });
  }, [data]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateMut({
        sessionToken,
        ...draft,
      });
      showToast({
        title: 'Permisos guardados',
        description: 'Los permisos del rol Usuario se actualizaron y quedaron registrados en auditoría.',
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
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Permisos por rol"
        subtitle="Define qué funciones puede utilizar cada rol en SRG Música. Cada cambio queda registrado con responsable y fecha."
        actions={
          <RBButton
            variant="primary"
            size="md"
            disabled={saving || isOfflineSession || !data}
            onClick={() => void handleSave()}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Guardar permisos
          </RBButton>
        }
      />

      {!data && !isOfflineSession ? (
        <SurfaceCard className="p-10 flex items-center justify-center text-sm text-[#5B708F]">
          <Loader2 className="h-4 w-4 animate-spin mr-2" />
          Cargando configuración de permisos...
        </SurfaceCard>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          {/* Editable User Role Matrix */}
          <SurfaceCard className="xl:col-span-2 overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E5ECF6] dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
                  Rol: Usuario de producción
                </h3>
                <p className="text-xs text-[#5B708F] dark:text-slate-400 mt-0.5">
                  Aplica a las cuentas operativas en sus dispositivos vinculados.
                </p>
              </div>
              {data?.user.updatedByUsername && (
                <p className="text-[11px] text-[#6E809B] dark:text-slate-400 text-right">
                  Último cambio por <strong>@{data.user.updatedByUsername}</strong>
                  <br />
                  {new Date(data.user.updatedAt).toLocaleString('es-ES', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </p>
              )}
            </div>

            <div className="divide-y divide-[#EEF3FA] dark:divide-slate-800">
              {PERMISSION_ITEMS.map((item) => {
                const enabled = draft[item.key];
                return (
                  <label
                    key={item.key}
                    className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-[#F8FBFF] dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#153057] dark:text-slate-100">
                        {item.label}
                      </p>
                      <p className="text-xs text-[#5B708F] dark:text-slate-400 mt-0.5">
                        {item.description}
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={enabled}
                      disabled={isOfflineSession}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, [item.key]: e.target.checked }))
                      }
                      className="h-5 w-5 rounded border-[#B7C7DF] accent-[#25589D] shrink-0 cursor-pointer"
                    />
                  </label>
                );
              })}
            </div>
          </SurfaceCard>

          {/* Locked Admin Governance Card */}
          <SurfaceCard className="p-5 space-y-4">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1E4178]/10 text-[#1E4178] dark:bg-blue-950/60 dark:text-blue-300">
                <Lock className="h-5 w-5" />
              </span>
              <div>
                <h3 className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
                  Rol: Administrador
                </h3>
                <p className="text-xs text-[#5B708F] dark:text-slate-400 mt-0.5">
                  Separación estricta entre administración y producción.
                </p>
              </div>
            </div>

            <div className="space-y-2.5 text-xs text-[#314A6E] dark:text-slate-300">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#1E6B4B] dark:text-emerald-400 shrink-0" />
                <span>Gestionar cuentas de usuario y PINs</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#1E6B4B] dark:text-emerald-400 shrink-0" />
                <span>Supervisar dispositivos y revocar accesos</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#1E6B4B] dark:text-emerald-400 shrink-0" />
                <span>Configurar permisos y revisar sincronización</span>
              </div>
              <div className="pt-2 border-t border-[#E5ECF6] dark:border-slate-800 flex items-start gap-2 text-[#A33737] dark:text-red-400 font-semibold">
                <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  Bloqueado en servidor: el administrador no puede crear, editar, eliminar ni
                  visualizar producciones musicales desde este panel.
                </span>
              </div>
            </div>

            {data?.limits && (
              <div className="rounded-xl border border-[#DCE4EF] dark:border-slate-700 bg-[#F7FAFE] dark:bg-slate-800/50 p-3.5 text-xs text-[#465B7C] dark:text-slate-300">
                <p className="font-bold text-[#153057] dark:text-slate-100 mb-1">
                  Cupo de dispositivos por usuario
                </p>
                <p>
                  Hasta <strong>{data.limits.maxMobileDevices} móviles</strong> y{' '}
                  <strong>{data.limits.maxDesktopDevices} computadoras</strong> autorizados en
                  simultáneo.
                </p>
              </div>
            )}
          </SurfaceCard>
        </div>
      )}
    </div>
  );
};
