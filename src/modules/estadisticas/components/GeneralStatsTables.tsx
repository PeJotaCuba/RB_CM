import React from 'react';
import { cn } from '../../../core/utils/cn';
import type {
  ConsolidatedTableMeta,
  RawCellTextMap,
  TopAuthorRow,
  TopGenreRow,
  TopInterpreterRow,
  TopWorkRow,
  ZoneRow,
} from '../types';

export interface GeneralStatsTablesProps {
  zones: ZoneRow[];
  topWorks: TopWorkRow[];
  topAuthors: TopAuthorRow[];
  topInterpreters: TopInterpreterRow[];
  topGenres: TopGenreRow[];
  invalidRawCells?: RawCellTextMap;
  highlightMissing?: boolean;
  compact?: boolean;
  editable?: boolean;
  consolidatedMeta?: ConsolidatedTableMeta | null;
  onEditZoneText?: (index: number, field: 'no' | 'zona', value: string) => void;
  onEditZoneNumber?: (
    index: number,
    field:
      | 'cantidadObras'
      | 'porcientoObras'
      | 'cantidadAutores'
      | 'porcientoAutores'
      | 'cantidadInterpretes'
      | 'porcientoInterpretes',
    rawValue: string
  ) => void;
  onEditWorkText?: (
    index: number,
    field: 'no' | 'titulo' | 'interprete' | 'nacInterprete' | 'autor' | 'nacAutor',
    value: string
  ) => void;
  onEditWorkNumber?: (index: number, field: 'frecuencia', rawValue: string) => void;
  onEditAuthorText?: (index: number, field: 'no' | 'autor' | 'nac', value: string) => void;
  onEditAuthorNumber?: (index: number, field: 'cantidad' | 'frecuencia', rawValue: string) => void;
  onEditInterpreterText?: (
    index: number,
    field: 'no' | 'interprete' | 'nac',
    value: string
  ) => void;
  onEditInterpreterNumber?: (
    index: number,
    field: 'cantidad' | 'frecuencia',
    rawValue: string
  ) => void;
  onEditGenreText?: (index: number, field: 'no' | 'genero' | 'nac', value: string) => void;
  onEditGenreNumber?: (index: number, field: 'cantidad' | 'frecuencia', rawValue: string) => void;
}

function renderTextCell(
  value: string,
  highlightMissing: boolean,
  emptyLabel = 'Faltante'
): React.ReactNode {
  if (value && value.trim()) return value;
  if (!highlightMissing) return <span className="text-[#96A6BD]">—</span>;
  return (
    <span className="inline-flex items-center rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
      {emptyLabel}
    </span>
  );
}

const esIntFormatter = new Intl.NumberFormat('es-ES', {
  useGrouping: 'always',
  maximumFractionDigits: 0,
});

function formatDisplayNumber(
  value: number,
  useSpanishGrouping: boolean,
  forceInteger = false
): string {
  const num = forceInteger ? Math.round(value) : value;
  if (!useSpanishGrouping) return String(num);
  return esIntFormatter.format(num);
}

function renderNumCell(
  value: number | null,
  rawInvalid: string | undefined,
  highlightMissing: boolean,
  useSpanishGrouping = false,
  forceInteger = false
): React.ReactNode {
  if (rawInvalid) {
    return (
      <span className="inline-flex items-center rounded bg-[#FBECEC] px-1.5 py-0.5 text-[10px] font-semibold text-[#A33737]">
        Inválido: {rawInvalid}
      </span>
    );
  }
  if (value !== null && value !== undefined) {
    return (
      <span className="font-mono tabular-nums">
        {formatDisplayNumber(value, useSpanishGrouping, forceInteger)}
      </span>
    );
  }
  if (!highlightMissing) return <span className="text-[#96A6BD]">—</span>;
  return (
    <span className="inline-flex items-center rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
      Faltante
    </span>
  );
}

