import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  Loader2,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import { flushBayamoConflictRequestsQueue } from '../../modules/estadisticas/services/bayamoConflictStore';
import { flushGeneralStatsSyncQueue } from '../../modules/estadisticas/services/generalStatsStore';
import { flushValidationConfigSyncQueue } from '../../modules/estadisticas/services/validationConfigStore';
import { useAuth } from '../context/AuthContext';
import { db } from '../db/database';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { flushSyncNow, subscribeSyncStatus } from '../services/syncEngine';
import type { SyncStatusState } from '../types';
import { cn } from '../utils/cn';

interface OfflineIndicatorProps {
  darkSurface?: boolean;
  compact?: boolean;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({
  darkSurface = false,
  compact = false,
}) => {
  const { sessionToken, user } = useAuth();
  const isOnline = useOnlineStatus();
  const [syncState, setSyncState] = useState<SyncStatusState>({
    phase: 'idle',
    pendingCount: 0,
    lastSyncAt: null,
    lastError: null,
  });

  const extraPendingCount = useLiveQuery(async () => {
    const [statsCount, validationCount, conflictReqCount] = await Promise.all([
      db.generalStatsSyncQueue.count(),
      db.statsValidationConfigs.filter((r) => r.syncStatus !== 'synced').count(),
      db.bayamoConflictRequestQueue.count(),
    ]);
    return statsCount + validationCount + conflictReqCount;
  }, [], 0);

  useEffect(() => {
    return subscribeSyncStatus(setSyncState);
  }, []);

  const totalPending = syncState.pendingCount + (extraPendingCount || 0);
  const isRevoked = syncState.phase === 'revoked';
  const isSyncing = syncState.phase === 'syncing';
  const hasError = syncState.phase === 'error';
  const hasPending = totalPending > 0;

  let label = 'Sincronizado';
  let title = syncState.lastSyncAt
    ? `Última sincronización: ${new Date(syncState.lastSyncAt).toLocaleString('es-ES', {
        dateStyle: 'short',
        timeStyle: 'short',
      })}`
    : 'Sincronización lista';
  let Icon = CheckCircle2;
  let spin = false;

  if (isRevoked) {
    label = compact ? 'Local' : 'Equipo desvinculado';
    title =
      syncState.lastError ||
      'Este dispositivo fue desvinculado. Tus datos locales siguen disponibles.';
    Icon = CloudOff;
  } else if (!isOnline || syncState.phase === 'offline') {
    label = hasPending
      ? `Sin conexión · ${totalPending} pend.`
      : 'Sin conexión · Local';
    title = hasPending
      ? `Sin conexión. Hay ${totalPending} cambios pendientes que se sincronizarán al reconectar.`
      : 'Sin conexión · Trabajando con datos locales y respaldo automático';
    Icon = WifiOff;
  } else if (isSyncing) {
    label = hasPending ? `Sincronizando (${totalPending})…` : 'Sincronizando…';
    title = 'Sincronizando cambios en ambos sentidos con el servidor';
    Icon = Loader2;
    spin = true;
  } else if (hasError) {
    label = hasPending ? `Error · ${totalPending} pend.` : 'Error de sync';
    title = `${syncState.lastError || 'No se pudo sincronizar'}. Toca para reintentar.`;
    Icon = AlertTriangle;
  } else if (hasPending) {
    label = `${totalPending} pend. de sync`;
    title = `Hay ${totalPending} cambios locales pendientes. Toca para sincronizar ahora.`;
    Icon = RefreshCw;
  }

  const toneClass =
    isRevoked || hasError || !isOnline || syncState.phase === 'offline'
      ? darkSurface
        ? 'border-red-300/40 bg-red-400/20 text-red-50 hover:bg-red-400/30'
        : 'border-[#E5BEBE] bg-[#FBECEC] text-[#A33737] dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300'
      : isSyncing || hasPending
        ? darkSurface
          ? 'border-amber-300/40 bg-amber-400/20 text-amber-50 hover:bg-amber-400/30'
          : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
        : darkSurface
          ? 'border-emerald-300/30 bg-emerald-400/12 text-emerald-50 hover:bg-emerald-400/22'
          : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300';

  const canRetry = isOnline && !isRevoked && !isSyncing;

  const handleManualRetry = () => {
    if (!canRetry) return;
    void flushSyncNow({ force: true });
    if (sessionToken && user?.role !== 'admin') {
      void flushGeneralStatsSyncQueue(sessionToken);
      void flushValidationConfigSyncQueue(sessionToken);
      void flushBayamoConflictRequestsQueue(sessionToken);
    }
  };

  return (
    <button
      type="button"
      onClick={handleManualRetry}
      disabled={!canRetry}
      role="status"
      title={title}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors',
        darkSurface ? 'w-full justify-start' : '',
        canRetry ? 'cursor-pointer' : 'cursor-default',
        toneClass
      )}
    >
      <Icon className={cn('h-3.5 w-3.5 shrink-0', spin ? 'animate-spin' : '')} />
      {!compact && <span className="truncate">{label}</span>}
    </button>
  );
};
