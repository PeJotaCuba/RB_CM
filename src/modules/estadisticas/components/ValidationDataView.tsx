import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Layers,
  Loader2,
  Radio,
  RefreshCw,
  Save,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { OFFICIAL_STATIONS } from '../../../../convex/lib/stations';
import { useToast } from '../../../core/components/ToastProvider';
import { RBButton, SurfaceCard, fieldClassName } from '../../../core/components/ui';
import { useAuth } from '../../../core/context/AuthContext';
import type { CachedValidationConfig } from '../../../core/db/database';
import {
  DEFAULT_PROGRAMMING_CHIEF_ROLE,
  DEFAULT_SPECIALIST_ROLE,
  PROVINCIAL_SCOPE_KEY,
  PROVINCIAL_SCOPE_LABEL,
  flushValidationConfigSyncQueue,
  listLocalValidationConfigs,
  pullRemoteValidationConfigs,
  resolveValidationScopeKey,
  saveValidationConfigOfflineFirst,
} from '../services/validationConfigStore';
import {
  isRadioBayamoEligible,
  pullRemoteBayamoConflicts,
} from '../services/bayamoConflictStore';
import { BayamoConflictsBanner } from './BayamoConflictsBanner';

interface ValidationDataViewProps {
  workspaceMode: 'user' | 'specialist';
  userStationName: string;
  selectedStationId: string;
  specialistStations: Array<{ id: string; name: string }>;
}

interface ScopeOption {
  scopeKey: string;
  scopeLabel: string;
  isProvincial: boolean;
}

