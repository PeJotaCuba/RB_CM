import { useEffect, useState } from 'react';
import { ConvexProvider } from 'convex/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, X } from 'lucide-react';
import { AdminDevicesView } from './core/components/admin/AdminDevicesView';
import { AdminPermissionsView } from './core/components/admin/AdminPermissionsView';
import { AdminShell } from './core/components/admin/AdminShell';
import { AdminSyncView } from './core/components/admin/AdminSyncView';
import { AppShell } from './core/components/AppShell';
import { FirstHoverGuideOverlay } from './core/components/FirstHoverGuideOverlay';
import {
  FOLDER_GATE_SESSION_SKIP_KEY,
  FolderSetupGate,
} from './core/components/FolderSetupGate';
import { LoginView } from './core/components/LoginView';
import { ToastProvider, useToast } from './core/components/ToastProvider';
import { UsersAdminView } from './core/components/UsersAdminView';
import { RadioBayamoBrandMark } from './core/components/ui';
import { AuthProvider, useAuth } from './core/context/AuthContext';
import { db, setSetting } from './core/db/database';
import { useAutoBackup } from './core/hooks/useAutoBackup';
import { useTheme } from './core/hooks/useTheme';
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
  flushSyncNow,
  getSyncStatus,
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
  ProduccionesViewId,
  Program,
  SyncStatusState,
  ViewId,
  WorkspaceUserSettings,
} from './core/types';
import { MondayPendingReportModal } from './modules/producciones/components/MondayPendingReportModal';
import { OnboardingGuideModal } from './modules/producciones/components/OnboardingGuideModal';
import { ProduccionesModule } from './modules/producciones/ProduccionesModule';
import {
  markMondayReportAcknowledged,
  shouldAutoShowMondayPendingReport,
} from './modules/producciones/services/mondayReportService';
import { formatFullDateEs, getTodayKey } from './modules/producciones/utils/scheduleUtils';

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
  onLogout: () => Promise<void>;
}

function AdminWorkspace({ currentUser, onLogout }: AdminWorkspaceProps) {
  const { theme, toggleTheme } = useTheme();
  const [activeView, setActiveView] = useState<AdminViewId>('admin_users');

  const isDark =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const renderView = () => {
    switch (activeView) {
      case 'admin_users':
        return <UsersAdminView />;
      case 'admin_devices':
        return <AdminDevicesView />;
      case 'admin_permissions':
        return <AdminPermissionsView />;
      case 'admin_sync':
        return <AdminSyncView />;
    }
  };

  return (
    <AdminShell
      currentUser={currentUser}
      activeView={activeView}
      onNavigate={setActiveView}
      onLogout={() => void onLogout()}
      isDark={isDark}
      onToggleTheme={toggleTheme}
    >
      {renderView()}
    </AdminShell>
  );
}

interface ProductionWorkspaceProps {
  currentUser: AuthUser;
  deviceRevoked: boolean;
  onAcknowledgeRevoked: () => void;
  onLogout: () => Promise<void>;
}

function ProductionWorkspace({
  currentUser,
  deviceRevoked,
  onAcknowledgeRevoked,
  onLogout,
}: ProductionWorkspaceProps) {
  const { showToast } = useToast();
  const { theme, setTheme, toggleTheme } = useTheme();
  const [ready, setReady] = useState(false);
  const [cacheHydrated, setCacheHydrated] = useState(false);
  const [initialDirStatus, setInitialDirStatus] = useState<DirectoryStatus | null>(null);
  const [showFolderGate, setShowFolderGate] = useState(false);
  const [showOnboardingGuide, setShowOnboardingGuide] = useState(false);
  const [mondayReportState, setMondayReportState] = useState<{ open: boolean; isAuto: boolean }>({
    open: false,
    isAuto: false,
  });
  const [activeView, setActiveView] = useState<ProduccionesViewId>('dashboard');

  const [programs, setPrograms] = useState<Program[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);
  const [workspaceSettings, setWorkspaceSettings] = useState<WorkspaceUserSettings | null>(null);
  const [syncState, setSyncState] = useState<SyncStatusState>(() => getSyncStatus());
  const [revokedNoticeDismissed, setRevokedNoticeDismissed] = useState(false);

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

  // Trigger bidirectional sync whenever connectivity returns or app returns to foreground
  useEffect(() => {
    const handleOnline = () => {
      void flushSyncNow();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void flushSyncNow();
      }
    };
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);

    const retryInterval = setInterval(() => {
      if (navigator.onLine && getSyncStatus().pendingCount > 0) {
        void flushSyncNow();
      }
    }, 20000);

    return () => {
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
      clearInterval(retryInterval);
    };
  }, []);

  const stationName = workspaceSettings?.stationName || currentUser.stationName || 'SRG Música';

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

  const isDark =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const handleStationNameChange = async (nextName: string) => {
    await setSetting('stationName', nextName);
    await remoteUpdateUserSettings({ stationName: nextName });
  };

  const handleNavigate = (view: ViewId) => {
    if (
      view === 'dashboard' ||
      view === 'matriz' ||
      view === 'agenda' ||
      view === 'catalogo' ||
      view === 'reportes' ||
      view === 'respaldos' ||
      view === 'guia'
    ) {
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
      <div className="min-h-screen bg-[#F4F7FC] dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#1E4178] text-white shadow-md">
            <RadioBayamoBrandMark className="h-7 w-8" accentRed />
          </div>
          <div>
            <p className="font-display text-sm font-bold text-[#153057] dark:text-slate-100">
              SRG Música
            </p>
            <p className="text-xs text-[#5B708F] dark:text-slate-400 mt-0.5">
              Abriendo datos locales...
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (showFolderGate && initialDirStatus) {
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

  return (
    <>
      <AppShell
        stationName={stationName}
        currentUser={currentUser}
        onLogout={() => void onLogout()}
        activeView={activeView}
        onNavigate={handleNavigate}
        onToggleTheme={toggleTheme}
        isDark={isDark}
        headerSubtitle={todayFormatted}
      >
        {showRevokedBanner && (
          <div className="mb-4 rounded-xl border border-[#E5BEBE] bg-[#FBECEC] dark:border-red-900/60 dark:bg-red-950/40 px-4 py-3 flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="h-5 w-5 text-[#A33737] dark:text-red-400 shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm text-[#822828] dark:text-red-200">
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
              className="rounded-lg p-1 text-[#A33737] hover:bg-red-200/40 dark:text-red-300 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <ProduccionesModule
          activeView={activeView}
          stationName={stationName}
          onStationNameChange={handleStationNameChange}
          theme={theme}
          onThemeChange={setTheme}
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
      </AppShell>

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
        active={ready && !showFolderGate && !showOnboardingGuide && !mondayReportState.open}
      />
    </>
  );
}

function AuthGate() {
  const { user, deviceRevoked, acknowledgeDeviceRevoked, loading, logout } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F4F7FC] dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#1E4178] text-white shadow-md">
            <RadioBayamoBrandMark className="h-7 w-8" accentRed />
          </div>
          <div>
            <p className="font-display text-sm font-bold text-[#153057] dark:text-slate-100">
              SRG Música
            </p>
            <p className="text-xs text-[#5B708F] dark:text-slate-400 mt-0.5">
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
    return <AdminWorkspace currentUser={user} onLogout={() => logout(false)} />;
  }

  return (
    <ProductionWorkspace
      currentUser={user}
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
