import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from 'convex/react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  Loader2,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../../../../convex/_generated/api';
import { RADIO_BAYAMO_STATION, resolveOfficialStation } from '../../../../convex/lib/stations';
import { useToast } from '../../../core/components/ToastProvider';
import { RBButton } from '../../../core/components/ui';
import { useAuth } from '../../../core/context/AuthContext';
import { db, type CachedBayamoConflict } from '../../../core/db/database';
import { useOnlineStatus } from '../../../core/hooks/useOnlineStatus';
import { convexClient } from '../../../core/services/convexClient';
import {
  pullRemoteBayamoConflicts,
  requestBayamoConflictResolutionOfflineFirst,
  resolveBayamoConflictOnServer,
} from '../services/bayamoConflictStore';

interface BayamoConflictsBannerProps {
  workspaceMode: 'user' | 'specialist';
  entityType?: 'general_report' | 'validation_config';
  entityKey?: string;
  onResolved?: (info: {
    entityType: 'general_report' | 'validation_config';
    entityKey: string;
  }) => void;
}

function formatShortDateTime(iso?: string | null): string {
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

export const BayamoConflictsBanner: React.FC<BayamoConflictsBannerProps> = ({
  workspaceMode,
  entityType,
  entityKey,
  onResolved,
}) => {
  const { user, sessionToken, isOfflineSession } = useAuth();
  const { showToast } = useToast();
  const isOnline = useOnlineStatus();

  const [requestingKey, setRequestingKey] = useState<string | null>(null);
  const [resolvingKey, setResolvingKey] = useState<string | null>(null);

  const isSpecialistAccount = Boolean(user?.isSpecialist && user?.role !== 'admin');
  const isBayamoUser = resolveOfficialStation(user?.stationName) === RADIO_BAYAMO_STATION;
  const isEligible =
    workspaceMode === 'specialist'
      ? isSpecialistAccount
      : isBayamoUser;
  const shouldSubscribeLive = Boolean(
    convexClient && isEligible && sessionToken && !isOfflineSession && isOnline
  );

  const allPending = useLiveQuery(
    () => (isEligible ? db.bayamoConflicts.where('status').equals('pending').toArray() : []),
    [isEligible],
    [] as CachedBayamoConflict[]
  );

  const queuedRequests = useLiveQuery(
    () => (isEligible ? db.bayamoConflictRequestQueue.toArray() : []),
    [isEligible],
    []
  );

  const queuedKeySet = useMemo(
    () => new Set(queuedRequests.map((q) => q.conflictKey)),
    [queuedRequests]
  );

  const visibleConflicts = useMemo(() => {
    if (!isEligible) return [];
    let list = [...allPending];
    if (entityType) {
      const sameType = list.filter((c) => c.entityType === entityType);
      const otherType = list.filter((c) => c.entityType !== entityType);
      // Specialist always sees any review-requested or same-type conflicts;
      // Production sees conflicts relevant to the active section
      list =
        workspaceMode === 'specialist'
          ? [...sameType, ...otherType.filter((c) => c.reviewRequested)]
          : sameType;
    }
    if (entityKey) {
      list.sort((a, b) => {
        const aMatch = a.entityKey === entityKey ? 1 : 0;
        const bMatch = b.entityKey === entityKey ? 1 : 0;
        if (aMatch !== bMatch) return bMatch - aMatch;
        if (a.reviewRequested !== b.reviewRequested) return a.reviewRequested ? -1 : 1;
        return (b.updatedAt || '').localeCompare(a.updatedAt || '');
      });
    } else {
      list.sort((a, b) => {
        if (a.reviewRequested !== b.reviewRequested) return a.reviewRequested ? -1 : 1;
        return (b.updatedAt || '').localeCompare(a.updatedAt || '');
      });
    }
    return list;
  }, [isEligible, allPending, entityType, entityKey, workspaceMode]);

  if (!isEligible) {
    return null;
  }

  if (visibleConflicts.length === 0) {
    return shouldSubscribeLive ? (
      <BayamoConflictsLiveSync
        sessionToken={sessionToken}
        entityType={entityType}
        onResolved={onResolved}
      />
    ) : null;
  }

  const canResolve = workspaceMode === 'specialist' && isSpecialistAccount;
  const requestedCount = visibleConflicts.filter((c) => c.reviewRequested).length;

  const handleRequestResolution = async (conflict: CachedBayamoConflict) => {
    if (!user || requestingKey) return;
    setRequestingKey(conflict.conflictKey);
    try {
      const res = await requestBayamoConflictResolutionOfflineFirst({
        sessionToken,
        conflictKey: conflict.conflictKey,
        username: user.username,
      });
      if (res.status === 'sent') {
        showToast({
          title: 'Solicitud enviada',
          description: `Se notificó al Especialista para revisar "${conflict.fieldLabel}".`,
          variant: 'success',
        });
      } else {
        showToast({
          title: 'Pendiente de envío',
          description:
            'No hay conexión ahora. La solicitud se enviará automáticamente al Especialista al reconectar.',
          variant: 'info',
        });
      }
    } catch (err) {
      showToast({
        title: 'No se pudo solicitar resolución',
        description: err instanceof Error ? err.message : 'Error inesperado.',
        variant: 'error',
      });
    } finally {
      setRequestingKey(null);
    }
  };

  const handleResolve = async (
    conflict: CachedBayamoConflict,
    decision: 'keep_specialist' | 'apply_production'
  ) => {
    if (!canResolve || resolvingKey) return;
    setResolvingKey(conflict.conflictKey);
    try {
      const res = await resolveBayamoConflictOnServer({
        sessionToken,
        conflictKey: conflict.conflictKey,
        decision,
      });
      await pullRemoteBayamoConflicts(sessionToken, false).catch(() => undefined);
      showToast({
        title:
          decision === 'apply_production'
            ? 'Se conservó el cambio de Producción'
            : 'Se conservó el cambio del Especialista',
        description: `${conflict.entityLabel} · ${conflict.fieldLabel} quedó con un único valor oficial.`,
        variant: 'success',
      });
      onResolved?.({
        entityType: res.entityType,
        entityKey: res.entityKey,
      });
    } catch (err) {
      showToast({
        title: 'No se pudo resolver el conflicto',
        description: err instanceof Error ? err.message : 'Error inesperado.',
        variant: 'error',
      });
    } finally {
      setResolvingKey(null);
    }
  };

  return (
    <div className="rounded-2xl border border-amber-300 bg-amber-50/90 p-4 space-y-3 shadow-xs">
      {shouldSubscribeLive && (
        <BayamoConflictsLiveSync
          sessionToken={sessionToken}
          entityType={entityType}
          onResolved={onResolved}
        />
      )}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
            {canResolve && requestedCount > 0 ? (
              <Bell className="h-4.5 w-4.5" />
            ) : (
              <AlertTriangle className="h-4.5 w-4.5" />
            )}
          </div>
          <div>
            <h4 className="font-display text-sm font-bold text-[#153057]">
              {canResolve
                ? requestedCount > 0
                  ? `CMKX Radio Bayamo · ${requestedCount} ${
                      requestedCount === 1
                        ? 'solicitud de resolución de Producción'
                        : 'solicitudes de resolución de Producción'
                    }`
                  : `CMKX Radio Bayamo · ${visibleConflicts.length} ${
                      visibleConflicts.length === 1
                        ? 'conflicto de sincronización'
                        : 'conflictos de sincronización'
                    }`
                : 'Hay un conflicto: el Especialista ya actualizó este dato'}
            </h4>
            <p className="text-xs text-[#4B6384] mt-0.5 leading-relaxed">
              {canResolve
                ? 'El valor oficial vigente en la aplicación es el del Especialista. Puedes decidir dato por dato si conservar el cambio del Especialista o aplicar la propuesta de Producción como único valor oficial.'
                : 'Se conservó como único valor oficial el dato actualizado por el Especialista. Tu cambio quedó guardado como propuesta separada sin duplicar registros ni bloquear tu trabajo.'}
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900">
          {visibleConflicts.length}{' '}
          {visibleConflicts.length === 1 ? 'en revisión' : 'en revisión'}
        </span>
      </div>

      <div className="space-y-2.5">
        {visibleConflicts.map((conflict) => {
          const isSent = Boolean(conflict.reviewRequested);
          const isQueuedOffline = !isSent && queuedKeySet.has(conflict.conflictKey);
          const isBusyRequest = requestingKey === conflict.conflictKey;
          const isBusyResolve = resolvingKey === conflict.conflictKey;

          return (
            <div
              key={conflict.conflictKey}
              className="rounded-xl border border-[#DCE4EF] bg-white p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#153057]">
                    {conflict.entityLabel} · {conflict.fieldLabel}
                  </p>
                  {!canResolve && (
                    <p className="text-[11px] font-semibold text-amber-800 mt-0.5">
                      Hay un conflicto: el Especialista ya actualizó este dato
                    </p>
                  )}
                </div>

                {isSent ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#ECF3FC] px-2.5 py-1 text-[11px] font-semibold text-[#1E4178]">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#25589D]" />
                    Solicitud enviada
                    {conflict.requestedAt
                      ? ` · ${formatShortDateTime(conflict.requestedAt)}`
                      : ''}
                  </span>
                ) : isQueuedOffline ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-900">
                    <Clock className="h-3.5 w-3.5" />
                    Pendiente de envío
                  </span>
                ) : null}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-emerald-800">
                    <span className="inline-flex items-center gap-1">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Valor oficial (Especialista)
                    </span>
                    <span className="font-mono text-[10px]">
                      @{conflict.officialByUsername} · {formatShortDateTime(conflict.officialUpdatedAt)}
                    </span>
                  </div>
                  <p className="font-semibold text-[#153057] break-words">
                    {conflict.officialDisplay}
                  </p>
                </div>

                <div className="rounded-lg border border-[#D4DFEE] bg-[#F7FAFE] p-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#25589D]">
                    <span>Propuesta de Producción</span>
                    <span className="font-mono text-[10px]">
                      @{conflict.proposedByUsername} · {formatShortDateTime(conflict.proposedUpdatedAt)}
                    </span>
                  </div>
                  <p className="font-semibold text-[#153057] break-words">
                    {conflict.proposedDisplay}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
                {!canResolve ? (
                  !isSent && !isQueuedOffline ? (
                    <RBButton
                      variant="primary"
                      size="sm"
                      disabled={isBusyRequest}
                      onClick={() => void handleRequestResolution(conflict)}
                    >
                      {isBusyRequest ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      Solicitar resolución
                    </RBButton>
                  ) : null
                ) : (
                  <>
                    <RBButton
                      variant="secondary"
                      size="sm"
                      disabled={!isOnline || isOfflineSession || Boolean(resolvingKey)}
                      onClick={() => void handleResolve(conflict, 'keep_specialist')}
                    >
                      {isBusyResolve ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                      Conservar cambio del Especialista
                    </RBButton>
                    <RBButton
                      variant="primary"
                      size="sm"
                      disabled={!isOnline || isOfflineSession || Boolean(resolvingKey)}
                      onClick={() => void handleResolve(conflict, 'apply_production')}
                    >
                      {isBusyResolve ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                      Conservar cambio de Producción
                    </RBButton>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface BayamoConflictsLiveSyncProps {
  sessionToken: string;
  entityType?: 'general_report' | 'validation_config';
  onResolved?: (info: {
    entityType: 'general_report' | 'validation_config';
    entityKey: string;
  }) => void;
}

const BayamoConflictsLiveSync: React.FC<BayamoConflictsLiveSyncProps> = ({
  sessionToken,
  entityType,
  onResolved,
}) => {
  const remote = useQuery(api.estadisticas.listBayamoConflicts, {
    sessionToken,
    includeResolved: false,
  });
  const prevPendingRef = useRef<Map<string, { entityType: 'general_report' | 'validation_config'; entityKey: string }>>(
    new Map()
  );
  const initializedRef = useRef(false);

  useEffect(() => {
    if (!remote || !remote.eligible) return;

    const mapped: CachedBayamoConflict[] = remote.conflicts.map((c) => ({
      conflictKey: c.conflictKey,
      stationKey: c.stationKey,
      entityType: c.entityType,
      entityKey: c.entityKey,
      entityLabel: c.entityLabel,
      fieldPath: c.fieldPath,
      fieldLabel: c.fieldLabel,
      officialDisplay: c.officialDisplay,
      officialByUsername: c.officialByUsername,
      officialUpdatedAt: c.officialUpdatedAt,
      proposedDisplay: c.proposedDisplay,
      proposedByUsername: c.proposedByUsername,
      proposedUpdatedAt: c.proposedUpdatedAt,
      reviewRequested: c.reviewRequested,
      requestedAt: c.requestedAt,
      requestedByUsername: c.requestedByUsername,
      status: c.status,
      resolution: c.resolution,
      resolvedByUsername: c.resolvedByUsername,
      resolvedAt: c.resolvedAt,
      updatedAt: c.updatedAt,
    }));

    const nextKeys = new Set(mapped.map((m) => m.conflictKey));
    const resolvedItems: Array<{
      entityType: 'general_report' | 'validation_config';
      entityKey: string;
    }> = [];

    if (initializedRef.current) {
      for (const [prevKey, meta] of prevPendingRef.current.entries()) {
        if (!nextKeys.has(prevKey)) {
          resolvedItems.push(meta);
        }
      }
    }

    const nextMap = new Map<
      string,
      { entityType: 'general_report' | 'validation_config'; entityKey: string }
    >();
    for (const m of mapped) {
      nextMap.set(m.conflictKey, { entityType: m.entityType, entityKey: m.entityKey });
    }
    prevPendingRef.current = nextMap;
    initializedRef.current = true;

    void db
      .transaction('rw', db.bayamoConflicts, async () => {
        await db.bayamoConflicts.where('status').equals('pending').delete();
        if (mapped.length > 0) {
          await db.bayamoConflicts.bulkPut(mapped);
        }
      })
      .then(() => {
        if (resolvedItems.length > 0) {
          const relevant = entityType
            ? resolvedItems.find((item) => item.entityType === entityType) || resolvedItems[0]
            : resolvedItems[0];
          onResolved?.(relevant);
        }
      });
  }, [remote, entityType, onResolved]);

  return null;
};
