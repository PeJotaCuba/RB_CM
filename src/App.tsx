import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../convex/_generated/api';
import { OFFICIAL_STATIONS } from '../convex/lib/stations';
import { ConvexProvider, useQuery } from 'convex/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, X } from 'lucide-react';
import { AdminShell } from './core/components/admin/AdminShell';
import { AppShell } from './core/components/AppShell';
import { FirstHoverGuideOverlay } from './core/components/FirstHoverGuideOverlay';
import {
  FOLDER_GATE_SESSION_SKIP_KEY,
  FolderSetupGate,
} from './core/components/FolderSetupGate';
import { LoginView } from './core/components/LoginView';
import { ScopedFolderGateModal } from './core/components/ScopedFolderGateModal';
import { ToastProvider, useToast } from './core/components/ToastProvider';
import { RadioBayamoBrandMark } from './core/components/ui';
import { AuthProvider, useAuth } from './core/context/AuthContext';
import { db, setSetting } from './core/db/database';
import { useAutoBackup } from './core/hooks/useAutoBackup';
import { useTheme } from './core/hooks/useTheme';
import {
  archiveAndClearAuditLogs,
  saveAdminConfigBackup,
  saveSpecialistBackupSnapshot,
} from './core/services/adminStorageService';
import {
  runAutoBackupNow,
  type AutoBackupStateStatus,
} from './core/services/autoBackupService';
import { convexClient } from './core/services/convexClient';
import {
  getDirectoryStatus,
  hasLocalFallbackAcknowledged,
  type DirectoryStatus,
} from './core/services/fileExportService';
import {
  hasCompletedOnboarding,
  markOnboardingCompleted,
} from './core/services/onboardingService';
import {
  getScopedDirectoryStatus,
  hasScopedFolderSessionSkip,
  type ScopedDirectoryStatus,
} from './core/services/scopedFolderService';
import {
  flushSyncNow,
  getSyncStatus,
  hasPendingProductionTimer,
  hydrateWorkspaceFromCache,
  subscribeDeviceRevoked,
  subscribeSyncStatus,
  subscribeWorkspace,
} from './core/services/syncEngine';
import { remoteUpdateUserSettings } from './core/services/workspaceDataStore';
import type {
  AdminViewId,
  AuthUser,
  DeliveryRecord,
  EstadisticasViewId,
  ProduccionesViewId,
  Program,
  SpecialistStationOption,
  SyncStatusState,
  ViewId,
  WorkspaceMode,
  WorkspaceUserSettings,
} from './core/types';
import { flushBayamoConflictRequestsQueue } from './modules/estadisticas/services/bayamoConflictStore';
import { flushGeneralStatsSyncQueue } from './modules/estadisticas/services/generalStatsStore';
import { flushValidationConfigSyncQueue } from './modules/estadisticas/services/validationConfigStore';
import { MondayPendingReportModal } from './modules/producciones/components/MondayPendingReportModal';
import { OnboardingGuideModal } from './modules/producciones/components/OnboardingGuideModal';
import {
  markMondayReportAcknowledged,
  shouldAutoShowMondayPendingReport,
} from './modules/producciones/services/mondayReportService';
import { formatFullDateEs, getTodayKey } from './modules/producciones/utils/scheduleUtils';

const UsersAdminView = lazy(() =>
  import('./core/components/UsersAdminView').then((m) => ({ default: m.UsersAdminView }))
);
const AdminDevicesView = lazy(() =>
  import('./core/components/admin/AdminDevicesView').then((m) => ({ default: m.AdminDevicesView }))
);
const AdminPermissionsView = lazy(() =>
  import('./core/components/admin/AdminPermissionsView').then((m) => ({
    default: m.AdminPermissionsView,
  }))
);
const AdminSyncView = lazy(() =>
  import('./core/components/admin/AdminSyncView').then((m) => ({ default: m.AdminSyncView }))
);
const EstadisticasView = lazy(() =>
  import('./modules/estadisticas/EstadisticasView').then((m) => ({ default: m.EstadisticasView }))
);
const ProduccionesModule = lazy(() =>
  import('./modules/producciones/ProduccionesModule').then((m) => ({
    default: m.ProduccionesModule,
  }))
);

