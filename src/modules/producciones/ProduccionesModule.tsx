import React from 'react';
import type { AutoBackupStateStatus } from '../../core/services/autoBackupService';
import type { DeliveryRecord, Program, ThemePreference, ViewId } from '../../core/types';
import { AgendaView } from './views/AgendaView';
import { CatalogView } from './views/CatalogView';
import { DashboardView } from './views/DashboardView';
import { GuideView } from './views/GuideView';
import { MonthlyMatrixView } from './views/MonthlyMatrixView';
import { ReportsView } from './views/ReportsView';
import { SettingsBackupView } from './views/SettingsBackupView';

interface ProduccionesModuleProps {
  activeView: ViewId;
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
