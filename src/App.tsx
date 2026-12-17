import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AppShell } from './core/components/AppShell';
import { ToastProvider, useToast } from './core/components/ToastProvider';
import { db, setSetting } from './core/db/database';
import { ensureInitialSeed } from './core/db/seed';
import { useTheme } from './core/hooks/useTheme';
import { createFullBackupPayload, markBackupCompleted } from './core/services/backupService';
import { smartExportFile } from './core/services/fileExportService';
import type { ViewId } from './core/types';
import { ProduccionesModule } from './modules/producciones/ProduccionesModule';
import { formatFullDateEs, getTodayKey } from './modules/producciones/utils/scheduleUtils';

function RadioControlWorkspace() {
  const { showToast } = useToast();
  const { theme, setTheme, toggleTheme } = useTheme();
  const [ready, setReady] = useState(false);
  const [activeView, setActiveView] = useState<ViewId>('dashboard');

  useEffect(() => {
    let mounted = true;
    ensureInitialSeed()
      .catch((err) => {
        console.error('Error inicializando IndexedDB:', err);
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
    (settingsMap.get('stationName') as string | undefined) || 'RadioControl Musical';
  const lastBackupAt = (settingsMap.get('lastBackupAt') as string | undefined) || null;
  const lastModifiedAt = (settingsMap.get('lastModifiedAt') as string | undefined) || null;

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
      description: 'Respaldo RadioControl (.json)',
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

  const todayFormatted = formatFullDateEs(getTodayKey());

  if (!ready) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="mx-auto h-10 w-10 rounded-xl bg-indigo-600/20 flex items-center justify-center">
            <div className="h-5 w-5 rounded-md bg-indigo-600 animate-spin" />
          </div>
          <p className="font-display text-sm font-semibold text-slate-700 dark:text-slate-300">
            Cargando datos locales...
          </p>
        </div>
      </div>
    );
  }

  return (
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
        programs={programs}
        deliveries={deliveries}
        onNavigate={setActiveView}
        onQuickBackup={handleQuickBackup}
      />
    </AppShell>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <RadioControlWorkspace />
    </ToastProvider>
  );
}
