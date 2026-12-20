import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  FileUp,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { resolveOfficialStation } from '../../../../convex/lib/stations';
import { fieldClassName, RBButton } from '../../../core/components/ui';
import { useToast } from '../../../core/components/ToastProvider';
import { useAuth } from '../../../core/context/AuthContext';
import { parseGeneralStatsDocx } from '../services/docxGeneralParser';
import {
  buildGeneralReportKey,
  checkExistingGeneralReportsBatch,
  saveGeneralStatsReportsBatchOfflineFirst,
  type BatchSaveGeneralReportInput,
  type ExistingReportMatchInfo,
} from '../services/generalStatsStore';
import {
  parseEditableNumber,
  recomputeTableIssues,
} from '../services/generalStatsValidation';
import {
  formatMonthYearEs,
  MONTH_LABELS_ES,
  TABLE_LABELS_ES,
  type ImportIssue,
  type ParsedGeneralStatsDocx,
  type RawCellTextMap,
} from '../types';
import { GeneralStatsTables } from './GeneralStatsTables';

interface GeneralStatsImportModalProps {
  open: boolean;
  onClose: () => void;
  targetStationName: string;
  workspaceMode: 'user' | 'specialist';
  onSaved: (reportKey: string, savedStationName: string) => void;
}

interface ImportDocxItem {
  id: string;
  fileName: string;
  parsing: boolean;
  parseError: string | null;
  parsed: ParsedGeneralStatsDocx | null;
  metadataIssues: ImportIssue[];
  invalidRawCells: RawCellTextMap;
  monthOverride: string;
  yearOverride: string;
  include: boolean;
}

interface AnalyzedItem {
  item: ImportDocxItem;
  effectiveMonth: number | null;
  effectiveYear: number | null;
  stationMismatch: boolean;
  isBlockedForUser: boolean;
  isRedirectForSpecialist: boolean;
  effectiveTargetStation: string;
  reportKey: string | null;
  liveIssues: ImportIssue[];
  tableErrors: ImportIssue[];
  warnings: ImportIssue[];
  hasAnyTableRows: boolean;
  isReadyBase: boolean;
  existingMatch: ExistingReportMatchInfo | null;
  duplicateInBatch: boolean;
}