export const ValidationDataView: React.FC<ValidationDataViewProps> = ({
  workspaceMode,
  userStationName,
  selectedStationId,
  specialistStations,
}) => {
  const { user, sessionToken, isOfflineSession } = useAuth();
  const { showToast } = useToast();
  const isSpecialist = workspaceMode === 'specialist';

  const scopeOptions = useMemo<ScopeOption[]>(() => {
    if (!isSpecialist) {
      const own = resolveValidationScopeKey(userStationName, false);
      return [{ ...own, isProvincial: false }];
    }
    const stations =
      specialistStations.length > 0
        ? specialistStations.map((s) => s.name)
        : [...OFFICIAL_STATIONS];
    return [
      {
        scopeKey: PROVINCIAL_SCOPE_KEY,
        scopeLabel: PROVINCIAL_SCOPE_LABEL,
        isProvincial: true,
      },
      ...stations.map((name) => ({
        ...resolveValidationScopeKey(name, false),
        isProvincial: false,
      })),
    ];
  }, [isSpecialist, userStationName, specialistStations]);

  const initialScopeKey = useMemo(() => {
    if (!isSpecialist) return scopeOptions[0]?.scopeKey || '';
    if (selectedStationId === 'all') return PROVINCIAL_SCOPE_KEY;
    const match = specialistStations.find((s) => s.id === selectedStationId);
    if (match) return resolveValidationScopeKey(match.name, false).scopeKey;
    return PROVINCIAL_SCOPE_KEY;
  }, [isSpecialist, selectedStationId, specialistStations, scopeOptions]);

  const [activeScopeKey, setActiveScopeKey] = useState<string>(initialScopeKey);
  const [configs, setConfigs] = useState<Record<string, CachedValidationConfig>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Controlled form state
  const [programmingChiefName, setProgrammingChiefName] = useState('');
  const [programmingChiefRole, setProgrammingChiefRole] = useState(
    DEFAULT_PROGRAMMING_CHIEF_ROLE
  );
  const [specialistName, setSpecialistName] = useState('');
  const [specialistRole, setSpecialistRole] = useState(DEFAULT_SPECIALIST_ROLE);

  // Keep activeScopeKey synced when switching workspace/left-panel station selection
  useEffect(() => {
    setActiveScopeKey(initialScopeKey);
  }, [initialScopeKey]);

  const activeScope =
    scopeOptions.find((s) => s.scopeKey === activeScopeKey) || scopeOptions[0];

  const loadConfigs = useCallback(async () => {
    setLoading(true);
    try {
      const local = await listLocalValidationConfigs();
      const mapLocal: Record<string, CachedValidationConfig> = {};
      for (const row of local) mapLocal[row.scopeKey] = row;
      setConfigs(mapLocal);

      if (sessionToken && !isOfflineSession && navigator.onLine) {
        const synced = await pullRemoteValidationConfigs(sessionToken);
        const mapSynced: Record<string, CachedValidationConfig> = {};
        for (const row of synced) mapSynced[row.scopeKey] = row;
        setConfigs(mapSynced);
        if (isRadioBayamoEligible(user?.stationName, Boolean(user?.isSpecialist))) {
          await pullRemoteBayamoConflicts(sessionToken, false);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [sessionToken, isOfflineSession, user?.stationName, user?.isSpecialist]);

  useEffect(() => {
    void loadConfigs();
  }, [loadConfigs]);

  useEffect(() => {
    if (!sessionToken) return;
    const onOnline = () => {
      if (!isOfflineSession && navigator.onLine) {
        void flushValidationConfigSyncQueue(sessionToken).then((res) => {
          if (res.synced > 0 || res.conflictsDetected > 0) void loadConfigs();
        });
      }
    };
    const onStatsSynced = (ev: Event) => {
      const detail = (ev as CustomEvent<{ source?: string }>).detail;
      if (!detail?.source || detail.source === 'validation') {
        void loadConfigs();
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('srg:stats-synced', onStatsSynced);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('srg:stats-synced', onStatsSynced);
    };
  }, [sessionToken, isOfflineSession, loadConfigs]);

  // Populate form when active scope or loaded configs change
  useEffect(() => {
    if (!activeScope) return;
    const existing = configs[activeScope.scopeKey];
    const shouldDefaultSpecialistName =
      !existing &&
      user?.displayName &&
      (!isSpecialist || activeScope.isProvincial);

    setProgrammingChiefName(existing?.programmingChiefName || '');
    setProgrammingChiefRole(existing?.programmingChiefRole || DEFAULT_PROGRAMMING_CHIEF_ROLE);
    setSpecialistName(
      existing?.specialistName ?? (shouldDefaultSpecialistName ? user.displayName : '')
    );
    setSpecialistRole(existing?.specialistRole || DEFAULT_SPECIALIST_ROLE);
  }, [activeScope, configs, user?.displayName, isSpecialist]);

  const activeSavedConfig = activeScope ? configs[activeScope.scopeKey] : undefined;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeScope || !user) return;
    setSaving(true);
    try {
      const res = await saveValidationConfigOfflineFirst({
        sessionToken,
        mode: workspaceMode,
        username: user.username,
        scopeKey: activeScope.scopeKey,
        scopeLabel: activeScope.scopeLabel,
        specialistName,
        specialistRole,
        programmingChiefName,
        programmingChiefRole,
      });

      setConfigs((prev) => ({
        ...prev,
        [res.config.scopeKey]: res.config,
      }));

      if (res.conflictsDetected && res.conflictsDetected > 0) {
        showToast({
          title: 'Hay un conflicto: el Especialista ya actualizó este dato',
          description:
            'Se mantuvo el valor oficial del Especialista. Tu cambio quedó como propuesta para solicitar resolución.',
          variant: 'info',
        });
      } else {
        showToast({
          title:
            res.syncStatus === 'synced'
              ? 'Datos de validación guardados'
              : 'Guardado localmente (pendiente de sinc.)',
          description: `Firmas actualizadas para ${activeScope.scopeLabel}.`,
          variant: res.syncStatus === 'error' ? 'error' : 'success',
        });
      }
    } catch (err) {
      showToast({
        title: 'No se pudo guardar',
        description: err instanceof Error ? err.message : 'Error inesperado.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  if (!activeScope) return null;

  return (
    <div className="space-y-5">
      {/* Scope selector (Specialist only: Provincial + 6 stations) */}
      {isSpecialist && (
        <SurfaceCard className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#5B708F]">
                Entidad a configurar
              </p>
              <p className="text-xs text-[#6E809B] mt-0.5">
                Configura las firmas para el informe provincial y para cada una de las seis
                emisoras.
              </p>
            </div>
            <RBButton
              variant="secondary"
              size="sm"
              disabled={loading}
              onClick={() => void loadConfigs()}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Actualizar
            </RBButton>
          </div>

          <div className="flex flex-wrap gap-2">
            {scopeOptions.map((opt) => {
              const saved = configs[opt.scopeKey];
              const isConfigured = Boolean(
                saved?.programmingChiefName.trim() || saved?.specialistName.trim()
              );
              const isSelected = opt.scopeKey === activeScope.scopeKey;
              return (
                <button
                  key={opt.scopeKey}
                  type="button"
                  onClick={() => setActiveScopeKey(opt.scopeKey)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#25589D] bg-[#1E4178] text-white shadow-xs'
                      : 'border-[#DCE4EF] bg-[#FAFBFD] text-[#153057] hover:border-[#25589D]/50 hover:bg-[#ECF2FB]'
                  }`}
                >
                  {opt.isProvincial ? (
                    <Layers className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <Radio className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>{opt.scopeLabel}</span>
                  {isConfigured && (
                    <CheckCircle2
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isSelected ? 'text-emerald-300' : 'text-emerald-600'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </SurfaceCard>
      )}

      <BayamoConflictsBanner
        workspaceMode={workspaceMode}
        entityType="validation_config"
        entityKey={activeScope.scopeKey}
        onResolved={() => void loadConfigs()}
      />

      {/* Main Form */}
      <SurfaceCard className="p-5 sm:p-6">
        <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5ECF6] pb-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ECF2FB] text-[#25589D] shrink-0">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-[#153057]">
                  Firmas oficiales · {activeScope.scopeLabel}
                </h3>
                <p className="text-xs text-[#5B708F] mt-0.5">
                  Estos nombres y cargos aparecerán automáticamente al pie de cada informe Word
                  (.docx) exportado desde <strong>Generales</strong>.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {activeSavedConfig ? (
                activeSavedConfig.syncStatus === 'synced' ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Sincronizado
                  </span>
                ) : activeSavedConfig.syncStatus === 'pending' ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                    <Clock className="h-3.5 w-3.5" />
                    Pendiente de sinc.
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#FBECEC] px-2.5 py-1 text-[11px] font-semibold text-[#A33737]">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Error de sinc.
                  </span>
                )
              ) : (
                <span className="inline-flex items-center gap-1 rounded-md bg-[#F4F7FC] px-2.5 py-1 text-[11px] font-semibold text-[#5B708F]">
                  Sin guardar aún
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Bottom-left signature: Jefe de Programación */}
            <div className="rounded-xl border border-[#DCE4EF] bg-[#FAFBFD] p-4 space-y-3.5">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-[#25589D]" />
                <div>
                  <h4 className="text-xs font-bold text-[#153057] uppercase tracking-wide">
                    Firma inferior izquierda
                  </h4>
                  <p className="text-[11px] text-[#5B708F]">Jefe de Programación</p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#314A6E] mb-1">
                  Nombre y apellidos
                </label>
                <input
                  type="text"
                  value={programmingChiefName}
                  onChange={(e) => setProgrammingChiefName(e.target.value)}
                  placeholder="Ej. María González Pérez"
                  maxLength={120}
                  className={fieldClassName}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#314A6E] mb-1">
                  Cargo en el documento
                </label>
                <input
                  type="text"
                  value={programmingChiefRole}
                  onChange={(e) => setProgrammingChiefRole(e.target.value)}
                  placeholder={DEFAULT_PROGRAMMING_CHIEF_ROLE}
                  maxLength={100}
                  className={fieldClassName}
                />
              </div>
            </div>

            {/* Bottom-right signature: Especialista en música / Coordinador musical */}
            <div className="rounded-xl border border-[#DCE4EF] bg-[#FAFBFD] p-4 space-y-3.5">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-[#25589D]" />
                <div>
                  <h4 className="text-xs font-bold text-[#153057] uppercase tracking-wide">
                    Firma inferior derecha
                  </h4>
                  <p className="text-[11px] text-[#5B708F]">
                    Especialista en Música / Coordinador Musical
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#314A6E] mb-1">
                  Nombre y apellidos
                </label>
                <input
                  type="text"
                  value={specialistName}
                  onChange={(e) => setSpecialistName(e.target.value)}
                  placeholder="Ej. Carlos Rodríguez López"
                  maxLength={120}
                  className={fieldClassName}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#314A6E] mb-1">
                  Cargo en el documento
                </label>
                <input
                  type="text"
                  value={specialistRole}
                  onChange={(e) => setSpecialistRole(e.target.value)}
                  placeholder={DEFAULT_SPECIALIST_ROLE}
                  maxLength={100}
                  className={fieldClassName}
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {['Especialista en Música', 'Coordinador Musical'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setSpecialistRole(preset)}
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-medium cursor-pointer transition-colors ${
                        specialistRole === preset
                          ? 'border-[#25589D] bg-[#ECF2FB] text-[#1E4178]'
                          : 'border-[#DCE4EF] bg-white text-[#5B708F] hover:text-[#153057]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Live Signature Footer Preview */}
          <div className="rounded-xl border border-[#E4EBF5] bg-white p-4 sm:p-5 space-y-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#6E809B]">
              Vista previa del pie de firma en el documento Word
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 pt-6 pb-2 text-center">
              <div className="flex flex-col items-center">
                <div className="w-full max-w-[260px] border-t border-[#153057] pt-2">
                  <p className="text-xs font-bold text-[#153057] min-h-[1rem]">
                    {programmingChiefName.trim() || '__________________________'}
                  </p>
                  <p className="text-[11px] text-[#4B6384]">
                    {programmingChiefRole.trim() || DEFAULT_PROGRAMMING_CHIEF_ROLE}
                  </p>
                  <p className="text-[10px] text-[#6E809B] mt-0.5">{activeScope.scopeLabel}</p>
                </div>
              </div>
              <div className="flex flex-col items-center">
                <div className="w-full max-w-[260px] border-t border-[#153057] pt-2">
                  <p className="text-xs font-bold text-[#153057] min-h-[1rem]">
                    {specialistName.trim() || '__________________________'}
                  </p>
                  <p className="text-[11px] text-[#4B6384]">
                    {specialistRole.trim() || DEFAULT_SPECIALIST_ROLE}
                  </p>
                  <p className="text-[10px] text-[#6E809B] mt-0.5">{activeScope.scopeLabel}</p>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-[11px] text-[#6E809B]">
              {activeSavedConfig?.updatedAt
                ? `Última actualización: ${new Date(activeSavedConfig.updatedAt).toLocaleString(
                    'es-ES',
                    { dateStyle: 'short', timeStyle: 'short' }
                  )} por @${activeSavedConfig.updatedByUsername}`
                : 'Se guarda localmente y se sincroniza automáticamente con la nube.'}
            </span>
            <RBButton type="submit" variant="primary" size="md" disabled={saving}>
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Guardar datos de validación
            </RBButton>
          </div>
        </form>
      </SurfaceCard>
    </div>
  );
};
