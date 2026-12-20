import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { fieldClassName, RBButton } from '../../../core/components/ui';
import { useToast } from '../../../core/components/ToastProvider';
import { remoteBulkImportPrograms } from '../../../core/services/workspaceDataStore';
import type { FrequencyType, Program } from '../../../core/types';
import { cn } from '../../../core/utils/cn';
import { FREQUENCY_PRESETS, WEEKDAY_INITIALS_ES } from '../utils/scheduleUtils';
import { parsePlainTextCatalog, type ParsedTextProgram } from '../utils/textCatalogParser';

interface ImportTextCatalogModalProps {
  open: boolean;
  existingPrograms: Program[];
  onClose: () => void;
}

interface EditableParsedRow extends ParsedTextProgram {
  selected: boolean;
}

function normalizeLookupName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function formatFrequencySummary(
  frequencyType: FrequencyType,
  daysOfWeek: number[],
  isSpecial: boolean
): string {
  if (isSpecial || frequencyType === 'ESP') return 'Especial (*)';
  if (frequencyType !== 'CUSTOM') {
    const preset = FREQUENCY_PRESETS.find((f) => f.type === frequencyType);
    return preset ? `${preset.label} · ${preset.description}` : frequencyType;
  }
  const order = [1, 2, 3, 4, 5, 6, 0];
  const letters = order
    .filter((d) => daysOfWeek.includes(d))
    .map((d) => WEEKDAY_INITIALS_ES[d]);
  return letters.length > 0 ? `Pers. (${letters.join(', ')})` : 'Personalizado';
}

