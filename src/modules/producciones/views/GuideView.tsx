import React, { useEffect, useState } from 'react';
import { BookOpen, MousePointerClick, Play, RotateCcw } from 'lucide-react';
import { useToast } from '../../../core/components/ToastProvider';
import { PageHeader, RBButton, SurfaceCard } from '../../../core/components/ui';
import {
  getSeenHoverKeys,
  HOVER_GUIDE_STATE_EVENT,
  isHoverGuideEnabled,
  resetHoverGuideHints,
  setHoverGuideEnabled,
} from '../../../core/services/onboardingService';
import type { ViewId } from '../../../core/types';
import { GuideCardsCarousel } from '../components/GuideCardsCarousel';

interface GuideViewProps {
  onNavigate: (view: ViewId) => void;
  onReplayWelcomeTour: () => void;
}

export const GuideView: React.FC<GuideViewProps> = ({
  onNavigate,
  onReplayWelcomeTour,
}) => {
  const { showToast } = useToast();
  const [hoverEnabled, setHoverEnabled] = useState<boolean>(() => isHoverGuideEnabled());
  const [seenCount, setSeenCount] = useState<number>(() => getSeenHoverKeys().size);

  useEffect(() => {
    const syncState = () => {
      setHoverEnabled(isHoverGuideEnabled());
      setSeenCount(getSeenHoverKeys().size);
    };
    window.addEventListener(HOVER_GUIDE_STATE_EVENT, syncState);
    return () => window.removeEventListener(HOVER_GUIDE_STATE_EVENT, syncState);
  }, []);

  const handleToggleHoverGuide = () => {
    const next = !hoverEnabled;
    setHoverGuideEnabled(next);
    showToast({
      title: next ? 'Ayudas al pasar el mouse activadas' : 'Ayudas al pasar el mouse pausadas',
      description: next
        ? 'En PC verás la explicación de cada botón la primera vez que acerques el puntero.'
        : 'Puedes volver a activarlas desde esta misma sección cuando quieras.',
      variant: 'info',
    });
  };

  const handleResetHoverHints = () => {
    resetHoverGuideHints();
    showToast({
      title: 'Ayudas de botones reiniciadas',
      description:
        'Al acercar el mouse en PC a cualquier botón u opción volverá a mostrarse su descripción una vez.',
      variant: 'success',
    });
  };

  return (
    <div className="space-y-5 max-w-5xl">
      <PageHeader
        title="Guía de uso y ayuda"
        subtitle="Consulta las 5 tarjetas explicativas sobre entregas, búsquedas, reportes y respaldos"
        actions={
          <RBButton
            variant="secondary"
            size="md"
            onClick={onReplayWelcomeTour}
            data-guide-key="guide-replay-modal"
            data-guide-title="Ver guía en ventana inicial"
            data-guide-tip="Abre la presentación secuencial de 5 tarjetas en pantalla completa tal como aparece la primera vez."
          >
            <Play className="h-3.5 w-3.5 text-[#25589D]" />
            Abrir en ventana flotante
          </RBButton>
        }
      />

      {/* Same 5 sequential cards from onboarding */}
      <SurfaceCard className="p-5 sm:p-6">
        <div className="flex items-center gap-2 mb-4">
          <BookOpen className="h-4 w-4 text-[#25589D] dark:text-blue-400 shrink-0" />
          <h2 className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
            Guía interactiva paso a paso (5 tarjetas)
          </h2>
        </div>

        <GuideCardsCarousel mode="embedded" onNavigate={onNavigate} />
      </SurfaceCard>

      {/* PC First-Hover Assistant Control */}
      <SurfaceCard className="p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ECF2FB] text-[#25589D] dark:bg-blue-950/60 dark:text-blue-400">
            <MousePointerClick className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <h3 className="font-display text-sm font-bold text-[#153057] dark:text-slate-100">
              Ayudas emergentes al pasar el mouse (PC)
            </h3>
            <p className="text-xs text-[#4B6182] dark:text-slate-300 leading-relaxed max-w-xl">
              La primera vez que acercas el cursor a cada botón u opción en computadora, aparece un
              cuadro breve explicando para qué sirve y luego no vuelve a molestarte.
              {seenCount > 0
                ? ` Hasta ahora has descubierto ${seenCount} controles.`
                : ' Aún quedan controles por descubrir.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <RBButton
            variant="secondary"
            size="sm"
            onClick={handleToggleHoverGuide}
            data-guide-key="guide-toggle-hover"
            data-guide-title="Activar o pausar ayudas del mouse"
            data-guide-tip="Activa o detiene los cuadros explicativos que aparecen en PC la primera vez que acercas el cursor a un botón."
          >
            {hoverEnabled ? 'Pausar ayudas del mouse' : 'Activar ayudas del mouse'}
          </RBButton>
          <RBButton
            variant="primary"
            size="sm"
            onClick={handleResetHoverHints}
            data-guide-key="guide-reset-hover"
            data-guide-title="Reiniciar ayudas de botones"
            data-guide-tip="Borra el registro de botones ya visitados para que vuelvan a explicarse una vez al acercar el mouse."
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Volver a mostrar todas
          </RBButton>
        </div>
      </SurfaceCard>
    </div>
  );
};
