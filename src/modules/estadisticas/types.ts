export interface ZoneRow {
  no: string;
  zona: string;
  cantidadObras: number | null;
  porcientoObras: number | null;
  cantidadAutores: number | null;
  porcientoAutores: number | null;
  cantidadInterpretes: number | null;
  porcientoInterpretes: number | null;
}

export interface WorkVersionBreakdown {
  interprete: string;
  nacInterprete: string;
  frecuencia: number | null;
  appearances: number;
}

export interface TopWorkRow {
  no: string;
  titulo: string;
  interprete: string;
  nacInterprete: string;
  autor: string;
  nacAutor: string;
  frecuencia: number | null;
  versions?: WorkVersionBreakdown[];
}

export interface ConsolidatedTableMeta {
  isConsolidated: boolean;
  reportsIncluded: number;
  quantityBasis: 'reported_cumulative' | 'distinct_works';
  zonesQuantityBasis: 'reported_cumulative' | 'distinct_works';
  partialTopListNote: boolean;
  topLimit?: number;
  totalCandidates?: {
    topWorks: number;
    topAuthors: number;
    topInterpreters: number;
    topGenres: number;
  };
}

export interface TopAuthorRow {
  no: string;
  autor: string;
  nac: string;
  cantidad: number | null;
  frecuencia: number | null;
}

export interface TopInterpreterRow {
  no: string;
  interprete: string;
  nac: string;
  cantidad: number | null;
  frecuencia: number | null;
}

export interface TopGenreRow {
  no: string;
  genero: string;
  nac: string;
  cantidad: number | null;
  frecuencia: number | null;
}

export type GeneralTableKey =
  | 'metadata'
  | 'zones'
  | 'topWorks'
  | 'topAuthors'
  | 'topInterpreters'
  | 'topGenres';

export interface ImportIssue {
  severity: 'error' | 'warning';
  section: GeneralTableKey;
  row?: number; // 1-based data row number
  field?: string;
  message: string;
}

export interface RawCellTextMap {
  // Maps `${section}:${rowIndex}:${field}` -> raw invalid string when parsing failed
  [key: string]: string;
}

export interface ParsedGeneralStatsDocx {
  sourceFileName: string;
  detectedStationName: string | null;
  detectedStationRaw: string | null;
  detectedProvince?: string | null;
  detectedMonth: number | null; // 1..12
  detectedYear: number | null;
  zones: ZoneRow[];
  topWorks: TopWorkRow[];
  topAuthors: TopAuthorRow[];
  topInterpreters: TopInterpreterRow[];
  topGenres: TopGenreRow[];
  foundTables: Record<Exclude<GeneralTableKey, 'metadata'>, boolean>;
  ignoredTextBlocks: number;
  issues: ImportIssue[];
  invalidRawCells: RawCellTextMap;
}

export const MONTH_LABELS_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

export const TABLE_LABELS_ES: Record<GeneralTableKey, string> = {
  metadata: 'Encabezado del informe',
  zones: 'Obras, autores e intérpretes por zonas geográficas',
  topWorks: 'Obras musicales más difundidas',
  topAuthors: 'Autores más difundidos',
  topInterpreters: 'Intérpretes más difundidos',
  topGenres: 'Géneros más difundidos',
};

export function formatMonthYearEs(month: number, year: number): string {
  const mName = MONTH_LABELS_ES[month - 1] || `Mes ${month}`;
  return `${mName} ${year}`;
}