function createItemId(index: number, fileName: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${index}-${fileName}`;
}

export const GeneralStatsImportModal: React.FC<GeneralStatsImportModalProps> = ({
  open,
  onClose,
  targetStationName,
  workspaceMode,
  onSaved,
}) => {
  const { user, sessionToken } = useAuth();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [items, setItems] = useState<ImportDocxItem[]>([]);
  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const [existingMatches, setExistingMatches] = useState<Map<string, ExistingReportMatchInfo>>(
    () => new Map()
  );
  const [existingPolicy, setExistingPolicy] = useState<'skip' | 'overwrite'>('skip');
  const [saving, setSaving] = useState(false);
  const [singleReplacePrompt, setSingleReplacePrompt] = useState<ExistingReportMatchInfo | null>(
    null
  );
  const [showAllIssues, setShowAllIssues] = useState(false);

  const canonicalTargetStation =
    resolveOfficialStation(targetStationName) || targetStationName;

  const isParsingAny = items.some((it) => it.parsing);

  // Key signature for checking existing reports whenever parsed months/years/stations change
  const lookupRequests = useMemo(() => {
    const out: Array<{ stationName: string; year: number; month: number }> = [];
    const seen = new Set<string>();
    for (const item of items) {
      if (!item.parsed) continue;
      const effMonth =
        item.parsed.detectedMonth ??
        (() => {
          const n = Number.parseInt(item.monthOverride, 10);
          return Number.isFinite(n) && n >= 1 && n <= 12 ? n : null;
        })();
      const effYear =
        item.parsed.detectedYear ??
        (() => {
          const n = Number.parseInt(item.yearOverride, 10);
          return Number.isFinite(n) && n >= 2000 && n <= 2100 ? n : null;
        })();
      if (!effMonth || !effYear) continue;
      const mismatch = Boolean(
        item.parsed.detectedStationName &&
          item.parsed.detectedStationName !== canonicalTargetStation
      );
      if (workspaceMode === 'user' && mismatch) continue;
      const effStation =
        workspaceMode === 'specialist' && mismatch && item.parsed.detectedStationName
          ? item.parsed.detectedStationName
          : canonicalTargetStation;
      const key = buildGeneralReportKey(effStation, effYear, effMonth);
      if (!seen.has(key)) {
        seen.add(key);
        out.push({ stationName: effStation, year: effYear, month: effMonth });
      }
    }
    return out;
  }, [items, canonicalTargetStation, workspaceMode]);

  const lookupSignature = useMemo(
    () =>
      lookupRequests
        .map((r) => `${r.stationName}:${r.year}:${r.month}`)
        .sort()
        .join('|'),
    [lookupRequests]
  );

  useEffect(() => {
    if (!open || lookupRequests.length === 0) {
      setExistingMatches(new Map());
      return;
    }
    let cancelled = false;
    void checkExistingGeneralReportsBatch({
      sessionToken,
      mode: workspaceMode,
      items: lookupRequests,
    }).then((map) => {
      if (!cancelled) {
        setExistingMatches(map);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, lookupSignature, sessionToken, workspaceMode, lookupRequests]);

  const analyzedItems: AnalyzedItem[] = useMemo(() => {
    // First pass: resolve period & reportKey per item so we can detect in-batch duplicates accurately
    const keyCounts = new Map<string, number>();

    const prelim = items.map((item) => {
      const effectiveMonth =
        item.parsed?.detectedMonth ??
        (() => {
          const n = Number.parseInt(item.monthOverride, 10);
          return Number.isFinite(n) && n >= 1 && n <= 12 ? n : null;
        })();
      const effectiveYear =
        item.parsed?.detectedYear ??
        (() => {
          const n = Number.parseInt(item.yearOverride, 10);
          return Number.isFinite(n) && n >= 2000 && n <= 2100 ? n : null;
        })();

      const stationMismatch = Boolean(
        item.parsed?.detectedStationName &&
          item.parsed.detectedStationName !== canonicalTargetStation
      );
      const isBlockedForUser = workspaceMode === 'user' && stationMismatch;
      const isRedirectForSpecialist = workspaceMode === 'specialist' && stationMismatch;
      const effectiveTargetStation =
        isRedirectForSpecialist && item.parsed?.detectedStationName
          ? item.parsed.detectedStationName
          : canonicalTargetStation;

      const reportKey =
        item.parsed && effectiveMonth && effectiveYear && !isBlockedForUser
          ? buildGeneralReportKey(effectiveTargetStation, effectiveYear, effectiveMonth)
          : null;

      if (reportKey && item.include) {
        keyCounts.set(reportKey, (keyCounts.get(reportKey) || 0) + 1);
      }

      const activeMetaIssues = item.metadataIssues.filter((i) => {
        if (i.field === 'month' && effectiveMonth !== null) return false;
        if (i.field === 'year' && effectiveYear !== null) return false;
        return true;
      });

      const liveIssues = item.parsed
        ? recomputeTableIssues({
            zones: item.parsed.zones,
            topWorks: item.parsed.topWorks,
            topAuthors: item.parsed.topAuthors,
            topInterpreters: item.parsed.topInterpreters,
            topGenres: item.parsed.topGenres,
            invalidRawCells: item.invalidRawCells,
            metadataIssues: activeMetaIssues,
          })
        : [];

      const tableErrors = liveIssues.filter(
        (i) => i.severity === 'error' && i.section !== 'metadata'
      );
      const warnings = liveIssues.filter((i) => i.severity === 'warning');
      const hasAnyTableRows = item.parsed
        ? item.parsed.zones.length +
            item.parsed.topWorks.length +
            item.parsed.topAuthors.length +
            item.parsed.topInterpreters.length +
            item.parsed.topGenres.length >
          0
        : false;

      const isReadyBase =
        Boolean(item.parsed) &&
        !item.parseError &&
        !isBlockedForUser &&
        effectiveMonth !== null &&
        effectiveYear !== null &&
        hasAnyTableRows &&
        tableErrors.length === 0;

      return {
        item,
        effectiveMonth,
        effectiveYear,
        stationMismatch,
        isBlockedForUser,
        isRedirectForSpecialist,
        effectiveTargetStation,
        reportKey,
        liveIssues,
        tableErrors,
        warnings,
        hasAnyTableRows,
        isReadyBase,
      };
    });

    return prelim.map((entry) => ({
      ...entry,
      existingMatch: entry.reportKey ? existingMatches.get(entry.reportKey) || null : null,
      duplicateInBatch: Boolean(
        entry.reportKey && entry.item.include && (keyCounts.get(entry.reportKey) || 0) > 1
      ),
    }));
  }, [items, canonicalTargetStation, workspaceMode, existingMatches]);

  // Order batch cards chronologically when multiple reports are loaded
  const sortedAnalyzedItems = useMemo(() => {
    if (analyzedItems.length <= 1) return analyzedItems;
    return [...analyzedItems].sort((a, b) => {
      const ya = a.effectiveYear ?? 9999;
      const yb = b.effectiveYear ?? 9999;
      if (ya !== yb) return ya - yb;
      const ma = a.effectiveMonth ?? 99;
      const mb = b.effectiveMonth ?? 99;
      if (ma !== mb) return ma - mb;
      return a.item.fileName.localeCompare(b.item.fileName, 'es');
    });
  }, [analyzedItems]);

  const activeAnalyzed = useMemo(() => {
    if (analyzedItems.length === 0) return null;
    return (
      analyzedItems.find((a) => a.item.id === activeItemId) ||
      sortedAnalyzedItems[0] ||
      analyzedItems[0]
    );
  }, [analyzedItems, sortedAnalyzedItems, activeItemId]);

  const batchStats = useMemo(() => {
    const included = analyzedItems.filter((a) => a.item.include);
    const duplicates = included.filter((a) => a.duplicateInBatch);
    const blockedOrInvalid = included.filter(
      (a) => !a.item.parsing && !a.isReadyBase
    );
    const ready = included.filter((a) => a.isReadyBase && !a.duplicateInBatch);
    const existingCount = ready.filter((a) => Boolean(a.existingMatch)).length;
    const toSave =
      items.length === 1
        ? ready
        : existingPolicy === 'skip'
        ? ready.filter((a) => !a.existingMatch)
        : ready;

    return {
      totalCount: analyzedItems.length,
      includedCount: included.length,
      duplicateCount: duplicates.length,
      blockedOrInvalidCount: blockedOrInvalid.length,
      readyCount: ready.length,
      existingCount,
      toSave,
    };
  }, [analyzedItems, items.length, existingPolicy]);

  if (!open) return null;

  const resetModal = () => {
    setItems([]);
    setActiveItemId(null);
    setExistingMatches(new Map());
    setExistingPolicy('skip');
    setSingleReplacePrompt(null);
    setShowAllIssues(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleClose = () => {
    if (saving || isParsingAny) return;
    resetModal();
    onClose();
  };

  const handleFilesSelected = async (fileList: FileList | null, append = false) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);

    const newPlaceholders: ImportDocxItem[] = files.map((file, idx) => ({
      id: createItemId(idx, file.name),
      fileName: file.name,
      parsing: true,
      parseError: null,
      parsed: null,
      metadataIssues: [],
      invalidRawCells: {},
      monthOverride: '',
      yearOverride: '',
      include: true,
    }));

    setSingleReplacePrompt(null);
    setShowAllIssues(false);
    setItems((prev) => (append ? [...prev, ...newPlaceholders] : newPlaceholders));
    setActiveItemId((prevId) =>
      append && prevId ? prevId : newPlaceholders[0]?.id || null
    );

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }

    // Parse each DOCX strictly sequentially and isolated per placeholder ID to guarantee zero cross-contamination
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      const targetId = newPlaceholders[i].id;
      try {
        const result = await parseGeneralStatsDocx(file);
        setItems((prev) =>
          prev.map((it) =>
            it.id === targetId
              ? {
                  ...it,
                  parsing: false,
                  parseError: null,
                  parsed: result,
                  metadataIssues: result.issues.filter((iss) => iss.section === 'metadata'),
                  invalidRawCells: { ...result.invalidRawCells },
                }
              : it
          )
        );
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'No se pudo leer el archivo DOCX.';
        setItems((prev) =>
          prev.map((it) =>
            it.id === targetId
              ? {
                  ...it,
                  parsing: false,
                  parseError: msg,
                  parsed: null,
                }
              : it
          )
        );
      }
    }
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const next = prev.filter((it) => it.id !== id);
      if (activeItemId === id) {
        setActiveItemId(next[0]?.id || null);
      }
      return next;
    });
    setSingleReplacePrompt(null);
  };

  const updateItemById = (
    id: string,
    updater: (prev: ImportDocxItem) => ImportDocxItem
  ) => {
    setItems((prev) => prev.map((it) => (it.id === id ? updater(it) : it)));
  };

  const updateRawInvalid = (itemId: string, key: string, invalidRaw: string | null) => {
    updateItemById(itemId, (it) => {
      const next = { ...it.invalidRawCells };
      if (invalidRaw) next[key] = invalidRaw;
      else delete next[key];
      return { ...it, invalidRawCells: next };
    });
  };

  const executeBatchSave = async (
    entriesToSave: AnalyzedItem[],
    confirmReplaceFlag: boolean
  ) => {
    if (!user || entriesToSave.length === 0) return;

    const batchPayload: BatchSaveGeneralReportInput[] = [];
    const targetStations = new Set<string>();

    for (const entry of entriesToSave) {
      if (!entry.item.parsed || !entry.effectiveMonth || !entry.effectiveYear) continue;
      targetStations.add(entry.effectiveTargetStation);
      batchPayload.push({
        stationName: entry.effectiveTargetStation,
        month: entry.effectiveMonth,
        year: entry.effectiveYear,
        sourceFileName: entry.item.parsed.sourceFileName,
        zones: entry.item.parsed.zones,
        topWorks: entry.item.parsed.topWorks,
        topAuthors: entry.item.parsed.topAuthors,
        topInterpreters: entry.item.parsed.topInterpreters,
        topGenres: entry.item.parsed.topGenres,
        confirmReplace: confirmReplaceFlag || Boolean(entry.existingMatch),
      });
    }

    if (batchPayload.length === 0) return;

    setSaving(true);
    try {
      const res = await saveGeneralStatsReportsBatchOfflineFirst({
        sessionToken,
        mode: workspaceMode,
        importedByUsername: user.username,
        items: batchPayload,
      });

      const firstSaved = res.savedReports[0];
      const singleStationRedirect =
        targetStations.size === 1
          ? Array.from(targetStations)[0]
          : canonicalTargetStation;

      if (res.conflictsDetected > 0) {
        showToast({
          title: 'Hay un conflicto: el Especialista ya actualizó este dato',
          description: `Se conservó el valor oficial del Especialista en ${res.conflictsDetected} ${
            res.conflictsDetected === 1 ? 'campo' : 'campos'
          }. Puedes pulsar "Solicitar resolución" en la vista de Generales.`,
          variant: 'info',
        });
      } else if (res.errorCount > 0) {
        showToast({
          title: `${res.savedReports.length - res.errorCount} guardado(s), ${res.errorCount} con aviso de sincronización`,
          description:
            res.firstError || 'Los archivos quedaron guardados localmente y se reintentarán al conectar.',
          variant: 'error',
        });
      } else if (res.pendingCount === 0) {
        if (res.savedReports.length === 1 && firstSaved) {
          showToast({
            title: confirmReplaceFlag
              ? 'Informe reemplazado y sincronizado'
              : 'Informe guardado y sincronizado',
            description: `${firstSaved.stationName} · ${formatMonthYearEs(firstSaved.month, firstSaved.year)}.`,
            variant: 'success',
          });
        } else {
          showToast({
            title: `${res.syncedCount} informes guardados y sincronizados`,
            description: `Cada mes quedó asignado a su período correspondiente en ${singleStationRedirect}.`,
            variant: 'success',
          });
        }
      } else {
        showToast({
          title:
            res.savedReports.length === 1
              ? 'Guardado localmente (pendiente de sincronización)'
              : `${res.savedReports.length} informes guardados localmente`,
          description:
            'Se enviarán al servidor automáticamente al recuperar conexión.',
          variant: 'info',
        });
      }

      if (firstSaved) {
        onSaved(firstSaved.reportKey, singleStationRedirect);
      }
      resetModal();
      onClose();
    } catch (err) {
      showToast({
        title: 'No se pudieron guardar los informes',
        description: err instanceof Error ? err.message : 'Error inesperado.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveClick = async () => {
    if (saving || isParsingAny) return;
    if (batchStats.duplicateCount > 0) {
      showToast({
        title: 'Meses repetidos en el lote',
        description:
          'Hay más de un archivo asignado al mismo mes y año. Desmarca o corrige el mes repetido antes de guardar.',
        variant: 'error',
      });
      return;
    }

    if (items.length === 1) {
      const single = analyzedItems[0];
      if (!single || !single.isReadyBase) return;
      if (single.existingMatch) {
        setSingleReplacePrompt(single.existingMatch);
        return;
      }
      await executeBatchSave([single], false);
      return;
    }

    if (batchStats.toSave.length === 0) {
      showToast({
        title: 'No hay informes listos para guardar',
        description:
          batchStats.existingCount > 0 && existingPolicy === 'skip'
            ? 'Todos los meses seleccionados ya existen y elegiste omitirlos.'
            : 'Revisa los avisos o selecciona al menos un informe válido.',
        variant: 'info',
      });
      return;
    }

    await executeBatchSave(batchStats.toSave, existingPolicy === 'overwrite');
  };

  const triggerFilePicker = (append: boolean) => {
    if (fileInputRef.current) {
      fileInputRef.current.dataset.append = append ? '1' : '0';
      fileInputRef.current.click();
    }
  };

  const activeItem = activeAnalyzed?.item || null;
  const activeParsed = activeItem?.parsed || null;
  const activeVisibleIssues = activeAnalyzed
    ? showAllIssues
      ? activeAnalyzed.liveIssues
      : activeAnalyzed.liveIssues.slice(0, 6)
    : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2342]/65 p-3 sm:p-5 backdrop-blur-xs"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="flex flex-col w-full max-w-5xl max-h-[92vh] rounded-2xl border border-[#DCE4EF] bg-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 bg-[#1E4178] px-5 py-4 text-white shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
              {items.length > 1 ? (
                <Layers className="h-5 w-5" />
              ) : (
                <FileUp className="h-5 w-5" />
              )}
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold leading-tight">
                Introducir datos · Informes mensuales (DOCX)
              </h2>
              <p className="text-xs text-blue-100 mt-0.5 truncate">
                Emisora destino: <strong>{canonicalTargetStation}</strong> · Selecciona uno o varios meses (hasta 12 informes) en un solo lote
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Cerrar"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-[#FAFBFD]">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            className="hidden"
            onChange={(e) => {
              const append = e.currentTarget.dataset.append === '1';
              void handleFilesSelected(e.target.files, append);
            }}
          />

          {items.length === 0 ? (
            <div className="rounded-2xl border-2 border-dashed border-[#B7C7DF] bg-white p-8 sm:p-10 text-center space-y-3">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ECF2FB] text-[#25589D]">
                <Upload className="h-7 w-7" />
              </div>
              <div>
                <p className="font-display text-base font-bold text-[#153057]">
                  Selecciona uno o varios archivos DOCX de los informes mensuales
                </p>
                <p className="mt-1 text-xs text-[#5B708F] max-w-lg mx-auto leading-relaxed">
                  Puedes escoger desde 1 mes hasta los 12 meses del año a la vez. Cada archivo se
                  lee de forma independiente detectando su emisora, mes, año y las cinco tablas
                  estadísticas sin mezclar datos entre meses.
                </p>
              </div>
              <div className="pt-1">
                <RBButton
                  variant="primary"
                  size="md"
                  onClick={() => triggerFilePicker(false)}
                >
                  <FileUp className="h-4 w-4" />
                  Escoger archivo(s) DOCX
                </RBButton>
              </div>
            </div>
          ) : (
            <>
              {/* Batch Toolbar & Selector when >= 1 files are loaded */}
              <div className="rounded-xl border border-[#DCE4EF] bg-white p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-[#153057]">
                      {items.length === 1
                        ? '1 documento cargado'
                        : `${items.length} documentos en el lote`}
                    </span>
                    {items.length > 1 && (
                      <>
                        <span className="rounded-md bg-[#E6EEF9] px-2 py-0.5 font-semibold text-[#1E4178]">
                          {batchStats.readyCount} listo{batchStats.readyCount === 1 ? '' : 's'}
                        </span>
                        {batchStats.existingCount > 0 && (
                          <span className="rounded-md bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">
                            {batchStats.existingCount} ya existente{batchStats.existingCount === 1 ? '' : 's'}
                          </span>
                        )}
                        {batchStats.duplicateCount > 0 && (
                          <span className="rounded-md bg-[#FBECEC] px-2 py-0.5 font-semibold text-[#A33737]">
                            Mes repetido
                          </span>
                        )}
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <RBButton
                      variant="secondary"
                      size="sm"
                      disabled={saving || isParsingAny}
                      onClick={() => triggerFilePicker(true)}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Agregar más DOCX
                    </RBButton>
                    <RBButton
                      variant="secondary"
                      size="sm"
                      disabled={saving || isParsingAny}
                      onClick={() => triggerFilePicker(false)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Reemplazar selección
                    </RBButton>
                  </div>
                </div>

                {/* Multi-file monthly selector strip */}
                {items.length > 1 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
                    {sortedAnalyzedItems.map((entry) => {
                      const isActive = activeItem?.id === entry.item.id;
                      const periodLabel =
                        entry.effectiveMonth && entry.effectiveYear
                          ? formatMonthYearEs(entry.effectiveMonth, entry.effectiveYear)
                          : 'Período por definir';
                      const rowSummary = entry.item.parsed
                        ? `Z:${entry.item.parsed.zones.length} · O:${entry.item.parsed.topWorks.length} · A:${entry.item.parsed.topAuthors.length} · I:${entry.item.parsed.topInterpreters.length} · G:${entry.item.parsed.topGenres.length}`
                        : '';

                      return (
                        <div
                          key={entry.item.id}
                          onClick={() => {
                            setActiveItemId(entry.item.id);
                            setShowAllIssues(false);
                          }}
                          className={`group relative rounded-xl border p-2.5 text-left transition-colors cursor-pointer ${
                            isActive
                              ? 'border-[#25589D] bg-[#ECF3FC] ring-1 ring-[#25589D]/30'
                              : 'border-[#DCE4EF] bg-[#FAFBFD] hover:bg-[#F2F6FC]'
                          } ${!entry.item.include ? 'opacity-55' : ''}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <label
                              className="flex items-center gap-2 min-w-0 cursor-pointer"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="checkbox"
                                checked={entry.item.include}
                                disabled={saving}
                                onChange={(e) =>
                                  updateItemById(entry.item.id, (it) => ({
                                    ...it,
                                    include: e.target.checked,
                                  }))
                                }
                                className="h-3.5 w-3.5 rounded border-[#B7C7DF] text-[#25589D]"
                              />
                              <span className="text-xs font-bold text-[#153057] truncate">
                                {periodLabel}
                              </span>
                            </label>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                removeItem(entry.item.id);
                              }}
                              disabled={saving}
                              title="Quitar del lote"
                              className="rounded p-0.5 text-[#7E90AC] hover:bg-[#FBECEC] hover:text-[#A33737]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <p className="mt-1 text-[11px] text-[#465B7C] truncate pl-5">
                            {entry.item.fileName}
                          </p>

                          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 pl-5 text-[10px]">
                            {entry.item.parsing ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-[#25589D]">
                                <Loader2 className="h-3 w-3 animate-spin" />
                                Leyendo...
                              </span>
                            ) : entry.item.parseError || entry.isBlockedForUser ? (
                              <span className="font-semibold text-[#A33737]">
                                {entry.isBlockedForUser ? 'Otra emisora' : 'Error de lectura'}
                              </span>
                            ) : entry.duplicateInBatch ? (
                              <span className="font-semibold text-[#A33737]">
                                Duplicado en lote
                              </span>
                            ) : !entry.isReadyBase ? (
                              <span className="font-semibold text-amber-700">
                                Requiere revisión
                              </span>
                            ) : entry.existingMatch ? (
                              <span className="font-semibold text-amber-700">
                                {existingPolicy === 'skip'
                                  ? 'Ya existe (omitir)'
                                  : 'Ya existe (sobrescribir)'}
                              </span>
                            ) : (
                              <span className="font-semibold text-emerald-700">
                                Listo · {entry.effectiveTargetStation.split(' ')[0]}
                              </span>
                            )}
                            {rowSummary && (
                              <span className="font-mono text-[#6E809B]">{rowSummary}</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Batch Overwrite Policy Bar when multiple files have existing months */}
                {items.length > 1 && batchStats.existingCount > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
                      <span>
                        <strong>{batchStats.existingCount}</strong>{' '}
                        {batchStats.existingCount === 1
                          ? 'mes del lote ya existe en la base de datos.'
                          : 'meses del lote ya existen en la base de datos.'}
                      </span>
                    </div>
                    <select
                      value={existingPolicy}
                      disabled={saving}
                      onChange={(e) =>
                        setExistingPolicy(e.target.value as 'skip' | 'overwrite')
                      }
                      className={`${fieldClassName} h-8 py-0 text-xs font-semibold`}
                    >
                      <option value="skip">Omitir los meses ya existentes</option>
                      <option value="overwrite">Sobrescribir los meses existentes</option>
                    </select>
                  </div>
                )}
              </div>

              {/* Active Item Inspection & Editing Panel */}
              {activeAnalyzed && activeItem && (
                <>
                  {activeItem.parsing ? (
                    <div className="rounded-xl border border-[#DCE4EF] bg-white p-8 text-center">
                      <Loader2 className="h-6 w-6 animate-spin text-[#25589D] mx-auto" />
                      <p className="mt-2 text-xs font-semibold text-[#153057]">
                        Leyendo {activeItem.fileName}...
                      </p>
                    </div>
                  ) : activeItem.parseError ? (
                    <div className="rounded-xl border border-[#E5BEBE] bg-[#FBECEC] px-4 py-3.5 text-xs font-medium text-[#A33737] flex items-start gap-2.5">
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold">{activeItem.fileName}</p>
                        <p className="mt-0.5">{activeItem.parseError}</p>
                      </div>
                    </div>
                  ) : activeParsed ? (
                    <>
                      {/* Summary Metadata Card */}
                      <div className="rounded-xl border border-[#DCE4EF] bg-white p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6E809B]">
                              Archivo seleccionado
                            </p>
                            <p className="text-sm font-bold text-[#153057] truncate">
                              {activeParsed.sourceFileName}
                            </p>
                          </div>
                          {activeAnalyzed.duplicateInBatch && (
                            <span className="rounded-lg bg-[#FBECEC] px-2.5 py-1 text-xs font-bold text-[#A33737]">
                              Mes repetido en este lote
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          {/* Station */}
                          <div
                            className={`rounded-xl border p-3 ${
                              activeAnalyzed.isBlockedForUser
                                ? 'border-[#E5BEBE] bg-[#FBECEC]'
                                : activeAnalyzed.isRedirectForSpecialist
                                ? 'border-[#B9CDE9] bg-[#ECF3FC]'
                                : !activeParsed.detectedStationName
                                ? 'border-amber-200 bg-amber-50'
                                : 'border-[#DCE4EF] bg-[#F7FAFE]'
                            }`}
                          >
                            <p className="text-[11px] font-semibold text-[#5B708F]">
                              Emisora detectada
                            </p>
                            <p className="mt-0.5 text-xs font-bold text-[#153057]">
                              {activeParsed.detectedStationName || 'No identificada en el DOCX'}
                            </p>
                            {activeParsed.detectedStationRaw &&
                              activeParsed.detectedStationRaw !==
                                activeParsed.detectedStationName && (
                                <p className="mt-0.5 text-[10px] text-[#6E809B] truncate">
                                  Leído: {activeParsed.detectedStationRaw}
                                </p>
                              )}
                            {activeParsed.detectedProvince && (
                              <p className="mt-0.5 text-[10px] text-[#5B708F] truncate">
                                Provincia:{' '}
                                <span className="font-semibold">
                                  {activeParsed.detectedProvince}
                                </span>
                              </p>
                            )}
                          </div>

                          {/* Month */}
                          <div
                            className={`rounded-xl border p-3 ${
                              activeAnalyzed.effectiveMonth === null
                                ? 'border-amber-300 bg-amber-50'
                                : 'border-[#DCE4EF] bg-[#F7FAFE]'
                            }`}
                          >
                            <p className="text-[11px] font-semibold text-[#5B708F]">
                              Mes del informe
                            </p>
                            {activeParsed.detectedMonth ? (
                              <p className="mt-0.5 text-xs font-bold text-[#153057]">
                                {MONTH_LABELS_ES[activeParsed.detectedMonth - 1]}
                              </p>
                            ) : (
                              <select
                                value={activeItem.monthOverride}
                                onChange={(e) =>
                                  updateItemById(activeItem.id, (it) => ({
                                    ...it,
                                    monthOverride: e.target.value,
                                  }))
                                }
                                className={`${fieldClassName} mt-1 h-8 text-xs`}
                              >
                                <option value="">Faltante — selecciona...</option>
                                {MONTH_LABELS_ES.map((m, idx) => (
                                  <option key={m} value={String(idx + 1)}>
                                    {m}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>

                          {/* Year */}
                          <div
                            className={`rounded-xl border p-3 ${
                              activeAnalyzed.effectiveYear === null
                                ? 'border-amber-300 bg-amber-50'
                                : 'border-[#DCE4EF] bg-[#F7FAFE]'
                            }`}
                          >
                            <p className="text-[11px] font-semibold text-[#5B708F]">
                              Año del informe
                            </p>
                            {activeParsed.detectedYear ? (
                              <p className="mt-0.5 text-xs font-bold font-mono text-[#153057]">
                                {activeParsed.detectedYear}
                              </p>
                            ) : (
                              <input
                                type="number"
                                min={2000}
                                max={2100}
                                placeholder="Faltante — ej. 2026"
                                value={activeItem.yearOverride}
                                onChange={(e) =>
                                  updateItemById(activeItem.id, (it) => ({
                                    ...it,
                                    yearOverride: e.target.value,
                                  }))
                                }
                                className={`${fieldClassName} mt-1 h-8 text-xs font-mono`}
                              />
                            )}
                          </div>
                        </div>

                        {activeParsed.ignoredTextBlocks > 0 && (
                          <p className="text-[11px] text-[#5B708F]">
                            Se ignoraron {activeParsed.ignoredTextBlocks}{' '}
                            {activeParsed.ignoredTextBlocks === 1 ? 'bloque' : 'bloques'} de texto
                            fuera de las cinco tablas (firmas o notas).
                          </p>
                        )}
                      </div>

                      {/* Regular User Station Mismatch Blocker */}
                      {activeAnalyzed.isBlockedForUser && (
                        <div className="rounded-xl border border-[#E5BEBE] bg-[#FBECEC] px-4 py-3 flex items-start gap-2.5 text-xs text-[#822828]">
                          <ShieldAlert className="h-5 w-5 text-[#A33737] shrink-0 mt-0.5" />
                          <div>
                            <p className="font-bold text-sm text-[#7A2020]">
                              Emisora no permitida para tu cuenta
                            </p>
                            <p className="mt-0.5">
                              Este documento corresponde a{' '}
                              <strong>{activeParsed.detectedStationName}</strong>, no a{' '}
                              <strong>{canonicalTargetStation}</strong>. Como usuario de producción
                              solo puedes introducir datos de tu propia emisora.
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Specialist Auto-Redirect Notice */}
                      {activeAnalyzed.isRedirectForSpecialist && (
                        <div className="rounded-xl border border-[#B9CDE9] bg-[#ECF3FC] px-4 py-3 flex items-start gap-2.5 text-xs text-[#1B3F72]">
                          <ArrowRightLeft className="h-5 w-5 text-[#25589D] shrink-0 mt-0.5" />
                          <div>
                            <p className="font-bold text-sm text-[#153057]">
                              Redirección automática de emisora (Especialista)
                            </p>
                            <p className="mt-0.5">
                              Este documento pertenece a{' '}
                              <strong>{activeParsed.detectedStationName}</strong>; se guardará allí
                              directamente.
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Live Issues Summary */}
                      {activeAnalyzed.liveIssues.length > 0 && (
                        <div
                          className={`rounded-xl border px-4 py-3 space-y-2 text-xs ${
                            activeAnalyzed.tableErrors.length > 0
                              ? 'border-[#E5BEBE] bg-[#FDF4F4] text-[#822828]'
                              : 'border-amber-200 bg-amber-50 text-amber-900'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 font-bold">
                              <AlertTriangle className="h-4 w-4 shrink-0" />
                              <span>
                                {activeAnalyzed.tableErrors.length > 0
                                  ? `${activeAnalyzed.tableErrors.length} error(es) en tablas y ${activeAnalyzed.warnings.length} aviso(s) por datos faltantes — edita las celdas marcadas abajo`
                                  : `${activeAnalyzed.warnings.length} dato(s) faltante(s) — puedes completarlos directamente en las tablas antes de guardar`}
                              </span>
                            </div>
                            {activeAnalyzed.liveIssues.length > 6 && (
                              <button
                                type="button"
                                onClick={() => setShowAllIssues((v) => !v)}
                                className="font-semibold underline cursor-pointer"
                              >
                                {showAllIssues
                                  ? 'Ver menos'
                                  : `Ver todos (${activeAnalyzed.liveIssues.length})`}
                              </button>
                            )}
                          </div>
                          <ul className="space-y-1 pl-5 list-disc">
                            {activeVisibleIssues.map((issue, idx) => (
                              <li key={idx}>
                                <strong>{TABLE_LABELS_ES[issue.section]}:</strong>{' '}
                                {issue.message}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {activeAnalyzed.liveIssues.length === 0 &&
                        !activeAnalyzed.isBlockedForUser && (
                          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 flex items-center gap-2 text-xs font-semibold text-emerald-800">
                            <CheckCircle2 className="h-4 w-4 shrink-0" />
                            Todos los campos de este informe están completos y válidos.
                          </div>
                        )}

                      {/* Single-Item Replacement Confirmation Step */}
                      {items.length === 1 && singleReplacePrompt && (
                        <div className="rounded-xl border-2 border-[#A33737]/50 bg-[#FDF4F4] p-4 space-y-3">
                          <div className="flex items-start gap-2.5 text-xs text-[#822828]">
                            <AlertTriangle className="h-5 w-5 text-[#A33737] shrink-0 mt-0.5" />
                            <div>
                              <p className="font-bold text-sm text-[#7A2020]">
                                Ya existe un informe para {singleReplacePrompt.stationName} ·{' '}
                                {formatMonthYearEs(
                                  singleReplacePrompt.month,
                                  singleReplacePrompt.year
                                )}
                              </p>
                              <p className="mt-1">
                                Última actualización:{' '}
                                <strong>
                                  {new Date(
                                    singleReplacePrompt.updatedAt
                                  ).toLocaleString('es-ES', {
                                    dateStyle: 'short',
                                    timeStyle: 'short',
                                  })}
                                </strong>{' '}
                                por @{singleReplacePrompt.importedByUsername}. ¿Deseas
                                reemplazarlo? No se creará un duplicado.
                              </p>
                            </div>
                          </div>
                          <div className="flex flex-wrap justify-end gap-2">
                            <RBButton
                              variant="secondary"
                              size="sm"
                              disabled={saving}
                              onClick={() => setSingleReplacePrompt(null)}
                            >
                              Mantener los existentes
                            </RBButton>
                            <RBButton
                              variant="primary"
                              size="sm"
                              disabled={saving}
                              onClick={() =>
                                void executeBatchSave([activeAnalyzed], true)
                              }
                              className="bg-[#A33737] hover:bg-[#8A2C2C]"
                            >
                              {saving ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <RefreshCw className="h-4 w-4" />
                              )}
                              Sobrescribir datos
                            </RBButton>
                          </div>
                        </div>
                      )}

                      {/* Editable Preview of the 5 extracted tables for activeItem */}
                      <GeneralStatsTables
                        zones={activeParsed.zones}
                        topWorks={activeParsed.topWorks}
                        topAuthors={activeParsed.topAuthors}
                        topInterpreters={activeParsed.topInterpreters}
                        topGenres={activeParsed.topGenres}
                        invalidRawCells={activeItem.invalidRawCells}
                        highlightMissing
                        compact
                        editable={!saving && !activeAnalyzed.isBlockedForUser}
                        onEditZoneText={(index, field, value) =>
                          updateItemById(activeItem.id, (it) =>
                            it.parsed
                              ? {
                                  ...it,
                                  parsed: {
                                    ...it.parsed,
                                    zones: it.parsed.zones.map((r, i) =>
                                      i === index ? { ...r, [field]: value } : r
                                    ),
                                  },
                                }
                              : it
                          )
                        }
                        onEditZoneNumber={(index, field, rawValue) => {
                          const { value, invalidRaw } = parseEditableNumber(rawValue);
                          updateRawInvalid(activeItem.id, `zones:${index}:${field}`, invalidRaw);
                          updateItemById(activeItem.id, (it) =>
                            it.parsed
                              ? {
                                  ...it,
                                  parsed: {
                                    ...it.parsed,
                                    zones: it.parsed.zones.map((r, i) =>
                                      i === index ? { ...r, [field]: value } : r
                                    ),
                                  },
                                }
                              : it
                          );
                        }}
                        onEditWorkText={(index, field, value) =>
                          updateItemById(activeItem.id, (it) =>
                            it.parsed
                              ? {
                                  ...it,
                                  parsed: {
                                    ...it.parsed,
                                    topWorks: it.parsed.topWorks.map((r, i) =>
                                      i === index ? { ...r, [field]: value } : r
                                    ),
                                  },
                                }
                              : it
                          )
                        }
                        onEditWorkNumber={(index, field, rawValue) => {
                          const { value, invalidRaw } = parseEditableNumber(rawValue);
                          updateRawInvalid(
                            activeItem.id,
                            `topWorks:${index}:${field}`,
                            invalidRaw
                          );
                          updateItemById(activeItem.id, (it) =>
                            it.parsed
                              ? {
                                  ...it,
                                  parsed: {
                                    ...it.parsed,
                                    topWorks: it.parsed.topWorks.map((r, i) =>
                                      i === index ? { ...r, [field]: value } : r
                                    ),
                                  },
                                }
                              : it
                          );
                        }}
                        onEditAuthorText={(index, field, value) =>
                          updateItemById(activeItem.id, (it) =>
                            it.parsed
                              ? {
                                  ...it,
                                  parsed: {
                                    ...it.parsed,
                                    topAuthors: it.parsed.topAuthors.map((r, i) =>
                                      i === index ? { ...r, [field]: value } : r
                                    ),
                                  },
                                }
                              : it
                          )
                        }
                        onEditAuthorNumber={(index, field, rawValue) => {
                          const { value, invalidRaw } = parseEditableNumber(rawValue);
                          updateRawInvalid(
                            activeItem.id,
                            `topAuthors:${index}:${field}`,
                            invalidRaw
                          );
                          updateItemById(activeItem.id, (it) =>
                            it.parsed
                              ? {
                                  ...it,
                                  parsed: {
                                    ...it.parsed,
                                    topAuthors: it.parsed.topAuthors.map((r, i) =>
                                      i === index ? { ...r, [field]: value } : r
                                    ),
                                  },
                                }
                              : it
                          );
                        }}
                        onEditInterpreterText={(index, field, value) =>
                          updateItemById(activeItem.id, (it) =>
                            it.parsed
                              ? {
                                  ...it,
                                  parsed: {
                                    ...it.parsed,
                                    topInterpreters: it.parsed.topInterpreters.map((r, i) =>
                                      i === index ? { ...r, [field]: value } : r
                                    ),
                                  },
                                }
                              : it
                          )
                        }
                        onEditInterpreterNumber={(index, field, rawValue) => {
                          const { value, invalidRaw } = parseEditableNumber(rawValue);
                          updateRawInvalid(
                            activeItem.id,
                            `topInterpreters:${index}:${field}`,
                            invalidRaw
                          );
                          updateItemById(activeItem.id, (it) =>
                            it.parsed
                              ? {
                                  ...it,
                                  parsed: {
                                    ...it.parsed,
                                    topInterpreters: it.parsed.topInterpreters.map((r, i) =>
                                      i === index ? { ...r, [field]: value } : r
                                    ),
                                  },
                                }
                              : it
                          );
                        }}
                        onEditGenreText={(index, field, value) =>
                          updateItemById(activeItem.id, (it) =>
                            it.parsed
                              ? {
                                  ...it,
                                  parsed: {
                                    ...it.parsed,
                                    topGenres: it.parsed.topGenres.map((r, i) =>
                                      i === index ? { ...r, [field]: value } : r
                                    ),
                                  },
                                }
                              : it
                          )
                        }
                        onEditGenreNumber={(index, field, rawValue) => {
                          const { value, invalidRaw } = parseEditableNumber(rawValue);
                          updateRawInvalid(
                            activeItem.id,
                            `topGenres:${index}:${field}`,
                            invalidRaw
                          );
                          updateItemById(activeItem.id, (it) =>
                            it.parsed
                              ? {
                                  ...it,
                                  parsed: {
                                    ...it.parsed,
                                    topGenres: it.parsed.topGenres.map((r, i) =>
                                      i === index ? { ...r, [field]: value } : r
                                    ),
                                  },
                                }
                              : it
                          );
                        }}
                      />
                    </>
                  ) : null}
                </>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2 border-t border-[#DCE4EF] bg-white px-5 py-3.5 shrink-0">
          <p className="text-[11px] text-[#6E809B]">
            {isParsingAny
              ? 'Leyendo documentos DOCX...'
              : batchStats.duplicateCount > 0
              ? 'Hay meses repetidos en la selección; desmarca o corrige antes de guardar.'
              : items.length === 1 && activeAnalyzed?.isBlockedForUser
              ? 'Carga un documento de tu emisora para poder guardar.'
              : items.length === 1 && (activeAnalyzed?.tableErrors.length || 0) > 0
              ? 'Corrige los valores numéricos inválidos antes de guardar.'
              : items.length > 1
              ? `Listos para guardar: ${batchStats.toSave.length} de ${batchStats.includedCount} seleccionado(s). Funciona también sin internet.`
              : 'Funciona sin internet: se guarda localmente y sincroniza al reconectar.'}
          </p>
          <div className="flex items-center justify-end gap-2">
            <RBButton
              variant="secondary"
              size="sm"
              onClick={handleClose}
              disabled={saving || isParsingAny}
            >
              Cancelar
            </RBButton>
            {items.length > 0 && !(items.length === 1 && singleReplacePrompt) && (
              <RBButton
                variant="primary"
                size="sm"
                disabled={
                  saving ||
                  isParsingAny ||
                  batchStats.duplicateCount > 0 ||
                  batchStats.toSave.length === 0
                }
                onClick={() => void handleSaveClick()}
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {items.length === 1
                  ? activeAnalyzed?.isRedirectForSpecialist
                    ? `Guardar en ${activeAnalyzed.effectiveTargetStation}`
                    : 'Guardar informe'
                  : `Guardar ${batchStats.toSave.length} informe(s)`}
              </RBButton>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
