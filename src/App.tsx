import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AppShell } from './core/components/AppShell';
import { FirstHoverGuideOverlay } from './core/components/FirstHoverGuideOverlay';
import {
  FOLDER_GATE_SESSION_SKIP_KEY,
  FolderSetupGate,
} from './core/components/FolderSetupGate';
import { ToastProvider, useToast } from './core/components/ToastProvider';
import { RadioBayamoBrandMark } from './core/components/ui';
import { db, getSetting, setSetting } from './core/db/database';
import { ensureInitialSeed } from './core/db/seed';
import { useAutoBackup } from './core/hooks/useAutoBackup';
import { useTheme } from './core/hooks/useTheme';
import {
  runAutoBackupNow,
  type AutoBackupStateStatus,
} from './core/services/autoBackupService';
import { createFullBackupPayload, markBackupCompleted } from './core/services/backupService';
import {
  getDirectoryStatus,
  hasLocalFallbackAcknowledged,
  smartExportFile,
  type DirectoryStatus,
} from './core/services/fileExportService';
import {
  hasCompletedOnboarding,
  markOnboardingCompleted,
} from './core/services/onboardingService';
import type { ViewId } from './core/types';
import { OnboardingGuideModal } from './modules/producciones/components/OnboardingGuideModal';
import { ProduccionesModule } from './modules/producciones/ProduccionesModule';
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

function RadioControlWorkspace() {
  const { showToast } = useToast();
  const { theme, setTheme, toggleTheme } = useTheme();
  const [ready, setReady] = useState(false);
  const [initialDirStatus, setInitialDirStatus] = useState<DirectoryStatus | null>(null);
  const [showFolderGate, setShowFolderGate] = useState(false);
  const [showOnboardingGuide, setShowOnboardingGuide] = useState(false);
  const [activeView, setActiveView] = useState<ViewId>('dashboard');

  useAutoBackup(ready);

  useEffect(() => {
    let mounted = true;
    Promise.all([ensureInitialSeed(), getDirectoryStatus(), hasCompletedOnboarding()])
      .then(async ([, dirStatus, onboardingDone]) => {
        if (!mounted) return;
        setInitialDirStatus(dirStatus);
        setShowFolderGate(shouldRequireFolderGate(dirStatus));
        setShowOnboardingGuide(!onboardingDone);

        if (dirStatus.state === 'valid') {
          const [lastAuto, lastMod] = await Promise.all([
            getSetting<string | null>('lastAutoBackupAt', null),
            getSetting<string | null>('lastModifiedAt', null),
          ]);
          if (!lastAuto || (lastMod && lastMod > lastAuto)) {
            void runAutoBackupNow();
          }
        }
      })
      .catch((err) => {
        console.error('Error inicializando almacenamiento local:', err);
      })
      .finally(() => {
        if (mounted) setReady(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const programs = useLiveQuery(
    () => db.programs.orderBy('orderIndex').toArray(),
    [],
    []
  );
  const deliveries = useLiveQuery(() => db.deliveries.toArray(), [], []);
  const settingsList = useLiveQuery(() => db.settings.toArray(), [], []);

  const settingsMap = new Map(settingsList.map((s) => [s.key, s.value]));
  const stationName =
    (settingsMap.get('stationName') as string | undefined) || 'RB Control Musical';
  const lastBackupAt = (settingsMap.get('lastBackupAt') as string | undefined) || null;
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
  };

  const handleQuickBackup = async () => {
    const { filename, blob } = await createFullBackupPayload();
    const res = await smartExportFile({
      filename,
      blob,
      mimeType: 'application/json',
      description: 'Respaldo RB Control Musical (.json)',
      extensions: ['.json'],
      mode: 'auto',
    });
    if (res.success) {
      await markBackupCompleted();
      showToast({
        title: 'Respaldo completado',
        description: res.message,
        variant: 'success',
      });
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

  if (!ready) {
    return (
      <div className="min-h-screen bg-[#F4F7FC] dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#1E4178] text-white shadow-md">
            <RadioBayamoBrandMark className="h-7 w-8" accentRed />
          </div>
          <div>
            <p className="font-display text-sm font-bold text-[#153057] dark:text-slate-100">
              RB Control Musical
            </p>
            <p className="text-xs text-[#5B708F] dark:text-slate-400 mt-0.5">
              Cargando programación de Radio Bayamo...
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
  };

  return (
    <>
      <AppShell
        stationName={stationName}
        activeView={activeView}
        onNavigate={setActiveView}
        onToggleTheme={toggleTheme}
        isDark={isDark}
        headerSubtitle={todayFormatted}
      >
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
          onNavigate={setActiveView}
          onQuickBackup={handleQuickBackup}
          onReplayWelcomeTour={() => setShowOnboardingGuide(true)}
        />
      </AppShell>

      <OnboardingGuideModal
        open={showOnboardingGuide}
        stationName={stationName}
        onComplete={handleCompleteOnboarding}
      />

      <FirstHoverGuideOverlay active={ready && !showFolderGate && !showOnboardingGuide} />
    </>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <RadioControlWorkspace />
    </ToastProvider>
  );
}
