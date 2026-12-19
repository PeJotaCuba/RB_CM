import React, { useState } from 'react';
import { BarChart3, FileUp, FolderOpen, Music2, Radio, ShieldCheck, Sparkles } from 'lucide-react';
import { PageHeader, RBButton, SurfaceCard } from '../../core/components/ui';
import type {
  EstadisticasViewId,
  SpecialistStationOption,
  WorkspaceMode,
} from '../../core/types';
import { GeneralStatsImportModal } from './components/GeneralStatsImportModal';
import { GeneralStatsPanel } from './components/GeneralStatsPanel';
import { ValidationDataView } from './components/ValidationDataView';

interface EstadisticasViewProps {
  activeView: EstadisticasViewId;
  workspaceMode: WorkspaceMode;
  userStationName: string;
  specialistStations: SpecialistStationOption[];
  selectedStationId: string; // 'all' or station id
  onSelectStation: (stationId: string) => void;
  specialistLoading?: boolean;
  specialistError?: string | null;
  specialistFolderName?: string | null;
  onChangeSpecialistFolder?: () => void;
}

const SECTION_META: Record<
  EstadisticasViewId,
  {
    title: string;
    subtitle: string;
    emptyTitle: string;
    emptyDescription: string;
    Icon: typeof BarChart3;
  }
> = {
  stats_generales: {
    title: 'Estadísticas musicales · Generales',
    subtitle: 'Espacio preparado para la consulta y consolidación general de la música.',
    emptyTitle: 'Módulo Generales listo',
    emptyDescription:
      'En esta etapa solo está preparada la navegación y la vista. Más adelante se definirán la entrada de datos, los indicadores y los cálculos.',
    Icon: BarChart3,
  },
  stats_incidental: {
    title: 'Estadísticas musicales · Incidental',
    subtitle: 'Espacio preparado para el seguimiento de música incidental.',
    emptyTitle: 'Módulo Incidental listo',
    emptyDescription:
      'En esta etapa solo está preparada la navegación y la vista. Más adelante se incorporarán los criterios de registro y análisis para música incidental.',
    Icon: Sparkles,
  },
  stats_instrumental: {
    title: 'Estadísticas musicales · Instrumental',
    subtitle: 'Espacio preparado para el seguimiento de música instrumental.',
    emptyTitle: 'Módulo Instrumental listo',
    emptyDescription:
      'En esta etapa solo está preparada la navegación y la vista. Más adelante se incorporarán los criterios de registro y análisis para música instrumental.',
    Icon: Music2,
  },
  stats_validacion: {
    title: 'Estadísticas musicales · Datos de validación',
    subtitle: 'Firmas y cargos oficiales incluidos al pie de los informes Word.',
    emptyTitle: 'Datos de validación',
    emptyDescription: 'Configura las firmas oficiales.',
    Icon: ShieldCheck,
  },
};

export const EstadisticasView: React.FC<EstadisticasViewProps> = ({
  activeView,
  workspaceMode,
  userStationName,
  specialistStations,
  selectedStationId,
  onSelectStation,
  specialistError = null,
  specialistFolderName = null,
  onChangeSpecialistFolder,
}) => {
  const [importOpen, setImportOpen] = useState(false);
  const [refreshSignal, setRefreshSignal] = useState(0);

  const meta = SECTION_META[activeView];
  const Icon = meta.Icon;

  const isSpecialist = workspaceMode === 'specialist';
  const isAllStations = isSpecialist && selectedStationId === 'all';
  const selectedStationName =
    selectedStationId === 'all'
      ? 'Todas las emisoras'
      : specialistStations.find((s) => s.id === selectedStationId)?.name || 'Emisora seleccionada';

  const activeScopeLabel = isSpecialist ? selectedStationName : userStationName;
  const isGenerales = activeView === 'stats_generales';
  const canShowImportButton = isGenerales && !isAllStations;

  const headerActions =
    canShowImportButton || (isSpecialist && onChangeSpecialistFolder) ? (
      <div className="flex flex-wrap items-center gap-2">
        {isSpecialist && onChangeSpecialistFolder && (
          <RBButton
            variant="secondary"
            size="sm"
            onClick={onChangeSpecialistFolder}
            className="min-h-[38px]"
          >
            <FolderOpen className="h-4 w-4 text-[#25589D]" />
            <span className="truncate max-w-[180px]">
              {specialistFolderName
                ? `Carpeta: ${specialistFolderName}`
                : 'Carpeta Especialista'}
            </span>
          </RBButton>
        )}
        {canShowImportButton && (
          <RBButton
            variant="primary"
            size="sm"
            onClick={() => setImportOpen(true)}
            className="min-h-[38px]"
          >
            <FileUp className="h-4 w-4" />
            Introducir datos
          </RBButton>
        )}
      </div>
    ) : undefined;

  return (
    <div className="space-y-5">
      <PageHeader
        title={meta.title}
        subtitle={`${isSpecialist ? 'Modo Especialista' : 'Emisora'}: ${activeScopeLabel}`}
        actions={headerActions}
      />

      {isSpecialist && specialistError && (
        <div className="rounded-xl border border-[#E5BEBE] bg-[#FBECEC] px-3.5 py-2.5 text-xs font-semibold text-[#A33737]">
          {specialistError}
        </div>
      )}

      {isGenerales ? (
        <>
          <GeneralStatsPanel
            workspaceMode={workspaceMode}
            targetStationName={isAllStations ? '' : activeScopeLabel}
            isAllStationsSelected={isAllStations}
            refreshSignal={refreshSignal}
          />
          {canShowImportButton && (
            <GeneralStatsImportModal
              open={importOpen}
              onClose={() => setImportOpen(false)}
              targetStationName={activeScopeLabel}
              workspaceMode={workspaceMode}
              onSaved={(_reportKey, savedStationName) => {
                if (isSpecialist) {
                  const targetMatch = specialistStations.find(
                    (s) => s.name === savedStationName
                  );
                  if (targetMatch && targetMatch.id !== selectedStationId) {
                    onSelectStation(targetMatch.id);
                  }
                }
                setRefreshSignal((n) => n + 1);
              }}
            />
          )}
        </>
      ) : activeView === 'stats_validacion' ? (
        <ValidationDataView
          workspaceMode={workspaceMode}
          userStationName={userStationName}
          selectedStationId={selectedStationId}
          specialistStations={specialistStations}
        />
      ) : (
        <SurfaceCard className="p-8 sm:p-12 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ECF2FB] text-[#25589D]">
            <Icon className="h-7 w-7" />
          </div>
          <h3 className="mt-4 font-display text-lg font-bold text-[#153057]">
            {meta.emptyTitle}
          </h3>
          <p className="mx-auto mt-2 max-w-xl text-sm text-[#5B708F] leading-relaxed">
            {meta.emptyDescription}
          </p>
          <div className="mt-5 inline-flex items-center gap-2 rounded-xl border border-[#DCE4F0] bg-[#F7FAFE] px-4 py-2 text-xs font-semibold text-[#1E4178]">
            <Radio className="h-3.5 w-3.5 text-[#25589D]" />
            <span>
              {isSpecialist
                ? `Vista de Especialista · ${activeScopeLabel}`
                : `Emisora activa · ${activeScopeLabel}`}
            </span>
          </div>
        </SurfaceCard>
      )}
    </div>
  );
};
