import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calculator,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  FileDown,
  Layers,
  Loader2,
  Radio,
  RefreshCw,
  Save,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { OFFICIAL_STATIONS, normalizeStationKey } from '../../../../convex/lib/stations';
import { RBButton, SurfaceCard } from '../../../core/components/ui';
import { useToast } from '../../../core/components/ToastProvider';
import { useAuth } from '../../../core/context/AuthContext';
import {
  db,
  type CachedGeneralStatsReport,
  type CachedValidationConfig,
} from '../../../core/db/database';
import {
  flushBayamoConflictRequestsQueue,
  isRadioBayamoEligible,
  pullRemoteBayamoConflicts,
} from '../services/bayamoConflictStore';
import {
  consolidateGeneralStatsReports,
  reconcileZoneRows,
} from '../services/generalStatsConsolidator';
import {
  generateGeneralStatsDocxBlob,
  shareGeneralStatsDocxViaWhatsApp,
  triggerBlobDownload,
  type GeneralStatsDocxInput,
  type ReportPeriodTypeLabel,
  type WhatsAppShareResult,
} from '../services/generalStatsDocxExporter';
import {
  DEFAULT_PROGRAMMING_CHIEF_ROLE,
  DEFAULT_SPECIALIST_ROLE,
  PROVINCIAL_SCOPE_LABEL,
  getLocalValidationConfig,
  pullRemoteValidationConfigs,
  resolveValidationScopeKey,
} from '../services/validationConfigStore';
import {
  deleteGeneralStatsReportOfflineFirst,
  flushGeneralStatsSyncQueue,
  listLocalAllGeneralStats,
  listLocalGeneralStatsForStation,
  pullRemoteAllGeneralStats,
  pullRemoteGeneralStats,
  saveGeneralStatsReportOfflineFirst,
} from '../services/generalStatsStore';
import {
  parseEditableNumber,
  recomputeTableIssues,
} from '../services/generalStatsValidation';
import {
  MONTH_LABELS_ES,
  formatMonthYearEs,
  type RawCellTextMap,
  type TopAuthorRow,
  type TopGenreRow,
  type TopInterpreterRow,
  type TopWorkRow,
  type ZoneRow,
} from '../types';
import { BayamoConflictsBanner } from './BayamoConflictsBanner';
import { GeneralStatsTables } from './GeneralStatsTables';

interface GeneralStatsPanelProps {
  workspaceMode: 'user' | 'specialist';
  targetStationName: string; // canonical name when a specific station is active
  isAllStationsSelected: boolean;
  refreshSignal: number;
}

type PeriodGranularity = 'month' | 'quarter' | 'semester' | 'year';

interface DraftState {
  zones: ZoneRow[];
  topWorks: TopWorkRow[];
  topAuthors: TopAuthorRow[];
  topInterpreters: TopInterpreterRow[];
  topGenres: TopGenreRow[];
}

const QUARTER_OPTIONS = [
  { value: 1, label: 'T1 (Ene – Mar)', months: [1, 2, 3] },
  { value: 2, label: 'T2 (Abr – Jun)', months: [4, 5, 6] },
  { value: 3, label: 'T3 (Jul – Sep)', months: [7, 8, 9] },
  { value: 4, label: 'T4 (Oct – Dic)', months: [10, 11, 12] },
] as const;

const SEMESTER_OPTIONS = [
  { value: 1, label: 'S1 (Ene – Jun)', months: [1, 2, 3, 4, 5, 6] },
  { value: 2, label: 'S2 (Jul – Dic)', months: [7, 8, 9, 10, 11, 12] },
] as const;

function getPeriodRangeLabel(
  granularity: PeriodGranularity,
  year: number,
  month: number,
  quarter: number,
  semester: number
): string {
  if (granularity === 'month') {
    return formatMonthYearEs(month, year);
  }
  if (granularity === 'quarter') {
    const q = QUARTER_OPTIONS.find((item) => item.value === quarter);
    return `${q?.label || `T${quarter}`} · ${year}`;
  }
  if (granularity === 'semester') {
    const s = SEMESTER_OPTIONS.find((item) => item.value === semester);
    return `${s?.label || `S${semester}`} · ${year}`;
  }
  return `Año completo ${year}`;
}

function getPeriodMonths(
  granularity: PeriodGranularity,
  month: number,
  quarter: number,
  semester: number
): number[] {
  if (granularity === 'month') return [month];
  if (granularity === 'quarter') {
    const q = QUARTER_OPTIONS.find((item) => item.value === quarter);
    return q ? [...q.months] : [];
  }
  if (granularity === 'semester') {
    const s = SEMESTER_OPTIONS.find((item) => item.value === semester);
    return s ? [...s.months] : [];
  }
  return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
}

const MONTH_SHORT_ES = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
] as const;

