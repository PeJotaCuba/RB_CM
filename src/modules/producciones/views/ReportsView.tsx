import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  FolderCheck,
  FolderKey,
  FolderOpen,
  ListTodo,
  RefreshCw,
  Share2,
} from 'lucide-react';
import { useToast } from '../../../core/components/ToastProvider';
import {
  fieldClassName,
  PageHeader,
  RBButton,
  SegmentedControl,
  SurfaceCard,
} from '../../../core/components/ui';
import { runAutoBackupNow } from '../../../core/services/autoBackupService';
import {
  getDirectoryStatus,
  recoverDirectoryPermission,
  selectDefaultDirectory,
  smartExportFile,
  type DirectoryStatus,
} from '../../../core/services/fileExportService';
import type { DeliveryRecord, Program } from '../../../core/types';
import { cn } from '../../../core/utils/cn';
import { PdfExportChoiceModal } from '../components/PdfExportChoiceModal';
import { PdfSavedConfirmationModal } from '../components/PdfSavedConfirmationModal';
import {
  buildPdfFilename,
  generateProductionsPdfBlob,
  type PdfReportFilterMode,
} from '../services/pdfReportService';
import {
  addDaysToDateKey,
  computePeriodAnalytics,
  formatHumanDateEs,
  getMonthRange,
  getQuarterRange,
  getTodayKey,
  getWeekRange,
  MONTH_NAMES_ES,
  type CutoffMode,
} from '../utils/scheduleUtils';

interface ReportsViewProps {
  stationName: string;
  programs: Program[];
  deliveries: DeliveryRecord[];
  onOpenMondayReport: () => void;
}

type ReportScope = 'week' | 'month' | 'quarter';

