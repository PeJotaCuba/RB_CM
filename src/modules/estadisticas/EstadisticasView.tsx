import React from 'react';
import { BarChart3, FolderOpen, Layers, Music2, Radio, Sparkles } from 'lucide-react';
import { PageHeader, RBButton, SurfaceCard } from '../../core/components/ui';
import type {
  EstadisticasViewId,
  SpecialistStationOption,
  WorkspaceMode,
} from '../../core/types';
import { cn } from '../../core/utils/cn';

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
};

export const EstadisticasView: React.FC<EstadisticasViewProps> = ({
  activeView,
  workspaceMode,
  userStationName,
  specialistStations,
  selectedStationId,
  onSelectStation,
  specialistLoading = false,
  specialistError = null,
  specialistFolderName = null,
  onChangeSpecialistFolder,
}) => {
  const meta = SECTION_META[activeView];
  const Icon = meta.Icon;

  const isSpecialist = workspaceMode === 'specialist';
  const selectedStationName =
    selectedStationId === 'all'
      ? 'Todas las emisoras'
      : specialistStations.find((s) => s.id === selectedStationId)?.name || 'Emisora seleccionada';

  const activeScopeLabel = isSpecialist ? selectedStationName : userStationName;

  return (
    <div className="space-y-5">
      <PageHeader
        title={meta.title}
        subtitle={`${isSpecialist ? 'Modo Especialista' : 'Emisora'}: ${activeScopeLabel}`}
        actions={
          isSpecialist && onChangeSpecialistFolder ? (
            <RBButton
              variant="secondary"
              size="sm"
              onClick={onChangeSpecialistFolder}
              className="min-h-[38px]"
            >
              <FolderOpen className="h-4 w-4 text-[#25589D]" />
              <span className="truncate max-w-[200px]">
                {specialistFolderName
                  ? `Carpeta: ${specialistFolderName}`
                  : 'Carpeta Especialista'}
              </span>
            </RBButton>
          ) : undefined
        }
      />

      {isSpecialist && (
        <SurfaceCard className="p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-[#153057]">
                Alcance de consulta (Especialista)
              </h2>
              <p className="text-xs text-[#5B708F] mt-0.5">
                Selecciona una emisora en particular o consulta la vista conjunta.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#FBECEC] px-2.5 py-1 text-xs font-semibold text-[#A33737]">
              <Layers className="h-3.5 w-3.5" />
              {specialistStations.length} emisoras
            </span>
          </div>

          {specialistError && (
            <div className="rounded-xl border border-[#E5BEBE] bg-[#FBECEC] px-3.5 py-2.5 text-xs font-semibold text-[#A33737]">
              {specialistError}
            </div>
          )}

          {specialistLoading && specialistStations.length === 0 ? (
            <p className="text-xs text-[#5B708F]">Cargando emisoras autorizadas...</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onSelectStation('all')}
                className={cn(
                  'inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer',
                  selectedStationId === 'all'
                    ? 'border-[#1E4178] bg-[#1E4178] text-white shadow-xs'
                    : 'border-[#DCE4F0] bg-[#F8FAFD] text-[#1B3861] hover:bg-[#ECF2FB]'
                )}
              >
                <Layers className="h-3.5 w-3.5" />
                Todas las emisoras
              </button>

              {specialistStations.map((station) => {
                const isSelected = selectedStationId === station.id;
                return (
                  <button
                    key={station.id}
                    type="button"
                    onClick={() => onSelectStation(station.id)}
                    className={cn(
                      'inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer',
                      isSelected
                        ? 'border-[#25589D] bg-[#25589D] text-white shadow-xs'
                        : 'border-[#DCE4F0] bg-white text-[#1B3861] hover:bg-[#ECF2FB]'
                    )}
                  >
                    <Radio className="h-3.5 w-3.5 opacity-80" />
                    <span>{station.name}</span>
                  </button>
                );
              })}
            </div>
          )}
        </SurfaceCard>
      )}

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
    </div>
  );
};