const inputBase =
  'w-full rounded-md border px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-[#25589D]/30 transition-colors';

function editableInputClass(isInvalid: boolean, isMissing: boolean, alignRight = false): string {
  return cn(
    inputBase,
    alignRight && 'text-right font-mono tabular-nums',
    isInvalid
      ? 'border-[#D77E7E] bg-[#FDF1F1] text-[#8F2626] placeholder:text-[#B95B5B]'
      : isMissing
      ? 'border-amber-300 bg-amber-50/80 text-[#153057] placeholder:text-amber-700/70'
      : 'border-[#D4DFEE] bg-white text-[#153057] hover:border-[#9EB4D2]'
  );
}

export const GeneralStatsTables: React.FC<GeneralStatsTablesProps> = ({
  zones,
  topWorks,
  topAuthors,
  topInterpreters,
  topGenres,
  invalidRawCells = {},
  highlightMissing = false,
  compact = false,
  editable = false,
  consolidatedMeta = null,
  onEditZoneText,
  onEditZoneNumber,
  onEditWorkText,
  onEditWorkNumber,
  onEditAuthorText,
  onEditAuthorNumber,
  onEditInterpreterText,
  onEditInterpreterNumber,
  onEditGenreText,
  onEditGenreNumber,
}) => {
  const isConsolidated = Boolean(consolidatedMeta?.isConsolidated);
  const isCumulativeQty =
    isConsolidated && consolidatedMeta?.quantityBasis === 'reported_cumulative';
  const isZonesCumulative =
    isConsolidated && consolidatedMeta?.zonesQuantityBasis === 'reported_cumulative';
  const rankingCantHeader = isConsolidated
    ? isCumulativeQty
      ? 'Cant. acum. reportada'
      : 'Obras distintas'
    : 'Cant.';
  const rankingFrecHeader = isConsolidated ? 'Frec. acum.' : 'Frec.';

  const thClass = cn(
    'border-b border-[#DCE4EF] bg-[#F4F7FC] font-semibold text-[#153057] whitespace-nowrap',
    compact ? 'px-2.5 py-2 text-[11px]' : 'px-3.5 py-2.5 text-xs'
  );
  const tdClass = cn(
    'border-b border-[#EEF3FA] text-[#314A6E]',
    editable ? 'p-1.5 align-middle' : compact ? 'px-2.5 py-1.5 text-[11px] align-top' : 'px-3.5 py-2.5 text-xs align-top'
  );

  const numInputValue = (value: number | null, rawInvalid?: string): string => {
    if (rawInvalid !== undefined) return rawInvalid;
    return value === null || value === undefined ? '' : String(value);
  };

  return (
    <div className="space-y-5">
      {/* 1. Zonas geográficas */}
      <section className="rounded-xl border border-[#DCE4EF] bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F7FAFE] px-4 py-2.5 border-b border-[#E5ECF6]">
          <div>
            <h4 className="font-display text-sm font-bold text-[#153057]">
              1. Obras, autores e intérpretes por zonas geográficas
            </h4>
            {isZonesCumulative && (
              <p className="text-[11px] text-[#5B708F] mt-0.5">
                Cantidad acumulada reportada por zona (no equivale a obras, autores ni intérpretes
                únicos) · % recalculados sobre el total general.
              </p>
            )}
          </div>
          <span className="text-[11px] font-mono font-semibold text-[#5B708F] shrink-0">
            {zones.length} {zones.length === 1 ? 'fila' : 'filas'}
          </span>
        </div>
        {zones.length === 0 ? (
          <p className="px-4 py-5 text-xs text-[#A33737] bg-[#FDF6F6]">
            No se extrajeron filas para esta tabla.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr>
                  <th className={cn(thClass, 'text-center w-14')}>No</th>
                  <th className={cn(thClass, 'min-w-[160px]')}>Zonas</th>
                  <th className={cn(thClass, 'text-right min-w-[105px]')}>
                    {isZonesCumulative ? 'Obras (acum. rep.)' : 'Cant. obras'}
                  </th>
                  <th className={cn(thClass, 'text-right min-w-[74px]')}>%</th>
                  <th className={cn(thClass, 'text-right min-w-[112px]')}>
                    {isZonesCumulative ? 'Autores (acum. rep.)' : 'Cant. autores'}
                  </th>
                  <th className={cn(thClass, 'text-right min-w-[74px]')}>%</th>
                  <th className={cn(thClass, 'text-right min-w-[126px]')}>
                    {isZonesCumulative ? 'Intérpretes (acum. rep.)' : 'Cant. intérpretes'}
                  </th>
                  <th className={cn(thClass, 'text-right min-w-[74px]')}>%</th>
                </tr>
              </thead>
              <tbody>
                {zones.map((row, idx) => {
                  const isTotal = row.zona.toLowerCase().includes('total');
                  const numFields: Array<
                    | 'cantidadObras'
                    | 'porcientoObras'
                    | 'cantidadAutores'
                    | 'porcientoAutores'
                    | 'cantidadInterpretes'
                    | 'porcientoInterpretes'
                  > = [
                    'cantidadObras',
                    'porcientoObras',
                    'cantidadAutores',
                    'porcientoAutores',
                    'cantidadInterpretes',
                    'porcientoInterpretes',
                  ];
                  return (
                    <tr
                      key={`z-${idx}`}
                      className={cn(isTotal ? 'bg-[#EEF4FC] font-semibold' : 'hover:bg-[#FAFBFD]')}
                    >
                      <td className={cn(tdClass, 'text-center font-mono')}>
                        {editable ? (
                          <input
                            type="text"
                            value={row.no}
                            onChange={(e) => onEditZoneText?.(idx, 'no', e.target.value)}
                            className={cn(editableInputClass(false, false), 'text-center font-mono')}
                          />
                        ) : (
                          row.no || ''
                        )}
                      </td>
                      <td className={cn(tdClass, 'font-medium text-[#153057]')}>
                        {editable ? (
                          <input
                            type="text"
                            value={row.zona}
                            placeholder="Faltante"
                            onChange={(e) => onEditZoneText?.(idx, 'zona', e.target.value)}
                            className={editableInputClass(false, !row.zona.trim())}
                          />
                        ) : (
                          renderTextCell(row.zona, highlightMissing)
                        )}
                      </td>
                      {numFields.map((field) => {
                        const rawInvalid = invalidRawCells[`zones:${idx}:${field}`];
                        const val = row[field];
                        const isPctField = field.startsWith('porciento');
                        return (
                          <td key={field} className={cn(tdClass, 'text-right')}>
                            {editable ? (
                              <input
                                type="text"
                                inputMode="decimal"
                                value={numInputValue(val, rawInvalid)}
                                placeholder="—"
                                onChange={(e) => onEditZoneNumber?.(idx, field, e.target.value)}
                                className={editableInputClass(
                                  Boolean(rawInvalid),
                                  val === null && !rawInvalid,
                                  true
                                )}
                              />
                            ) : (
                              renderNumCell(
                                val,
                                rawInvalid,
                                highlightMissing,
                                isConsolidated && !isPctField,
                                isPctField
                              )
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 2. Obras musicales más difundidas */}
      <section className="rounded-xl border border-[#DCE4EF] bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F7FAFE] px-4 py-2.5 border-b border-[#E5ECF6]">
          <div>
            <h4 className="font-display text-sm font-bold text-[#153057]">
              2. Obras musicales más difundidas
            </h4>
            {consolidatedMeta?.partialTopListNote && (
              <p className="text-[11px] text-[#5B708F] mt-0.5">
                Ranking según los datos reportados · agrupado por obra y ordenado por frecuencia
                acumulada.
              </p>
            )}
          </div>
          <span className="text-[11px] font-mono font-semibold text-[#5B708F] shrink-0">
            {isConsolidated &&
            consolidatedMeta?.totalCandidates &&
            consolidatedMeta.totalCandidates.topWorks > topWorks.length
              ? `Top ${topWorks.length} de ${consolidatedMeta.totalCandidates.topWorks}`
              : `${topWorks.length} ${topWorks.length === 1 ? 'fila' : 'filas'}`}
          </span>
        </div>
        {topWorks.length === 0 ? (
          <p className="px-4 py-5 text-xs text-[#6E809B]">
            Sin filas extraídas para obras musicales más difundidas.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr>
                  <th className={cn(thClass, 'text-center w-14')}>No</th>
                  <th className={cn(thClass, 'min-w-[150px]')}>Título</th>
                  <th className={cn(thClass, 'min-w-[170px]')}>Intérprete / versión</th>
                  <th className={cn(thClass, 'min-w-[92px]')}>Nac</th>
                  <th className={cn(thClass, 'min-w-[150px]')}>Autor</th>
                  <th className={cn(thClass, 'min-w-[92px]')}>Nac</th>
                  <th className={cn(thClass, 'text-right min-w-[82px]')}>{rankingFrecHeader}</th>
                </tr>
              </thead>
              <tbody>
                {topWorks.map((row, idx) => {
                  const freqInvalid = invalidRawCells[`topWorks:${idx}:frecuencia`];
                  return (
                    <tr key={`w-${idx}`} className="hover:bg-[#FAFBFD]">
                      <td className={cn(tdClass, 'text-center font-mono')}>
                        {editable ? (
                          <input
                            type="text"
                            value={row.no}
                            onChange={(e) => onEditWorkText?.(idx, 'no', e.target.value)}
                            className={cn(editableInputClass(false, false), 'text-center font-mono')}
                          />
                        ) : (
                          row.no || idx + 1
                        )}
                      </td>
                      <td className={cn(tdClass, 'font-semibold text-[#153057]')}>
                        {editable ? (
                          <input
                            type="text"
                            value={row.titulo}
                            placeholder="Faltante"
                            onChange={(e) => onEditWorkText?.(idx, 'titulo', e.target.value)}
                            className={editableInputClass(false, !row.titulo.trim())}
                          />
                        ) : (
                          renderTextCell(row.titulo, highlightMissing)
                        )}
                      </td>
                      <td className={tdClass}>
                        {editable ? (
                          <input
                            type="text"
                            value={row.interprete}
                            placeholder="Faltante"
                            onChange={(e) => onEditWorkText?.(idx, 'interprete', e.target.value)}
                            className={editableInputClass(false, !row.interprete.trim())}
                          />
                        ) : row.versions && row.versions.length > 1 ? (
                          <div className="space-y-1">
                            {row.versions.map((v, vIdx) => (
                              <div
                                key={`${idx}-v-${vIdx}`}
                                className="flex items-baseline justify-between gap-2 text-xs"
                              >
                                <span className="text-[#153057] font-medium">
                                  {v.interprete || '—'}
                                </span>
                                <span className="text-[11px] font-mono text-[#5B708F] shrink-0">
                                  Frec: {v.frecuencia !== null ? formatDisplayNumber(v.frecuencia, isConsolidated) : '—'}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          renderTextCell(row.interprete, highlightMissing)
                        )}
                      </td>
                      <td className={tdClass}>
                        {editable ? (
                          <input
                            type="text"
                            value={row.nacInterprete}
                            placeholder="Faltante"
                            onChange={(e) =>
                              onEditWorkText?.(idx, 'nacInterprete', e.target.value)
                            }
                            className={editableInputClass(false, !row.nacInterprete.trim())}
                          />
                        ) : row.versions && row.versions.length > 1 ? (
                          <div className="space-y-1">
                            {row.versions.map((v, vIdx) => (
                              <div key={`${idx}-vn-${vIdx}`} className="text-xs">
                                {v.nacInterprete || '—'}
                              </div>
                            ))}
                          </div>
                        ) : (
                          renderTextCell(row.nacInterprete, highlightMissing)
                        )}
                      </td>
                      <td className={tdClass}>
                        {editable ? (
                          <input
                            type="text"
                            value={row.autor}
                            placeholder="Faltante"
                            onChange={(e) => onEditWorkText?.(idx, 'autor', e.target.value)}
                            className={editableInputClass(false, !row.autor.trim())}
                          />
                        ) : (
                          renderTextCell(row.autor, highlightMissing)
                        )}
                      </td>
                      <td className={tdClass}>
                        {editable ? (
                          <input
                            type="text"
                            value={row.nacAutor}
                            placeholder="Faltante"
                            onChange={(e) => onEditWorkText?.(idx, 'nacAutor', e.target.value)}
                            className={editableInputClass(false, !row.nacAutor.trim())}
                          />
                        ) : (
                          renderTextCell(row.nacAutor, highlightMissing)
                        )}
                      </td>
                      <td className={cn(tdClass, 'text-right font-semibold text-[#153057]')}>
                        {editable ? (
                          <input
                            type="text"
                            inputMode="decimal"
                            value={numInputValue(row.frecuencia, freqInvalid)}
                            placeholder="—"
                            onChange={(e) =>
                              onEditWorkNumber?.(idx, 'frecuencia', e.target.value)
                            }
                            className={editableInputClass(
                              Boolean(freqInvalid),
                              row.frecuencia === null && !freqInvalid,
                              true
                            )}
                          />
                        ) : (
                          renderNumCell(row.frecuencia, freqInvalid, highlightMissing, isConsolidated)
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 3. Autores más difundidos */}
      <section className="rounded-xl border border-[#DCE4EF] bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F7FAFE] px-4 py-2.5 border-b border-[#E5ECF6]">
          <div>
            <h4 className="font-display text-sm font-bold text-[#153057]">
              3. Autores más difundidos
            </h4>
            {isCumulativeQty && (
              <p className="text-[11px] text-[#5B708F] mt-0.5">
                Cant. acumulada reportada (suma de totales mensuales) · ordenado por frecuencia
                acumulada.
              </p>
            )}
          </div>
          <span className="text-[11px] font-mono font-semibold text-[#5B708F] shrink-0">
            {isConsolidated &&
            consolidatedMeta?.totalCandidates &&
            consolidatedMeta.totalCandidates.topAuthors > topAuthors.length
              ? `Top ${topAuthors.length} de ${consolidatedMeta.totalCandidates.topAuthors}`
              : `${topAuthors.length} ${topAuthors.length === 1 ? 'fila' : 'filas'}`}
          </span>
        </div>
        {topAuthors.length === 0 ? (
          <p className="px-4 py-5 text-xs text-[#6E809B]">
            Sin filas extraídas para autores más difundidos.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr>
                  <th className={cn(thClass, 'text-center w-14')}>No</th>
                  <th className={cn(thClass, 'min-w-[180px]')}>Autores</th>
                  <th className={cn(thClass, 'min-w-[96px]')}>Nac</th>
                  <th className={cn(thClass, 'text-right min-w-[116px]')}>{rankingCantHeader}</th>
                  <th className={cn(thClass, 'text-right min-w-[90px]')}>{rankingFrecHeader}</th>
                </tr>
              </thead>
              <tbody>
                {topAuthors.map((row, idx) => {
                  const cantInv = invalidRawCells[`topAuthors:${idx}:cantidad`];
                  const freqInv = invalidRawCells[`topAuthors:${idx}:frecuencia`];
                  return (
                    <tr key={`a-${idx}`} className="hover:bg-[#FAFBFD]">
                      <td className={cn(tdClass, 'text-center font-mono')}>
                        {editable ? (
                          <input
                            type="text"
                            value={row.no}
                            onChange={(e) => onEditAuthorText?.(idx, 'no', e.target.value)}
                            className={cn(editableInputClass(false, false), 'text-center font-mono')}
                          />
                        ) : (
                          row.no || idx + 1
                        )}
                      </td>
                      <td className={cn(tdClass, 'font-semibold text-[#153057]')}>
                        {editable ? (
                          <input
                            type="text"
                            value={row.autor}
                            placeholder="Faltante"
                            onChange={(e) => onEditAuthorText?.(idx, 'autor', e.target.value)}
                            className={editableInputClass(false, !row.autor.trim())}
                          />
                        ) : (
                          renderTextCell(row.autor, highlightMissing)
                        )}
                      </td>
                      <td className={tdClass}>
                        {editable ? (
                          <input
                            type="text"
                            value={row.nac}
                            placeholder="Faltante"
                            onChange={(e) => onEditAuthorText?.(idx, 'nac', e.target.value)}
                            className={editableInputClass(false, !row.nac.trim())}
                          />
                        ) : (
                          renderTextCell(row.nac, highlightMissing)
                        )}
                      </td>
                      <td className={cn(tdClass, 'text-right')}>
                        {editable ? (
                          <input
                            type="text"
                            inputMode="decimal"
                            value={numInputValue(row.cantidad, cantInv)}
                            placeholder="—"
                            onChange={(e) => onEditAuthorNumber?.(idx, 'cantidad', e.target.value)}
                            className={editableInputClass(
                              Boolean(cantInv),
                              row.cantidad === null && !cantInv,
                              true
                            )}
                          />
                        ) : (
                          renderNumCell(row.cantidad, cantInv, highlightMissing, isConsolidated)
                        )}
                      </td>
                      <td className={cn(tdClass, 'text-right font-semibold text-[#153057]')}>
                        {editable ? (
                          <input
                            type="text"
                            inputMode="decimal"
                            value={numInputValue(row.frecuencia, freqInv)}
                            placeholder="—"
                            onChange={(e) =>
                              onEditAuthorNumber?.(idx, 'frecuencia', e.target.value)
                            }
                            className={editableInputClass(
                              Boolean(freqInv),
                              row.frecuencia === null && !freqInv,
                              true
                            )}
                          />
                        ) : (
                          renderNumCell(row.frecuencia, freqInv, highlightMissing, isConsolidated)
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 4. Intérpretes más difundidos */}
      <section className="rounded-xl border border-[#DCE4EF] bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F7FAFE] px-4 py-2.5 border-b border-[#E5ECF6]">
          <div>
            <h4 className="font-display text-sm font-bold text-[#153057]">
              4. Intérpretes más difundidos
            </h4>
            {isCumulativeQty && (
              <p className="text-[11px] text-[#5B708F] mt-0.5">
                Cant. acumulada reportada (suma de totales mensuales) · ordenado por frecuencia
                acumulada.
              </p>
            )}
          </div>
          <span className="text-[11px] font-mono font-semibold text-[#5B708F] shrink-0">
            {isConsolidated &&
            consolidatedMeta?.totalCandidates &&
            consolidatedMeta.totalCandidates.topInterpreters > topInterpreters.length
              ? `Top ${topInterpreters.length} de ${consolidatedMeta.totalCandidates.topInterpreters}`
              : `${topInterpreters.length} ${topInterpreters.length === 1 ? 'fila' : 'filas'}`}
          </span>
        </div>
        {topInterpreters.length === 0 ? (
          <p className="px-4 py-5 text-xs text-[#6E809B]">
            Sin filas extraídas para intérpretes más difundidos.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr>
                  <th className={cn(thClass, 'text-center w-14')}>No</th>
                  <th className={cn(thClass, 'min-w-[180px]')}>Intérpretes</th>
                  <th className={cn(thClass, 'min-w-[96px]')}>Nac</th>
                  <th className={cn(thClass, 'text-right min-w-[116px]')}>{rankingCantHeader}</th>
                  <th className={cn(thClass, 'text-right min-w-[90px]')}>{rankingFrecHeader}</th>
                </tr>
              </thead>
              <tbody>
                {topInterpreters.map((row, idx) => {
                  const cantInv = invalidRawCells[`topInterpreters:${idx}:cantidad`];
                  const freqInv = invalidRawCells[`topInterpreters:${idx}:frecuencia`];
                  return (
                    <tr key={`i-${idx}`} className="hover:bg-[#FAFBFD]">
                      <td className={cn(tdClass, 'text-center font-mono')}>
                        {editable ? (
                          <input
                            type="text"
                            value={row.no}
                            onChange={(e) => onEditInterpreterText?.(idx, 'no', e.target.value)}
                            className={cn(editableInputClass(false, false), 'text-center font-mono')}
                          />
                        ) : (
                          row.no || idx + 1
                        )}
                      </td>
                      <td className={cn(tdClass, 'font-semibold text-[#153057]')}>
                        {editable ? (
                          <input
                            type="text"
                            value={row.interprete}
                            placeholder="Faltante"
                            onChange={(e) =>
                              onEditInterpreterText?.(idx, 'interprete', e.target.value)
                            }
                            className={editableInputClass(false, !row.interprete.trim())}
                          />
                        ) : (
                          renderTextCell(row.interprete, highlightMissing)
                        )}
                      </td>
                      <td className={tdClass}>
                        {editable ? (
                          <input
                            type="text"
                            value={row.nac}
                            placeholder="Faltante"
                            onChange={(e) => onEditInterpreterText?.(idx, 'nac', e.target.value)}
                            className={editableInputClass(false, !row.nac.trim())}
                          />
                        ) : (
                          renderTextCell(row.nac, highlightMissing)
                        )}
                      </td>
                      <td className={cn(tdClass, 'text-right')}>
                        {editable ? (
                          <input
                            type="text"
                            inputMode="decimal"
                            value={numInputValue(row.cantidad, cantInv)}
                            placeholder="—"
                            onChange={(e) =>
                              onEditInterpreterNumber?.(idx, 'cantidad', e.target.value)
                            }
                            className={editableInputClass(
                              Boolean(cantInv),
                              row.cantidad === null && !cantInv,
                              true
                            )}
                          />
                        ) : (
                          renderNumCell(row.cantidad, cantInv, highlightMissing, isConsolidated)
                        )}
                      </td>
                      <td className={cn(tdClass, 'text-right font-semibold text-[#153057]')}>
                        {editable ? (
                          <input
                            type="text"
                            inputMode="decimal"
                            value={numInputValue(row.frecuencia, freqInv)}
                            placeholder="—"
                            onChange={(e) =>
                              onEditInterpreterNumber?.(idx, 'frecuencia', e.target.value)
                            }
                            className={editableInputClass(
                              Boolean(freqInv),
                              row.frecuencia === null && !freqInv,
                              true
                            )}
                          />
                        ) : (
                          renderNumCell(row.frecuencia, freqInv, highlightMissing, isConsolidated)
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 5. Géneros más difundidos */}
      <section className="rounded-xl border border-[#DCE4EF] bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F7FAFE] px-4 py-2.5 border-b border-[#E5ECF6]">
          <div>
            <h4 className="font-display text-sm font-bold text-[#153057]">
              5. Géneros más difundidos
            </h4>
            {isCumulativeQty && (
              <p className="text-[11px] text-[#5B708F] mt-0.5">
                Cant. acumulada reportada (suma de totales mensuales) · ordenado por frecuencia
                acumulada.
              </p>
            )}
          </div>
          <span className="text-[11px] font-mono font-semibold text-[#5B708F] shrink-0">
            {isConsolidated &&
            consolidatedMeta?.totalCandidates &&
            consolidatedMeta.totalCandidates.topGenres > topGenres.length
              ? `Top ${topGenres.length} de ${consolidatedMeta.totalCandidates.topGenres}`
              : `${topGenres.length} ${topGenres.length === 1 ? 'fila' : 'filas'}`}
          </span>
        </div>
        {topGenres.length === 0 ? (
          <p className="px-4 py-5 text-xs text-[#6E809B]">
            Sin filas extraídas para géneros más difundidos.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr>
                  <th className={cn(thClass, 'text-center w-14')}>No</th>
                  <th className={cn(thClass, 'min-w-[180px]')}>Géneros</th>
                  <th className={cn(thClass, 'min-w-[96px]')}>Nac</th>
                  <th className={cn(thClass, 'text-right min-w-[116px]')}>{rankingCantHeader}</th>
                  <th className={cn(thClass, 'text-right min-w-[90px]')}>{rankingFrecHeader}</th>
                </tr>
              </thead>
              <tbody>
                {topGenres.map((row, idx) => {
                  const cantInv = invalidRawCells[`topGenres:${idx}:cantidad`];
                  const freqInv = invalidRawCells[`topGenres:${idx}:frecuencia`];
                  return (
                    <tr key={`g-${idx}`} className="hover:bg-[#FAFBFD]">
                      <td className={cn(tdClass, 'text-center font-mono')}>
                        {editable ? (
                          <input
                            type="text"
                            value={row.no}
                            onChange={(e) => onEditGenreText?.(idx, 'no', e.target.value)}
                            className={cn(editableInputClass(false, false), 'text-center font-mono')}
                          />
                        ) : (
                          row.no || idx + 1
                        )}
                      </td>
                      <td className={cn(tdClass, 'font-semibold text-[#153057]')}>
                        {editable ? (
                          <input
                            type="text"
                            value={row.genero}
                            placeholder="Faltante"
                            onChange={(e) => onEditGenreText?.(idx, 'genero', e.target.value)}
                            className={editableInputClass(false, !row.genero.trim())}
                          />
                        ) : (
                          renderTextCell(row.genero, highlightMissing)
                        )}
                      </td>
                      <td className={tdClass}>
                        {editable ? (
                          <input
                            type="text"
                            value={row.nac}
                            placeholder="Faltante"
                            onChange={(e) => onEditGenreText?.(idx, 'nac', e.target.value)}
                            className={editableInputClass(false, !row.nac.trim())}
                          />
                        ) : (
                          renderTextCell(row.nac, highlightMissing)
                        )}
                      </td>
                      <td className={cn(tdClass, 'text-right')}>
                        {editable ? (
                          <input
                            type="text"
                            inputMode="decimal"
                            value={numInputValue(row.cantidad, cantInv)}
                            placeholder="—"
                            onChange={(e) => onEditGenreNumber?.(idx, 'cantidad', e.target.value)}
                            className={editableInputClass(
                              Boolean(cantInv),
                              row.cantidad === null && !cantInv,
                              true
                            )}
                          />
                        ) : (
                          renderNumCell(row.cantidad, cantInv, highlightMissing, isConsolidated)
                        )}
                      </td>
                      <td className={cn(tdClass, 'text-right font-semibold text-[#153057]')}>
                        {editable ? (
                          <input
                            type="text"
                            inputMode="decimal"
                            value={numInputValue(row.frecuencia, freqInv)}
                            placeholder="—"
                            onChange={(e) =>
                              onEditGenreNumber?.(idx, 'frecuencia', e.target.value)
                            }
                            className={editableInputClass(
                              Boolean(freqInv),
                              row.frecuencia === null && !freqInv,
                              true
                            )}
                          />
                        ) : (
                          renderNumCell(row.frecuencia, freqInv, highlightMissing, isConsolidated)
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
