import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart2,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileText,
  FolderCheck,
  Grid3X3,
  HardDriveDownload,
  HelpCircle,
  MessageSquare,
  MousePointerClick,
  Radio,
  Search,
} from 'lucide-react';
import { RBButton } from '../../../core/components/ui';
import type { ViewId } from '../../../core/types';
import { cn } from '../../../core/utils/cn';

export interface GuideCardStep {
  id: number;
  kicker: string;
  title: string;
  summary: string;
  points: Array<{ label: string; detail: string }>;
  actionTarget?: { view: ViewId; label: string };
  renderPreview: () => React.ReactNode;
}

export const GUIDE_CARDS: GuideCardStep[] = [
  {
    id: 1,
    kicker: 'Tarjeta 1 de 5 · Visión general y estadísticas',
    title: 'Controla el cumplimiento diario y accede a las estadísticas en Inicio',
    summary:
      'SRG Música centraliza el seguimiento de las producciones musicales entregadas con sincronización inmediata entre móvil y PC, además de caché offline.',
    points: [
      {
        label: 'Indicadores interactivos al instante',
        detail:
          'En Inicio verás 4 tarjetas resumen. Al tocar Entregadas en el período o Pendientes al corte abrirás una ventana detallada con los programas y sus fechas exactas (incluyendo la semana anterior).',
      },
      {
        label: 'Gráficos y ranking de cumplimiento',
        detail:
          'Consulta la evolución diaria (barras azules entregadas vs rojas pendientes), la comparativa por frecuencia y la lista de programas al 100% o con atrasos.',
      },
      {
        label: 'Acceso directo para registrar',
        detail:
          'Usa el botón + Registrar en la esquina superior (o el botón flotante + en móvil) para ir directo a anotar producciones entregadas.',
      },
    ],
    actionTarget: { view: 'dashboard', label: 'Ir a Inicio' },
    renderPreview: () => (
      <div className="rounded-xl border border-[#DCE4F0] bg-[#F4F7FC] p-3.5 dark:border-slate-800 dark:bg-slate-950/70 space-y-2.5">
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg border border-[#DCE4F0] bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-[10px] font-semibold text-[#556987] dark:text-slate-400">
              Entregadas
            </p>
            <p className="mt-1 font-mono text-lg font-extrabold text-[#25589D] dark:text-blue-400 tabular-nums leading-none">
              84%
            </p>
          </div>
          <div className="rounded-lg border border-[#DCE4F0] bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-[10px] font-semibold text-[#556987] dark:text-slate-400">
              Pendientes al corte
            </p>
            <p className="mt-1 font-mono text-lg font-extrabold text-[#A33737] dark:text-red-400 tabular-nums leading-none">
              12
            </p>
          </div>
        </div>
        <div className="rounded-lg border border-[#DCE4F0] bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-[10px] font-semibold text-[#153057] dark:text-slate-200 mb-2">
            <span className="inline-flex items-center gap-1">
              <BarChart2 className="h-3.5 w-3.5 text-[#25589D]" />
              Evolución diaria
            </span>
            <span className="text-[#556987] dark:text-slate-400">Azul / Rojo</span>
          </div>
          <div className="flex items-end gap-1.5 h-12 px-1">
            {[75, 90, 65, 100, 85, 50, 95].map((val, idx) => (
              <div key={idx} className="flex-1 flex flex-col justify-end h-full gap-0.5">
                {val < 100 && (
                  <div
                    className="w-full rounded-t-xs bg-[#B34242]"
                    style={{ height: `${Math.max(12, 100 - val)}%` }}
                  />
                )}
                <div
                  className="w-full rounded-xs bg-[#25589D]"
                  style={{ height: `${val}%` }}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    ),
  },
  {
    id: 2,
    kicker: 'Tarjeta 2 de 5 · Registro de producciones',
    title: 'Cómo introducir los datos de las producciones entregadas',
    summary:
      'Tienes dos pantallas pensadas para distintos momentos del trabajo: una agenda ágil por día y una matriz mensual completa del 1 al 31.',
    points: [
      {
        label: 'Agenda del día / semana (uso rápido en cabina o móvil)',
        detail:
          'Toca la tarjeta de cualquier programa para alternar entre Entregada (azul) y Pendiente (rojo), pulsa Marcar todo el día o toca el ícono de mensaje para escribir notas o marcar Sin emisión.',
      },
      {
        label: 'Control mensual (matriz 1 al 31)',
        detail:
          'Haz clic en una casilla para registrar la entrega. Con clic derecho (o toque largo en móvil) añades una nota u omites la emisión sin afectar el porcentaje.',
      },
      {
        label: 'Atajos de llenado por día o programa',
        detail:
          'En la matriz, haz clic en el número del día (arriba) para marcar todo ese día de golpe, o en el doble check junto al nombre del programa para completarlo hasta hoy.',
      },
    ],
    actionTarget: { view: 'agenda', label: 'Abrir Agenda' },
    renderPreview: () => (
      <div className="rounded-xl border border-[#DCE4F0] bg-[#F4F7FC] p-3.5 dark:border-slate-800 dark:bg-slate-950/70 space-y-2.5">
        <div className="rounded-lg border border-[#B4CBE8] bg-[#ECF2FB] p-2.5 flex items-center justify-between gap-2 dark:border-blue-900/60 dark:bg-blue-950/40">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#25589D] text-white">
              <Check className="h-4 w-4 stroke-[2.5]" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[#153057] dark:text-slate-100 truncate">
                Matinal Musical
              </p>
              <p className="text-[10px] text-[#465B7C] dark:text-slate-400">
                Clic o toque = Entregada
              </p>
            </div>
          </div>
          <MessageSquare className="h-3.5 w-3.5 text-[#25589D] shrink-0" />
        </div>

        <div className="rounded-lg border border-[#DCE4F0] bg-white p-2.5 flex items-center justify-between gap-2 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#E5BEBE] bg-[#FBECEC] text-[#A33737] dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-400">
              <Clock3 className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[#153057] dark:text-slate-100 truncate">
                Onda Juvenil
              </p>
              <p className="text-[10px] text-[#556987] dark:text-slate-400">
                Pendiente · Clic derecho para nota
              </p>
            </div>
          </div>
          <Grid3X3 className="h-3.5 w-3.5 text-[#556987] shrink-0" />
        </div>

        <div className="flex items-center justify-between text-[10px] text-[#556987] dark:text-slate-400 px-0.5">
          <span>Casilla rayada = No emite ese día</span>
          <span className="font-mono font-semibold text-[#25589D] dark:text-blue-400">
            * = Eventual
          </span>
        </div>
      </div>
    ),
  },
  {
    id: 3,
    kicker: 'Tarjeta 3 de 5 · Búsquedas y períodos de tiempo',
    title: 'Cómo buscar por día, semana, mes, trimestre y año',
    summary:
      'Cada vista ofrece selectores claros para moverte por cualquier fecha o rango histórico y buscar programas al instante.',
    points: [
      {
        label: 'Por día y por semana',
        detail:
          'En Agenda del día / semana toca cualquiera de los 7 días de la semana, cambia a Resumen Semanal o usa las flechas < > y el botón Hoy. En Inicio también puedes pulsar Semana.',
      },
      {
        label: 'Por mes, trimestre y año',
        detail:
          'En Inicio y Reportes PDF alterna entre Semana, Mes y Trimestre (Q1–Q4) y cambia el desplegable de Mes y Año. En Control mensual elige el Mes y Año de cualquier período.',
      },
      {
        label: 'Búsqueda, filtros y cálculo al corte',
        detail:
          'Escribe el nombre en el buscador, filtra por frecuencia (L-V, L-S, S, D, *) y elige en Cálculo al corte si medir hasta el último dato registrado, hasta hoy o período completo.',
      },
    ],
    actionTarget: { view: 'matriz', label: 'Ver Control mensual' },
    renderPreview: () => (
      <div className="rounded-xl border border-[#DCE4F0] bg-[#F4F7FC] p-3.5 dark:border-slate-800 dark:bg-slate-950/70 space-y-2.5">
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[#DCE4F0] bg-white p-2 dark:border-slate-800 dark:bg-slate-900">
          <span className="rounded-md bg-[#F4F7FC] px-2 py-1 text-[10px] font-semibold text-[#445A7A] dark:bg-slate-800 dark:text-slate-300">
            Semana
          </span>
          <span className="rounded-md bg-[#25589D] px-2 py-1 text-[10px] font-semibold text-white">
            Mes
          </span>
          <span className="rounded-md bg-[#F4F7FC] px-2 py-1 text-[10px] font-semibold text-[#445A7A] dark:bg-slate-800 dark:text-slate-300">
            Trimestre
          </span>
          <span className="ml-auto font-mono text-[10px] font-bold text-[#153057] dark:text-slate-200 border border-[#CBD7EA] dark:border-slate-700 rounded-md px-2 py-1">
            Dic · 2026
          </span>
        </div>

        <div className="grid grid-cols-7 gap-1">
          {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d, idx) => (
            <div
              key={d}
              className={cn(
                'rounded-md py-1.5 text-center text-[10px] font-bold',
                idx === 3
                  ? 'bg-[#25589D] text-white'
                  : 'bg-white text-[#3F5475] border border-[#DCE4F0] dark:bg-slate-900 dark:text-slate-300 dark:border-slate-800'
              )}
            >
              <div>{d}</div>
              <div className="font-mono text-[9px] opacity-85">{14 + idx}</div>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-2 rounded-lg border border-[#DCE4F0] bg-white px-2.5 py-1.5 text-[10px] text-[#556987] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          <Search className="h-3.5 w-3.5 text-[#25589D] shrink-0" />
          <span className="truncate">Buscar programa · Frecuencia · Cálculo al corte</span>
        </div>
      </div>
    ),
  },
  {
    id: 4,
    kicker: 'Tarjeta 4 de 5 · Programas y Reportes PDF',
    title: 'Organiza el catálogo de programas y exporta informes PDF',
    summary:
      'Mantén actualizada tu parrilla de programas y genera reportes listos para imprimir o archivar en segundos.',
    points: [
      {
        label: 'Catálogo de programas flexible',
        detail:
          'Crea nuevos programas, edita horarios o responsables, ajusta la frecuencia (L-V, L-S, S, D, Personalizado o Especial *) y cambia el orden con las flechas.',
      },
      {
        label: 'Archivar sin perder estadísticas',
        detail:
          'Si un espacio sale temporalmente del aire, usa Archivar en lugar de eliminar para conservar intacto todo su historial de meses anteriores.',
      },
      {
        label: 'PDF Completo, Solo Pendientes y resumen semanal',
        detail:
          'En Reportes PDF elige si exportar el informe completo o un PDF exclusivo de pendientes con fechas exactas. Además, cada lunes desde las 9:00 a.m. recibirás automáticamente el informe de pendientes de la semana anterior para compartir por WhatsApp o descargar en PDF.',
      },
    ],
    actionTarget: { view: 'reportes', label: 'Ir a Reportes PDF' },
    renderPreview: () => (
      <div className="rounded-xl border border-[#DCE4F0] bg-[#F4F7FC] p-3.5 dark:border-slate-800 dark:bg-slate-950/70 space-y-2.5">
        <div className="rounded-lg border border-[#DCE4F0] bg-white p-2.5 flex items-center justify-between gap-2 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 min-w-0">
            <Radio className="h-4 w-4 text-[#25589D] shrink-0" />
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[#153057] dark:text-slate-100 truncate">
                Catálogo de programas
              </p>
              <p className="text-[10px] text-[#556987] dark:text-slate-400">
                L-V · L-S · S · D · Personalizado · *
              </p>
            </div>
          </div>
          <span className="font-mono text-[10px] font-bold text-[#25589D] dark:text-blue-400">
            Activo
          </span>
        </div>

        <div className="rounded-lg border border-[#DCE4F0] bg-white p-2.5 flex items-center justify-between gap-2 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="h-4 w-4 text-[#A33737] shrink-0" />
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[#153057] dark:text-slate-100 truncate">
                Informe PDF oficial + CSV
              </p>
              <p className="text-[10px] text-[#556987] dark:text-slate-400">
                Semanal · Mensual (matriz 1–31) · Trimestral
              </p>
            </div>
          </div>
          <Calendar className="h-3.5 w-3.5 text-[#556987] shrink-0" />
        </div>
      </div>
    ),
  },
  {
    id: 5,
    kicker: 'Tarjeta 5 de 5 · Carpeta, respaldo automático y ayudas',
    title: 'Respaldo automático en carpeta local y ayuda disponible siempre',
    summary:
      'Tus datos se sincronizan en tiempo real entre dispositivos y además quedan protegidos con respaldos locales en tu equipo.',
    points: [
      {
        label: 'Respaldo JSON automático en segundo plano',
        detail:
          'Al vincular una carpeta de trabajo, cada entrega nueva o cambio actualiza y sobrescribe automáticamente el archivo de respaldo JSON en esa carpeta.',
      },
      {
        label: 'Restauración segura y trabajo sin conexión',
        detail:
          'Desde Respaldos y configuración puedes instalar la app en PC o móvil, restaurar o fusionar archivos JSON y alternar entre modo claro u oscuro.',
      },
      {
        label: 'Ayuda en el menú y consejos al pasar el mouse (PC)',
        detail:
          'Al final del menú izquierdo encontrarás Guía y ayuda para volver a ver estas 5 tarjetas. Además, en PC, la primera vez que acerques el mouse a cada botón verás un cuadro explicando para qué sirve.',
      },
    ],
    actionTarget: { view: 'respaldos', label: 'Ver Respaldos y configuración' },
    renderPreview: () => (
      <div className="rounded-xl border border-[#DCE4F0] bg-[#F4F7FC] p-3.5 dark:border-slate-800 dark:bg-slate-950/70 space-y-2.5">
        <div className="rounded-lg border border-[#B4CBE8] bg-[#ECF2FB] p-2.5 flex items-center gap-2.5 dark:border-blue-900/60 dark:bg-blue-950/40">
          <FolderCheck className="h-4 w-4 text-[#25589D] shrink-0" />
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-[#153057] dark:text-slate-100">
              Carpeta vinculada + Auto-respaldo JSON
            </p>
            <p className="text-[10px] text-[#465B7C] dark:text-slate-300">
              Sobrescritura automática tras cada cambio
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg border border-[#DCE4F0] bg-white p-2 flex items-center gap-2 dark:border-slate-800 dark:bg-slate-900">
            <HelpCircle className="h-4 w-4 text-[#25589D] shrink-0" />
            <span className="text-[10px] font-semibold text-[#153057] dark:text-slate-200 leading-tight">
              Guía y ayuda al final del menú
            </span>
          </div>
          <div className="rounded-lg border border-[#DCE4F0] bg-white p-2 flex items-center gap-2 dark:border-slate-800 dark:bg-slate-900">
            <MousePointerClick className="h-4 w-4 text-[#A33737] shrink-0" />
            <span className="text-[10px] font-semibold text-[#153057] dark:text-slate-200 leading-tight">
              Ayuda al pasar el mouse (PC)
            </span>
          </div>
        </div>
      </div>
    ),
  },
];

interface GuideCardsCarouselProps {
  mode: 'modal' | 'embedded';
  onFinish?: () => void;
  onNavigate?: (view: ViewId) => void;
}

export const GuideCardsCarousel: React.FC<GuideCardsCarouselProps> = ({
  mode,
  onFinish,
  onNavigate,
}) => {
  const [stepIndex, setStepIndex] = useState(0);
  const [direction, setDirection] = useState<'next' | 'prev'>('next');
  const touchStartXRef = useRef<number | null>(null);

  const total = GUIDE_CARDS.length;
  const currentCard = GUIDE_CARDS[stepIndex];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === total - 1;

  const goToStep = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(total - 1, nextIdx));
    if (clamped === stepIndex) return;
    setDirection(clamped > stepIndex ? 'next' : 'prev');
    setStepIndex(clamped);
  };

  const handleNext = () => {
    if (isLast) {
      onFinish?.();
      return;
    }
    goToStep(stepIndex + 1);
  };

  const handlePrev = () => {
    if (!isFirst) goToStep(stepIndex - 1);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.key === 'ArrowRight') {
        setStepIndex((prev) => {
          if (prev >= total - 1) return prev;
          setDirection('next');
          return prev + 1;
        });
      } else if (e.key === 'ArrowLeft') {
        setStepIndex((prev) => {
          if (prev <= 0) return prev;
          setDirection('prev');
          return prev - 1;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [total]);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const deltaX = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(deltaX) < 48) return;
    if (deltaX < 0 && !isLast) {
      goToStep(stepIndex + 1);
    } else if (deltaX > 0 && !isFirst) {
      goToStep(stepIndex - 1);
    }
  };

  return (
    <div
      className="flex flex-col"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Top Step Navigation & Progress */}
      <div className="space-y-3 pb-4 border-b border-[#E9EFF8] dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Tarjetas de la guía">
            {GUIDE_CARDS.map((card, idx) => {
              const active = idx === stepIndex;
              const visited = idx < stepIndex;
              return (
                <button
                  key={card.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`Ir a tarjeta ${idx + 1}: ${card.title}`}
                  onClick={() => goToStep(idx)}
                  className={cn(
                    'h-8 min-w-[36px] px-2.5 rounded-lg text-xs font-bold font-mono tabular-nums transition-colors whitespace-nowrap shrink-0',
                    active
                      ? 'bg-[#25589D] text-white shadow-xs'
                      : visited
                      ? 'bg-[#E6EEF9] text-[#1E4178] hover:bg-[#D2E1F6] dark:bg-blue-950/60 dark:text-blue-200'
                      : 'bg-[#F4F7FC] text-[#556987] hover:bg-[#E6EEF9] hover:text-[#153057] dark:bg-slate-800 dark:text-slate-300'
                  )}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
          <span className="text-xs font-mono font-semibold tabular-nums text-[#556987] dark:text-slate-400">
            Paso {stepIndex + 1} de {total} · Avanza a tu ritmo
          </span>
        </div>

        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E5ECF6] dark:bg-slate-800">
          <div
            className="h-full rounded-full bg-[#25589D] transition-[width] duration-300 ease-out"
            style={{ width: `${((stepIndex + 1) / total) * 100}%` }}
          />
        </div>
      </div>

      {/* Sliding Card Viewport (overflow-hidden ensures crisp leftward slide) */}
      <div className="overflow-hidden py-5">
        <div
          key={currentCard.id}
          className={cn(
            'grid grid-cols-1 md:grid-cols-12 gap-5 items-start',
            direction === 'next' ? 'guide-card-enter-next' : 'guide-card-enter-prev'
          )}
        >
          {/* Main Explanatory Content */}
          <div className="md:col-span-7 space-y-3.5">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#25589D] dark:text-blue-400">
                {currentCard.kicker}
              </p>
              <h3 className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-[#153057] dark:text-slate-100 leading-snug text-balance">
                {currentCard.title}
              </h3>
              <p className="text-sm text-[#4B6182] dark:text-slate-300 leading-relaxed">
                {currentCard.summary}
              </p>
            </div>

            <div className="space-y-2.5 pt-1">
              {currentCard.points.map((pt, idx) => (
                <div
                  key={pt.label}
                  className="flex items-start gap-2.5 rounded-xl border border-[#E7EEF8] bg-[#F8FAFD] p-3 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#25589D] text-[11px] font-bold font-mono text-white">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#153057] dark:text-slate-100">
                      {pt.label}
                    </p>
                    <p className="mt-0.5 text-xs text-[#465B7C] dark:text-slate-300 leading-relaxed">
                      {pt.detail}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Visual Mini Schematic + Optional Shortcut */}
          <div className="md:col-span-5 space-y-3">
            {currentCard.renderPreview()}

            {mode === 'embedded' && currentCard.actionTarget && onNavigate && (
              <RBButton
                variant="secondary"
                size="sm"
                className="w-full"
                onClick={() => onNavigate(currentCard.actionTarget!.view)}
              >
                <HardDriveDownload className="h-3.5 w-3.5 hidden" />
                {currentCard.actionTarget.label}
                <ChevronRight className="h-3.5 w-3.5" />
              </RBButton>
            )}
          </div>
        </div>
      </div>

      {/* Footer Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-4 border-t border-[#E9EFF8] dark:border-slate-800">
        <div className="flex items-center gap-2">
          <RBButton
            variant="secondary"
            size="md"
            disabled={isFirst}
            onClick={handlePrev}
          >
            <ChevronLeft className="h-4 w-4" />
            Anterior
          </RBButton>

          {mode === 'modal' && !isLast && onFinish && (
            <RBButton variant="ghost" size="md" onClick={onFinish}>
              Saltar guía
            </RBButton>
          )}
        </div>

        <div className="flex items-center gap-2">
          {mode === 'modal' ? (
            <RBButton variant="primary" size="md" onClick={handleNext}>
              <span>{isLast ? 'Comenzar a usar la app' : 'Siguiente tarjeta'}</span>
              {isLast ? <Check className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </RBButton>
          ) : (
            <RBButton
              variant={isLast ? 'secondary' : 'primary'}
              size="md"
              onClick={() => {
                if (isLast) {
                  goToStep(0);
                } else {
                  handleNext();
                }
              }}
            >
              <span>{isLast ? 'Volver a la tarjeta 1' : 'Siguiente tarjeta'}</span>
              <ChevronRight className="h-4 w-4" />
            </RBButton>
          )}
        </div>
      </div>
    </div>
  );
};
