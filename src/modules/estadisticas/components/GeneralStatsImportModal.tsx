import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  FileUp,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../../../../convex/_generated/api';
import { resolveOfficialStation } from '../../../../convex/lib/stations';
import { fieldClassName, RBButton } from '../../../core/components/ui';
import { useToast } from '../../../core/components/ToastProvider';
import { useAuth } from '../../../core/context/AuthContext';
import { convexClient } from '../../../core/services/convexClient';
import { parseGeneralStatsDocx } from '../services/docxGeneralParser';
import {
  buildGeneralReportKey,
  findExistingLocalGeneralReport,
  saveGeneralStatsReportOfflineFirst,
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

  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedGeneralStatsDocx | null>(null);
  const [metadataIssues, setMetadataIssues] = useState<ImportIssue[]>([]);
  const [invalidRawCells, setInvalidRawCells] = useState<RawCellTextMap>({});
  const [monthOverride, setMonthOverride] = useState<string>('');
  const [yearOverride, setYearOverride] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [replacePrompt, setReplacePrompt] = useState<{
    stationName: string;
    month: number;
    year: number;
    existingUpdatedAt: string;
    importedBy: string;
  } | null>(null);
  const [showAllIssues, setShowAllIssues] = useState(false);

  const canonicalTargetStation =
    resolveOfficialStation(targetStationName) || targetStationName;

  const effectiveMonth = useMemo(() => {
    if (parsed?.detectedMonth) return parsed.detectedMonth;
    const n = Number.parseInt(monthOverride, 10);
    return Number.isFinite(n) && n >= 1 && n <= 12 ? n : null;
  }, [parsed?.detectedMonth, monthOverride]);

  const effectiveYear = useMemo(() => {
    if (parsed?.detectedYear) return parsed.detectedYear;
    const n = Number.parseInt(yearOverride, 10);
    return Number.isFinite(n) && n >= 2000 && n <= 2100 ? n : null;
  }, [parsed?.detectedYear, yearOverride]);

  const stationMismatch = useMemo(() => {
    if (!parsed?.detectedStationName) return false;
    return parsed.detectedStationName !== canonicalTargetStation;
  }, [parsed?.detectedStationName, canonicalTargetStation]);

  // Specialist redirects automatically to the detected official station; regular users are strictly blocked
  const isBlockedForUser = workspaceMode === 'user' && stationMismatch;
  const isRedirectForSpecialist = workspaceMode === 'specialist' && stationMismatch;
  const effectiveTargetStation =
    isRedirectForSpecialist && parsed?.detectedStationName
      ? parsed.detectedStationName
      : canonicalTargetStation;

  const liveIssues = useMemo(() => {
    if (!parsed) return [];
    const activeMetaIssues = metadataIssues.filter((i) => {
      if (i.field === 'month' && effectiveMonth !== null) return false;
      if (i.field === 'year' && effectiveYear !== null) return false;
      return true;
    });
    return recomputeTableIssues({
      zones: parsed.zones,
      topWorks: parsed.topWorks,
      topAuthors: parsed.topAuthors,
      topInterpreters: parsed.topInterpreters,
      topGenres: parsed.topGenres,
      invalidRawCells,
      metadataIssues: activeMetaIssues,
    });
  }, [parsed, invalidRawCells, metadataIssues, effectiveMonth, effectiveYear]);

  const tableErrors = useMemo(
    () => liveIssues.filter((i) => i.severity === 'error' && i.section !== 'metadata'),
    [liveIssues]
  );

  const warnings = useMemo(
    () => liveIssues.filter((i) => i.severity === 'warning'),
    [liveIssues]
  );

  const hasAnyTableRows = useMemo(() => {
    if (!parsed) return false;
    return (
      parsed.zones.length +
        parsed.topWorks.length +
        parsed.topAuthors.length +
        parsed.topInterpreters.length +
        parsed.topGenres.length >
      0
    );
  }, [parsed]);

  const canAttemptSave =
    Boolean(parsed) &&
    !isBlockedForUser &&
    effectiveMonth !== null &&
    effectiveYear !== null &&
    hasAnyTableRows &&
    tableErrors.length === 0;

  if (!open) return null;

  const resetModal = () => {
    setParsed(null);
    setMetadataIssues([]);
    setInvalidRawCells({});
    setParseError(null);
    setMonthOverride('');
    setYearOverride('');
    setReplacePrompt(null);
    setShowAllIssues(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleClose = () => {
    if (saving || parsing) return;
    resetModal();
    onClose();
  };

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setParsing(true);
    setParseError(null);
    setParsed(null);
    setMetadataIssues([]);
    setInvalidRawCells({});
    setReplacePrompt(null);
    setMonthOverride('');
    setYearOverride('');
    setShowAllIssues(false);
    try {
      const result = await parseGeneralStatsDocx(file);
      setParsed(result);
      setMetadataIssues(result.issues.filter((i) => i.section === 'metadata'));
      setInvalidRawCells({ ...result.invalidRawCells });
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'No se pudo leer el archivo DOCX.'
      );
    } finally {
      setParsing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const updateRawInvalid = (key: string, invalidRaw: string | null) => {
    setInvalidRawCells((prev) => {
      const next = { ...prev };
      if (invalidRaw) next[key] = invalidRaw;
      else delete next[key];
      return next;
    });
  };

  const executeSave = async (confirmReplace: boolean) => {
    if (!parsed || !effectiveMonth || !effectiveYear || !user) return;
    setSaving(true);
    try {
      const res = await saveGeneralStatsReportOfflineFirst({
        sessionToken,
        stationName: effectiveTargetStation,
        mode: workspaceMode,
        importedByUsername: user.username,
        month: effectiveMonth,
        year: effectiveYear,
        sourceFileName: parsed.sourceFileName,
        zones: parsed.zones,
        topWorks: parsed.topWorks,
        topAuthors: parsed.topAuthors,
        topInterpreters: parsed.topInterpreters,
        topGenres: parsed.topGenres,
        confirmReplace,
      });

      const periodLabel = formatMonthYearEs(effectiveMonth, effectiveYear);
      const redirectedNote = isRedirectForSpecialist
        ? ` Redirigido automáticamente desde ${canonicalTargetStation}.`
        : '';

      if (res.syncStatus === 'synced') {
        showToast({
          title: confirmReplace
            ? 'Informe reemplazado y sincronizado'
            : 'Informe guardado y sincronizado',
          description: `${effectiveTargetStation} · ${periodLabel}.${redirectedNote}`,
          variant: 'success',
        });
      } else if (res.syncStatus === 'pending') {
        showToast({
          title: 'Guardado localmente (pendiente de sincronización)',
          description: `${effectiveTargetStation} · ${periodLabel}.${redirectedNote} Se enviará a la nube al recuperar conexión.`,
          variant: 'info',
        });
      } else {
        showToast({
          title: 'Guardado localmente con aviso de sincronización',
          description: res.syncError || 'Se reintentará automáticamente al conectar.',
          variant: 'error',
        });
      }

      onSaved(res.report.reportKey, effectiveTargetStation);
      resetModal();
      onClose();
    } catch (err) {
      showToast({
        title: 'No se pudo guardar el informe',
        description: err instanceof Error ? err.message : 'Error inesperado.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveClick = async () => {
    if (!canAttemptSave || !effectiveMonth || !effectiveYear) return;

    const existingLocal = await findExistingLocalGeneralReport(
      effectiveTargetStation,
      effectiveYear,
      effectiveMonth
    );

    if (existingLocal) {
      setReplacePrompt({
        stationName: existingLocal.stationName,
        month: existingLocal.month,
        year: existingLocal.year,
        existingUpdatedAt: existingLocal.updatedAt,
        importedBy: existingLocal.importedByUsername,
      });
      return;
    }

    if (sessionToken && convexClient && navigator.onLine) {
      try {
        const targetKey = buildGeneralReportKey(
          effectiveTargetStation,
          effectiveYear,
          effectiveMonth
        );
        const remoteRows = await convexClient.query(
          api.estadisticas.listGeneralStatsReports,
          {
            sessionToken,
            stationName: effectiveTargetStation,
            mode: workspaceMode,
          }
        );
        const match = remoteRows.find((r) => r.reportKey === targetKey);
        if (match) {
          setReplacePrompt({
            stationName: match.stationName,
            month: match.month,
            year: match.year,
            existingUpdatedAt: match.updatedAt,
            importedBy: match.importedByUsername,
          });
          return;
        }
      } catch {
        // Proceed offline-first if remote check fails
      }
    }

    await executeSave(false);
  };

  const visibleIssues = showAllIssues ? liveIssues : liveIssues.slice(0, 6);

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
              <FileUp className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold leading-tight">
                Introducir datos · Informe mensual (DOCX)
              </h2>
              <p className="text-xs text-blue-100 mt-0.5 truncate">
                Emisora destino: <strong>{effectiveTargetStation}</strong> · Puedes editar cualquier celda antes de guardar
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
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            className="hidden"
            onChange={(e) => void handleFileSelected(e.target.files?.[0])}
          />

          {!parsed ? (
            <div className="rounded-2xl border-2 border-dashed border-[#B7C7DF] bg-white p-8 sm:p-10 text-center space-y-3">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ECF2FB] text-[#25589D]">
                {parsing ? (
                  <Loader2 className="h-7 w-7 animate-spin" />
                ) : (
                  <Upload className="h-7 w-7" />
                )}
              </div>
              <div>
                <p className="font-display text-base font-bold text-[#153057]">
                  {parsing ? 'Leyendo documento DOCX...' : 'Selecciona el archivo DOCX del informe'}
                </p>
                <p className="mt-1 text-xs text-[#5B708F] max-w-md mx-auto leading-relaxed">
                  Lee la emisora (con o sin siglas), mes, año y las cinco tablas de Estadísticas
                  generales. Antes de guardar podrás editar cualquier valor faltante o erróneo.
                </p>
              </div>
              <div className="pt-1">
                <RBButton
                  variant="primary"
                  size="md"
                  disabled={parsing}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <FileUp className="h-4 w-4" />
                  Escoger archivo DOCX
                </RBButton>
              </div>
              {parseError && (
                <div className="mx-auto mt-3 max-w-lg rounded-xl border border-[#E5BEBE] bg-[#FBECEC] px-4 py-3 text-xs font-medium text-[#A33737] text-left flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{parseError}</span>
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Summary Metadata Card */}
              <div className="rounded-xl border border-[#DCE4EF] bg-white p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6E809B]">
                      Archivo leído
                    </p>
                    <p className="text-sm font-bold text-[#153057] truncate">
                      {parsed.sourceFileName}
                    </p>
                  </div>
                  <RBButton
                    variant="secondary"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={saving}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Cambiar archivo
                  </RBButton>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* Station */}
                  <div
                    className={`rounded-xl border p-3 ${
                      isBlockedForUser
                        ? 'border-[#E5BEBE] bg-[#FBECEC]'
                        : isRedirectForSpecialist
                        ? 'border-[#B9CDE9] bg-[#ECF3FC]'
                        : !parsed.detectedStationName
                        ? 'border-amber-200 bg-amber-50'
                        : 'border-[#DCE4EF] bg-[#F7FAFE]'
                    }`}
                  >
                    <p className="text-[11px] font-semibold text-[#5B708F]">Emisora detectada</p>
                    <p className="mt-0.5 text-xs font-bold text-[#153057]">
                      {parsed.detectedStationName || 'No identificada en el DOCX'}
                    </p>
                    {parsed.detectedStationRaw &&
                      parsed.detectedStationRaw !== parsed.detectedStationName && (
                        <p className="mt-0.5 text-[10px] text-[#6E809B] truncate">
                          Leído: {parsed.detectedStationRaw}
                        </p>
                      )}
                    {parsed.detectedProvince && (
                      <p className="mt-0.5 text-[10px] text-[#5B708F] truncate">
                        Provincia: <span className="font-semibold">{parsed.detectedProvince}</span>
                      </p>
                    )}
                  </div>

                  {/* Month */}
                  <div
                    className={`rounded-xl border p-3 ${
                      effectiveMonth === null
                        ? 'border-amber-300 bg-amber-50'
                        : 'border-[#DCE4EF] bg-[#F7FAFE]'
                    }`}
                  >
                    <p className="text-[11px] font-semibold text-[#5B708F]">Mes del informe</p>
                    {parsed.detectedMonth ? (
                      <p className="mt-0.5 text-xs font-bold text-[#153057]">
                        {MONTH_LABELS_ES[parsed.detectedMonth - 1]}
                      </p>
                    ) : (
                      <select
                        value={monthOverride}
                        onChange={(e) => setMonthOverride(e.target.value)}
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
                      effectiveYear === null
                        ? 'border-amber-300 bg-amber-50'
                        : 'border-[#DCE4EF] bg-[#F7FAFE]'
                    }`}
                  >
                    <p className="text-[11px] font-semibold text-[#5B708F]">Año del informe</p>
                    {parsed.detectedYear ? (
                      <p className="mt-0.5 text-xs font-bold font-mono text-[#153057]">
                        {parsed.detectedYear}
                      </p>
                    ) : (
                      <input
                        type="number"
                        min={2000}
                        max={2100}
                        placeholder="Faltante — ej. 2026"
                        value={yearOverride}
                        onChange={(e) => setYearOverride(e.target.value)}
                        className={`${fieldClassName} mt-1 h-8 text-xs font-mono`}
                      />
                    )}
                  </div>
                </div>

                {parsed.ignoredTextBlocks > 0 && (
                  <p className="text-[11px] text-[#5B708F]">
                    Se ignoraron {parsed.ignoredTextBlocks}{' '}
                    {parsed.ignoredTextBlocks === 1 ? 'bloque' : 'bloques'} de texto fuera de las
                    cinco tablas (firmas o notas).
                  </p>
                )}
              </div>

              {/* Regular User Station Mismatch Blocker */}
              {isBlockedForUser && (
                <div className="rounded-xl border border-[#E5BEBE] bg-[#FBECEC] px-4 py-3 flex items-start gap-2.5 text-xs text-[#822828]">
                  <ShieldAlert className="h-5 w-5 text-[#A33737] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-sm text-[#7A2020]">
                      Emisora no permitida para tu cuenta
                    </p>
                    <p className="mt-0.5">
                      Este documento corresponde a <strong>{parsed.detectedStationName}</strong>, no a{' '}
                      <strong>{canonicalTargetStation}</strong>. Como usuario de producción solo
                      puedes introducir datos de tu propia emisora.
                    </p>
                  </div>
                </div>
              )}

              {/* Specialist Auto-Redirect Notice */}
              {isRedirectForSpecialist && (
                <div className="rounded-xl border border-[#B9CDE9] bg-[#ECF3FC] px-4 py-3 flex items-start gap-2.5 text-xs text-[#1B3F72]">
                  <ArrowRightLeft className="h-5 w-5 text-[#25589D] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-sm text-[#153057]">
                      Redirección automática de emisora (Especialista)
                    </p>
                    <p className="mt-0.5">
                      Este documento no corresponde a <strong>{canonicalTargetStation}</strong>;
                      pertenece a <strong>{parsed.detectedStationName}</strong>. Al guardar, los
                      datos se guardarán y se redirigirá automáticamente la vista a{' '}
                      <strong>{parsed.detectedStationName}</strong>.
                    </p>
                  </div>
                </div>
              )}

              {/* Live Issues Summary */}
              {liveIssues.length > 0 && (
                <div
                  className={`rounded-xl border px-4 py-3 space-y-2 text-xs ${
                    tableErrors.length > 0
                      ? 'border-[#E5BEBE] bg-[#FDF4F4] text-[#822828]'
                      : 'border-amber-200 bg-amber-50 text-amber-900'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      <span>
                        {tableErrors.length > 0
                          ? `${tableErrors.length} error(es) en tablas y ${warnings.length} aviso(s) por datos faltantes — edita las celdas marcadas abajo`
                          : `${warnings.length} dato(s) faltante(s) — puedes completarlos directamente en las tablas antes de guardar`}
                      </span>
                    </div>
                    {liveIssues.length > 6 && (
                      <button
                        type="button"
                        onClick={() => setShowAllIssues((v) => !v)}
                        className="font-semibold underline cursor-pointer"
                      >
                        {showAllIssues ? 'Ver menos' : `Ver todos (${liveIssues.length})`}
                      </button>
                    )}
                  </div>
                  <ul className="space-y-1 pl-5 list-disc">
                    {visibleIssues.map((issue, idx) => (
                      <li key={idx}>
                        <strong>{TABLE_LABELS_ES[issue.section]}:</strong> {issue.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {liveIssues.length === 0 && !isBlockedForUser && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 flex items-center gap-2 text-xs font-semibold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  Todos los campos están completos y válidos.
                </div>
              )}

              {/* Replacement Confirmation Step */}
              {replacePrompt && (
                <div className="rounded-xl border-2 border-[#A33737]/50 bg-[#FDF4F4] p-4 space-y-3">
                  <div className="flex items-start gap-2.5 text-xs text-[#822828]">
                    <AlertTriangle className="h-5 w-5 text-[#A33737] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-sm text-[#7A2020]">
                        Ya existe un informe para {replacePrompt.stationName} ·{' '}
                        {formatMonthYearEs(replacePrompt.month, replacePrompt.year)}
                      </p>
                      <p className="mt-1">
                        Última actualización:{' '}
                        <strong>
                          {new Date(replacePrompt.existingUpdatedAt).toLocaleString('es-ES', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                        </strong>{' '}
                        por @{replacePrompt.importedBy}. ¿Deseas reemplazarlo? No se creará un
                        duplicado.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap justify-end gap-2">
                    <RBButton
                      variant="secondary"
                      size="sm"
                      disabled={saving}
                      onClick={() => setReplacePrompt(null)}
                    >
                      Mantener los existentes
                    </RBButton>
                    <RBButton
                      variant="primary"
                      size="sm"
                      disabled={saving}
                      onClick={() => void executeSave(true)}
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

              {/* Editable Preview of the 5 extracted tables */}
              <GeneralStatsTables
                zones={parsed.zones}
                topWorks={parsed.topWorks}
                topAuthors={parsed.topAuthors}
                topInterpreters={parsed.topInterpreters}
                topGenres={parsed.topGenres}
                invalidRawCells={invalidRawCells}
                highlightMissing
                compact
                editable={!saving && !isBlockedForUser}
                onEditZoneText={(index, field, value) =>
                  setParsed((prev) =>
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
                  setParsed((prev) =>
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
                  setParsed((prev) =>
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
                  setParsed((prev) =>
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
                  setParsed((prev) =>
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
                  setParsed((prev) =>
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
                  setParsed((prev) =>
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
                  setParsed((prev) =>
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
                  setParsed((prev) =>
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
                  setParsed((prev) =>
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
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2 border-t border-[#DCE4EF] bg-white px-5 py-3.5 shrink-0">
          <p className="text-[11px] text-[#6E809B]">
            {isBlockedForUser
              ? 'Carga un documento de tu emisora para poder guardar.'
              : tableErrors.length > 0
              ? 'Corrige los valores numéricos inválidos antes de guardar.'
              : isRedirectForSpecialist
              ? `Se guardará en ${effectiveTargetStation} y se cambiará automáticamente a esa emisora.`
              : 'Funciona sin internet: se guarda localmente y sincroniza al reconectar.'}
          </p>
          <div className="flex items-center justify-end gap-2">
            <RBButton variant="secondary" size="sm" onClick={handleClose} disabled={saving}>
              Cancelar
            </RBButton>
            {parsed && !replacePrompt && (
              <RBButton
                variant="primary"
                size="sm"
                disabled={!canAttemptSave || saving}
                onClick={() => void handleSaveClick()}
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {isRedirectForSpecialist
                  ? `Guardar en ${effectiveTargetStation}`
                  : 'Guardar informe'}
              </RBButton>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
