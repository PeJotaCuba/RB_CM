import { normalizeStationKey } from '../../../../convex/lib/stations';
import type { CachedGeneralStatsReport } from '../../../core/db/database';
import type {
  ConsolidatedTableMeta,
  TopAuthorRow,
  TopGenreRow,
  TopInterpreterRow,
  TopWorkRow,
  WorkVersionBreakdown,
  ZoneRow,
} from '../types';

export const CONSOLIDATED_TOP_LIMIT = 5;

export interface DetailedWorkBroadcast {
  titulo: string;
  autor: string;
  interprete: string;
  genero?: string;
  zona?: string;
}

export interface ReconciledZonesResult {
  zones: ZoneRow[];
  adjustments: string[];
}

export interface ConsolidatedGeneralStatsResult {
  reportsIncluded: number;
  includedReportKeys: string[];
  zones: ZoneRow[];
  zoneAdjustments: string[];
  topWorks: TopWorkRow[];
  topAuthors: TopAuthorRow[];
  topInterpreters: TopInterpreterRow[];
  topGenres: TopGenreRow[];
  meta: ConsolidatedTableMeta;
}

const CANONICAL_ZONE_ORDER = [
  { key: 'cuba', label: 'Cuba', defaultNo: '1', kind: 'cuba' as const },
  { key: 'extranjera', label: 'Extranjera', defaultNo: '2', kind: 'extranjera' as const },
  { key: 'total_general', label: 'Total general', defaultNo: '', kind: 'total' as const },
  {
    key: 'latinoam',
    label: 'Latinoam. y del Caribe',
    defaultNo: '',
    kind: 'subzone' as const,
  },
  { key: 'norteamericana', label: 'Norteamericana', defaultNo: '', kind: 'subzone' as const },
  { key: 'europa', label: 'Europa', defaultNo: '', kind: 'subzone' as const },
  { key: 'asia', label: 'Asia', defaultNo: '', kind: 'subzone' as const },
  { key: 'africa', label: 'África', defaultNo: '', kind: 'subzone' as const },
  { key: 'otras_zonas', label: 'Otras zonas', defaultNo: '', kind: 'subzone' as const },
] as const;

type CanonicalZoneKey = (typeof CANONICAL_ZONE_ORDER)[number]['key'];

const SUBZONE_KEYS: readonly CanonicalZoneKey[] = [
  'latinoam',
  'norteamericana',
  'europa',
  'asia',
  'africa',
  'otras_zonas',
];