export const ReportsView: React.FC<ReportsViewProps> = ({
  stationName,
  programs,
  deliveries,
  onOpenMondayReport,
}) => {
  const { showToast } = useToast();
  const todayKey = getTodayKey();
  const [todayYear, todayMonth] = todayKey.split('-').map(Number);

  const [scope, setScope] = useState<ReportScope>('month');
  const [weekRefDate, setWeekRefDate] = useState<string>(todayKey);
  const [year, setYear] = useState<number>(todayYear);
  const [month, setMonth] = useState<number>(todayMonth);
  const [quarter, setQuarter] = useState<1 | 2 | 3 | 4>(
    (Math.floor((todayMonth - 1) / 3) + 1) as 1 | 2 | 3 | 4
  );

  const [useSmartLastDataCutoff, setUseSmartLastDataCutoff] = useState<boolean>(true);
  const [secondaryCutoff, setSecondaryCutoff] = useState<'today' | 'full_period'>('today');

  const [includeMonthlyMatrix, setIncludeMonthlyMatrix] = useState<boolean>(true);
  const [includeSignature, setIncludeSignature] = useState<boolean>(true);
  const [dirStatus, setDirStatus] = useState<DirectoryStatus | null>(null);
  const [generating, setGenerating] = useState(false);
  const [pendingExportMode, setPendingExportMode] = useState<
    'auto' | 'picker' | 'download' | 'share' | null
  >(null);
  const [pdfConfirm, setPdfConfirm] = useState<{
    open: boolean;
    filename: string;
    message: string;
  }>({ open: false, filename: '', message: '' });

  const refreshDirStatus = async () => {
    const status = await getDirectoryStatus();
    setDirStatus(status);
  };

  useEffect(() => {
    refreshDirStatus();
  }, []);

  const cutoffMode: CutoffMode = useSmartLastDataCutoff ? 'last_data' : secondaryCutoff;

  const periodMeta = useMemo(() => {
    if (scope === 'week') {
      const r = getWeekRange(weekRefDate);
      return {
        start: r.start,
        end: r.end,
        title: 'Reporte Semanal de Producciones Musicales',
        periodLabel: `Semana del ${formatHumanDateEs(r.start, false)} al ${formatHumanDateEs(r.end)}`,
        slug: `Semanal_${r.start}`,
      };
    }
    if (scope === 'quarter') {
      const r = getQuarterRange(year, quarter);
      return {
        start: r.start,
        end: r.end,
        title: 'Reporte Trimestral de Producciones Musicales',
        periodLabel: r.label,
        slug: `Trimestral_Q${quarter}_${year}`,
      };
    }
    const r = getMonthRange(year, month);
    return {
      start: r.start,
      end: r.end,
      title: 'Reporte Mensual de Producciones Musicales',
      periodLabel: `${MONTH_NAMES_ES[month - 1]} ${year}`,
      slug: `Mensual_${MONTH_NAMES_ES[month - 1]}_${year}`,
    };
  }, [scope, weekRefDate, year, month, quarter]);

  const analytics = useMemo(
    () =>
      computePeriodAnalytics({
        programs,
        deliveries,
        periodStart: periodMeta.start,
        periodEnd: periodMeta.end,
        cutoffMode,
      }),
    [programs, deliveries, periodMeta, cutoffMode]
  );

  const shiftMonth = (delta: number) => {
    let m = month + delta;
    let y = year;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setYear(y);
    setMonth(m);
  };

  const handleChooseFolderHere = async () => {
    const res = await selectDefaultDirectory();
    await refreshDirStatus();
    if (res.success) {
      void runAutoBackupNow();
      showToast({
        title: 'Carpeta vinculada',
        description: `Los PDFs y el respaldo automático JSON se guardarán en "${res.folderName}".`,
        variant: 'success',
      });
    } else if (res.error) {
      showToast({
        title: 'Aviso sobre carpeta',
        description: res.error,
        variant: res.blockedByBrowser ? 'warning' : 'info',
      });
    }
  };

  const handleRecoverFolderHere = async () => {
    const res = await recoverDirectoryPermission();
    await refreshDirStatus();
    if (res.success) {
      void runAutoBackupNow();
      showToast({
        title: 'Permiso recuperado',
        description: `Los PDFs y respaldos automáticos volverán a guardarse en "${res.folderName}".`,
        variant: 'success',
      });
    } else if (res.error) {
      showToast({
        title: 'No se pudo recuperar el permiso',
        description: res.error,
        variant: 'warning',
      });
    }
  };

  const handleExportPdf = async (
    mode: 'auto' | 'picker' | 'download' | 'share',
    filterMode: PdfReportFilterMode
  ) => {
    setGenerating(true);
    try {
      const blob = generateProductionsPdfBlob({
        stationName,
        reportTitle: periodMeta.title,
        periodLabel: periodMeta.periodLabel,
        analytics,
        deliveries,
        includeMonthlyMatrix:
          filterMode === 'complete' && scope === 'month' && includeMonthlyMatrix,
        includeSignature,
        year,
        month,
        reportFilterMode: filterMode,
      });

      const filename = buildPdfFilename(periodMeta.slug, filterMode);
      const res = await smartExportFile({
        filename,
        blob,
        mimeType: 'application/pdf',
        description: 'Reporte PDF de RB Control Musical',
        extensions: ['.pdf'],
        mode,
      });

      if (res.success) {
        setPendingExportMode(null);
        setPdfConfirm({
          open: true,
          filename,
          message: res.message,
        });
      } else if (!res.cancelled) {
        showToast({
          title: 'No se pudo exportar el PDF',
          description: res.message,
          variant: 'error',
        });
      }
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reportes PDF y estadísticas"
        subtitle="Genera informes semanales, mensuales o trimestrales con corte inteligente"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <RBButton
              variant="secondary"
              size="md"
              onClick={onOpenMondayReport}
              data-guide-key="reports-monday-preview"
              data-guide-title="Resumen semanal de pendientes"
              data-guide-tip="Abre el informe de programas con pendientes de la semana anterior (el mismo que sale automáticamente los lunes a las 9:00 a.m.) para compartirlo por WhatsApp o descargarlo en PDF."
            >
              <ListTodo className="h-4 w-4 text-[#A33737]" />
              Pendientes semana anterior
            </RBButton>
            <RBButton
              variant="primary"
              size="md"
              disabled={generating}
              onClick={() => setPendingExportMode('auto')}
              data-guide-key="reports-generate-pdf"
              data-guide-title="Generar y guardar PDF"
              data-guide-tip="Abre el selector para elegir entre PDF completo o PDF solo pendientes y guardarlo en tu carpeta elegida o mediante descarga."
            >
              <FileText className="h-4 w-4" />
              {dirStatus?.hasConfiguredFolder
                ? `Guardar PDF en "${dirStatus.folderName}"`
                : 'Generar y guardar PDF'}
            </RBButton>
          </div>
        }
      />

      {/* Configuration Panel */}
      <SurfaceCard className="p-4 sm:p-6 space-y-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-3">
            <h2 className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
              Configuración del informe
            </h2>

            <div className="flex flex-wrap items-center gap-3">
              <SegmentedControl
                value={scope}
                onChange={setScope}
                options={[
                  {
                    id: 'week',
                    label: 'Semanal',
                    guideKey: 'reports-scope-week',
                    guideTitle: 'Reporte semanal',
                    guideTip: 'Prepara el balance de una semana específica (lunes a domingo).',
                  },
                  {
                    id: 'month',
                    label: 'Mensual',
                    guideKey: 'reports-scope-month',
                    guideTitle: 'Reporte mensual',
                    guideTip: 'Genera el informe completo del mes con opción de incluir la matriz horizontal 1–31.',
                  },
                  {
                    id: 'quarter',
                    label: 'Trimestral',
                    guideKey: 'reports-scope-quarter',
                    guideTitle: 'Reporte trimestral',
                    guideTip: 'Resume tres meses completos (Q1 a Q4) del año seleccionado.',
                  },
                ]}
              />

              {scope === 'week' && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setWeekRefDate((d) => addDaysToDateKey(d, -7))}
                    aria-label="Semana anterior"
                    data-guide-key="reports-period-prev"
                    data-guide-title="Período anterior"
                    data-guide-tip="Retrocede a la semana o mes anterior para el informe."
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#CBD7EA] dark:border-slate-700"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="text-xs font-semibold px-2 text-[#153057] dark:text-slate-200">
                    {periodMeta.periodLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => setWeekRefDate((d) => addDaysToDateKey(d, 7))}
                    aria-label="Semana siguiente"
                    data-guide-key="reports-period-next"
                    data-guide-title="Período siguiente"
                    data-guide-tip="Avanza a la semana o mes siguiente para generar el informe."
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#CBD7EA] dark:border-slate-700"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}

              {scope === 'month' && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => shiftMonth(-1)}
                    aria-label="Mes anterior"
                    data-guide-key="reports-period-prev"
                    data-guide-title="Período anterior"
                    data-guide-tip="Retrocede a la semana o mes anterior para el informe."
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#CBD7EA] dark:border-slate-700"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <select
                    aria-label="Mes del reporte"
                    value={month}
                    onChange={(e) => setMonth(Number(e.target.value))}
                    data-guide-key="reports-month-select"
                    data-guide-title="Mes del reporte"
                    data-guide-tip="Selecciona el mes cuyo informe PDF deseas exportar."
                    className={cn(fieldClassName, 'h-9 px-2.5 text-xs font-semibold')}
                  >
                    {MONTH_NAMES_ES.map((mName, idx) => (
                      <option key={mName} value={idx + 1}>
                        {mName}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Año del reporte"
                    value={year}
                    onChange={(e) => setYear(Number(e.target.value))}
                    data-guide-key="reports-year-select"
                    data-guide-title="Año del reporte"
                    data-guide-tip="Cambia el año para consultar o imprimir balances de otros períodos."
                    className={cn(fieldClassName, 'h-9 px-2.5 text-xs font-semibold font-mono tabular-nums')}
                  >
                    {[todayYear - 1, todayYear, todayYear + 1].map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => shiftMonth(1)}
                    aria-label="Mes siguiente"
                    data-guide-key="reports-period-next"
                    data-guide-title="Período siguiente"
                    data-guide-tip="Avanza a la semana o mes siguiente para generar el informe."
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#CBD7EA] dark:border-slate-700"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}

              {scope === 'quarter' && (
                <div className="flex items-center gap-2">
                  {([1, 2, 3, 4] as const).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setQuarter(q)}
                      data-guide-key="reports-quarter-btn"
                      data-guide-title="Trimestre del reporte"
                      data-guide-tip="Selecciona el trimestre (Q1 a Q4) que abarcará el reporte PDF."
                      className={cn(
                        'h-9 rounded-xl border px-3 text-xs font-semibold',
                        quarter === q
                          ? 'border-[#25589D] bg-[#25589D] text-white'
                          : 'border-[#CBD7EA] dark:border-slate-700'
                      )}
                    >
                      Q{q}
                    </button>
                  ))}
                  <select
                    aria-label="Año trimestral"
                    value={year}
                    onChange={(e) => setYear(Number(e.target.value))}
                    data-guide-key="reports-year-select"
                    data-guide-title="Año del reporte"
                    data-guide-tip="Cambia el año para consultar o imprimir balances de otros períodos."
                    className={cn(fieldClassName, 'h-9 px-2.5 text-xs font-semibold font-mono')}
                  >
                    {[todayYear - 1, todayYear, todayYear + 1].map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* Folder Destination Status */}
          <div
            className={cn(
              'rounded-xl border p-3.5 text-xs space-y-2 lg:max-w-sm',
              dirStatus?.state === 'needs_permission'
                ? 'border-[#E5BEBE] bg-[#FBECEC] dark:border-red-900/60 dark:bg-red-950/30'
                : 'border-[#DCE4F0] dark:border-slate-800 bg-[#F4F7FC] dark:bg-slate-950/60'
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#153057] dark:text-slate-200 inline-flex items-center gap-1.5 min-w-0">
                {dirStatus?.state === 'valid' ? (
                  <FolderCheck className="h-4 w-4 text-[#25589D] dark:text-blue-400 shrink-0" />
                ) : dirStatus?.state === 'needs_permission' ? (
                  <FolderKey className="h-4 w-4 text-[#A33737] dark:text-red-400 shrink-0" />
                ) : (
                  <FolderOpen className="h-4 w-4 text-[#25589D] dark:text-blue-400 shrink-0" />
                )}
                <span className="truncate">
                  {dirStatus?.state === 'valid'
                    ? `Carpeta: ${dirStatus.folderName}`
                    : dirStatus?.state === 'needs_permission'
                    ? `Permiso pendiente: ${dirStatus.pendingFolderName}`
                    : dirStatus?.state === 'unsupported'
                    ? 'Guardado local sin carpeta fija'
                    : 'Sin carpeta configurada'}
                </span>
              </span>
              <div className="flex items-center gap-2 shrink-0">
                {dirStatus?.state === 'needs_permission' && (
                  <button
                    type="button"
                    onClick={handleRecoverFolderHere}
                    data-guide-key="reports-folder-recover"
                    data-guide-title="Recuperar permiso de carpeta"
                    data-guide-tip="Reautoriza la escritura para volver a guardar los PDF directamente en tu carpeta."
                    className="inline-flex items-center gap-1 font-semibold text-[#A33737] hover:text-[#822828] dark:text-red-400 whitespace-nowrap"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Recuperar
                  </button>
                )}
                {dirStatus?.supportedDirectoryPicker && (
                  <button
                    type="button"
                    onClick={handleChooseFolderHere}
                    data-guide-key="reports-folder-choose"
                    data-guide-title="Elegir o cambiar carpeta"
                    data-guide-tip="Selecciona la carpeta de tu equipo donde se guardarán automáticamente los PDF."
                    className="font-semibold text-[#25589D] hover:text-[#1D4680] dark:text-blue-400 whitespace-nowrap"
                  >
                    {dirStatus.state === 'valid'
                      ? 'Cambiar'
                      : dirStatus.state === 'needs_permission'
                      ? 'Otra carpeta'
                      : 'Elegir carpeta'}
                  </button>
                )}
              </div>
            </div>
            <p className="text-[11px] text-[#556987] dark:text-slate-400 leading-relaxed">
              {dirStatus?.state === 'valid'
                ? 'El PDF se guardará directamente en tu carpeta elegida sin ir a Descargas.'
                : dirStatus?.state === 'needs_permission'
                ? 'Confirma el permiso para seguir guardando en esa carpeta o descarga el PDF localmente.'
                : dirStatus?.state === 'unsupported'
                ? 'Este navegador descargará o guardará el PDF localmente sin necesidad de internet.'
                : 'Puedes elegir una carpeta fija o guardar/descargar el PDF en tu dispositivo al exportar.'}
            </p>
          </div>
        </div>

        {/* Cutoff & Formatting Checkboxes */}
        <div className="border-t border-[#EDF2FA] dark:border-slate-800 pt-4 space-y-3">
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={useSmartLastDataCutoff}
              onChange={(e) => setUseSmartLastDataCutoff(e.target.checked)}
              data-guide-key="reports-smart-cutoff"
              data-guide-title="Corte inteligente automático"
              data-guide-tip="Calcula el cumplimiento hasta la última fecha en que registraste datos, evitando penalizar días futuros."
              className="mt-0.5 h-4 w-4 rounded border-[#CBD7EA] text-[#25589D]"
            />
            <div>
              <span className="text-sm font-semibold text-[#1B3861] dark:text-slate-200">
                Calcular cumplimiento hasta la última fecha con datos registrados
              </span>
              <p className="text-xs text-[#556987] dark:text-slate-400">
                {analytics.cutoffDescription}
              </p>
            </div>
          </label>

          {!useSmartLastDataCutoff && (
            <div className="pl-6 flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="secondaryCutoff"
                  checked={secondaryCutoff === 'today'}
                  onChange={() => setSecondaryCutoff('today')}
                />
                <span>Hasta el día de hoy ({formatHumanDateEs(todayKey)})</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="secondaryCutoff"
                  checked={secondaryCutoff === 'full_period'}
                  onChange={() => setSecondaryCutoff('full_period')}
                />
                <span>Período completo</span>
              </label>
            </div>
          )}

          <div className="flex flex-wrap gap-5 pt-1">
            {scope === 'month' && (
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#3F5475] dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeMonthlyMatrix}
                  onChange={(e) => setIncludeMonthlyMatrix(e.target.checked)}
                  data-guide-key="reports-include-matrix"
                  data-guide-title="Incluir matriz diaria en PDF"
                  data-guide-tip="Añade una página horizontal con la cuadrícula de los días 1 al 31 por cada programa."
                  className="h-4 w-4 rounded border-[#CBD7EA] text-[#25589D]"
                />
                Incluir matriz diaria del mes (orientación horizontal)
              </label>
            )}
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#3F5475] dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeSignature}
                onChange={(e) => setIncludeSignature(e.target.checked)}
                data-guide-key="reports-include-signature"
                data-guide-title="Espacio de firma"
                data-guide-tip="Agrega al pie del informe PDF las líneas de fecha y firma del responsable."
                className="h-4 w-4 rounded border-[#CBD7EA] text-[#25589D]"
              />
              Incluir espacio para firma del responsable
            </label>
          </div>
        </div>

        {/* Export Actions */}
        <div className="border-t border-[#EDF2FA] dark:border-slate-800 pt-4 flex flex-wrap items-center gap-2.5">
          {dirStatus?.supportedSavePicker && (
            <RBButton
              variant="secondary"
              size="lg"
              disabled={generating}
              onClick={() => setPendingExportMode('picker')}
              data-guide-key="reports-export-picker"
              data-guide-title="Guardar en otra carpeta"
              data-guide-tip="Te deja escoger si deseas PDF completo o solo pendientes y guardarlo en otra carpeta o nombre."
            >
              <FolderOpen className="h-4 w-4 text-[#25589D]" />
              Guardar en otra carpeta...
            </RBButton>
          )}

          <RBButton
            variant="secondary"
            size="lg"
            disabled={generating}
            onClick={() => setPendingExportMode('download')}
            data-guide-key="reports-export-download"
            data-guide-title="Descarga directa del PDF"
            data-guide-tip="Permite elegir PDF completo o solo pendientes y descargarlo directo hacia tu carpeta de Descargas."
          >
            <Download className="h-4 w-4 text-[#25589D]" />
            Descarga directa
          </RBButton>

          {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
            <RBButton
              variant="secondary"
              size="lg"
              disabled={generating}
              onClick={() => setPendingExportMode('share')}
              data-guide-key="reports-export-share"
              data-guide-title="Compartir PDF"
              data-guide-tip="Permite elegir PDF completo o solo pendientes y enviarlo mediante el menú compartir."
            >
              <Share2 className="h-4 w-4 text-[#25589D]" />
              Compartir
            </RBButton>
          )}
        </div>
      </SurfaceCard>

      {/* Live Preview */}
      <SurfaceCard className="overflow-hidden">
        <div className="border-b border-[#DCE4F0] dark:border-slate-800 p-4 sm:p-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-display text-sm font-bold text-[#153057] dark:text-slate-100">
              Vista previa de datos del reporte · {periodMeta.periodLabel}
            </h3>
            <p className="text-xs text-[#556987] dark:text-slate-400">
              {analytics.cutoffDescription}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
            <span className="text-[#1B3861] dark:text-slate-200">
              Prog: <strong>{analytics.totals.scheduled}</strong>
            </span>
            <span className="text-[#25589D] dark:text-blue-400">
              Entreg: <strong>{analytics.totals.delivered}</strong>
            </span>
            <span className="text-[#A33737] dark:text-red-400">
              Pend: <strong>{analytics.totals.pending}</strong>
            </span>
            <span className="text-[#1E4178] dark:text-blue-300">
              Cumpl: <strong>{analytics.totals.compliancePct.toFixed(1)}%</strong>
            </span>
          </div>
        </div>

        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#DCE4F0] dark:border-slate-800 bg-[#F4F7FC] dark:bg-slate-950/60 font-semibold text-[#465B7C] dark:text-slate-400">
                <th className="py-2.5 px-4 w-12 text-center">Nº</th>
                <th className="py-2.5 px-4">Programa</th>
                <th className="py-2.5 px-3 text-center">Frec.</th>
                <th className="py-2.5 px-3 text-right">Programadas</th>
                <th className="py-2.5 px-3 text-right">Entregadas</th>
                <th className="py-2.5 px-3 text-right">Pendientes</th>
                <th className="py-2.5 px-4 text-right">% Cumplimiento</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF2FA] dark:divide-slate-800">
              {analytics.programStats.map((row, idx) => (
                <tr key={row.program.id} className="hover:bg-[#F8FAFD] dark:hover:bg-slate-800/30">
                  <td className="py-2 px-4 text-center font-mono tabular-nums text-[#7E90AC]">
                    {idx + 1}
                  </td>
                  <td className="py-2 px-4 font-semibold text-[#1B3861] dark:text-slate-100">
                    {row.program.name}
                  </td>
                  <td className="py-2 px-3 text-center font-mono text-[#556987]">
                    {row.frequencyLabel}
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums">{row.scheduled}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[#25589D] dark:text-blue-400">
                    {row.delivered}
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[#A33737] dark:text-red-400">
                    {row.pending}
                  </td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums font-bold text-[#153057] dark:text-slate-200">
                    {row.compliancePct !== null ? `${row.compliancePct.toFixed(1)}%` : 'N/A'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SurfaceCard>

      <PdfExportChoiceModal
        open={pendingExportMode !== null}
        onClose={() => setPendingExportMode(null)}
        periodLabel={periodMeta.periodLabel}
        analytics={analytics}
        programs={programs}
        deliveries={deliveries}
        includeMonthlyMatrix={scope === 'month' && includeMonthlyMatrix}
        generating={generating}
        onSelectMode={(filterMode) => {
          if (!pendingExportMode) return;
          void handleExportPdf(pendingExportMode, filterMode);
        }}
      />

      <PdfSavedConfirmationModal
        open={pdfConfirm.open}
        filename={pdfConfirm.filename}
        message={pdfConfirm.message}
        onAccept={() => setPdfConfirm({ open: false, filename: '', message: '' })}
      />
    </div>
  );
};