function SectionLoadingFallback() {
  return (
    <div className="flex min-h-[240px] items-center justify-center rounded-2xl border border-[#DCE4EF] bg-white p-8 text-xs font-semibold text-[#5B708F]">
      Cargando módulo...
    </div>
  );
}

function isEstadisticasView(view: ViewId): view is EstadisticasViewId {
  return (
    view === 'stats_generales' ||
    view === 'stats_incidental' ||
    view === 'stats_instrumental' ||
    view === 'stats_validacion'
  );
}

function isProduccionesView(view: ViewId): view is ProduccionesViewId {
  return (
    view === 'dashboard' ||
    view === 'matriz' ||
    view === 'agenda' ||
    view === 'catalogo' ||
    view === 'reportes' ||
    view === 'respaldos' ||
    view === 'guia'
  );
}

function getWorkspaceModeStorageKey(userId: string): string {
  return `srg_musica_workspace_mode_${userId}`;
}

function getSpecialistStationsCacheKey(userId: string): string {
  return `srg_musica_specialist_stations_${userId}`;
}

function readStoredWorkspaceMode(userId: string, canUseSpecialistMode: boolean): WorkspaceMode {
  if (!canUseSpecialistMode) return 'user';
  try {
    return localStorage.getItem(getWorkspaceModeStorageKey(userId)) === 'specialist'
      ? 'specialist'
      : 'user';
  } catch {
    return 'user';
  }
}

function writeStoredWorkspaceMode(userId: string, mode: WorkspaceMode): void {
  try {
    localStorage.setItem(getWorkspaceModeStorageKey(userId), mode);
  } catch {
    // ignore storage limits
  }
}

function readCachedSpecialistStations(userId: string): SpecialistStationOption[] {
  try {
    const raw = localStorage.getItem(getSpecialistStationsCacheKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SpecialistStationOption[]) : [];
  } catch {
    return [];
  }
}

function writeCachedSpecialistStations(
  userId: string,
  stations: SpecialistStationOption[]
): void {
  try {
    localStorage.setItem(getSpecialistStationsCacheKey(userId), JSON.stringify(stations));
  } catch {
    // ignore storage limits
  }
}

function shouldRequireFolderGate(status: DirectoryStatus): boolean {
  if (status.state === 'valid') return false;
  if (status.state === 'unsupported') {
    return !hasLocalFallbackAcknowledged();
  }
  try {
    if (sessionStorage.getItem(FOLDER_GATE_SESSION_SKIP_KEY) === 'true') {
      return false;
    }
  } catch {
    // ignore
  }
  return true;
}

interface AdminWorkspaceProps {
  currentUser: AuthUser;
  sessionToken: string;
  isOfflineSession: boolean;
  onLogout: () => Promise<void>;
}