function stripAccents(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function cleanDisplay(value: string): string {
  return value
    .replace(/\u00a0/g, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Unifies confirmed orthographic variants (accents, case, punctuation, extra spaces,
 * and standard radio abbreviations such as ORQ./ORQUESTA, CONJ./CONJUNTO, GPO./GRUPO,
 * SEPT./SEPTETO, FT./FEAT.) without merging distinct people or works.
 */
export function normalizeEntityName(raw: string): string {
  const base = stripAccents(cleanDisplay(raw))
    .replace(/[.,;:!?'"´`’‘“”()[\]{}\/\\\-–—]+/g, ' ')
    .replace(/&/g, ' y ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!base) return '';

  const tokenMap: Record<string, string> = {
    orq: 'orquesta',
    orqta: 'orquesta',
    conj: 'conjunto',
    sept: 'septeto',
    cuart: 'cuarteto',
    gpo: 'grupo',
    grp: 'grupo',
    feat: 'ft',
    featuring: 'ft',
  };

  return base
    .split(' ')
    .filter(Boolean)
    .map((tok) => tokenMap[tok] || tok)
    .join(' ');
}

function pickPreferredDisplay(current: string, candidate: string): string {
  const c = cleanDisplay(candidate);
  if (!c) return current;
  if (!current) return c;

  const score = (s: string): number => {
    let pts = 0;
    const accentMatches = s.match(/[áéíóúüñÁÉÍÓÚÜÑ]/g);
    pts += (accentMatches ? accentMatches.length : 0) * 4;
    if (/\b(?:orq|conj|gpo|grp|sept)\./i.test(s)) pts -= 3;
    pts += Math.min(s.length, 60) * 0.05;
    return pts;
  };

  return score(c) > score(current) ? c : current;
}

export function classifyZoneKey(rawZone: string): { key: string; display: string } {
  const display = cleanDisplay(rawZone);
  const norm = stripAccents(display).replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const compact = norm.replace(/\s+/g, '');

  if (compact === 'cuba') return { key: 'cuba', display: 'Cuba' };
  if (compact.startsWith('extranjer')) return { key: 'extranjera', display: 'Extranjera' };
  if (compact === 'total' || compact === 'totalgeneral') {
    return { key: 'total_general', display: 'Total general' };
  }
  if (compact.includes('latinoam') || compact.includes('caribe')) {
    return { key: 'latinoam', display: 'Latinoam. y del Caribe' };
  }
  if (compact.includes('norteam')) return { key: 'norteamericana', display: 'Norteamericana' };
  if (compact.startsWith('europ')) return { key: 'europa', display: 'Europa' };
  if (compact === 'asia') return { key: 'asia', display: 'Asia' };
  if (compact === 'africa') return { key: 'africa', display: 'África' };
  if (compact.includes('otraszona') || compact.includes('otrazona')) {
    return { key: 'otras_zonas', display: 'Otras zonas' };
  }
  return { key: `custom::${compact || 'sin_zona'}`, display: display || 'Sin zona' };
}

/**
 * Largest Remainder (Hamilton) integer rounding algorithm.
 * Guarantees integer percentages (no decimals/commas) that sum EXACTLY to `targetSum`
 * while never assigning a non-zero percentage to a zero-quantity item.
 */
export function distributeIntegerPercentages(
  quantities: Array<number | null>,
  denominator: number | null,
  targetSum: number
): Array<number | null> {
  if (denominator === null) {
    return quantities.map(() => null);
  }
  if (denominator <= 0 || targetSum <= 0) {
    return quantities.map((q) => (q === null ? null : 0));
  }

  const items = quantities.map((q, index) => {
    if (q === null) {
      return { index, qty: 0, isNull: true, floor: 0, remainder: -1 };
    }
    if (q <= 0) {
      return { index, qty: 0, isNull: false, floor: 0, remainder: 0 };
    }
    const exact = (q / denominator) * 100;
    const floor = Math.floor(exact);
    return {
      index,
      qty: q,
      isNull: false,
      floor,
      remainder: exact - floor,
    };
  });

  const nonNullItems = items.filter((it) => !it.isNull);
  let assigned = nonNullItems.reduce((sum, it) => sum + it.floor, 0);

  // If rounding floors fell short of targetSum, distribute +1 to largest remainders (only qty > 0)
  if (assigned < targetSum) {
    const eligible = nonNullItems
      .filter((it) => it.qty > 0)
      .sort((a, b) => {
        if (Math.abs(b.remainder - a.remainder) > 1e-12) return b.remainder - a.remainder;
        return b.qty - a.qty;
      });
    let remaining = targetSum - assigned;
    let cursor = 0;
    while (remaining > 0 && eligible.length > 0) {
      eligible[cursor % eligible.length].floor += 1;
      remaining -= 1;
      cursor += 1;
    }
  } else if (assigned > targetSum) {
    // Safeguard if sum of floors ever exceeded targetSum (e.g. non-standard denominators)
    const reducible = nonNullItems
      .filter((it) => it.floor > 0)
      .sort((a, b) => a.remainder - b.remainder);
    let excess = assigned - targetSum;
    let cursor = 0;
    while (excess > 0 && reducible.length > 0) {
      const target = reducible[cursor % reducible.length];
      if (target.floor > 0) {
        target.floor -= 1;
        excess -= 1;
      }
      cursor += 1;
      if (cursor > 1000) break;
    }
  }

  return items.map((it) => (it.isNull ? null : it.floor));
}

interface TripleMetric {
  obras: number | null;
  autores: number | null;
  interpretes: number | null;
}

function addNullable(a: number | null, b: number | null): number | null {
  if (a === null && b === null) return null;
  return (a ?? 0) + (b ?? 0);
}

/**
 * Computes exact integer percentages and reconciled totals for any ZoneRow[] table
 * (single month OR consolidated period):
 * 1. Foreign subtotal ("Extranjera") ALWAYS equals the exact sum of the 6 foreign sub-zones
 *    (Latinoam. y del Caribe + Norteamericana + Europa + Asia + África + Otras zonas)
 *    for Obras, Autores, and Intérpretes independently.
 * 2. "Total general" ALWAYS equals Cuba + Extranjera (never double-counting foreign sub-zones).
 * 3. Every percentage is an integer (no decimals/commas) computed via the Largest Remainder
 *    (Hamilton) method so Cuba% + Extranjera% === 100% and sum(foreign sub-zones%) === Extranjera%.
 */
export function reconcileZoneRows(rawZones: ZoneRow[]): ReconciledZonesResult {
  if (!rawZones || rawZones.length === 0) {
    return { zones: [], adjustments: [] };
  }

  const byKey = new Map<string, { display: string; no: string; metrics: TripleMetric }>();
  for (const spec of CANONICAL_ZONE_ORDER) {
    byKey.set(spec.key, {
      display: spec.label,
      no: spec.defaultNo,
      metrics: { obras: null, autores: null, interpretes: null },
    });
  }

  for (const row of rawZones) {
    const { key, display } = classifyZoneKey(row.zona);
    const prev = byKey.get(key);
    const baseMetrics = prev?.metrics || { obras: null, autores: null, interpretes: null };
    byKey.set(key, {
      display: prev?.display || display,
      no: key === 'total_general' ? '' : row.no || prev?.no || '',
      metrics: {
        obras: addNullable(baseMetrics.obras, row.cantidadObras),
        autores: addNullable(baseMetrics.autores, row.cantidadAutores),
        interpretes: addNullable(baseMetrics.interpretes, row.cantidadInterpretes),
      },
    });
  }

  const adjustments: string[] = [];
  const metricLabels: Record<keyof TripleMetric, string> = {
    obras: 'obras',
    autores: 'autores',
    interpretes: 'intérpretes',
  };

  const cubaEntry = byKey.get('cuba')!;
  const extEntry = byKey.get('extranjera')!;
  const totalEntry = byKey.get('total_general')!;

  const customKeys = Array.from(byKey.keys()).filter((k) => k.startsWith('custom::'));

  // Reconcile Extranjera = sum(6 foreign sub-zones) and Total general = Cuba + Extranjera
  for (const field of ['obras', 'autores', 'interpretes'] as const) {
    let subSum: number | null = null;
    for (const sk of SUBZONE_KEYS) {
      subSum = addNullable(subSum, byKey.get(sk)!.metrics[field]);
    }

    const reportedExt = extEntry.metrics[field];
    const reconciledExt = subSum !== null ? subSum : reportedExt;

    if (subSum !== null && reportedExt !== null && subSum !== reportedExt) {
      adjustments.push(
        `Extranjera (${metricLabels[field]}): ajustado de ${reportedExt} a ${subSum} para coincidir con la suma de las zonas extranjeras.`
      );
    }
    extEntry.metrics[field] = reconciledExt;

    const cubaVal = cubaEntry.metrics[field];
    const reportedTotal = totalEntry.metrics[field];
    const reconciledTotal =
      cubaVal !== null || reconciledExt !== null
        ? (cubaVal ?? 0) + (reconciledExt ?? 0)
        : reportedTotal;

    if (reconciledTotal !== null && reportedTotal !== null && reconciledTotal !== reportedTotal) {
      adjustments.push(
        `Total general (${metricLabels[field]}): ajustado de ${reportedTotal} a ${reconciledTotal} (Cuba + Extranjera).`
      );
    }
    totalEntry.metrics[field] = reconciledTotal;
  }

  // Compute Hamilton integer percentages for each column independently
  const pctByKey = new Map<string, TripleMetric>();
  for (const k of byKey.keys()) {
    pctByKey.set(k, { obras: null, autores: null, interpretes: null });
  }

  for (const field of ['obras', 'autores', 'interpretes'] as const) {
    const grandTotal = totalEntry.metrics[field];
    const [cubaPct, extPct] = distributeIntegerPercentages(
      [cubaEntry.metrics[field], extEntry.metrics[field]],
      grandTotal,
      grandTotal !== null && grandTotal > 0 ? 100 : 0
    );

    pctByKey.get('cuba')![field] = cubaPct;
    pctByKey.get('extranjera')![field] = extPct;
    pctByKey.get('total_general')![field] =
      grandTotal === null ? null : grandTotal > 0 ? 100 : 0;

    // Distribute integer percentages across the 6 foreign sub-zones summing EXACTLY to extPct
    const subQtys = SUBZONE_KEYS.map((sk) => byKey.get(sk)!.metrics[field]);
    const subPcts = distributeIntegerPercentages(subQtys, grandTotal, extPct ?? 0);
    SUBZONE_KEYS.forEach((sk, idx) => {
      pctByKey.get(sk)![field] = subPcts[idx];
    });

    for (const ck of customKeys) {
      const q = byKey.get(ck)!.metrics[field];
      pctByKey.get(ck)![field] =
        q === null || grandTotal === null
          ? null
          : grandTotal > 0
          ? Math.round((q / grandTotal) * 100)
          : 0;
    }
  }

  const orderedKeys = [...CANONICAL_ZONE_ORDER.map((s) => s.key), ...customKeys];
  const zones: ZoneRow[] = orderedKeys.map((key) => {
    const entry = byKey.get(key)!;
    const pct = pctByKey.get(key)!;
    return {
      no: key === 'total_general' ? '' : entry.no,
      zona: entry.display,
      cantidadObras: entry.metrics.obras,
      porcientoObras: pct.obras,
      cantidadAutores: entry.metrics.autores,
      porcientoAutores: pct.autores,
      cantidadInterpretes: entry.metrics.interpretes,
      porcientoInterpretes: pct.interpretes,
    };
  });

  return { zones, adjustments };
}

function consolidateZones(reports: CachedGeneralStatsReport[]): ReconciledZonesResult {
  const combinedRaw: ZoneRow[] = [];
  const perReportAdjustments: string[] = [];

  for (const report of reports) {
    if (!report.zones || report.zones.length === 0) continue;
    // Reconcile each monthly report first so its foreign subtotal equals the sum of its 6 sub-zones
    const reconciledMonth = reconcileZoneRows(report.zones);
    if (reconciledMonth.adjustments.length > 0) {
      perReportAdjustments.push(
        `${report.stationName} (${report.month}/${report.year}): ${reconciledMonth.adjustments.join(' ')}`
      );
    }
    combinedRaw.push(...reconciledMonth.zones);
  }

  if (combinedRaw.length === 0) {
    return { zones: [], adjustments: [] };
  }

  const finalReconciled = reconcileZoneRows(combinedRaw);
  return {
    zones: finalReconciled.zones,
    adjustments: [...perReportAdjustments, ...finalReconciled.adjustments],
  };
}

function mergeNationality(existing: string, incoming: string): string {
  const inc = cleanDisplay(incoming);
  if (!inc) return existing;
  if (!existing) return inc;

  const existingNorm = normalizeEntityName(existing);
  const incNorm = normalizeEntityName(inc);
  if (existingNorm === incNorm) {
    return pickPreferredDisplay(existing, inc);
  }
  if (existingNorm === '0' && incNorm !== '0') return inc;
  if (incNorm === '0' && existingNorm !== '0') return existing;

  const parts = existing.split(' / ').map(cleanDisplay);
  if (parts.some((p) => normalizeEntityName(p) === incNorm)) {
    return existing;
  }
  return `${existing} / ${inc}`;
}

function consolidateTopWorks(
  reports: CachedGeneralStatsReport[],
  topLimit: number
): { rows: TopWorkRow[]; totalCandidates: number } {
  interface WorkGroup {
    tituloKey: string;
    autorKey: string;
    titulo: string;
    autor: string;
    nacAutor: string;
    frecuencia: number | null;
    reportKeys: Set<string>;
    versions: Map<
      string,
      {
        interprete: string;
        nacInterprete: string;
        frecuencia: number | null;
        appearances: number;
      }
    >;
  }

  const groups = new Map<string, WorkGroup>();
  const pendingNoAuthor: Array<{
    reportKey: string;
    row: TopWorkRow;
    tituloKey: string;
    interpKey: string;
  }> = [];

  const addOccurrenceToGroup = (
    group: WorkGroup,
    reportKey: string,
    row: TopWorkRow,
    interpKey: string
  ) => {
    group.titulo = pickPreferredDisplay(group.titulo, row.titulo);
    if (cleanDisplay(row.autor)) {
      group.autor = pickPreferredDisplay(group.autor, row.autor);
    }
    group.nacAutor = mergeNationality(group.nacAutor, row.nacAutor);
    group.frecuencia = addNullable(group.frecuencia, row.frecuencia);
    group.reportKeys.add(reportKey);

    const vKey = interpKey || '__sin_interprete__';
    const existingV = group.versions.get(vKey);
    if (existingV) {
      existingV.interprete = pickPreferredDisplay(existingV.interprete, row.interprete);
      existingV.nacInterprete = mergeNationality(existingV.nacInterprete, row.nacInterprete);
      existingV.frecuencia = addNullable(existingV.frecuencia, row.frecuencia);
      existingV.appearances += 1;
    } else {
      group.versions.set(vKey, {
        interprete: cleanDisplay(row.interprete),
        nacInterprete: cleanDisplay(row.nacInterprete),
        frecuencia: row.frecuencia,
        appearances: 1,
      });
    }
  };

  // Pass 1: known author -> strictly (Title + Author) so homonyms of different authors never merge
  for (const report of reports) {
    for (const row of report.topWorks || []) {
      const tituloKey = normalizeEntityName(row.titulo);
      const autorKey = normalizeEntityName(row.autor);
      const interpKey = normalizeEntityName(row.interprete);
      if (!tituloKey && !autorKey && !interpKey) continue;

      if (!autorKey) {
        pendingNoAuthor.push({ reportKey: report.reportKey, row, tituloKey, interpKey });
        continue;
      }

      const groupKey = `${tituloKey}::author::${autorKey}`;
      let group = groups.get(groupKey);
      if (!group) {
        group = {
          tituloKey,
          autorKey,
          titulo: cleanDisplay(row.titulo),
          autor: cleanDisplay(row.autor),
          nacAutor: cleanDisplay(row.nacAutor),
          frecuencia: null,
          reportKeys: new Set(),
          versions: new Map(),
        };
        groups.set(groupKey, group);
      }
      addOccurrenceToGroup(group, report.reportKey, row, interpKey);
    }
  }

  // Pass 2: missing author -> merge only when (Title + Interpreter) matches a single Pass-1 work unambiguously
  for (const item of pendingNoAuthor) {
    const { reportKey, row, tituloKey, interpKey } = item;
    let matchedGroup: WorkGroup | null = null;
    if (tituloKey && interpKey) {
      const candidates: WorkGroup[] = [];
      for (const g of groups.values()) {
        if (g.tituloKey === tituloKey && g.versions.has(interpKey)) {
          candidates.push(g);
        }
      }
      if (candidates.length === 1) {
        matchedGroup = candidates[0];
      }
    }

    if (matchedGroup) {
      addOccurrenceToGroup(matchedGroup, reportKey, row, interpKey);
    } else {
      const fallbackKey = `${tituloKey}::no_author::${interpKey || '__none__'}`;
      let group = groups.get(fallbackKey);
      if (!group) {
        group = {
          tituloKey,
          autorKey: '',
          titulo: cleanDisplay(row.titulo),
          autor: '',
          nacAutor: cleanDisplay(row.nacAutor),
          frecuencia: null,
          reportKeys: new Set(),
          versions: new Map(),
        };
        groups.set(fallbackKey, group);
      }
      addOccurrenceToGroup(group, reportKey, row, interpKey);
    }
  }

  const ranked = Array.from(groups.values()).map((g) => {
    const sortedVersions: WorkVersionBreakdown[] = Array.from(g.versions.values()).sort((a, b) => {
      const fa = a.frecuencia ?? -1;
      const fb = b.frecuencia ?? -1;
      if (fb !== fa) return fb - fa;
      return a.interprete.localeCompare(b.interprete, 'es');
    });

    const primaryInterp = sortedVersions.map((v) => v.interprete).filter(Boolean).join(' / ');
    let mergedNacInterp = '';
    for (const v of sortedVersions) {
      mergedNacInterp = mergeNationality(mergedNacInterp, v.nacInterprete);
    }

    return {
      presence: g.reportKeys.size,
      versionCount: sortedVersions.length,
      row: {
        no: '',
        titulo: g.titulo,
        interprete: primaryInterp,
        nacInterprete: mergedNacInterp,
        autor: g.autor,
        nacAutor: g.nacAutor,
        frecuencia: g.frecuencia,
        versions: sortedVersions,
      } as TopWorkRow,
    };
  });

  // Exact statistical ranking:
  // 1) Accumulated frecuencia (difusiones) DESC
  // 2) Sustained presence across months/stations in period DESC
  // 3) Number of versions/interpreters DESC
  // 4) Alphabetical title, then author
  ranked.sort((a, b) => {
    const fa = a.row.frecuencia ?? -1;
    const fb = b.row.frecuencia ?? -1;
    if (fb !== fa) return fb - fa;
    if (b.presence !== a.presence) return b.presence - a.presence;
    if (b.versionCount !== a.versionCount) return b.versionCount - a.versionCount;
    const tCmp = a.row.titulo.localeCompare(b.row.titulo, 'es');
    if (tCmp !== 0) return tCmp;
    return a.row.autor.localeCompare(b.row.autor, 'es');
  });

  return {
    totalCandidates: ranked.length,
    rows: ranked.slice(0, topLimit).map((item, idx) => ({
      ...item.row,
      no: String(idx + 1),
    })),
  };
}

interface GenericRankingInput {
  reportKey: string;
  name: string;
  nac: string;
  cantidad: number | null;
  frecuencia: number | null;
}

function consolidateEntityRanking(
  rows: GenericRankingInput[],
  topLimit: number,
  distinctWorksByEntityKey?: Map<string, Set<string>>
): {
  totalCandidates: number;
  rows: Array<{
    no: string;
    name: string;
    nac: string;
    cantidad: number | null;
    frecuencia: number | null;
  }>;
} {
  const groups = new Map<
    string,
    {
      name: string;
      nac: string;
      cantidad: number | null;
      frecuencia: number | null;
      reportKeys: Set<string>;
    }
  >();

  for (const row of rows) {
    const key = normalizeEntityName(row.name);
    if (!key) continue;

    const existing = groups.get(key);
    if (existing) {
      existing.name = pickPreferredDisplay(existing.name, row.name);
      existing.nac = mergeNationality(existing.nac, row.nac);
      existing.cantidad = addNullable(existing.cantidad, row.cantidad);
      existing.frecuencia = addNullable(existing.frecuencia, row.frecuencia);
      existing.reportKeys.add(row.reportKey);
    } else {
      groups.set(key, {
        name: cleanDisplay(row.name),
        nac: cleanDisplay(row.nac),
        cantidad: row.cantidad,
        frecuencia: row.frecuencia,
        reportKeys: new Set([row.reportKey]),
      });
    }
  }

  const list = Array.from(groups.entries()).map(([key, g]) => {
    const distinctSet = distinctWorksByEntityKey?.get(key);
    return {
      presence: g.reportKeys.size,
      no: '',
      name: g.name,
      nac: g.nac,
      cantidad: distinctSet ? distinctSet.size : g.cantidad,
      frecuencia: g.frecuencia,
    };
  });

  // Exact statistical ranking:
  // 1) Accumulated frecuencia (difusiones) DESC — primary measure of diffusion
  // 2) Accumulated cantidad (or distinct works) DESC — repertoire volume tie-breaker
  // 3) Sustained presence across reports in period DESC — trend consistency tie-breaker
  // 4) Alphabetical display name
  list.sort((a, b) => {
    const fa = a.frecuencia ?? -1;
    const fb = b.frecuencia ?? -1;
    if (fb !== fa) return fb - fa;
    const ca = a.cantidad ?? -1;
    const cb = b.cantidad ?? -1;
    if (cb !== ca) return cb - ca;
    if (b.presence !== a.presence) return b.presence - a.presence;
    return a.name.localeCompare(b.name, 'es');
  });

  return {
    totalCandidates: list.length,
    rows: list.slice(0, topLimit).map((item, idx) => ({
      no: String(idx + 1),
      name: item.name,
      nac: item.nac,
      cantidad: item.cantidad,
      frecuencia: item.frecuencia,
    })),
  };
}

/**
 * Consolidates saved monthly Generales reports into strictly ONE set of five tables:
 * - Deduplicates monthly reports by (station, year, month)
 * - Enforces Extranjera = sum(6 foreign sub-zones) and Total general = Cuba + Extranjera
 * - Uses Largest Remainder (Hamilton) integer rounding so Cuba% + Extranjera% = 100%
 *   and sum(foreign sub-zones%) = Extranjera% with NO decimals/commas
 * - Selects strictly the Top 5 in Tables 2, 3, 4, and 5 via frequency, quantity, and period presence
 */
export function consolidateGeneralStatsReports(
  rawReports: CachedGeneralStatsReport[],
  workDetails?: DetailedWorkBroadcast[],
  topLimit = CONSOLIDATED_TOP_LIMIT
): ConsolidatedGeneralStatsResult {
  const uniqueMap = new Map<string, CachedGeneralStatsReport>();
  for (const r of rawReports) {
    const canonicalKey = `${normalizeStationKey(r.stationName)}::${r.year}-${String(r.month).padStart(2, '0')}`;
    const existing = uniqueMap.get(canonicalKey);
    if (!existing || (r.updatedAt || '') > (existing.updatedAt || '')) {
      uniqueMap.set(canonicalKey, r);
    }
  }

  const reports = Array.from(uniqueMap.values());
  const hasCompleteWorkDetail = Boolean(workDetails && workDetails.length > 0);

  let distinctAuthorWorks: Map<string, Set<string>> | undefined;
  let distinctInterpreterWorks: Map<string, Set<string>> | undefined;
  let distinctGenreWorks: Map<string, Set<string>> | undefined;

  if (hasCompleteWorkDetail && workDetails) {
    distinctAuthorWorks = new Map();
    distinctInterpreterWorks = new Map();
    distinctGenreWorks = new Map();
    for (const item of workDetails) {
      const workId = `${normalizeEntityName(item.titulo)}::${normalizeEntityName(item.autor)}`;
      const aKey = normalizeEntityName(item.autor);
      const iKey = normalizeEntityName(item.interprete);
      const gKey = normalizeEntityName(item.genero || '');
      if (aKey) {
        if (!distinctAuthorWorks.has(aKey)) distinctAuthorWorks.set(aKey, new Set());
        distinctAuthorWorks.get(aKey)!.add(workId);
      }
      if (iKey) {
        if (!distinctInterpreterWorks.has(iKey)) distinctInterpreterWorks.set(iKey, new Set());
        distinctInterpreterWorks.get(iKey)!.add(workId);
      }
      if (gKey) {
        if (!distinctGenreWorks.has(gKey)) distinctGenreWorks.set(gKey, new Set());
        distinctGenreWorks.get(gKey)!.add(workId);
      }
    }
  }

  const { zones, adjustments: zoneAdjustments } = consolidateZones(reports);
  const worksRes = consolidateTopWorks(reports, topLimit);

  const authorInputs: GenericRankingInput[] = [];
  const interpInputs: GenericRankingInput[] = [];
  const genreInputs: GenericRankingInput[] = [];

  for (const r of reports) {
    for (const a of r.topAuthors || []) {
      authorInputs.push({
        reportKey: r.reportKey,
        name: a.autor,
        nac: a.nac,
        cantidad: a.cantidad,
        frecuencia: a.frecuencia,
      });
    }
    for (const i of r.topInterpreters || []) {
      interpInputs.push({
        reportKey: r.reportKey,
        name: i.interprete,
        nac: i.nac,
        cantidad: i.cantidad,
        frecuencia: i.frecuencia,
      });
    }
    for (const g of r.topGenres || []) {
      genreInputs.push({
        reportKey: r.reportKey,
        name: g.genero,
        nac: g.nac,
        cantidad: g.cantidad,
        frecuencia: g.frecuencia,
      });
    }
  }

  const authorsRes = consolidateEntityRanking(authorInputs, topLimit, distinctAuthorWorks);
  const interpretersRes = consolidateEntityRanking(
    interpInputs,
    topLimit,
    distinctInterpreterWorks
  );
  const genresRes = consolidateEntityRanking(genreInputs, topLimit, distinctGenreWorks);

  const topAuthors: TopAuthorRow[] = authorsRes.rows.map((r) => ({
    no: r.no,
    autor: r.name,
    nac: r.nac,
    cantidad: r.cantidad,
    frecuencia: r.frecuencia,
  }));

  const topInterpreters: TopInterpreterRow[] = interpretersRes.rows.map((r) => ({
    no: r.no,
    interprete: r.name,
    nac: r.nac,
    cantidad: r.cantidad,
    frecuencia: r.frecuencia,
  }));

  const topGenres: TopGenreRow[] = genresRes.rows.map((r) => ({
    no: r.no,
    genero: r.name,
    nac: r.nac,
    cantidad: r.cantidad,
    frecuencia: r.frecuencia,
  }));

  const partialTopListNote =
    !hasCompleteWorkDetail &&
    reports.some(
      (r) =>
        (r.topWorks?.length || 0) > 0 ||
        (r.topAuthors?.length || 0) > 0 ||
        (r.topInterpreters?.length || 0) > 0 ||
        (r.topGenres?.length || 0) > 0
    );

  const quantityBasis = hasCompleteWorkDetail ? 'distinct_works' : 'reported_cumulative';

  return {
    reportsIncluded: reports.length,
    includedReportKeys: reports.map((r) => r.reportKey),
    zones,
    zoneAdjustments,
    topWorks: worksRes.rows,
    topAuthors,
    topInterpreters,
    topGenres,
    meta: {
      isConsolidated: true,
      reportsIncluded: reports.length,
      quantityBasis,
      zonesQuantityBasis: quantityBasis,
      partialTopListNote,
      topLimit,
      totalCandidates: {
        topWorks: worksRes.totalCandidates,
        topAuthors: authorsRes.totalCandidates,
        topInterpreters: interpretersRes.totalCandidates,
        topGenres: genresRes.totalCandidates,
      },
    },
  };
}