export const ImportTextCatalogModal: React.FC<ImportTextCatalogModalProps> = ({
  open,
  existingPrograms,
  onClose,
}) => {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [rawText, setRawText] = useState('');
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<EditableParsedRow[]>([]);
  const [existingPolicy, setExistingPolicy] = useState<'skip' | 'update'>('skip');
  const [importing, setImporting] = useState(false);

  const existingByName = useMemo(() => {
    const map = new Map<string, Program>();
    for (const p of existingPrograms) {
      if (!p.active || p.deletedAt) continue;
      const key = normalizeLookupName(p.name);
      if (key && !map.has(key)) map.set(key, p);
    }
    return map;
  }, [existingPrograms]);

  if (!open) return null;

  const applyRawText = (text: string) => {
    setRawText(text);
    const parsed = parsePlainTextCatalog(text);
    setRows(
      parsed.items.map((item) => ({
        ...item,
        selected: true,
      }))
    );
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      setFileName(file.name);
      applyRawText(content);
    } catch {
      showToast({
        title: 'No se pudo leer el archivo',
        description: 'Verifica que sea un archivo de texto plano (.txt) válido.',
        variant: 'error',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleFrequencyChange = (rowId: string, nextType: FrequencyType) => {
    const preset = FREQUENCY_PRESETS.find((f) => f.type === nextType);
    setRows((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        return {
          ...row,
          frequencyType: nextType,
          daysOfWeek: preset ? [...preset.days] : row.daysOfWeek,
          isSpecial: nextType === 'ESP',
          recognized: true,
          warning: undefined,
        };
      })
    );
  };

  const handleToggleRow = (rowId: string) => {
    setRows((prev) =>
      prev.map((row) => (row.id === rowId ? { ...row, selected: !row.selected } : row))
    );
  };

  const handleNameChange = (rowId: string, nextName: string) => {
    setRows((prev) =>
      prev.map((row) => (row.id === rowId ? { ...row, name: nextName } : row))
    );
  };

  // Deduplicate within the same TXT import (keep last occurrence if duplicated) and resolve against catalog
  const preparedSummary = (() => {
    const seenKeys = new Set<string>();
    const itemsToImport: Array<{
      existingId?: string;
      name: string;
      frequencyType: FrequencyType;
      daysOfWeek: number[];
      isSpecial: boolean;
    }> = [];
    let newCount = 0;
    let updateCount = 0;
    let skippedExistingCount = 0;
    let unrecognizedCount = 0;

    for (const row of rows) {
      if (!row.recognized) unrecognizedCount += 1;
      if (!row.selected) continue;
      const cleanName = row.name.trim();
      if (!cleanName) continue;
      const normKey = normalizeLookupName(cleanName);
      if (seenKeys.has(normKey)) continue;
      seenKeys.add(normKey);

      const existing = existingByName.get(normKey);
      if (existing) {
        if (existingPolicy === 'skip') {
          skippedExistingCount += 1;
          continue;
        }
        updateCount += 1;
        itemsToImport.push({
          existingId: existing.clientId || existing.id,
          name: cleanName,
          frequencyType: row.frequencyType,
          daysOfWeek: row.daysOfWeek,
          isSpecial: row.isSpecial,
        });
      } else {
        newCount += 1;
        itemsToImport.push({
          name: cleanName,
          frequencyType: row.frequencyType,
          daysOfWeek: row.daysOfWeek,
          isSpecial: row.isSpecial,
        });
      }
    }

    return {
      itemsToImport,
      newCount,
      updateCount,
      skippedExistingCount,
      unrecognizedCount,
    };
  })();

  const handleImport = async () => {
    if (preparedSummary.itemsToImport.length === 0) {
      showToast({
        title: 'Nada que importar',
        description:
          rows.length === 0
            ? 'Carga un archivo .txt o pega el listado de programas primero.'
            : 'No hay programas nuevos o seleccionados para importar con la configuración actual.',
        variant: 'info',
      });
      return;
    }

    setImporting(true);
    try {
      const res = await remoteBulkImportPrograms(preparedSummary.itemsToImport);
      const parts: string[] = [];
      if (res.added > 0) parts.push(`${res.added} programa(s) agregado(s)`);
      if (res.updated > 0) parts.push(`${res.updated} actualizado(s)`);

      showToast({
        title: parts.join(' y ') || 'Catálogo actualizado',
        description: res.synced
          ? 'Los programas quedaron guardados en tu cuenta del servidor.'
          : 'Guardado en este dispositivo; se subirá al servidor al recuperar conexión.',
        variant: 'success',
      });
      setRawText('');
      setFileName('');
      setRows([]);
      onClose();
    } catch (err) {
      showToast({
        title: 'Error al importar texto',
        description:
          err instanceof Error ? err.message : 'No se pudo guardar el listado importado.',
        variant: 'error',
      });
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F2342]/55 p-0 sm:p-4 backdrop-blur-xs">
      <div className="w-full sm:max-w-3xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[#DCE4F0] dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#E9EFF8] dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E6EEF9] text-[#25589D] dark:bg-blue-950/60 dark:text-blue-300">
              <FileText className="h-4.5 w-4.5" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-[#153057] dark:text-slate-100">
                Importar programas desde texto (.txt)
              </h3>
              <p className="text-xs text-[#556987] dark:text-slate-400">
                Carga la relación de programas de tu emisora para registrar y controlar sus producciones.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#7E90AC] hover:bg-[#F4F7FC] dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar">
          {/* Format Hint + File Picker */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-xl border border-[#DCE4F0] dark:border-slate-800 bg-[#F7FAFE] dark:bg-slate-950/60 p-3.5">
              <p className="text-xs font-bold text-[#153057] dark:text-slate-200">
                Formato del archivo .txt
              </p>
              <p className="mt-1 text-xs text-[#465B7C] dark:text-slate-400 leading-relaxed">
                Cada programa lleva su <strong>nombre</strong> en una línea y, debajo, su{' '}
                <strong>frecuencia</strong> (Lunes a Viernes, Lunes a Sábado, Sábado, Domingo,
                Lunes a Domingo, Especial, etc.).
              </p>
              <pre className="mt-2 rounded-lg border border-[#DCE4F0] dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-[11px] font-mono text-[#1E4178] dark:text-blue-300 leading-snug overflow-x-auto">
{`Onda Juvenil
Lunes a Viernes

Páginas Instrumentales
Lunes a Sábado

Contemporáneo
Sábado`}
              </pre>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-dashed border-[#B7C7DF] dark:border-slate-700 bg-white dark:bg-slate-950/40 p-3.5">
              <div>
                <p className="text-xs font-bold text-[#153057] dark:text-slate-200">
                  1. Seleccionar archivo .txt o pegar texto
                </p>
                <p className="mt-1 text-xs text-[#556987] dark:text-slate-400">
                  {fileName
                    ? `Archivo cargado: ${fileName}`
                    : 'Elige un archivo .txt desde tu equipo o pega el contenido abajo.'}
                </p>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,text/plain"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <RBButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="h-3.5 w-3.5 text-[#25589D]" />
                  Elegir archivo .txt
                </RBButton>
                {rawText && (
                  <RBButton
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setFileName('');
                      applyRawText('');
                    }}
                  >
                    Limpiar
                  </RBButton>
                )}
              </div>
            </div>
          </div>

          {/* Paste / Edit Textarea */}
          <div>
            <label
              htmlFor="txt-catalog-input"
              className="block text-xs font-semibold text-[#1B3861] dark:text-slate-300 mb-1.5"
            >
              Contenido de texto plano
            </label>
            <textarea
              id="txt-catalog-input"
              rows={5}
              value={rawText}
              onChange={(e) => applyRawText(e.target.value)}
              placeholder={'Pega aquí el texto o selecciona un archivo .txt...\nEj:\nOnda Juvenil\nLunes a Viernes'}
              className="w-full rounded-xl border border-[#CBD7EA] dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono text-[#1B3861] dark:text-slate-100 focus:border-[#25589D] focus:outline-none"
            />
          </div>

          {/* Preview List */}
          {rows.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-[#153057] dark:text-slate-100">
                    Vista previa ({rows.length} detectado{rows.length === 1 ? '' : 's'})
                  </span>
                  {preparedSummary.newCount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-[#E6EEF9] px-2 py-0.5 font-semibold text-[#1E4178] dark:bg-blue-950/60 dark:text-blue-200">
                      <CheckCircle2 className="h-3 w-3" />
                      {preparedSummary.newCount} nuevo{preparedSummary.newCount === 1 ? '' : 's'}
                    </span>
                  )}
                  {preparedSummary.unrecognizedCount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                      <AlertTriangle className="h-3 w-3" />
                      {preparedSummary.unrecognizedCount} por revisar
                    </span>
                  )}
                </div>

                <label className="flex items-center gap-2 text-xs text-[#465B7C] dark:text-slate-300">
                  <span>Si ya existe:</span>
                  <select
                    value={existingPolicy}
                    onChange={(e) => setExistingPolicy(e.target.value as 'skip' | 'update')}
                    className={cn(fieldClassName, 'h-8 py-0 text-xs font-semibold')}
                  >
                    <option value="skip">Omitir existentes</option>
                    <option value="update">Actualizar frecuencia</option>
                  </select>
                </label>
              </div>

              <div className="max-h-64 overflow-y-auto rounded-xl border border-[#DCE4F0] dark:border-slate-800 custom-scrollbar">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-[#F4F7FC] dark:bg-slate-950 border-b border-[#DCE4F0] dark:border-slate-800 text-[#465B7C] dark:text-slate-400">
                    <tr>
                      <th className="py-2 px-3 w-8">Incluir</th>
                      <th className="py-2 px-3">Programa</th>
                      <th className="py-2 px-3">Frecuencia detectada</th>
                      <th className="py-2 px-3">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF2FA] dark:divide-slate-800">
                    {rows.map((row) => {
                      const matchedExisting = existingByName.get(normalizeLookupName(row.name));
                      return (
                        <tr
                          key={row.id}
                          className={cn(
                            !row.selected && 'opacity-50',
                            !row.recognized && 'bg-amber-50/40 dark:bg-amber-950/20'
                          )}
                        >
                          <td className="py-2 px-3">
                            <input
                              type="checkbox"
                              checked={row.selected}
                              onChange={() => handleToggleRow(row.id)}
                              className="h-4 w-4 rounded border-[#CBD7EA] text-[#25589D]"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              value={row.name}
                              onChange={(e) => handleNameChange(row.id, e.target.value)}
                              className="w-full rounded-lg border border-transparent hover:border-[#CBD7EA] focus:border-[#25589D] bg-transparent px-1.5 py-1 font-semibold text-[#1B3861] dark:text-slate-100 focus:outline-none"
                            />
                            {row.warning && (
                              <p className="mt-0.5 text-[11px] text-amber-700 dark:text-amber-300">
                                {row.warning}
                              </p>
                            )}
                          </td>
                          <td className="py-2 px-3">
                            <select
                              value={row.frequencyType}
                              onChange={(e) =>
                                handleFrequencyChange(row.id, e.target.value as FrequencyType)
                              }
                              className={cn(fieldClassName, 'h-8 py-0 text-xs font-semibold')}
                            >
                              {FREQUENCY_PRESETS.map((preset) => (
                                <option key={preset.type} value={preset.type}>
                                  {preset.label} · {preset.description}
                                </option>
                              ))}
                            </select>
                            <p className="mt-0.5 text-[10px] text-[#556987] dark:text-slate-400">
                              Texto: {row.rawFrequency || '—'} ·{' '}
                              {formatFrequencySummary(
                                row.frequencyType,
                                row.daysOfWeek,
                                row.isSpecial
                              )}
                            </p>
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            {matchedExisting ? (
                              <span className="font-semibold text-[#556987] dark:text-slate-400">
                                {existingPolicy === 'skip' ? 'Ya existe (omitir)' : 'Ya existe (actualizar)'}
                              </span>
                            ) : (
                              <span className="font-semibold text-[#25589D] dark:text-blue-400">
                                Nuevo
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-[#E9EFF8] dark:border-slate-800 bg-[#F8FAFD] dark:bg-slate-950/60 rounded-b-2xl">
          <p className="text-xs text-[#556987] dark:text-slate-400">
            {rows.length > 0
              ? `${preparedSummary.itemsToImport.length} programa(s) listos para guardar en tu catálogo del servidor.`
              : 'Los programas importados se guardan en el servidor para tu cuenta.'}
          </p>
          <div className="flex items-center gap-2">
            <RBButton type="button" variant="secondary" onClick={onClose} disabled={importing}>
              Cancelar
            </RBButton>
            <RBButton
              type="button"
              variant="primary"
              onClick={handleImport}
              disabled={importing || preparedSummary.itemsToImport.length === 0}
            >
              {importing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              Importar {preparedSummary.itemsToImport.length > 0 ? `(${preparedSummary.itemsToImport.length})` : ''}
            </RBButton>
          </div>
        </div>
      </div>
    </div>
  );
};
