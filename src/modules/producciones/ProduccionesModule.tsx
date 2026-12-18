import React from 'react';
import { Lock } from 'lucide-react';
import { SurfaceCard } from '../../core/components/ui';
import { useAuth } from '../../core/context/AuthContext';
import type { AutoBackupStateStatus } from '../../core/services/autoBackupService';
import type { DeliveryRecord, ProduccionesViewId, Program, ThemePreference, ViewId } from '../../core/types';
import { AgendaView } from './views/AgendaView';
import { CatalogView } from './views/CatalogView';
import { DashboardView } from './views/DashboardView';
import { GuideView } from './views/GuideView';
import { MonthlyMatrixView } from './views/MonthlyMatrixView';
import { ReportsView } from './views/ReportsView';
import { SettingsBackupView } from './views/SettingsBackupView';

interface ProduccionesModuleProps {
  activeView: ProduccionesViewId;
  stationName: string;
  onStationNameChange: (name: string) => Promise<void>;
  theme: ThemePreference;
  onThemeChange: (theme: ThemePreference) => void;
  lastBackupAt: string | null;
  lastModifiedAt: string | null;
  autoBackupEnabled: boolean;
  lastAutoBackupAt: string | null;
  autoBackupStatus: AutoBackupStateStatus;
  autoBackupError: string | null;
  programs: Program[];
  deliveries: DeliveryRecord[];
  onNavigate: (view: ViewId) => void;
  onReplayWelcomeTour: () => void;
  onOpenMondayReport: () => void;
}

function RestrictedNotice({ featureName }: { featureName: string }) {
  return (
    <SurfaceCard className="p-8 text-center max-w-lg mx-auto mt-6 space-y-3">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FBECEC] text-[#A33737] dark:bg-red-950/50 dark:text-red-300">
        <Lock className="h-6 w-6" />
      </div>
      <h2 className="font-display text-lg font-bold text-[#153057] dark:text-slate-100">
        Función deshabilitada
      </h2>
      <p className="text-sm text-[#5B708F] dark:text-slate-400">
        El administrador ha desactivado temporalmente el acceso a <strong>{featureName}</strong> para tu rol.
        Tus datos locales y sincronizados permanecen intactos.
      </p>
    </SurfaceCard>
  );
}

export const ProduccionesModule: React.FC<ProduccionesModuleProps> = ({
  activeView,
  stationName,
  onStationNameChange,
  theme,
  onThemeChange,
  lastBackupAt,
  lastModifiedAt,
  autoBackupEnabled,
  lastAutoBackupAt,
  autoBackupStatus,
  autoBackupError,
  programs,
  deliveries,
  onNavigate,
  onReplayWelcomeTour,
  onOpenMondayReport,
}) => {
  const { permissions } = useAuth();

  switch (activeView) {
    case 'dashboard':
      return (
        <DashboardView
          programs={programs}
          deliveries={deliveries}
          onNavigate={onNavigate}
        />
      );
    case 'matriz':
      return <MonthlyMatrixView programs={programs} deliveries={deliveries} />;
    case 'agenda':
      return <AgendaView programs={programs} deliveries={deliveries} />;
    case 'catalogo':
      return <CatalogView programs={programs} />;
    case 'reportes':
      if (!permissions.exportReports) {
        return <RestrictedNotice featureName="Reportes PDF" />;
      }
      return (
        <ReportsView
          stationName={stationName}
          programs={programs}
          deliveries={deliveries}
          onOpenMondayReport={onOpenMondayReport}
        />
      );
    case 'respaldos':
      return (
        <SettingsBackupView
          stationName={stationName}
          onStationNameChange={onStationNameChange}
          theme={theme}
          onThemeChange={onThemeChange}
          lastBackupAt={lastBackupAt}
          lastModifiedAt={lastModifiedAt}
          autoBackupEnabled={autoBackupEnabled}
          lastAutoBackupAt={lastAutoBackupAt}
          autoBackupStatus={autoBackupStatus}
          autoBackupError={autoBackupError}
          programs={programs}
          deliveries={deliveries}
        />
      );
    case 'guia':
      return (
        <GuideView
          onNavigate={onNavigate}
          onReplayWelcomeTour={onReplayWelcomeTour}
        />
      );
  }
};