export const GeneralStatsPanel: React.FC<GeneralStatsPanelProps> = ({
  workspaceMode,
  targetStationName,
  isAllStationsSelected,
  refreshSignal,
}) => {
  const { user, sessionToken, isOfflineSession } = useAuth();
  const { showToast } = useToast();
  const [reports, setReports] = useState<CachedGeneralStatsReport[]>([]);
  const [loading, setLoading] = useState(false);

  // Period filter state (Mes / Trimestre / Semestre / Año completo)
  const [granularity, setGranularity] = useState<PeriodGranularity>('month');
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(new Date().getMonth() + 1);
  const [selectedQuarter, setSelectedQuarter] = useState<number>(
    Math.floor(new Date().getMonth() / 3) + 1
  );
  const [selectedSemester, setSelectedSemester] = useState<number>(
    new Date().getMonth() < 6 ? 1 : 2
  );

  // Inline editing state (single-station monthly view)
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState<DraftState | null>(null);
  const [invalidRawCells, setInvalidRawCells] = useState<RawCellTextMap>({});
  const [savingDraft, setSavingDraft] = useState(false);

  // Specialist-only delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<CachedGeneralStatsReport | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Word export & WhatsApp sharing state
  const [validationConfig, setValidationConfig] = useState<CachedValidationConfig | null>(null);
  const [exportingWord, setExportingWord] = useState(false);
  const [sharingWhatsApp, setSharingWhatsApp] = useState(false);
  const [whatsAppModal, setWhatsAppModal] = useState<WhatsAppShareResult | null>(null);

  const applyDefaultPeriodFromReports = useCallback((rows: CachedGeneralStatsReport[]) => {
    if (rows.length === 0) return;
    const latest = rows[0]; // sorted by year desc, month desc
    setSelectedYear((prevYear) =>
      rows.some((r) => r.year === prevYear) ? prevYear : latest.year
    );
    setSelectedMonth((prevMonth) =>
      rows.some((r) => r.year === latest.year && r.month === prevMonth) ||
      rows.some((r) => r.month === prevMonth)
        ? prevMonth
        : latest.month
    );
    setSelectedQuarter((prevQ) => {
      const qMonths = QUARTER_OPTIONS.find((q) => q.value === prevQ)?.months || [];
      return rows.some((r) => (qMonths as readonly number[]).includes(r.month))
        ? prevQ
        : Math.floor((latest.month - 1) / 3) + 1;
    });
    setSelectedSemester((prevS) => {
      const sMonths = SEMESTER_OPTIONS.find((s) => s.value === prevS)?.months || [];
      return rows.some((r) => (sMonths as readonly number[]).includes(r.month))
        ? prevS
        : latest.month <= 6
        ? 1
        : 2;
    });
  }, []);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      if (isAllStationsSelected && workspaceMode === 'specialist') {
        const localAll = await listLocalAllGeneralStats();
        setReports(localAll);
        applyDefaultPeriodFromReports(localAll);

        if (sessionToken && !isOfflineSession && navigator.onLine) {
          const syncedAll = await pullRemoteAllGeneralStats(sessionToken);
          setReports(syncedAll);
          applyDefaultPeriodFromReports(syncedAll);
          if (isRadioBayamoEligible(user?.stationName, true)) {
            void pullRemoteBayamoConflicts(sessionToken, false);
          }
        }
        return;
      }

      if (!targetStationName) {
        setReports([]);
        return;
      }

      const local = await listLocalGeneralStatsForStation(targetStationName);
      setReports(local);
      applyDefaultPeriodFromReports(local);

      if (sessionToken && !isOfflineSession && navigator.onLine) {
        const synced = await pullRemoteGeneralStats(
          sessionToken,
          targetStationName,
          workspaceMode
        );
        setReports(synced);
        applyDefaultPeriodFromReports(synced);
        if (isRadioBayamoEligible(targetStationName || user?.stationName, workspaceMode === 'specialist')) {
          void pullRemoteBayamoConflicts(sessionToken, false);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [
    isAllStationsSelected,
    targetStationName,
    sessionToken,
    isOfflineSession,
    workspaceMode,
    user?.stationName,
    applyDefaultPeriodFromReports,
  ]);

  // Load signature validation config for active scope (station or provincial)
  const loadActiveValidationConfig = useCallback(async () => {
    const scope = resolveValidationScopeKey(targetStationName, isAllStationsSelected);
    if (!scope.scopeKey) {
      setValidationConfig(null);
      return;
    }
    const local = await getLocalValidationConfig(scope.scopeKey);
    if (local) setValidationConfig(local);
    else setValidationConfig(null);

    if (sessionToken && !isOfflineSession && navigator.onLine) {
      const allRemote = await pullRemoteValidationConfigs(sessionToken);
      const match = allRemote.find((c) => c.scopeKey === scope.scopeKey) || null;
      setValidationConfig(match);
    }
  }, [targetStationName, isAllStationsSelected, sessionToken, isOfflineSession]);

  // Reset editing/delete modal when switching station or scope
  useEffect(() => {
    setIsEditing(false);
    setDraft(null);
    setInvalidRawCells({});
    setDeleteTarget(null);
    void loadReports();
    void loadActiveValidationConfig();
  }, [loadReports, loadActiveValidationConfig, refreshSignal]);

  // Auto-flush pending offline imports/edits/deletes and Bayamo conflict requests when online
  useEffect(() => {
    if (!sessionToken || isOfflineSession) return;
    let lastCheckedAt = 0;

    const tryFlush = async (forceCheck: boolean) => {
      if (!navigator.onLine) return;
      const now = Date.now();
      const [statsQueued, conflictReqQueued] = await Promise.all([
        db.generalStatsSyncQueue.count(),
        db.bayamoConflictRequestQueue.count(),
      ]);

      if (statsQueued === 0 && conflictReqQueued === 0) {
        if (!forceCheck || now - lastCheckedAt < 30_000) return;
      }
      lastCheckedAt = now;

      let shouldReload = false;
      if (statsQueued > 0) {
        const res = await flushGeneralStatsSyncQueue(sessionToken);
        if (res.synced > 0) shouldReload = true;
        if (res.conflictsDetected > 0) {
          void pullRemoteBayamoConflicts(sessionToken, false);
        }
      }
      if (conflictReqQueued > 0) {
        const reqRes = await flushBayamoConflictRequestsQueue(sessionToken);
        if (reqRes.sent > 0) {
          void pullRemoteBayamoConflicts(sessionToken, false);
        }
      }
      if (shouldReload) {
        void loadReports();
      }
    };

    const onOnline = () => {
      void tryFlush(true);
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        void tryFlush(false);
      }
    };

    const onStatsSynced = (ev: Event) => {
      const detail = (ev as CustomEvent<{ source?: string }>).detail;
      if (!detail?.source || detail.source === 'general') {
        void loadReports();
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('srg:stats-synced', onStatsSynced);
    document.addEventListener('visibilitychange', onVis);
    const interval = window.setInterval(() => {
      void tryFlush(false);
    }, 25_000);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('srg:stats-synced', onStatsSynced);
      document.removeEventListener('visibilitychange', onVis);
      window.clearInterval(interval);
    };
  }, [sessionToken, isOfflineSession, loadReports]);

  const availableYears = useMemo(() => {
    const years = Array.from(new Set(reports.map((r) => r.year)));
    years.sort((a, b) => b - a);
    return years;
  }, [reports]);

  const filteredReports = useMemo(() => {
    if (reports.length === 0) return [];
    return reports.filter((r) => {
      if (r.year !== selectedYear) return false;
      if (granularity === 'month') return r.month === selectedMonth;
      if (granularity === 'quarter') {
        const q = QUARTER_OPTIONS.find((item) => item.value === selectedQuarter);
        return q ? (q.months as readonly number[]).includes(r.month) : false;
      }
      if (granularity === 'semester') {
        const s = SEMESTER_OPTIONS.find((item) => item.value === selectedSemester);
        return s ? (s.months as readonly number[]).includes(r.month) : false;
      }
      return true;
    });
  }, [reports, selectedYear, granularity, selectedMonth, selectedQuarter, selectedSemester]);

  const monthsWithDataInYear = useMemo(() => {
    const set = new Set<number>();
    for (const r of reports) {
      if (r.year === selectedYear) set.add(r.month);
    }
    return set;
  }, [reports, selectedYear]);

  // Single editable report when viewing one station & single month
  const singleEditableReport =
    !isAllStationsSelected && granularity === 'month' && filteredReports.length === 1
      ? filteredReports[0]
      : null;

  const draftIssues = useMemo(() => {
    if (!isEditing || !draft) return [];
    return recomputeTableIssues({
      ...draft,
      invalidRawCells,
    });
  }, [isEditing, draft, invalidRawCells]);

  const draftErrors = useMemo(
    () => draftIssues.filter((i) => i.severity === 'error'),
    [draftIssues]
  );

  const startEditing = (report: CachedGeneralStatsReport) => {
    setDraft({
      zones: report.zones.map((r) => ({ ...r })),
      topWorks: report.topWorks.map((r) => ({ ...r })),
      topAuthors: report.topAuthors.map((r) => ({ ...r })),
      topInterpreters: report.topInterpreters.map((r) => ({ ...r })),
      topGenres: report.topGenres.map((r) => ({ ...r })),
    });
    setInvalidRawCells({});
    setIsEditing(true);
  };

  const cancelEditing = () => {
    setIsEditing(false);
    setDraft(null);
    setInvalidRawCells({});
  };

  const updateRawInvalid = (key: string, invalidRaw: string | null) => {
    setInvalidRawCells((prev) => {
      const next = { ...prev };
      if (invalidRaw) next[key] = invalidRaw;
      else delete next[key];
      return next;
    });
  };

  const handleSaveDraft = async () => {
    if (!singleEditableReport || !draft || !user || draftErrors.length > 0) return;
    setSavingDraft(true);
    try {
      const res = await saveGeneralStatsReportOfflineFirst({
        sessionToken,
        stationName: singleEditableReport.stationName,
        mode: workspaceMode,
        importedByUsername: user.username,
        month: singleEditableReport.month,
        year: singleEditableReport.year,
        sourceFileName: singleEditableReport.sourceFileName,
        zones: draft.zones,
        topWorks: draft.topWorks,
        topAuthors: draft.topAuthors,
        topInterpreters: draft.topInterpreters,
        topGenres: draft.topGenres,
        confirmReplace: true,
      });

      const periodLabel = formatMonthYearEs(singleEditableReport.month, singleEditableReport.year);
      if ((res.conflictsDetected ?? 0) > 0) {
        showToast({
          title: 'Hay un conflicto: el Especialista ya actualizó este dato',
          description: `Se conservó el valor oficial del Especialista en ${singleEditableReport.stationName} · ${periodLabel}. Puedes pulsar «Solicitar resolución» en el aviso superior.`,
          variant: 'info',
        });
      } else {
        showToast({
          title:
            res.syncStatus === 'synced'
              ? 'Cambios guardados y sincronizados'
              : 'Cambios guardados localmente',
          description: `${singleEditableReport.stationName} · ${periodLabel}.`,
          variant: res.syncStatus === 'error' ? 'error' : 'success',
        });
      }
      setIsEditing(false);
      setDraft(null);
      setInvalidRawCells({});
      await loadReports();
    } catch (err) {
      showToast({
        title: 'No se pudieron guardar los cambios',
        description: err instanceof Error ? err.message : 'Error inesperado.',
        variant: 'error',
      });
    } finally {
      setSavingDraft(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || workspaceMode !== 'specialist') return;
    setDeleting(true);
    try {
      const periodLabel = formatMonthYearEs(deleteTarget.month, deleteTarget.year);
      const res = await deleteGeneralStatsReportOfflineFirst({
        sessionToken,
        stationName: deleteTarget.stationName,
        month: deleteTarget.month,
        year: deleteTarget.year,
      });
      showToast({
        title: res.deletedRemote
          ? 'Informe eliminado'
          : 'Eliminación guardada (pendiente de sinc.)',
        description: `Se eliminó ${deleteTarget.stationName} · ${periodLabel}.`,
        variant: res.error ? 'error' : 'success',
      });
      setDeleteTarget(null);
      setIsEditing(false);
      setDraft(null);
      await loadReports();
    } catch (err) {
      showToast({
        title: 'No se pudo eliminar el informe',
        description: err instanceof Error ? err.message : 'Error inesperado.',
        variant: 'error',
      });
    } finally {
      setDeleting(false);
    }
  };

  const periodMonths = useMemo(
    () => getPeriodMonths(granularity, selectedMonth, selectedQuarter, selectedSemester),
    [granularity, selectedMonth, selectedQuarter, selectedSemester]
  );

  const isConsolidatedView = isAllStationsSelected || granularity !== 'month';

  const consolidatedResult = useMemo(() => {
    if (!isConsolidatedView || filteredReports.length === 0) return null;
    return consolidateGeneralStatsReports(filteredReports);
  }, [isConsolidatedView, filteredReports]);

  const reconciledMonthlyZones = useMemo(() => {
    if (!singleEditableReport) return null;
    return reconcileZoneRows(singleEditableReport.zones);
  }, [singleEditableReport]);

  const activeZoneAdjustments = isConsolidatedView
    ? consolidatedResult?.zoneAdjustments || []
    : reconciledMonthlyZones?.adjustments || [];

  const stationCoverage = useMemo(() => {
    const presentByStation = new Map<string, Set<number>>();
    for (const r of filteredReports) {
      const key = normalizeStationKey(r.stationName);
      if (!presentByStation.has(key)) presentByStation.set(key, new Set<number>());
      presentByStation.get(key)!.add(r.month);
    }

    const stationsToCheck = isAllStationsSelected
      ? [...OFFICIAL_STATIONS]
      : targetStationName
      ? [targetStationName]
      : [];

    const details = stationsToCheck.map((station) => {
      const present = presentByStation.get(normalizeStationKey(station)) || new Set<number>();
      const missingMonths = periodMonths.filter((m) => !present.has(m));
      const loadedMonths = periodMonths.filter((m) => present.has(m));
      return {
        station,
        loadedMonths,
        missingMonths,
        complete: missingMonths.length === 0,
      };
    });

    const totalExpected = stationsToCheck.length * periodMonths.length;
    const totalLoaded = details.reduce((sum, d) => sum + d.loadedMonths.length, 0);
    const totalMissing = totalExpected - totalLoaded;

    return {
      details,
      totalExpected,
      totalLoaded,
      totalMissing,
    };
  }, [filteredReports, isAllStationsSelected, targetStationName, periodMonths]);

  // Empty state ONLY for single-station monthly view when that station has zero saved reports overall
  if (!loading && reports.length === 0 && !isConsolidatedView) {
    return (
      <div className="space-y-4">
        {workspaceMode === 'specialist' && (
          <BayamoConflictsBanner
            workspaceMode={workspaceMode}
            entityType="general_report"
            onResolved={() => void loadReports()}
          />
        )}
        <SurfaceCard className="p-8 sm:p-12 text-center space-y-3">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ECF2FB] text-[#25589D]">
            <BarChart3 className="h-7 w-7" />
          </div>
          <div>
            <h3 className="font-display text-lg font-bold text-[#153057]">
              Aún no hay informes mensuales en {targetStationName}
            </h3>
            <p className="mx-auto mt-1.5 max-w-xl text-sm text-[#5B708F] leading-relaxed">
              Usa el botón <strong>Introducir datos</strong> en la parte superior derecha para cargar
              el informe mensual en formato DOCX de esta emisora.
            </p>
          </div>
        </SurfaceCard>
      </div>
    );
  }

  const periodRangeLabel = getPeriodRangeLabel(
    granularity,
    selectedYear,
    selectedMonth,
    selectedQuarter,
    selectedSemester
  );
  const scopeLabel = isAllStationsSelected
    ? 'Alcance provincial · Todas las emisoras (6 emisoras)'
    : targetStationName;

  const reportTypeLabel: ReportPeriodTypeLabel =
    granularity === 'month'
      ? 'Mensual'
      : granularity === 'quarter'
      ? 'Trimestral'
      : granularity === 'semester'
      ? 'Semestral'
      : 'Anual';

  const hasExportableData = Boolean(
    (isConsolidatedView && consolidatedResult) || (!isConsolidatedView && singleEditableReport)
  );

  const buildDocxInput = (): GeneralStatsDocxInput | null => {
    if (!hasExportableData) return null;

    const entityName = isAllStationsSelected ? PROVINCIAL_SCOPE_LABEL : targetStationName;
    const coverageText = `Informes incluidos: ${stationCoverage.totalLoaded} de ${stationCoverage.totalExpected}${
      stationCoverage.totalMissing === 0 ? ' (cobertura completa)' : ''
    }`;

    let missingText: string | undefined;
    if (stationCoverage.totalMissing > 0) {
      if (isAllStationsSelected) {
        const missingLines = stationCoverage.details
          .filter((d) => !d.complete)
          .map((d) =>
            granularity === 'month'
              ? d.station
              : `${d.station} (${d.missingMonths.map((m) => MONTH_SHORT_ES[m - 1]).join(', ')})`
          );
        if (missingLines.length > 0) {
          missingText = `Faltantes: ${missingLines.join(' · ')}`;
        }
      } else {
        const missingMonths = stationCoverage.details[0]?.missingMonths || [];
        if (missingMonths.length > 0) {
          missingText = `Meses faltantes: ${missingMonths
            .map((m) => MONTH_LABELS_ES[m - 1])
            .join(', ')}`;
        }
      }
    }

    const activeZones = isConsolidatedView
      ? consolidatedResult!.zones
      : reconciledMonthlyZones
      ? reconciledMonthlyZones.zones
      : singleEditableReport!.zones;
    const activeWorks = isConsolidatedView
      ? consolidatedResult!.topWorks
      : singleEditableReport!.topWorks;
    const activeAuthors = isConsolidatedView
      ? consolidatedResult!.topAuthors
      : singleEditableReport!.topAuthors;
    const activeInterpreters = isConsolidatedView
      ? consolidatedResult!.topInterpreters
      : singleEditableReport!.topInterpreters;
    const activeGenres = isConsolidatedView
      ? consolidatedResult!.topGenres
      : singleEditableReport!.topGenres;

    return {
      reportTypeLabel,
      isProvincial: isAllStationsSelected,
      entityName,
      province: 'GRANMA',
      periodLabel: periodRangeLabel,
      coverageText,
      missingText,
      zones: activeZones,
      topWorks: activeWorks,
      topAuthors: activeAuthors,
      topInterpreters: activeInterpreters,
      topGenres: activeGenres,
      consolidatedMeta: isConsolidatedView ? consolidatedResult!.meta : null,
      signatures: {
        programmingChiefName: validationConfig?.programmingChiefName || '',
        programmingChiefRole:
          validationConfig?.programmingChiefRole || DEFAULT_PROGRAMMING_CHIEF_ROLE,
        specialistName: validationConfig?.specialistName || '',
        specialistRole: validationConfig?.specialistRole || DEFAULT_SPECIALIST_ROLE,
      },
    };
  };

  const handleDownloadWord = async () => {
    const input = buildDocxInput();
    if (!input) return;
    setExportingWord(true);
    try {
      const { blob, filename } = await generateGeneralStatsDocxBlob(input);
      triggerBlobDownload(blob, filename);
      const missingSignatures =
        !input.signatures.programmingChiefName.trim() ||
        !input.signatures.specialistName.trim();
      showToast({
        title: 'Documento Word descargado',
        description: missingSignatures
          ? `${filename}. Puedes completar los nombres de firma en Datos de validación.`
          : filename,
        variant: 'success',
      });
    } catch (err) {
      showToast({
        title: 'No se pudo generar el Word',
        description: err instanceof Error ? err.message : 'Error inesperado.',
        variant: 'error',
      });
    } finally {
      setExportingWord(false);
    }
  };

  const handleShareWhatsApp = async () => {
    const input = buildDocxInput();
    if (!input) return;
    setSharingWhatsApp(true);
    try {
      const result = await shareGeneralStatsDocxViaWhatsApp(input);
      if (result.method === 'native') {
        showToast({
          title: 'Informe compartido',
          description: `Se abrió el menú para enviar "${result.filename}".`,
          variant: 'success',
        });
      } else if (result.method === 'fallback') {
        setWhatsAppModal(result);
      }
    } catch (err) {
      showToast({
        title: 'No se pudo compartir',
        description: err instanceof Error ? err.message : 'Error inesperado.',
        variant: 'error',
      });
    } finally {
      setSharingWhatsApp(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Period Selector & Actions (NO duplicated station selectors or Introducir datos) */}
      <SurfaceCard className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5B708F]">
            <Calendar className="h-4 w-4 text-[#25589D]" />
            Período:
          </span>

          <select
            value={granularity}
            disabled={isEditing}
            aria-label="Tipo de período"
            onChange={(e) => {
              setGranularity(e.target.value as PeriodGranularity);
              setIsEditing(false);
              setDraft(null);
            }}
            className="h-9 rounded-lg border border-[#D4DFEE] bg-[#FAFBFD] px-3 text-xs font-semibold text-[#153057] disabled:opacity-60"
          >
            <option value="month">Mes</option>
            <option value="quarter">Trimestre</option>
            <option value="semester">Semestre</option>
            <option value="year">Año completo</option>
          </select>

          <select
            value={selectedYear}
            disabled={isEditing}
            aria-label="Año"
            onChange={(e) => {
              const yr = Number(e.target.value);
              setSelectedYear(yr);
              const firstInYear = reports.find((r) => r.year === yr);
              if (firstInYear) {
                setSelectedMonth(firstInYear.month);
              }
              setIsEditing(false);
              setDraft(null);
            }}
            className="h-9 rounded-lg border border-[#D4DFEE] bg-[#FAFBFD] px-3 text-xs font-semibold text-[#153057] disabled:opacity-60"
          >
            {(availableYears.length > 0 ? availableYears : [selectedYear]).map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </select>

          {granularity === 'month' && (
            <select
              value={selectedMonth}
              disabled={isEditing}
              aria-label="Mes"
              onChange={(e) => {
                setSelectedMonth(Number(e.target.value));
                setIsEditing(false);
                setDraft(null);
              }}
              className="h-9 rounded-lg border border-[#D4DFEE] bg-[#FAFBFD] px-3 text-xs font-semibold text-[#153057] disabled:opacity-60"
            >
              {MONTH_LABELS_ES.map((label, idx) => {
                const m = idx + 1;
                const hasData = monthsWithDataInYear.has(m);
                return (
                  <option key={m} value={m}>
                    {label}
                    {hasData ? '' : ' (sin datos)'}
                  </option>
                );
              })}
            </select>
          )}

          {granularity === 'quarter' && (
            <select
              value={selectedQuarter}
              disabled={isEditing}
              aria-label="Trimestre"
              onChange={(e) => setSelectedQuarter(Number(e.target.value))}
              className="h-9 rounded-lg border border-[#D4DFEE] bg-[#FAFBFD] px-3 text-xs font-semibold text-[#153057] disabled:opacity-60"
            >
              {QUARTER_OPTIONS.map((q) => (
                <option key={q.value} value={q.value}>
                  {q.label}
                </option>
              ))}
            </select>
          )}

          {granularity === 'semester' && (
            <select
              value={selectedSemester}
              disabled={isEditing}
              aria-label="Semestre"
              onChange={(e) => setSelectedSemester(Number(e.target.value))}
              className="h-9 rounded-lg border border-[#D4DFEE] bg-[#FAFBFD] px-3 text-xs font-semibold text-[#153057] disabled:opacity-60"
            >
              {SEMESTER_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          )}

          {singleEditableReport && !isEditing && (
            <>
              {singleEditableReport.syncStatus === 'synced' ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Sincronizado
                </span>
              ) : singleEditableReport.syncStatus === 'pending' ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800">
                  <Clock className="h-3.5 w-3.5" />
                  Pendiente de sinc.
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-md bg-[#FBECEC] px-2 py-1 text-[11px] font-semibold text-[#A33737]">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Error al sincronizar
                </span>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isEditing ? (
            <>
              <RBButton
                variant="secondary"
                size="sm"
                onClick={() => {
                  setDraft((prev) =>
                    prev ? { ...prev, zones: reconcileZoneRows(prev.zones).zones } : prev
                  );
                }}
                disabled={savingDraft}
              >
                <Calculator className="h-3.5 w-3.5" />
                Recalcular zonas y %
              </RBButton>
              <RBButton
                variant="secondary"
                size="sm"
                onClick={cancelEditing}
                disabled={savingDraft}
              >
                <X className="h-3.5 w-3.5" />
                Cancelar
              </RBButton>
              <RBButton
                variant="primary"
                size="sm"
                onClick={() => void handleSaveDraft()}
                disabled={savingDraft || draftErrors.length > 0}
              >
                {savingDraft ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Guardar cambios
              </RBButton>
            </>
          ) : (
            <>
              {hasExportableData && (
                <>
                  <RBButton
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleDownloadWord()}
                    disabled={exportingWord || sharingWhatsApp}
                  >
                    {exportingWord ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <FileDown className="h-3.5 w-3.5 text-[#25589D]" />
                    )}
                    Descargar Word
                  </RBButton>
                  <RBButton
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleShareWhatsApp()}
                    disabled={sharingWhatsApp || exportingWord}
                    className="border-emerald-200 text-emerald-800 hover:bg-emerald-50"
                  >
                    {sharingWhatsApp ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Share2 className="h-3.5 w-3.5 text-emerald-700" />
                    )}
                    WhatsApp
                  </RBButton>
                </>
              )}
              {singleEditableReport && (
                <RBButton
                  variant="secondary"
                  size="sm"
                  onClick={() => startEditing(singleEditableReport)}
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Editar datos
                </RBButton>
              )}
              {workspaceMode === 'specialist' && singleEditableReport && (
                <RBButton
                  variant="secondary"
                  size="sm"
                  onClick={() => setDeleteTarget(singleEditableReport)}
                  className="border-[#EBCACA] text-[#A33737] hover:bg-[#FDF2F2]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Eliminar mes
                </RBButton>
              )}
              <RBButton
                variant="secondary"
                size="sm"
                onClick={() => void loadReports()}
                disabled={loading}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                Actualizar
              </RBButton>
            </>
          )}
        </div>
      </SurfaceCard>

      {isEditing && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs flex items-center gap-2 ${
            draftErrors.length > 0
              ? 'border-[#E5BEBE] bg-[#FDF4F4] text-[#822828]'
              : 'border-[#B9CDE9] bg-[#ECF3FC] text-[#1B3F72]'
          }`}
        >
          {draftErrors.length > 0 ? (
            <>
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#A33737]" />
              <span>
                Hay <strong>{draftErrors.length}</strong> valor(es) numérico(s) inválido(s). Corrige
                las celdas resaltadas en rojo para guardar.
              </span>
            </>
          ) : (
            <>
              <Edit3 className="h-4 w-4 shrink-0 text-[#25589D]" />
              <span>
                Modo edición activo: puedes modificar cualquier texto o número en las cinco tablas y
                pulsar <strong>Guardar cambios</strong>.
              </span>
            </>
          )}
        </div>
      )}

      <BayamoConflictsBanner
        workspaceMode={workspaceMode}
        entityType="general_report"
        entityKey={singleEditableReport?.reportKey}
        onResolved={() => void loadReports()}
      />

      {/* Coverage summary banner: Period + Scope (Emisora o Provincial) + Missing reports */}
      <SurfaceCard className="p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {isAllStationsSelected ? (
              <Layers className="h-4 w-4 text-[#25589D]" />
            ) : (
              <Radio className="h-4 w-4 text-[#25589D]" />
            )}
            <span className="font-display font-bold text-[#153057]">{scopeLabel}</span>
            <span className="text-[#96A6BD]">·</span>
            <span className="font-semibold text-[#25589D]">{periodRangeLabel}</span>
          </div>

          <span
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
              stationCoverage.totalLoaded === 0
                ? 'bg-[#FBECEC] text-[#A33737]'
                : stationCoverage.totalMissing === 0
                ? 'bg-emerald-50 text-emerald-700'
                : 'border border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            {isConsolidatedView ? (
              stationCoverage.totalLoaded === 0 ? (
                <>
                  <AlertTriangle className="h-3 w-3" />
                  Sin informes en el período
                </>
              ) : stationCoverage.totalMissing === 0 ? (
                <>
                  <CheckCircle2 className="h-3 w-3" />
                  Consolidado completo
                </>
              ) : (
                <>
                  <Clock className="h-3 w-3" />
                  Consolidado parcial ({stationCoverage.totalLoaded}/{stationCoverage.totalExpected})
                </>
              )
            ) : stationCoverage.totalMissing === 0 ? (
              <>
                <CheckCircle2 className="h-3 w-3" />
                Informe cargado
              </>
            ) : (
              <>
                <AlertTriangle className="h-3 w-3" />
                Informe faltante
              </>
            )}
          </span>
        </div>

        <div className="text-xs text-[#5B708F] space-y-1.5">
          <p>
            Informes cargados:{' '}
            <strong className="text-[#153057]">
              {stationCoverage.totalLoaded} de {stationCoverage.totalExpected}
            </strong>
            {stationCoverage.totalMissing === 0
              ? ' · Cobertura completa para el período seleccionado.'
              : ` · Faltan ${stationCoverage.totalMissing} ${
                  stationCoverage.totalMissing === 1 ? 'informe' : 'informes'
                }.`}
          </p>

          {!isAllStationsSelected && granularity !== 'month' && (
            <p>
              {stationCoverage.details[0]?.missingMonths.length === 0 ? (
                <span className="text-emerald-700 font-medium">
                  Todos los meses del período están cargados.
                </span>
              ) : (
                <>
                  Meses faltantes:{' '}
                  <strong className="text-[#A33737]">
                    {(stationCoverage.details[0]?.missingMonths || [])
                      .map((m) => MONTH_LABELS_ES[m - 1])
                      .join(', ')}
                  </strong>
                  .
                </>
              )}
            </p>
          )}

          {isAllStationsSelected && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 pt-1">
              {stationCoverage.details.map((d) => (
                <div
                  key={d.station}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                    d.complete
                      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800'
                      : 'border-[#E4EBF5] bg-[#FAFBFD] text-[#4B6384]'
                  }`}
                >
                  <span className="font-semibold truncate">{d.station}</span>
                  <span className="shrink-0 font-medium">
                    {d.complete
                      ? 'Completo'
                      : granularity === 'month'
                      ? 'Falta'
                      : `Faltan: ${d.missingMonths.map((m) => MONTH_SHORT_ES[m - 1]).join(', ')}`}
                  </span>
                </div>
              ))}
            </div>
          )}

          {consolidatedResult && (
            <div className="rounded-lg border border-[#DCE6F5] bg-[#F7FAFE] px-3 py-2 text-[11px] text-[#3B5578] leading-relaxed">
              <strong>Ranking Top 5 según los datos reportados:</strong> selecciona los cinco
              principales por frecuencia acumulada, cantidad reportada y consistencia en el período
              sobre los <strong>{consolidatedResult.reportsIncluded}</strong>{' '}
              {consolidatedResult.reportsIncluded === 1 ? 'informe incluido' : 'informes incluidos'}.
              Que un elemento no figure en un mes no significa cero difusiones.
            </div>
          )}

          {activeZoneAdjustments.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-[11px] text-amber-900 space-y-0.5">
              <p className="font-semibold">
                Cuadre automático de zonas extranjeras y porcentajes enteros (100%):
              </p>
              {activeZoneAdjustments.slice(0, 4).map((note, idx) => (
                <p key={idx}>• {note}</p>
              ))}
            </div>
          )}
        </div>
      </SurfaceCard>

      {isConsolidatedView ? (
        consolidatedResult ? (
          <GeneralStatsTables
            zones={consolidatedResult.zones}
            topWorks={consolidatedResult.topWorks}
            topAuthors={consolidatedResult.topAuthors}
            topInterpreters={consolidatedResult.topInterpreters}
            topGenres={consolidatedResult.topGenres}
            consolidatedMeta={consolidatedResult.meta}
          />
        ) : !loading ? (
          <SurfaceCard className="p-8 text-center space-y-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#ECF2FB] text-[#25589D]">
              <Calendar className="h-6 w-6" />
            </div>
            <h3 className="font-display text-base font-bold text-[#153057]">
              Sin informes cargados para {periodRangeLabel}
            </h3>
            <p className="mx-auto max-w-lg text-xs text-[#5B708F] leading-relaxed">
              {isAllStationsSelected
                ? 'Ninguna de las seis emisoras tiene informes guardados en este período. Selecciona otro período o carga los informes mensuales desde cada emisora.'
                : `No hay informes mensuales guardados en ${targetStationName} para este período. Puedes cambiar de período o pulsar Introducir datos arriba a la derecha.`}
            </p>
          </SurfaceCard>
        ) : null
      ) : !loading && filteredReports.length === 0 ? (
        <SurfaceCard className="p-8 text-center space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#ECF2FB] text-[#25589D]">
            <Calendar className="h-6 w-6" />
          </div>
          <h3 className="font-display text-base font-bold text-[#153057]">
            Sin informe en {periodRangeLabel}
          </h3>
          <p className="mx-auto max-w-lg text-xs text-[#5B708F] leading-relaxed">
            No hay informe guardado para este mes en {targetStationName}. Puedes elegir otro mes o
            usar <strong>Introducir datos</strong> en la parte superior derecha.
          </p>
        </SurfaceCard>
      ) : singleEditableReport ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[#5B708F]">
            <span>
              Archivo:{' '}
              <strong className="text-[#153057]">{singleEditableReport.sourceFileName}</strong> ·
              Registrado por @{singleEditableReport.importedByUsername}
            </span>
            <span className="font-mono text-[11px]">
              Actualizado:{' '}
              {new Date(singleEditableReport.updatedAt).toLocaleString('es-ES', {
                dateStyle: 'short',
                timeStyle: 'short',
              })}
            </span>
          </div>

          <GeneralStatsTables
            zones={
              isEditing && draft
                ? draft.zones
                : reconciledMonthlyZones
                ? reconciledMonthlyZones.zones
                : singleEditableReport.zones
            }
            topWorks={(isEditing && draft ? draft : singleEditableReport).topWorks}
            topAuthors={(isEditing && draft ? draft : singleEditableReport).topAuthors}
            topInterpreters={
              (isEditing && draft ? draft : singleEditableReport).topInterpreters
            }
            topGenres={(isEditing && draft ? draft : singleEditableReport).topGenres}
            invalidRawCells={invalidRawCells}
            highlightMissing={isEditing}
            editable={isEditing && !savingDraft}
            onEditZoneText={(index, field, value) =>
              setDraft((prev) =>
                prev
                  ? {
                      ...prev,
                      zones: prev.zones.map((r, i) =>
                        i === index ? { ...r, [field]: value } : r
                      ),
                    }
                  : prev
              )
            }
            onEditZoneNumber={(index, field, rawValue) => {
              const { value, invalidRaw } = parseEditableNumber(rawValue);
              updateRawInvalid(`zones:${index}:${field}`, invalidRaw);
              setDraft((prev) =>
                prev
                  ? {
                      ...prev,
                      zones: prev.zones.map((r, i) =>
                        i === index ? { ...r, [field]: value } : r
                      ),
                    }
                  : prev
              );
            }}
            onEditWorkText={(index, field, value) =>
              setDraft((prev) =>
                prev
                  ? {
                      ...prev,
                      topWorks: prev.topWorks.map((r, i) =>
                        i === index ? { ...r, [field]: value } : r
                      ),
                    }
                  : prev
              )
            }
            onEditWorkNumber={(index, field, rawValue) => {
              const { value, invalidRaw } = parseEditableNumber(rawValue);
              updateRawInvalid(`topWorks:${index}:${field}`, invalidRaw);
              setDraft((prev) =>
                prev
                  ? {
                      ...prev,
                      topWorks: prev.topWorks.map((r, i) =>
                        i === index ? { ...r, [field]: value } : r
                      ),
                    }
                  : prev
              );
            }}
            onEditAuthorText={(index, field, value) =>
              setDraft((prev) =>
                prev
                  ? {
                      ...prev,
                      topAuthors: prev.topAuthors.map((r, i) =>
                        i === index ? { ...r, [field]: value } : r
                      ),
                    }
                  : prev
              )
            }
            onEditAuthorNumber={(index, field, rawValue) => {
              const { value, invalidRaw } = parseEditableNumber(rawValue);
              updateRawInvalid(`topAuthors:${index}:${field}`, invalidRaw);
              setDraft((prev) =>
                prev
                  ? {
                      ...prev,
                      topAuthors: prev.topAuthors.map((r, i) =>
                        i === index ? { ...r, [field]: value } : r
                      ),
                    }
                  : prev
              );
            }}
            onEditInterpreterText={(index, field, value) =>
              setDraft((prev) =>
                prev
                  ? {
                      ...prev,
                      topInterpreters: prev.topInterpreters.map((r, i) =>
                        i === index ? { ...r, [field]: value } : r
                      ),
                    }
                  : prev
              )
            }
            onEditInterpreterNumber={(index, field, rawValue) => {
              const { value, invalidRaw } = parseEditableNumber(rawValue);
              updateRawInvalid(`topInterpreters:${index}:${field}`, invalidRaw);
              setDraft((prev) =>
                prev
                  ? {
                      ...prev,
                      topInterpreters: prev.topInterpreters.map((r, i) =>
                        i === index ? { ...r, [field]: value } : r
                      ),
                    }
                  : prev
              );
            }}
            onEditGenreText={(index, field, value) =>
              setDraft((prev) =>
                prev
                  ? {
                      ...prev,
                      topGenres: prev.topGenres.map((r, i) =>
                        i === index ? { ...r, [field]: value } : r
                      ),
                    }
                  : prev
              )
            }
            onEditGenreNumber={(index, field, rawValue) => {
              const { value, invalidRaw } = parseEditableNumber(rawValue);
              updateRawInvalid(`topGenres:${index}:${field}`, invalidRaw);
              setDraft((prev) =>
                prev
                  ? {
                      ...prev,
                      topGenres: prev.topGenres.map((r, i) =>
                        i === index ? { ...r, [field]: value } : r
                      ),
                    }
                  : prev
              );
            }}
          />
        </>
      ) : null}

      {/* Specialist-only Delete Confirmation Modal */}
      {deleteTarget && workspaceMode === 'specialist' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2342]/60 p-4 backdrop-blur-xs"
          onClick={() => !deleting && setDeleteTarget(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#DCE4EF] bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 bg-[#A33737] px-5 py-4 text-white">
              <div>
                <h3 className="font-display text-base font-bold">Eliminar datos del mes</h3>
                <p className="text-xs text-red-100 mt-0.5">
                  Acción exclusiva del modo Especialista
                </p>
              </div>
              <button
                type="button"
                onClick={() => !deleting && setDeleteTarget(null)}
                aria-label="Cerrar"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-sm text-[#314A6E]">
              <p className="leading-relaxed">
                ¿Deseas eliminar definitivamente el informe de{' '}
                <strong>{deleteTarget.stationName}</strong> correspondiente a{' '}
                <strong>{formatMonthYearEs(deleteTarget.month, deleteTarget.year)}</strong>?
              </p>
              <p className="text-xs text-[#6E809B]">
                Se limpiará tanto en este dispositivo como en la nube (si estás sin conexión, se
                eliminará automáticamente al reconectar).
              </p>
              <div className="flex justify-end gap-2 pt-1">
                <RBButton
                  variant="secondary"
                  size="sm"
                  disabled={deleting}
                  onClick={() => setDeleteTarget(null)}
                >
                  Cancelar
                </RBButton>
                <RBButton
                  variant="primary"
                  size="sm"
                  disabled={deleting}
                  onClick={() => void handleConfirmDelete()}
                  className="bg-[#A33737] hover:bg-[#8A2C2C]"
                >
                  {deleting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}
                  Sí, eliminar mes
                </RBButton>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Desktop WhatsApp Share Fallback Modal (safe anchor link, no window.open) */}
      {whatsAppModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2342]/60 p-4 backdrop-blur-xs"
          onClick={() => setWhatsAppModal(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#DCE4EF] bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 bg-[#1E4178] px-5 py-4 text-white">
              <div>
                <h3 className="font-display text-base font-bold">Compartir por WhatsApp</h3>
                <p className="text-xs text-blue-100 mt-0.5">
                  Documento descargado listo para adjuntar
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWhatsAppModal(null)}
                aria-label="Cerrar"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs text-[#314A6E]">
              <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-emerald-900">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" />
                <div>
                  <p className="font-bold">Archivo Word descargado</p>
                  <p className="font-mono text-[11px] break-all mt-0.5">
                    {whatsAppModal.filename}
                  </p>
                </div>
              </div>

              <div>
                <p className="font-semibold text-[#153057] mb-1">
                  Resumen preparado{whatsAppModal.copiedToClipboard ? ' (copiado al portapapeles)' : ''}:
                </p>
                <pre className="whitespace-pre-wrap rounded-xl border border-[#DCE4EF] bg-[#FAFBFD] p-3 font-sans text-[11px] leading-relaxed text-[#314A6E]">
                  {whatsAppModal.summaryText}
                </pre>
              </div>

              <p className="text-[11px] text-[#5B708F] leading-relaxed">
                En este navegador no es posible adjuntar el archivo directamente. Abre WhatsApp,
                elige el destinatario o grupo y adjunta el archivo <strong>.docx</strong> recién
                descargado.
              </p>

              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <RBButton
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    if (navigator.clipboard?.writeText) {
                      void navigator.clipboard.writeText(whatsAppModal.summaryText).then(() => {
                        showToast({
                          title: 'Texto copiado',
                          description: 'El resumen se copió al portapapeles.',
                          variant: 'success',
                        });
                      });
                    }
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copiar texto
                </RBButton>
                <a
                  href={whatsAppModal.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setWhatsAppModal(null)}
                  className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Abrir WhatsApp
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
