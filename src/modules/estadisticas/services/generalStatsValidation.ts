import { classifyZoneKey } from './generalStatsConsolidator';
import type {
  GeneralTableKey,
  ImportIssue,
  RawCellTextMap,
  TopAuthorRow,
  TopGenreRow,
  TopInterpreterRow,
  TopWorkRow,
  ZoneRow,
} from '../types';

export function parseEditableNumber(raw: string): {
  value: number | null;
  invalidRaw: string | null;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { value: null, invalidRaw: null };
  }
  const cleaned = trimmed.replace(/%/g, '').replace(/\s+/g, '').replace(',', '.');
  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) {
    return { value: null, invalidRaw: trimmed };
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) {
    return { value: null, invalidRaw: trimmed };
  }
  return { value: num, invalidRaw: null };
}

export function recomputeTableIssues(data: {
  zones: ZoneRow[];
  topWorks: TopWorkRow[];
  topAuthors: TopAuthorRow[];
  topInterpreters: TopInterpreterRow[];
  topGenres: TopGenreRow[];
  invalidRawCells: RawCellTextMap;
  metadataIssues?: ImportIssue[];
}): ImportIssue[] {
  const issues: ImportIssue[] = [...(data.metadataIssues || [])];

  const checkNum = (
    section: Exclude<GeneralTableKey, 'metadata'>,
    rowIdx: number,
    field: string,
    label: string,
    val: number | null
  ) => {
    const rawInvalid = data.invalidRawCells[`${section}:${rowIdx}:${field}`];
    if (rawInvalid) {
      issues.push({
        severity: 'error',
        section,
        row: rowIdx + 1,
        field,
        message: `Fila ${rowIdx + 1}: valor inválido "${rawInvalid}" en "${label}" (se esperaba número).`,
      });
    } else if (val === null || val === undefined) {
      issues.push({
        severity: 'warning',
        section,
        row: rowIdx + 1,
        field,
        message: `Fila ${rowIdx + 1}: dato faltante en "${label}".`,
      });
    }
  };

  if (data.zones.length === 0) {
    issues.push({
      severity: 'error',
      section: 'zones',
      message: 'No se encontró la tabla de zonas geográficas o está vacía.',
    });
  } else {
    data.zones.forEach((r, i) => {
      if (!r.zona.trim()) {
        issues.push({
          severity: 'warning',
          section: 'zones',
          row: i + 1,
          field: 'zona',
          message: `Fila ${i + 1}: falta el nombre de la zona geográfica.`,
        });
      }
      checkNum('zones', i, 'cantidadObras', 'Cantidad de obras', r.cantidadObras);
      checkNum('zones', i, 'porcientoObras', '% obras', r.porcientoObras);
      checkNum('zones', i, 'cantidadAutores', 'Cantidad autores', r.cantidadAutores);
      checkNum('zones', i, 'porcientoAutores', '% autores', r.porcientoAutores);
      checkNum('zones', i, 'cantidadInterpretes', 'Cantidad intérpretes', r.cantidadInterpretes);
      checkNum('zones', i, 'porcientoInterpretes', '% intérpretes', r.porcientoInterpretes);
    });

    // Arithmetic consistency check: foreign sub-zones MUST sum to Extranjera, and Cuba + Extranjera = Total general
    const subKeys = new Set([
      'latinoam',
      'norteamericana',
      'europa',
      'asia',
      'africa',
      'otras_zonas',
    ]);
    const metrics: Array<{
      field: 'cantidadObras' | 'cantidadAutores' | 'cantidadInterpretes';
      label: string;
    }> = [
      { field: 'cantidadObras', label: 'obras' },
      { field: 'cantidadAutores', label: 'autores' },
      { field: 'cantidadInterpretes', label: 'intérpretes' },
    ];

    for (const { field, label } of metrics) {
      let cuba: number | null = null;
      let ext: number | null = null;
      let total: number | null = null;
      let subSum = 0;
      let hasSub = false;

      for (const z of data.zones) {
        const val = z[field];
        if (val === null || val === undefined) continue;
        const { key } = classifyZoneKey(z.zona);
        if (key === 'cuba') cuba = (cuba ?? 0) + val;
        else if (key === 'extranjera') ext = (ext ?? 0) + val;
        else if (key === 'total_general') total = (total ?? 0) + val;
        else if (subKeys.has(key)) {
          subSum += val;
          hasSub = true;
        }
      }

      if (hasSub && ext !== null && subSum !== ext) {
        issues.push({
          severity: 'warning',
          section: 'zones',
          field,
          message: `Descuadre en ${label}: las zonas extranjeras suman ${subSum}, pero "Extranjera" indica ${ext}.`,
        });
      }
      if (cuba !== null && ext !== null && total !== null && cuba + ext !== total) {
        issues.push({
          severity: 'warning',
          section: 'zones',
          field,
          message: `Descuadre en ${label}: Cuba (${cuba}) + Extranjera (${ext}) = ${cuba + ext}, pero "Total general" indica ${total}.`,
        });
      }
    }
  }

  data.topWorks.forEach((r, i) => {
    if (!r.titulo.trim()) {
      issues.push({
        severity: 'warning',
        section: 'topWorks',
        row: i + 1,
        field: 'titulo',
        message: `Fila ${i + 1}: falta el Título de la obra.`,
      });
    }
    if (!r.interprete.trim()) {
      issues.push({
        severity: 'warning',
        section: 'topWorks',
        row: i + 1,
        field: 'interprete',
        message: `Fila ${i + 1}: falta el Intérprete de "${r.titulo || 'la obra'}".`,
      });
    }
    if (!r.nacInterprete.trim()) {
      issues.push({
        severity: 'warning',
        section: 'topWorks',
        row: i + 1,
        field: 'nacInterprete',
        message: `Fila ${i + 1}: falta la nacionalidad (Nac) del intérprete.`,
      });
    }
    if (!r.autor.trim()) {
      issues.push({
        severity: 'warning',
        section: 'topWorks',
        row: i + 1,
        field: 'autor',
        message: `Fila ${i + 1}: falta el Autor de "${r.titulo || 'la obra'}".`,
      });
    }
    if (!r.nacAutor.trim()) {
      issues.push({
        severity: 'warning',
        section: 'topWorks',
        row: i + 1,
        field: 'nacAutor',
        message: `Fila ${i + 1}: falta la nacionalidad (Nac) del autor.`,
      });
    }
    checkNum('topWorks', i, 'frecuencia', 'Frec.', r.frecuencia);
  });

  const checkFiveCol = (
    section: 'topAuthors' | 'topInterpreters' | 'topGenres',
    rows: Array<{ name: string; nac: string; cantidad: number | null; frecuencia: number | null }>,
    label: string
  ) => {
    rows.forEach((r, i) => {
      if (!r.name.trim()) {
        issues.push({
          severity: 'warning',
          section,
          row: i + 1,
          field: 'name',
          message: `Fila ${i + 1}: falta el campo "${label}".`,
        });
      }
      if (!r.nac.trim()) {
        issues.push({
          severity: 'warning',
          section,
          row: i + 1,
          field: 'nac',
          message: `Fila ${i + 1}: falta la nacionalidad (Nac) para "${r.name || label}".`,
        });
      }
      checkNum(section, i, 'cantidad', 'Cant.', r.cantidad);
      checkNum(section, i, 'frecuencia', 'Frec.', r.frecuencia);
    });
  };

  checkFiveCol(
    'topAuthors',
    data.topAuthors.map((a) => ({
      name: a.autor,
      nac: a.nac,
      cantidad: a.cantidad,
      frecuencia: a.frecuencia,
    })),
    'Autores'
  );
  checkFiveCol(
    'topInterpreters',
    data.topInterpreters.map((a) => ({
      name: a.interprete,
      nac: a.nac,
      cantidad: a.cantidad,
      frecuencia: a.frecuencia,
    })),
    'Intérpretes'
  );
  checkFiveCol(
    'topGenres',
    data.topGenres.map((a) => ({
      name: a.genero,
      nac: a.nac,
      cantidad: a.cantidad,
      frecuencia: a.frecuencia,
    })),
    'Géneros'
  );

  return issues;
}