function AdminWorkspace({
  currentUser,
  sessionToken,
  isOfflineSession,
  onLogout,
}: AdminWorkspaceProps) {
  useTheme();
  const { showToast } = useToast();
  const [activeView, setActiveView] = useState<AdminViewId>('admin_users');
  const [adminFolderStatus, setAdminFolderStatus] = useState<ScopedDirectoryStatus | null>(null);
  const [showAdminFolderModal, setShowAdminFolderModal] = useState(false);
  const lastConfigBackupHashRef = useRef<string>('');
  const rotationInFlightRef = useRef<boolean>(false);

  const adminBackupSnapshot = useQuery(
    api.admin.getAdminBackupSnapshot,
    sessionToken && !isOfflineSession ? { sessionToken } : 'skip'
  );

  // Check Admin exclusive folder on mount
  useEffect(() => {
    let active = true;
    getScopedDirectoryStatus('admin')
      .then((status) => {
        if (!active) return;
        setAdminFolderStatus(status);
        if (
          status.supported &&
          status.state !== 'valid' &&
          !hasScopedFolderSessionSkip('admin')
        ) {
          setShowAdminFolderModal(true);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Automatically overwrite SRG_Musica_Admin_Config.json on structural config changes (ignore volatile lastSeenAt)
  useEffect(() => {
    if (!adminBackupSnapshot || adminFolderStatus?.state !== 'valid') return;
    const comparableHash = JSON.stringify({
      users: adminBackupSnapshot.users,
      devices: adminBackupSnapshot.devices.map(({ lastSeenAt: _lastSeenAt, ...rest }) => rest),
      permissions: adminBackupSnapshot.permissions,
    });
    if (comparableHash === lastConfigBackupHashRef.current) return;

    const timer = window.setTimeout(() => {
      void saveAdminConfigBackup(adminBackupSnapshot as unknown as Record<string, unknown>).then(
        (res) => {
          if (res.success) {
            lastConfigBackupHashRef.current = comparableHash;
          }
        }
      );
    }, 600);

    return () => window.clearTimeout(timer);
  }, [adminBackupSnapshot, adminFolderStatus?.state]);

  // Automatic 24-hour audit rotation -> check on mount and every 10 min (avoids reactive reads per audit log)
  const tryRotateAuditLogs = useCallback(async () => {
    if (
      rotationInFlightRef.current ||
      !sessionToken ||
      isOfflineSession ||
      !convexClient ||
      !navigator.onLine ||
      adminFolderStatus?.state !== 'valid'
    ) {
      return;
    }
    rotationInFlightRef.current = true;
    try {
      const status = await convexClient.query(api.admin.getAuditArchiveStatus, {
        sessionToken,
      });
      if (!status?.readyFor24hRotation) return;

      const res = await archiveAndClearAuditLogs(sessionToken, currentUser.username);
      if (res.success && res.reason !== 'empty') {
        showToast({
          title: 'Respaldo diario de auditoría completado',
          description: `Se archivaron ${res.eventCount ?? 0} eventos en "${res.filename}" y se limpió el historial en la nube.`,
          variant: 'success',
        });
      }
    } catch {
      // ignore transient network check failures
    } finally {
      rotationInFlightRef.current = false;
    }
  }, [
    sessionToken,
    isOfflineSession,
    adminFolderStatus?.state,
    currentUser.username,
    showToast,
  ]);

  useEffect(() => {
    void tryRotateAuditLogs();
    const interval = window.setInterval(() => {
      void tryRotateAuditLogs();
    }, 10 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [tryRotateAuditLogs]);

  const handleOpenAdminFolderModal = async () => {
    const fresh = await getScopedDirectoryStatus('admin');
    setAdminFolderStatus(fresh);
    setShowAdminFolderModal(true);
  };

  const handleAdminFolderComplete = (next: ScopedDirectoryStatus) => {
    setAdminFolderStatus(next);
    setShowAdminFolderModal(false);
    if (next.state === 'valid' && next.folderName) {
      lastConfigBackupHashRef.current = '';
      showToast({
        title: 'Carpeta de Administración lista',
        description: `La configuración y los archivos diarios de auditoría se guardarán en "${next.folderName}".`,
        variant: 'success',
      });
    }
  };

  const renderView = () => {
    switch (activeView) {
      case 'admin_users':
        return <UsersAdminView />;
      case 'admin_devices':
        return <AdminDevicesView />;
      case 'admin_permissions':
        return <AdminPermissionsView />;
      case 'admin_sync':
        return (
          <AdminSyncView
            adminFolderName={adminFolderStatus?.folderName ?? null}
            onRequestChangeAdminFolder={() => void handleOpenAdminFolderModal()}
          />
        );
    }
  };

  return (
    <>
      <AdminShell
        currentUser={currentUser}
        activeView={activeView}
        onNavigate={setActiveView}
        onLogout={() => void onLogout()}
        adminFolderName={adminFolderStatus?.folderName ?? null}
        onChangeAdminFolder={() => void handleOpenAdminFolderModal()}
      >
        <Suspense fallback={<SectionLoadingFallback />}>{renderView()}</Suspense>
      </AdminShell>

      {adminFolderStatus && (
        <ScopedFolderGateModal
          open={showAdminFolderModal}
          scope="admin"
          title="Carpeta de Administración"
          description="Elige una carpeta exclusiva para el Administrador. Allí se guardará automáticamente la configuración del sistema (SRG_Musica_Admin_Config.json, sin registros de auditoría) y los respaldos JSON diarios de auditoría antes de limpiar la nube cada 24 horas."
          initialStatus={adminFolderStatus}
          onComplete={handleAdminFolderComplete}
          onClose={() => setShowAdminFolderModal(false)}
        />
      )}
    </>
  );
}

interface ProductionWorkspaceProps {
  currentUser: AuthUser;
  sessionToken: string;
  deviceRevoked: boolean;
  onAcknowledgeRevoked: () => void;
  onLogout: () => Promise<void>;
}

function ProductionWorkspace({
  currentUser,
  sessionToken,
  deviceRevoked,
  onAcknowledgeRevoked,
  onLogout,
}: ProductionWorkspaceProps) {
  const { showToast } = useToast();
  useTheme();

  // Strictly bound to the server-verified account flag (never displayName or username)
  const canUseSpecialistMode = Boolean(
    currentUser.isSpecialist && currentUser.role !== 'admin'
  );

  const [ready, setReady] = useState(false);
  const [cacheHydrated, setCacheHydrated] = useState(false);
  const [initialDirStatus, setInitialDirStatus] = useState<DirectoryStatus | null>(null);
  const [showFolderGate, setShowFolderGate] = useState(false);
  const [showOnboardingGuide, setShowOnboardingGuide] = useState(false);
  const [mondayReportState, setMondayReportState] = useState<{ open: boolean; isAuto: boolean }>({
    open: false,
    isAuto: false,
  });
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>(() =>
    readStoredWorkspaceMode(currentUser.id, canUseSpecialistMode)
  );
  const [activeView, setActiveView] = useState<ProduccionesViewId | EstadisticasViewId>(() =>
    readStoredWorkspaceMode(currentUser.id, canUseSpecialistMode) === 'specialist'
      ? 'stats_generales'
      : 'dashboard'
  );
  const [specialistStations, setSpecialistStations] = useState<SpecialistStationOption[]>(() => {
    if (!canUseSpecialistMode) return [];
    const cached = readCachedSpecialistStations(currentUser.id);
    if (cached.length > 0) return cached;
    return OFFICIAL_STATIONS.map((name) => ({
      id: name,
      name,
      configured: false,
    }));
  });
  const [specialistLoading, setSpecialistLoading] = useState(false);
  const [specialistError, setSpecialistError] = useState<string | null>(null);
  const [selectedStationId, setSelectedStationId] = useState<string>('all');
  const [specialistFolderStatus, setSpecialistFolderStatus] =
    useState<ScopedDirectoryStatus | null>(null);
  const [showSpecialistFolderModal, setShowSpecialistFolderModal] = useState(false);
  const lastSpecialistBackupHashRef = useRef<string>('');

  const [programs, setPrograms] = useState<Program[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);
  const [workspaceSettings, setWorkspaceSettings] = useState<WorkspaceUserSettings | null>(null);
  const [syncState, setSyncState] = useState<SyncStatusState>(() => getSyncStatus());
  const [revokedNoticeDismissed, setRevokedNoticeDismissed] = useState(false);

  // Check Specialist exclusive folder when entering Specialist mode
  useEffect(() => {
    if (!canUseSpecialistMode || workspaceMode !== 'specialist') return;
    let active = true;
    getScopedDirectoryStatus('specialist')
      .then((status) => {
        if (!active) return;
        setSpecialistFolderStatus(status);
        if (
          status.supported &&
          status.state !== 'valid' &&
          !hasScopedFolderSessionSkip('specialist')
        ) {
          setShowSpecialistFolderModal(true);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [canUseSpecialistMode, workspaceMode]);

  // Persist specialist snapshot to the exclusive Specialist folder whenever metadata updates
  useEffect(() => {
    if (
      !canUseSpecialistMode ||
      workspaceMode !== 'specialist' ||
      specialistFolderStatus?.state !== 'valid'
    ) {
      return;
    }
    const payload = {
      schemaVersion: 1,
      app: 'SRG Música',
      scope: 'specialist',
      username: currentUser.username,
      displayName: currentUser.displayName,
      selectedStationId,
      stations: specialistStations,
    };
    const hash = JSON.stringify(payload);
    if (hash === lastSpecialistBackupHashRef.current) return;

    const timer = window.setTimeout(() => {
      void saveSpecialistBackupSnapshot({
        ...payload,
        updatedAt: new Date().toISOString(),
      }).then((res) => {
        if (res.success) {
          lastSpecialistBackupHashRef.current = hash;
        }
      });
    }, 500);

    return () => window.clearTimeout(timer);
  }, [
    canUseSpecialistMode,
    workspaceMode,
    specialistFolderStatus?.state,
    currentUser.username,
    currentUser.displayName,
    selectedStationId,
    specialistStations,
  ]);

  const handleOpenSpecialistFolderModal = async () => {
    const fresh = await getScopedDirectoryStatus('specialist');
    setSpecialistFolderStatus(fresh);
    setShowSpecialistFolderModal(true);
  };

  const handleSpecialistFolderComplete = (next: ScopedDirectoryStatus) => {
    setSpecialistFolderStatus(next);
    setShowSpecialistFolderModal(false);
    if (next.state === 'valid' && next.folderName) {
      lastSpecialistBackupHashRef.current = '';
      showToast({
        title: 'Carpeta de Especialista lista',
        description: `Los respaldos del modo Especialista se guardarán en "${next.folderName}".`,
        variant: 'success',
      });
    }
  };

  // Enforce immediate downgrade if server flag is revoked on session refresh
  useEffect(() => {
    if (!canUseSpecialistMode && workspaceMode === 'specialist') {
      setWorkspaceMode('user');
      writeStoredWorkspaceMode(currentUser.id, 'user');
      if (isEstadisticasView(activeView)) {
        setActiveView('stats_generales');
      }
      setSpecialistStations([]);
    }
  }, [canUseSpecialistMode, workspaceMode, currentUser.id, activeView]);

  const loadSpecialistStations = useCallback(async () => {
    if (!canUseSpecialistMode || !sessionToken || !convexClient) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    setSpecialistLoading(true);
    setSpecialistError(null);
    try {
      const result = await convexClient.query(api.estadisticas.getSpecialistStations, {
        sessionToken,
      });
      setSpecialistStations(result.stations);
      writeCachedSpecialistStations(currentUser.id, result.stations);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudieron cargar las emisoras.';
      if (message.toLowerCase().includes('acceso restringido')) {
        setWorkspaceMode('user');
        writeStoredWorkspaceMode(currentUser.id, 'user');
        setSpecialistStations([]);
        setSpecialistError(null);
        showToast({
          title: 'Acceso restringido',
          description: 'Esta cuenta no tiene permiso para usar el modo Especialista.',
          variant: 'error',
        });
      } else {
        setSpecialistError(message);
      }
    } finally {
      setSpecialistLoading(false);
    }
  }, [canUseSpecialistMode, sessionToken, currentUser.id, showToast]);

  useEffect(() => {
    if (canUseSpecialistMode) {
      void loadSpecialistStations();
    }
  }, [canUseSpecialistMode, loadSpecialistStations]);

  // Subscribe to offline-first syncEngine state & immediately hydrate local cache
  useEffect(() => {
    const unsubWorkspace = subscribeWorkspace((snap) => {
      setPrograms(snap.programs);
      setDeliveries(snap.deliveries);
      setWorkspaceSettings(snap.settings);
    });
    const unsubStatus = subscribeSyncStatus(setSyncState);
    const unsubRevoked = subscribeDeviceRevoked(() => {
      setRevokedNoticeDismissed(false);
    });

    let active = true;
    hydrateWorkspaceFromCache(currentUser)
      .then((hydrated) => {
        if (!active) return;
        setPrograms(hydrated.programs);
        setDeliveries(hydrated.deliveries);
        setWorkspaceSettings(hydrated.settings);
        setCacheHydrated(true);
        if (typeof navigator !== 'undefined' && navigator.onLine) {
          void flushSyncNow();
        }
      })
      .catch(() => {
        if (active) setCacheHydrated(true);
      });

    return () => {
      active = false;
      unsubWorkspace();
      unsubStatus();
      unsubRevoked();
    };
  }, [currentUser]);

  // Trigger bidirectional sync whenever connectivity returns, app refocuses, or pending queues remain
  useEffect(() => {
    const flushAuxiliaryQueues = () => {
      if (!sessionToken || !navigator.onLine) return;
      void flushGeneralStatsSyncQueue(sessionToken);
      void flushValidationConfigSyncQueue(sessionToken);
      void flushBayamoConflictRequestsQueue(sessionToken);
    };

    const handleOnline = () => {
      void flushSyncNow({ force: true });
      flushAuxiliaryQueues();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void flushSyncNow({ force: false });
        flushAuxiliaryQueues();
      }
    };
    const handlePageHide = () => {
      if (navigator.onLine && hasPendingProductionTimer()) {
        void flushSyncNow({ force: true });
      }
      flushAuxiliaryQueues();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('pagehide', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibility);

    const retryInterval = setInterval(() => {
      if (!navigator.onLine) return;
      void (async () => {
        const [statsQueued, validationPending, conflictReqQueued] = await Promise.all([
          db.generalStatsSyncQueue.count(),
          db.statsValidationConfigs.filter((r) => r.syncStatus !== 'synced').count(),
          db.bayamoConflictRequestQueue.count(),
        ]);

        if (getSyncStatus().pendingCount > 0) {
          void flushSyncNow({ force: false });
        }
        if (sessionToken) {
          if (statsQueued > 0) void flushGeneralStatsSyncQueue(sessionToken);
          if (validationPending > 0) void flushValidationConfigSyncQueue(sessionToken);
          if (conflictReqQueued > 0) void flushBayamoConflictRequestsQueue(sessionToken);
        }
      })();
    }, 25_000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('pagehide', handlePageHide);
      document.removeEventListener('visibilitychange', handleVisibility);
      clearInterval(retryInterval);
    };
  }, [sessionToken]);

  const stationName = useMemo(() => {
    const settingsStation = workspaceSettings?.stationName?.trim();
    const userStation = currentUser.stationName?.trim();
    if (settingsStation && settingsStation !== 'SRG Música') {
      return settingsStation;
    }
    return userStation || settingsStation || 'SRG Música';
  }, [workspaceSettings?.stationName, currentUser.stationName]);

  // Automatic local JSON backup on every data change inside the selected folder
  useAutoBackup(ready && cacheHydrated, programs, deliveries, stationName);

  useEffect(() => {
    let mounted = true;
    Promise.all([
      getDirectoryStatus(),
      hasCompletedOnboarding(),
      shouldAutoShowMondayPendingReport(),
    ])
      .then(([dirStatus, onboardingDone, shouldShowMonday]) => {
        if (!mounted) return;
        setInitialDirStatus(dirStatus);
        setShowFolderGate(shouldRequireFolderGate(dirStatus));
        if (shouldShowMonday) {
          setMondayReportState({ open: true, isAuto: true });
        }
        setShowOnboardingGuide(!onboardingDone && !workspaceSettings?.onboardingCompleted);
      })
      .catch((err) => {
        console.error('Error inicializando preferencias locales:', err);
      })
      .finally(() => {
        if (mounted) setReady(true);
      });
    return () => {
      mounted = false;
    };
  }, [workspaceSettings?.onboardingCompleted]);

  // Check periodically in case the app stays open across Monday 09:00 a.m.
  useEffect(() => {
    if (!ready || showFolderGate) return;
    const checkMondayTrigger = async () => {
      if (mondayReportState.open) return;
      const shouldShow = await shouldAutoShowMondayPendingReport();
      if (shouldShow) {
        setMondayReportState({ open: true, isAuto: true });
      }
    };
    const interval = setInterval(() => {
      void checkMondayTrigger();
    }, 30000);
    return () => clearInterval(interval);
  }, [ready, showFolderGate, mondayReportState.open]);

  const settingsList = useLiveQuery(() => db.settings.toArray(), [], []);
  const settingsMap = new Map(settingsList.map((s) => [s.key, s.value]));

  const lastBackupAt =
    (settingsMap.get('lastBackupAt') as string | undefined) ||
    workspaceSettings?.lastBackupAt ||
    null;
  const lastModifiedAt = (settingsMap.get('lastModifiedAt') as string | undefined) || null;
  const autoBackupEnabled = settingsMap.get('autoBackupEnabled') !== false;
  const lastAutoBackupAt = (settingsMap.get('lastAutoBackupAt') as string | undefined) || null;
  const autoBackupStatus =
    (settingsMap.get('autoBackupStatus') as AutoBackupStateStatus | undefined) || 'idle';
  const autoBackupError = (settingsMap.get('autoBackupError') as string | undefined) || null;

  const handleStationNameChange = async (nextName: string) => {
    await setSetting('stationName', nextName);
    await remoteUpdateUserSettings({ stationName: nextName });
  };

  const handleToggleWorkspaceMode = (nextMode: WorkspaceMode) => {
    if (!canUseSpecialistMode) {
      setWorkspaceMode('user');
      return;
    }
    setWorkspaceMode(nextMode);
    writeStoredWorkspaceMode(currentUser.id, nextMode);
    if (nextMode === 'specialist') {
      if (!isEstadisticasView(activeView)) {
        setActiveView('stats_generales');
      }
      void loadSpecialistStations();
    }
  };

  const handleNavigate = (view: ViewId) => {
    if (isEstadisticasView(view)) {
      setActiveView(view);
      return;
    }
    if (workspaceMode === 'specialist') {
      // Specialist mode only allows Estadísticas musicales
      setActiveView('stats_generales');
      return;
    }
    if (isProduccionesView(view)) {
      setActiveView(view);
    }
  };

  const handleFolderGateComplete = (updatedStatus: DirectoryStatus) => {
    setInitialDirStatus(updatedStatus);
    setShowFolderGate(false);
    if (updatedStatus.state === 'valid' && updatedStatus.folderName) {
      void runAutoBackupNow();
      showToast({
        title: 'Carpeta lista',
        description: `Los PDFs y respaldos JSON se guardarán en "${updatedStatus.folderName}".`,
        variant: 'success',
      });
    }
  };

  const todayFormatted = formatFullDateEs(getTodayKey());

  // Wait ONLY for local IndexedDB hydration — NEVER block startup on Convex network
  if (!ready || !cacheHydrated) {
    return (
      <div className="min-h-screen bg-[#F4F7FC] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#1E4178] text-white shadow-md">
            <RadioBayamoBrandMark className="h-7 w-8" accentRed />
          </div>
          <div>
            <p className="font-display text-sm font-bold text-[#153057]">
              SRG Música
            </p>
            <p className="text-xs text-[#5B708F] mt-0.5">
              Abriendo datos locales...
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (workspaceMode === 'user' && showFolderGate && initialDirStatus) {
    return (
      <FolderSetupGate
        stationName={stationName}
        initialStatus={initialDirStatus}
        onComplete={handleFolderGateComplete}
      />
    );
  }

  const handleCompleteOnboarding = () => {
    setShowOnboardingGuide(false);
    void markOnboardingCompleted();
    void remoteUpdateUserSettings({ onboardingCompleted: true }).catch(() => {});
  };

  const handleAcceptMondayReport = (prevWeekStart: string) => {
    if (mondayReportState.isAuto) {
      void markMondayReportAcknowledged(prevWeekStart);
    }
    setMondayReportState({ open: false, isAuto: false });
  };

  const showRevokedBanner =
    (deviceRevoked || syncState.phase === 'revoked') && !revokedNoticeDismissed;

  const effectiveStatsView: EstadisticasViewId = isEstadisticasView(activeView)
    ? activeView
    : 'stats_generales';
  const showStatisticsView = workspaceMode === 'specialist' || isEstadisticasView(activeView);
  const effectiveActiveView: ViewId =
    workspaceMode === 'specialist' ? effectiveStatsView : activeView;
  const activeProductionView: ProduccionesViewId = isProduccionesView(activeView)
    ? activeView
    : 'dashboard';

  return (
    <>
      <AppShell
        stationName={stationName}
        currentUser={currentUser}
        onLogout={() => void onLogout()}
        activeView={effectiveActiveView}
        onNavigate={handleNavigate}
        headerSubtitle={todayFormatted}
        workspaceMode={workspaceMode}
        canUseSpecialistMode={canUseSpecialistMode}
        onToggleWorkspaceMode={handleToggleWorkspaceMode}
        specialistStations={specialistStations}
        selectedStationId={selectedStationId}
        onSelectStation={setSelectedStationId}
      >
        {showRevokedBanner && (
          <div className="mb-4 rounded-xl border border-[#E5BEBE] bg-[#FBECEC] px-4 py-3 flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="h-5 w-5 text-[#A33737] shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm text-[#822828]">
                <p className="font-bold">Este dispositivo fue desvinculado</p>
                <p className="mt-0.5 opacity-90">
                  La sincronización en la nube está pausada para este equipo, pero puedes seguir
                  consultando tus datos locales y generando reportes o respaldos JSON sin interrupción.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setRevokedNoticeDismissed(true);
                onAcknowledgeRevoked();
              }}
              aria-label="Ocultar aviso"
              className="rounded-lg p-1 text-[#A33737] hover:bg-red-200/40 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <Suspense fallback={<SectionLoadingFallback />}>
          {showStatisticsView ? (
            <EstadisticasView
              activeView={effectiveStatsView}
              workspaceMode={workspaceMode}
              userStationName={stationName}
              specialistStations={specialistStations}
              selectedStationId={selectedStationId}
              onSelectStation={setSelectedStationId}
              specialistLoading={specialistLoading}
              specialistError={specialistError}
              specialistFolderName={specialistFolderStatus?.folderName ?? null}
              onChangeSpecialistFolder={
                workspaceMode === 'specialist'
                  ? () => void handleOpenSpecialistFolderModal()
                  : undefined
              }
            />
          ) : (
            <ProduccionesModule
              activeView={activeProductionView}
              stationName={stationName}
              onStationNameChange={handleStationNameChange}
              lastBackupAt={lastBackupAt}
              lastModifiedAt={lastModifiedAt}
              autoBackupEnabled={autoBackupEnabled}
              lastAutoBackupAt={lastAutoBackupAt}
              autoBackupStatus={autoBackupStatus}
              autoBackupError={autoBackupError}
              programs={programs}
              deliveries={deliveries}
              onNavigate={handleNavigate}
              onReplayWelcomeTour={() => setShowOnboardingGuide(true)}
              onOpenMondayReport={() => setMondayReportState({ open: true, isAuto: false })}
            />
          )}
        </Suspense>
      </AppShell>

      {workspaceMode === 'user' && (
        <>
          <OnboardingGuideModal
            open={showOnboardingGuide && !mondayReportState.open}
            stationName={stationName}
            onComplete={handleCompleteOnboarding}
          />

          <MondayPendingReportModal
            open={mondayReportState.open}
            isAutoScheduled={mondayReportState.isAuto}
            stationName={stationName}
            programs={programs}
            deliveries={deliveries}
            onAccept={handleAcceptMondayReport}
          />

          <FirstHoverGuideOverlay
            active={
              ready &&
              !showFolderGate &&
              !showOnboardingGuide &&
              !mondayReportState.open &&
              !showStatisticsView
            }
          />
        </>
      )}
      {workspaceMode === 'specialist' && specialistFolderStatus && (
        <ScopedFolderGateModal
          open={showSpecialistFolderModal}
          scope="specialist"
          title="Carpeta de Especialista"
          description="Elige una carpeta exclusiva para el modo Especialista. No puede ser la misma carpeta que utilizas como Usuario para el control de tu emisora."
          initialStatus={specialistFolderStatus}
          onComplete={handleSpecialistFolderComplete}
          onClose={() => setShowSpecialistFolderModal(false)}
        />
      )}
    </>
  );
}

function AuthGate() {
  const {
    user,
    sessionToken,
    isOfflineSession,
    deviceRevoked,
    acknowledgeDeviceRevoked,
    loading,
    logout,
  } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F4F7FC] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#1E4178] text-white shadow-md">
            <RadioBayamoBrandMark className="h-7 w-8" accentRed />
          </div>
          <div>
            <p className="font-display text-sm font-bold text-[#153057]">
              SRG Música
            </p>
            <p className="text-xs text-[#5B708F] mt-0.5">
              Abriendo SRG Música...
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginView />;
  }

  // Strict architectural separation: Admin NEVER mounts production workspace or syncEngine
  if (user.role === 'admin') {
    return (
      <AdminWorkspace
        currentUser={user}
        sessionToken={sessionToken}
        isOfflineSession={isOfflineSession}
        onLogout={() => logout(false)}
      />
    );
  }

  return (
    <ProductionWorkspace
      currentUser={user}
      sessionToken={sessionToken}
      deviceRevoked={deviceRevoked}
      onAcknowledgeRevoked={acknowledgeDeviceRevoked}
      onLogout={() => logout(false)}
    />
  );
}

export default function App() {
  const content = (
    <ToastProvider>
      <AuthProvider>
        <AuthGate />
      </AuthProvider>
    </ToastProvider>
  );

  // Never block offline startup if Convex client cannot be initialized
  if (!convexClient) {
    return content;
  }

  return <ConvexProvider client={convexClient}>{content}</ConvexProvider>;
}
