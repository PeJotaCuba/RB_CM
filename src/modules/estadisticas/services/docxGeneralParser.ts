import JSZip from 'jszip';
import {
  OFFICIAL_STATIONS,
  normalizeStationKey,
  resolveOfficialStation,
} from '../../../../convex/lib/stations';
import type {
  GeneralTableKey,
  ImportIssue,
  ParsedGeneralStatsDocx,
  RawCellTextMap,
  TopAuthorRow,
  TopGenreRow,
  TopInterpreterRow,
  TopWorkRow,
  ZoneRow,
} from '../types';

const MAX_DOCX_BYTES = 15 * 1024 * 1024; // 15 MB safeguard
const MAX_UNCOMPRESSED_XML_BYTES = 10 * 1024 * 1024; // Zip-bomb safeguard

const MONTH_PATTERNS: Array<{ month: number; regex: RegExp }> = [
  { month: 1, regex: /\b(?:enero|ene\.?)\b/i },
  { month: 2, regex: /\b(?:febrero|feb\.?)\b/i },
  { month: 3, regex: /\b(?:marzo|mar\.?)\b/i },
  { month: 4, regex: /\b(?:abril|abr\.?)\b/i },
  { month: 5, regex: /\b(?:mayo)\b/i },
  { month: 6, regex: /\b(?:junio|jun\.?)\b/i },
  { month: 7, regex: /\b(?:julio|jul\.?)\b/i },
  { month: 8, regex: /\b(?:agosto|ago\.?)\b/i },
  { month: 9, regex: /\b(?:septiembre|setiembre|sept\.?|sep\.?)\b/i },
  { month: 10, regex: /\b(?:octubre|oct\.?)\b/i },
  { month: 11, regex: /\b(?:noviembre|nov\.?)\b/i },
  { month: 12, regex: /\b(?:diciembre|dic\.?)\b/i },
];

const STATION_ALIASES: Array<{
  official: string;
  callsign: RegExp;
  fullPhrase: RegExp;
  fileAbbrev: RegExp;
}> = [
  {
    official: 'CMKX Radio Bayamo',
    callsign: /\bcmkx\b/i,
    fullPhrase: /\bradio\s+bayamo\b/i,
    fileAbbrev: /\brb\b/i,
  },
  {
    official: 'CMDF Radio Granma',
    callsign: /\bcmdf\b/i,
    fullPhrase: /\bradio\s+granma\b/i,
    fileAbbrev: /\brg\b/i,
  },
  {
    official: 'CMNL Radio Ciudad Monumento',
    callsign: /\bcmnl\b/i,
    fullPhrase: /\b(?:radio\s+)?ciudad\s+monumento\b/i,
    fileAbbrev: /\brcm\b/i,
  },
  {
    official: 'CMNA Radio Portada de la Libertad',
    callsign: /\bcmna\b/i,
    fullPhrase: /\b(?:radio\s+)?portada\s+de\s+la\s+libertad\b/i,
    fileAbbrev: /\brpl\b/i,
  },
  {
    official: 'CMND Radio Jiguaní',
    callsign: /\bcmnd\b/i,
    fullPhrase: /\bradio\s+jiguani\b/i,
    fileAbbrev: /\brj\b/i,
  },
  {
    official: 'CMNG Radio Sierra Maestra',
    callsign: /\bcmng\b/i,
    fullPhrase: /\b(?:radio\s+)?sierra\s+maestra\b/i,
    fileAbbrev: /\brsm\b/i,
  },
];

// Known geographic zone matchers used to identify rows by name regardless of numbering resets
const KNOWN_ZONE_MATCHERS: Array<{ canonical: string; regex: RegExp }> = [
  { canonical: 'Cuba', regex: /^cuba$/ },
  { canonical: 'Extranjera', regex: /^extranjer[ao]s?$/ },
  { canonical: 'Total general', regex: /^total(?:\s+general)?$/ },
  { canonical: 'Latinoam. y del Caribe', regex: /latinoam|caribe/ },
  { canonical: 'Norteamericana', regex: /norteam/ },
  { canonical: 'Europa', regex: /^europ/ },
  { canonical: 'Asia', regex: /^asia$/ },
  { canonical: 'África', regex: /^africa$/ },
  { canonical: 'Otras zonas', regex: /otras?\s+zonas?/ },
];

type TableKind = Exclude<GeneralTableKey, 'metadata'>;

interface LogicalCell {
  text: string;
  span: number;
  gridStart: number;
  gridEnd: number;
}

interface LogicalRow {
  cells: LogicalCell[];
  totalGridCols: number;
  nonEmptyTexts: string[];
}

interface ParsedBlock {
  kind: TableKind;
  titleText: string;
  headerRow: LogicalRow;
  dataRows: LogicalRow[];
}

interface LabelValueHints {
  stationCandidates: string[];
  provinceCandidates: string[];
  monthCandidates: string[];
  yearCandidates: string[];
  periodLines: string[];
}

function stripAccents(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function cleanText(value: string): string {
  return value
    .replace(/\u00a0/g, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Compact header normalization for tolerant matching of wrapped Word headers
 * (e.g. "Cantid\nad de obras" -> "cantidaddeobras", "Frec." -> "frec").
 */
function compactHeader(value: string): string {
  return stripAccents(value).replace(/[^a-z0-9%]+/g, '');
}

function parseXmlDocument(xmlString: string): Document {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlString, 'application/xml');
  const parserError = doc.getElementsByTagName('parsererror');
  if (parserError && parserError.length > 0) {
    throw new Error('El contenido XML interno del archivo DOCX está dañado.');
  }
  return doc;
}

function localName(el: Element): string {
  return el.localName || el.nodeName.replace(/^.*:/, '');
}

function extractParagraphText(pEl: Element): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    const name = localName(el);
    if (name === 't') {
      parts.push(el.textContent || '');
      return;
    }
    if (name === 'tab' || name === 'br' || name === 'cr') {
      parts.push(' ');
      return;
    }
    for (let i = 0; i < el.childNodes.length; i += 1) {
      walk(el.childNodes[i]);
    }
  };
  walk(pEl);
  return cleanText(parts.join(''));
}

function extractCellText(tcEl: Element): string {
  const paragraphs: string[] = [];
  for (let i = 0; i < tcEl.childNodes.length; i += 1) {
    const child = tcEl.childNodes[i];
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const el = child as Element;
    if (localName(el) === 'p') {
      const txt = extractParagraphText(el);
      if (txt) paragraphs.push(txt);
    } else if (localName(el) === 'tbl') {
      const nestedRows = extractLogicalTableRows(el);
      for (const row of nestedRows) {
        const joined = row.nonEmptyTexts.join(' ');
        if (joined) paragraphs.push(joined);
      }
    }
  }
  return cleanText(paragraphs.join(' '));
}

function getNumericAttr(el: Element, attrName: string): number | null {
  const raw = el.getAttribute(`w:${attrName}`) || el.getAttribute(attrName);
  if (!raw) return null;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : null;
}

function getGridSpan(tcEl: Element): number {
  for (let i = 0; i < tcEl.childNodes.length; i += 1) {
    const child = tcEl.childNodes[i];
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const el = child as Element;
    if (localName(el) === 'tcPr') {
      for (let j = 0; j < el.childNodes.length; j += 1) {
        const prop = el.childNodes[j];
        if (prop.nodeType === Node.ELEMENT_NODE && localName(prop as Element) === 'gridSpan') {
          const parsed = getNumericAttr(prop as Element, 'val');
          if (parsed !== null && parsed > 1 && parsed <= 64) {
            return parsed;
          }
        }
      }
    }
  }
  return 1;
}

function getGridBefore(trEl: Element): number {
  for (let i = 0; i < trEl.childNodes.length; i += 1) {
    const child = trEl.childNodes[i];
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const el = child as Element;
    if (localName(el) === 'trPr') {
      for (let j = 0; j < el.childNodes.length; j += 1) {
        const prop = el.childNodes[j];
        if (prop.nodeType === Node.ELEMENT_NODE && localName(prop as Element) === 'gridBefore') {
          const parsed = getNumericAttr(prop as Element, 'val');
          if (parsed !== null && parsed > 0 && parsed <= 64) {
            return parsed;
          }
        }
      }
    }
  }
  return 0;
}

/**
 * Extracts table rows preserving Word grid coordinates (`gridStart`/`gridEnd`) so both
 * single-table combined reports (April) and separate-table reports (June) align accurately
 * even when cells are merged across columns (e.g. "Total general" or section title rows).
 */
function extractLogicalTableRows(tblEl: Element): LogicalRow[] {
  let declaredGridCols = 0;
  for (let i = 0; i < tblEl.childNodes.length; i += 1) {
    const child = tblEl.childNodes[i];
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const el = child as Element;
    if (localName(el) === 'tblGrid') {
      let count = 0;
      for (let j = 0; j < el.childNodes.length; j += 1) {
        const gc = el.childNodes[j];
        if (gc.nodeType === Node.ELEMENT_NODE && localName(gc as Element) === 'gridCol') {
          count += 1;
        }
      }
      declaredGridCols = count;
      break;
    }
  }

  const rows: LogicalRow[] = [];
  for (let i = 0; i < tblEl.childNodes.length; i += 1) {
    const child = tblEl.childNodes[i];
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const el = child as Element;
    if (localName(el) !== 'tr') continue;

    let cursor = getGridBefore(el);
    const cells: LogicalCell[] = [];
    for (let j = 0; j < el.childNodes.length; j += 1) {
      const cellNode = el.childNodes[j];
      if (cellNode.nodeType !== Node.ELEMENT_NODE) continue;
      const cellEl = cellNode as Element;
      if (localName(cellEl) !== 'tc') continue;
      const text = extractCellText(cellEl);
      const span = getGridSpan(cellEl);
      cells.push({
        text,
        span,
        gridStart: cursor,
        gridEnd: cursor + span,
      });
      cursor += span;
    }

    if (cells.length > 0) {
      rows.push({
        cells,
        totalGridCols: Math.max(declaredGridCols, cursor),
        nonEmptyTexts: cells.map((c) => c.text).filter(Boolean),
      });
    }
  }

  // Ensure all rows know the maximum table width for reliable merged-title detection
  const maxCols = Math.max(declaredGridCols, ...rows.map((r) => r.totalGridCols), 0);
  return rows.map((r) => ({ ...r, totalGridCols: maxCols }));
}

function parseNumericCell(
  raw: string,
  section: Exclude<GeneralTableKey, 'metadata'>,
  rowNumber: number,
  field: string,
  label: string,
  issues: ImportIssue[],
  invalidRawCells: RawCellTextMap
): number | null {
  const trimmed = cleanText(raw);
  if (!trimmed) {
    issues.push({
      severity: 'warning',
      section,
      row: rowNumber,
      field,
      message: `Fila ${rowNumber}: dato faltante en "${label}".`,
    });
    return null;
  }

  // Allow trailing %, spaces (including wrapped "10 0" -> "100"), and comma decimal separator
  const cleaned = trimmed
    .replace(/%/g, '')
    .replace(/\s+/g, '')
    .replace(',', '.');

  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) {
    invalidRawCells[`${section}:${rowNumber - 1}:${field}`] = trimmed;
    issues.push({
      severity: 'error',
      section,
      row: rowNumber,
      field,
      message: `Fila ${rowNumber}: valor inválido "${trimmed}" en "${label}" (se esperaba número).`,
    });
    return null;
  }

  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) {
    invalidRawCells[`${section}:${rowNumber - 1}:${field}`] = trimmed;
    issues.push({
      severity: 'error',
      section,
      row: rowNumber,
      field,
      message: `Fila ${rowNumber}: valor negativo o inválido "${trimmed}" en "${label}".`,
    });
    return null;
  }

  return num;
}

function matchStationText(text: string): string | null {
  const norm = stripAccents(text);
  for (const official of OFFICIAL_STATIONS) {
    if (norm.includes(normalizeStationKey(official))) {
      return official;
    }
  }
  for (const alias of STATION_ALIASES) {
    if (alias.callsign.test(norm) || alias.fullPhrase.test(norm)) {
      return alias.official;
    }
  }
  const direct = resolveOfficialStation(text);
  return direct || null;
}

function collectLabelValuesFromCells(texts: string[], hints: LabelValueHints): void {
  const cleanCells = texts.map(cleanText).filter(Boolean);
  if (cleanCells.length === 0) return;

  const isKnownLabelOnly = (norm: string): boolean =>
    /^(?:emisora|provincia|ano|year|mes|periodo|fecha)\s*:?\s*$/.test(norm);

  for (let i = 0; i < cleanCells.length; i += 1) {
    const raw = cleanCells[i];
    const norm = stripAccents(raw);

    // Next non-empty cell when a label sits in its own cell (e.g. ["Provincia:", "GRANMA"])
    const nextCell = i + 1 < cleanCells.length ? cleanCells[i + 1] : '';
    const nextIsLabel = nextCell ? isKnownLabelOnly(stripAccents(nextCell)) : true;
    const takeAdjacentOrInline = (inlineVal: string): string => {
      const cleanedInline = cleanText(inlineVal);
      if (cleanedInline) return cleanedInline;
      return !nextIsLabel ? cleanText(nextCell) : '';
    };

    const emMatch = raw.match(/^\s*emisora\b\s*(?:[:\-–|]\s*|\s*)(.*)$/i);
    if (emMatch) {
      const candidate = takeAdjacentOrInline(
        (emMatch[1] || '').replace(/\b(provincia|mes|año|ano|periodo|fecha)\b.*$/i, '')
      );
      if (candidate) hints.stationCandidates.push(candidate);
      continue;
    }

    const provMatch = raw.match(/^\s*provincia\b\s*(?:[:\-–|]\s*|\s*)(.*)$/i);
    if (provMatch) {
      const candidate = takeAdjacentOrInline(
        (provMatch[1] || '').replace(/\b(emisora|mes|año|ano|periodo|fecha)\b.*$/i, '')
      );
      if (candidate) hints.provinceCandidates.push(candidate);
      continue;
    }

    const yrMatch = raw.match(/^\s*(?:año|ano)\b\s*(?:[:\-–|]\s*|\s*)(.*)$/i);
    if (yrMatch) {
      const candidate = takeAdjacentOrInline(
        (yrMatch[1] || '').replace(/\b(emisora|provincia|mes|periodo|fecha)\b.*$/i, '')
      );
      if (candidate) hints.yearCandidates.push(candidate);
      continue;
    }

    const mesMatch = raw.match(/^\s*mes\b\s*(?:[:\-–|]\s*|\s*)(.*)$/i);
    if (mesMatch) {
      const candidate = takeAdjacentOrInline(
        (mesMatch[1] || '').replace(/\b(emisora|provincia|año|ano|periodo|fecha)\b.*$/i, '')
      );
      if (candidate) hints.monthCandidates.push(candidate);
      continue;
    }

    // Inline multi-label string check inside a single paragraph/cell (e.g. "Emisora RCM  Provincia: Granma")
    const inlineEm = raw.match(/emisora\s*(?:[:\-–|]\s*|\s+)([^|;]+?)(?=\s*(?:provincia|año|ano|mes|periodo|fecha)\b|$)/i);
    if (inlineEm && inlineEm[1]) {
      hints.stationCandidates.push(cleanText(inlineEm[1]));
    }
    const inlineProv = raw.match(/provincia\s*(?:[:\-–|]\s*|\s+)([^|;]+?)(?=\s*(?:emisora|año|ano|mes|periodo|fecha)\b|$)/i);
    if (inlineProv && inlineProv[1]) {
      hints.provinceCandidates.push(cleanText(inlineProv[1]));
    }
    const inlineYr = raw.match(/(?:año|ano)\s*(?:[:\-–|]\s*|\s+)(\d{4})/i);
    if (inlineYr && inlineYr[1]) {
      hints.yearCandidates.push(cleanText(inlineYr[1]));
    }
    const inlineMes = raw.match(/\bmes\s*(?:[:\-–|]\s*|\s+)([a-záéíóúñ.]+(?:\s+\d{4})?)/i);
    if (inlineMes && inlineMes[1]) {
      hints.monthCandidates.push(cleanText(inlineMes[1]));
    }

    // Also preserve general text for formats like "JUNIO / 2026"
    if (norm) {
      hints.periodLines.push(raw);
    }
  }
}

function detectStation(
  hints: LabelValueHints,
  fileName: string
): { official: string | null; raw: string | null } {
  // 1. Highest priority: explicit "Emisora" label values (with or without 4-letter callsign)
  for (const candidate of hints.stationCandidates) {
    const matched = matchStationText(candidate);
    if (matched) return { official: matched, raw: candidate };
  }

  // 2. General header/metadata lines (strict: full name, callsign, or unambiguous "Radio <name>")
  for (const line of hints.periodLines) {
    const matched = matchStationText(line);
    if (matched) return { official: matched, raw: line };
  }

  // 3. Fallback: filename full name, callsign, or standard abbreviation (e.g. RCM)
  const normFile = stripAccents(fileName.replace(/[_\-.]+/g, ' '));
  const byFileName = matchStationText(normFile);
  if (byFileName) return { official: byFileName, raw: fileName };

  for (const alias of STATION_ALIASES) {
    if (alias.fileAbbrev.test(normFile)) {
      return { official: alias.official, raw: fileName };
    }
  }

  return { official: null, raw: null };
}

function detectProvince(hints: LabelValueHints): string | null {
  for (const candidate of hints.provinceCandidates) {
    const cleaned = cleanText(candidate.replace(/^[:\-–|.\s]+/, '').replace(/[.,;:\s]+$/, ''));
    if (cleaned) return cleaned;
  }
  return null;
}

function parseMonthToken(text: string): number | null {
  const norm = stripAccents(text);
  for (const mp of MONTH_PATTERNS) {
    if (mp.regex.test(norm)) {
      return mp.month;
    }
  }
  const numOnly = norm.match(/^\s*(0?[1-9]|1[0-2])\s*$/);
  if (numOnly) return Number.parseInt(numOnly[1], 10);
  return null;
}

function parseYearToken(text: string): number | null {
  const yrMatch = text.match(/\b(20\d{2})\b/);
  if (yrMatch) return Number.parseInt(yrMatch[1], 10);
  return null;
}

function detectMonthAndYear(
  hints: LabelValueHints,
  fileName: string
): { month: number | null; year: number | null } {
  let month: number | null = null;
  let year: number | null = null;

  // 1. Highest priority: explicit labeled "MES:" and "Año:" fields (April single-table format)
  for (const mCand of hints.monthCandidates) {
    const m = parseMonthToken(mCand);
    if (m !== null) {
      month = m;
      break;
    }
  }
  for (const yCand of hints.yearCandidates) {
    const y = parseYearToken(yCand);
    if (y !== null) {
      year = y;
      break;
    }
  }

  // 2. General header/metadata lines (e.g. "JUNIO / 2026" in June separate-table format)
  const searchPool = [...hints.periodLines, fileName.replace(/[_\-.]+/g, ' ')];
  for (const text of searchPool) {
    const norm = stripAccents(text);
    if (month === null) {
      const m = parseMonthToken(norm);
      if (m !== null) month = m;
    }
    if (month === null || year === null) {
      const numMatch = norm.match(/\b(0?[1-9]|1[0-2])\s*[\/\-]\s*(20\d{2})\b/);
      if (numMatch) {
        if (month === null) month = Number.parseInt(numMatch[1], 10);
        if (year === null) year = Number.parseInt(numMatch[2], 10);
      }
    }
    if (month === null || year === null) {
      const isoMatch = norm.match(/\b(20\d{2})\s*[\/\-]\s*(0?[1-9]|1[0-2])\b/);
      if (isoMatch) {
        if (year === null) year = Number.parseInt(isoMatch[1], 10);
        if (month === null) month = Number.parseInt(isoMatch[2], 10);
      }
    }
    if (year === null) {
      const y = parseYearToken(norm);
      if (y !== null) year = y;
    }
    if (month !== null && year !== null) break;
  }

  return { month, year };
}

function classifySectionTitle(text: string): TableKind | null {
  const norm = stripAccents(text);
  if (!norm) return null;

  // Reject pure header-label rows or metadata rows
  if (/^\s*(?:emisora|provincia|año|ano|mes)\b/.test(norm)) return null;

  if ((norm.includes('zona') && norm.includes('geograf')) || (norm.includes('obras') && norm.includes('zonas'))) {
    return 'zones';
  }
  if (norm.includes('obras') && (norm.includes('musical') || norm.includes('difundid'))) {
    return 'topWorks';
  }
  if (norm.includes('autor') && norm.includes('difundid')) {
    return 'topAuthors';
  }
  if (norm.includes('interprete') && norm.includes('difundid')) {
    return 'topInterpreters';
  }
  if (norm.includes('genero') && (norm.includes('difundid') || norm.includes('musical'))) {
    return 'topGenres';
  }
  return null;
}

function isMergedTitleRow(row: LogicalRow): boolean {
  if (row.nonEmptyTexts.length !== 1) return false;
  const text = row.nonEmptyTexts[0];
  return classifySectionTitle(text) !== null;
}

function isSignatureOrNoteRow(row: LogicalRow): boolean {
  if (row.nonEmptyTexts.length !== 1) return false;
  const text = row.nonEmptyTexts[0];
  if (classifySectionTitle(text) !== null) return false;
  const norm = stripAccents(text);
  if (KNOWN_ZONE_MATCHERS.some((z) => z.regex.test(norm))) return false;
  return /^(?:nota|observaci|elaborad|revisad|aprobad|firmad|especialista|jefe|director|director[ao]?|fecha\s*:)/.test(
    norm
  );
}

function isColumnHeaderRow(
  row: LogicalRow,
  pendingTitle: string,
  alreadyFound: Set<TableKind>
): TableKind | null {
  if (row.nonEmptyTexts.length < 3) return null;

  // A real data row starts with a pure number ("1", "2") or a known zone label ("Cuba")
  const firstNorm = stripAccents(row.nonEmptyTexts[0]);
  if (/^\d+$/.test(firstNorm)) return null;
  if (KNOWN_ZONE_MATCHERS.some((z) => z.regex.test(firstNorm))) return null;

  const compacts = row.nonEmptyTexts.map(compactHeader);
  const joinedCompact = compacts.join('|');
  const titleKind = classifySectionTitle(pendingTitle);

  // Zones header: has "zona" plus at least one metric/percent indicator
  const hasZona = compacts.some((c) => c.includes('zona'));
  const hasPct = compacts.some((c) => c.includes('%') || c.includes('porc'));
  const hasObrasHeader = compacts.some((c) => c.includes('obra'));
  const hasAutorHeader = compacts.some((c) => c.includes('autor'));
  const hasInterpHeader = compacts.some((c) => c.includes('interpret'));
  const hasTituloHeader = compacts.some((c) => c.includes('titulo'));
  const hasGeneroHeader = compacts.some((c) => c.includes('genero'));
  const hasFrecHeader = compacts.some((c) => c.startsWith('frec'));
  const hasCantHeader = compacts.some((c) => c.startsWith('cant'));
  const hasNacHeader = compacts.some((c) => c.startsWith('nac') || c.includes('pais'));

  // Strong header signatures
  if (!alreadyFound.has('zones') && hasZona && (hasObrasHeader || hasAutorHeader || hasInterpHeader || hasPct)) {
    return 'zones';
  }
  if (
    !alreadyFound.has('topWorks') &&
    ((hasTituloHeader && hasInterpHeader && hasAutorHeader) ||
      (hasTituloHeader && hasFrecHeader && row.nonEmptyTexts.length >= 6))
  ) {
    return 'topWorks';
  }
  if (
    !alreadyFound.has('topAuthors') &&
    hasAutorHeader &&
    !hasTituloHeader &&
    !hasZona &&
    (hasNacHeader || hasCantHeader || hasFrecHeader || titleKind === 'topAuthors')
  ) {
    return 'topAuthors';
  }
  if (
    !alreadyFound.has('topInterpreters') &&
    hasInterpHeader &&
    !hasTituloHeader &&
    !hasZona &&
    (hasNacHeader || hasCantHeader || hasFrecHeader || titleKind === 'topInterpreters')
  ) {
    return 'topInterpreters';
  }
  if (
    !alreadyFound.has('topGenres') &&
    hasGeneroHeader &&
    (hasNacHeader || hasCantHeader || hasFrecHeader || titleKind === 'topGenres')
  ) {
    return 'topGenres';
  }

  // Fallback: if preceded by an explicit section title and looks like a generic header row ("no" + "frec"/"cant")
  if (
    titleKind &&
    !alreadyFound.has(titleKind) &&
    (joinedCompact.includes('no|') || joinedCompact.includes('frec') || joinedCompact.includes('cant') || hasPct)
  ) {
    return titleKind;
  }

  return null;
}

/**
 * Splits a Word table into 0..5 logical report blocks AND extracts any leading metadata rows.
 * Handles BOTH:
 * - Single-table reports (April): metadata + all 5 blocks stacked with merged title rows.
 * - Separate-table reports (June): 1 table per block (or standalone metadata table).
 */
function splitTableIntoBlocks(
  rows: LogicalRow[],
  precedingParagraphText: string,
  alreadyFound: Set<TableKind>
): {
  blocks: ParsedBlock[];
  metadataRows: LogicalRow[];
  ignoredRows: number;
} {
  const blocks: ParsedBlock[] = [];
  const metadataRows: LogicalRow[] = [];
  const localFound = new Set<TableKind>(alreadyFound);
  let ignoredRows = 0;

  let pendingTitle = precedingParagraphText;
  let currentBlock: ParsedBlock | null = null;

  const flushBlock = () => {
    if (currentBlock) {
      blocks.push(currentBlock);
      currentBlock = null;
    }
  };

  for (const row of rows) {
    if (row.nonEmptyTexts.length === 0) continue;

    // Merged section title row inside a combined table (e.g. "Obras musicales más difundidas")
    if (isMergedTitleRow(row)) {
      flushBlock();
      pendingTitle = row.nonEmptyTexts[0];
      continue;
    }

    // Column header row starting a block
    const detectedKind = isColumnHeaderRow(row, pendingTitle, localFound);
    if (detectedKind) {
      flushBlock();
      localFound.add(detectedKind);
      currentBlock = {
        kind: detectedKind,
        titleText: pendingTitle,
        headerRow: row,
        dataRows: [],
      };
      pendingTitle = '';
      continue;
    }

    // Regular row: belongs to active block, metadata header, or ignored trailing note
    if (currentBlock) {
      if (isSignatureOrNoteRow(row)) {
        flushBlock();
        ignoredRows += 1;
      } else {
        currentBlock.dataRows.push(row);
      }
    } else if (blocks.length === 0 && alreadyFound.size === 0) {
      metadataRows.push(row);
    } else {
      ignoredRows += 1;
    }
  }

  flushBlock();
  return { blocks, metadataRows, ignoredRows };
}

/**
 * Aligns a data row's cells to the logical column indices of its block's header row
 * using Word grid coordinates (`gridStart`..`gridEnd`). Handles merged cells like
 * "Total general" spanning `No` + `Zonas` without shifting numeric columns.
 */
function mapRowCellsToHeaderColumns(
  headerCells: LogicalCell[],
  dataCells: LogicalCell[],
  labelColPreference?: number
): string[] {
  const numCols = headerCells.length;
  const result = new Array<string>(numCols).fill('');

  // Quick exact match when visual cell counts match header cell counts
  if (dataCells.length === numCols) {
    for (let i = 0; i < numCols; i += 1) {
      result[i] = dataCells[i].text;
    }
    return result;
  }

  // Grid overlap alignment (handles merged cells in both April single-table and June "Total general")
  const hasGrid =
    headerCells.length > 0 &&
    dataCells.length > 0 &&
    headerCells[numCols - 1].gridEnd > 0 &&
    dataCells[dataCells.length - 1].gridEnd > 0;

  if (hasGrid) {
    for (const cell of dataCells) {
      if (!cell.text) continue;
      const overlapping: number[] = [];
      for (let h = 0; h < numCols; h += 1) {
        const overlap = Math.min(cell.gridEnd, headerCells[h].gridEnd) - Math.max(cell.gridStart, headerCells[h].gridStart);
        if (overlap > 0) overlapping.push(h);
      }
      if (overlapping.length === 1) {
        const idx = overlapping[0];
        result[idx] = result[idx] ? `${result[idx]} ${cell.text}` : cell.text;
      } else if (overlapping.length > 1) {
        // When a cell spans multiple header columns (e.g. "Total general" across No + Zonas),
        // route its text to the preferred label column instead of "No".
        const targetIdx =
          labelColPreference !== undefined && overlapping.includes(labelColPreference)
            ? labelColPreference
            : overlapping[overlapping.length - 1];
        result[targetIdx] = result[targetIdx] ? `${result[targetIdx]} ${cell.text}` : cell.text;
      }
    }
    return result;
  }

  // Positional fallback if grid coordinates are unavailable
  if (dataCells.length === numCols - 1) {
    for (let i = 0; i < dataCells.length; i += 1) {
      result[i + 1] = dataCells[i].text;
    }
    return result;
  }
  for (let i = 0; i < Math.min(numCols, dataCells.length); i += 1) {
    result[i] = dataCells[i].text;
  }
  return result;
}

function resolveZoneDisplayName(rawName: string): string {
  const cleaned = cleanText(rawName);
  if (!cleaned) return '';
  const norm = stripAccents(cleaned).replace(/\./g, ' ').replace(/\s+/g, ' ').trim();
  const match = KNOWN_ZONE_MATCHERS.find((z) => z.regex.test(norm));
  // Preserve recognizable canonical spelling for standard rows (avoiding broken wrap words like "Extranjer a")
  return match ? match.canonical : cleaned;
}

function normalizeZoneRows(
  block: ParsedBlock,
  issues: ImportIssue[],
  invalidRawCells: RawCellTextMap
): ZoneRow[] {
  const headerCells = block.headerRow.cells;

  // Map header columns dynamically by label & metric group
  const colIndex: Partial<Record<keyof ZoneRow, number>> = {};
  let lastGroup: 'obras' | 'autores' | 'interpretes' | null = null;

  headerCells.forEach((cell, idx) => {
    const ch = compactHeader(cell.text);
    if (!ch) return;
    if (ch === 'no' || ch === 'nro' || ch === '#' || ch === 'n°' || ch === 'num') {
      colIndex.no = idx;
    } else if (ch.includes('zona')) {
      colIndex.zona = idx;
    } else if (ch.includes('obra')) {
      colIndex.cantidadObras = idx;
      lastGroup = 'obras';
    } else if (ch.includes('autor')) {
      colIndex.cantidadAutores = idx;
      lastGroup = 'autores';
    } else if (ch.includes('interpret')) {
      colIndex.cantidadInterpretes = idx;
      lastGroup = 'interpretes';
    } else if (ch.includes('%') || ch.includes('porc')) {
      if (lastGroup === 'obras' && colIndex.porcientoObras === undefined) {
        colIndex.porcientoObras = idx;
      } else if (lastGroup === 'autores' && colIndex.porcientoAutores === undefined) {
        colIndex.porcientoAutores = idx;
      } else if (lastGroup === 'interpretes' && colIndex.porcientoInterpretes === undefined) {
        colIndex.porcientoInterpretes = idx;
      }
    }
  });

  // Safe positional defaults only for columns whose headers weren't matched explicitly
  const fallbackOrder: Array<keyof ZoneRow> =
    headerCells.length >= 8
      ? [
          'no',
          'zona',
          'cantidadObras',
          'porcientoObras',
          'cantidadAutores',
          'porcientoAutores',
          'cantidadInterpretes',
          'porcientoInterpretes',
        ]
      : [
          'zona',
          'cantidadObras',
          'porcientoObras',
          'cantidadAutores',
          'porcientoAutores',
          'cantidadInterpretes',
          'porcientoInterpretes',
        ];
  fallbackOrder.forEach((field, idx) => {
    if (colIndex[field] === undefined && idx < headerCells.length) {
      colIndex[field] = idx;
    }
  });

  const rows: ZoneRow[] = [];
  block.dataRows.forEach((row, idx) => {
    if (row.nonEmptyTexts.length === 0) return;
    const rowNum = idx + 1;
    const mapped = mapRowCellsToHeaderColumns(headerCells, row.cells, colIndex.zona);

    const no = colIndex.no !== undefined ? cleanText(mapped[colIndex.no] || '') : '';
    const rawZona = colIndex.zona !== undefined ? cleanText(mapped[colIndex.zona] || '') : '';
    const zona = resolveZoneDisplayName(rawZona);

    if (!zona) {
      issues.push({
        severity: 'warning',
        section: 'zones',
        row: rowNum,
        field: 'zona',
        message: `Fila ${rowNum}: falta el nombre de la zona geográfica.`,
      });
    }

    const readNum = (field: keyof ZoneRow, label: string): number | null => {
      const i = colIndex[field];
      const rawVal = i !== undefined ? mapped[i] || '' : '';
      return parseNumericCell(rawVal, 'zones', rowNum, field, label, issues, invalidRawCells);
    };

    rows.push({
      no: zona === 'Total general' ? '' : no,
      zona,
      cantidadObras: readNum('cantidadObras', 'Cantidad de obras'),
      porcientoObras: readNum('porcientoObras', '% obras'),
      cantidadAutores: readNum('cantidadAutores', 'Cantidad autores'),
      porcientoAutores: readNum('porcientoAutores', '% autores'),
      cantidadInterpretes: readNum('cantidadInterpretes', 'Cantidad intérpretes'),
      porcientoInterpretes: readNum('porcientoInterpretes', '% intérpretes'),
    });
  });

  if (rows.length === 0) {
    issues.push({
      severity: 'error',
      section: 'zones',
      message: 'La tabla de zonas geográficas no contiene filas de datos.',
    });
  }

  return rows;
}

function normalizeTopWorks(
  block: ParsedBlock,
  issues: ImportIssue[],
  invalidRawCells: RawCellTextMap
): TopWorkRow[] {
  const headerCells = block.headerRow.cells;

  // Distinguish the two "Nac" columns strictly by their relation to Intérprete and Autor
  const colIndex: Partial<Record<keyof TopWorkRow, number>> = {};
  let lastEntity: 'interprete' | 'autor' | null = null;

  headerCells.forEach((cell, idx) => {
    const ch = compactHeader(cell.text);
    if (!ch) return;
    if (ch === 'no' || ch === 'nro' || ch === '#' || ch === 'n°' || ch === 'num') {
      colIndex.no = idx;
    } else if (ch.includes('titulo') || (ch.includes('obra') && !ch.includes('frec'))) {
      colIndex.titulo = idx;
    } else if (ch.includes('interpret')) {
      colIndex.interprete = idx;
      lastEntity = 'interprete';
    } else if (ch.includes('autor')) {
      colIndex.autor = idx;
      lastEntity = 'autor';
    } else if (ch.startsWith('nac') || ch.includes('pais')) {
      if (lastEntity === 'interprete' && colIndex.nacInterprete === undefined) {
        colIndex.nacInterprete = idx;
      } else if (lastEntity === 'autor' && colIndex.nacAutor === undefined) {
        colIndex.nacAutor = idx;
      } else if (colIndex.nacInterprete === undefined) {
        colIndex.nacInterprete = idx;
      } else if (colIndex.nacAutor === undefined) {
        colIndex.nacAutor = idx;
      }
    } else if (ch.startsWith('frec')) {
      colIndex.frecuencia = idx;
    }
  });

  // Safe positional fallbacks only when specific labels were absent
  const fallbackOrder: Array<keyof TopWorkRow> =
    headerCells.length >= 7
      ? ['no', 'titulo', 'interprete', 'nacInterprete', 'autor', 'nacAutor', 'frecuencia']
      : ['titulo', 'interprete', 'nacInterprete', 'autor', 'nacAutor', 'frecuencia'];
  fallbackOrder.forEach((field, idx) => {
    if (colIndex[field] === undefined && idx < headerCells.length) {
      colIndex[field] = idx;
    }
  });

  const rows: TopWorkRow[] = [];
  block.dataRows.forEach((row, idx) => {
    if (row.nonEmptyTexts.length === 0) return;
    const rowNum = idx + 1;
    const mapped = mapRowCellsToHeaderColumns(headerCells, row.cells, colIndex.titulo);

    const getText = (field: keyof TopWorkRow): string => {
      const i = colIndex[field];
      return i !== undefined ? cleanText(mapped[i] || '') : '';
    };

    const no = getText('no');
    const titulo = getText('titulo');
    const interprete = getText('interprete');
    const nacInterprete = getText('nacInterprete');
    const autor = getText('autor');
    const nacAutor = getText('nacAutor');

    if (!titulo) {
      issues.push({
        severity: 'warning',
        section: 'topWorks',
        row: rowNum,
        field: 'titulo',
        message: `Fila ${rowNum}: falta el Título de la obra.`,
      });
    }
    if (!interprete) {
      issues.push({
        severity: 'warning',
        section: 'topWorks',
        row: rowNum,
        field: 'interprete',
        message: `Fila ${rowNum}: falta el Intérprete de "${titulo || 'la obra'}".`,
      });
    }
    if (!nacInterprete) {
      issues.push({
        severity: 'warning',
        section: 'topWorks',
        row: rowNum,
        field: 'nacInterprete',
        message: `Fila ${rowNum}: falta la nacionalidad (Nac) del intérprete.`,
      });
    }
    if (!autor) {
      issues.push({
        severity: 'warning',
        section: 'topWorks',
        row: rowNum,
        field: 'autor',
        message: `Fila ${rowNum}: falta el Autor de "${titulo || 'la obra'}".`,
      });
    }
    if (!nacAutor) {
      issues.push({
        severity: 'warning',
        section: 'topWorks',
        row: rowNum,
        field: 'nacAutor',
        message: `Fila ${rowNum}: falta la nacionalidad (Nac) del autor.`,
      });
    }

    const frecIdx = colIndex.frecuencia;
    const rawFrec = frecIdx !== undefined ? mapped[frecIdx] || '' : '';

    rows.push({
      no,
      titulo,
      interprete,
      nacInterprete,
      autor,
      nacAutor,
      frecuencia: parseNumericCell(
        rawFrec,
        'topWorks',
        rowNum,
        'frecuencia',
        'Frec.',
        issues,
        invalidRawCells
      ),
    });
  });

  if (rows.length === 0) {
    issues.push({
      severity: 'warning',
      section: 'topWorks',
      message: 'La tabla de obras musicales más difundidas no contiene filas de datos.',
    });
  }

  return rows;
}

function normalizeFiveColRanking<T extends 'topAuthors' | 'topInterpreters' | 'topGenres'>(
  block: ParsedBlock,
  section: T,
  nameLabel: string,
  issues: ImportIssue[],
  invalidRawCells: RawCellTextMap
): Array<{
  no: string;
  name: string;
  nac: string;
  cantidad: number | null;
  frecuencia: number | null;
}> {
  const headerCells = block.headerRow.cells;
  const colIndex: Partial<Record<'no' | 'name' | 'nac' | 'cantidad' | 'frecuencia', number>> = {};

  headerCells.forEach((cell, idx) => {
    const ch = compactHeader(cell.text);
    if (!ch) return;
    if (ch === 'no' || ch === 'nro' || ch === '#' || ch === 'n°' || ch === 'num') {
      colIndex.no = idx;
    } else if (
      (section === 'topAuthors' && ch.includes('autor')) ||
      (section === 'topInterpreters' && ch.includes('interpret')) ||
      (section === 'topGenres' && ch.includes('genero'))
    ) {
      colIndex.name = idx;
    } else if (ch.startsWith('nac') || ch.includes('pais')) {
      colIndex.nac = idx;
    } else if (ch.startsWith('cant')) {
      colIndex.cantidad = idx;
    } else if (ch.startsWith('frec')) {
      colIndex.frecuencia = idx;
    }
  });

  const fallbackOrder: Array<'no' | 'name' | 'nac' | 'cantidad' | 'frecuencia'> =
    headerCells.length >= 5
      ? ['no', 'name', 'nac', 'cantidad', 'frecuencia']
      : ['name', 'nac', 'cantidad', 'frecuencia'];
  fallbackOrder.forEach((field, idx) => {
    if (colIndex[field] === undefined && idx < headerCells.length) {
      colIndex[field] = idx;
    }
  });

  const rows: Array<{
    no: string;
    name: string;
    nac: string;
    cantidad: number | null;
    frecuencia: number | null;
  }> = [];

  block.dataRows.forEach((row, idx) => {
    if (row.nonEmptyTexts.length === 0) return;
    const rowNum = idx + 1;
    const mapped = mapRowCellsToHeaderColumns(headerCells, row.cells, colIndex.name);

    const no = colIndex.no !== undefined ? cleanText(mapped[colIndex.no] || '') : '';
    const name = colIndex.name !== undefined ? cleanText(mapped[colIndex.name] || '') : '';
    const nac = colIndex.nac !== undefined ? cleanText(mapped[colIndex.nac] || '') : '';

    if (!name) {
      issues.push({
        severity: 'warning',
        section,
        row: rowNum,
        field: 'name',
        message: `Fila ${rowNum}: falta el campo "${nameLabel}".`,
      });
    }
    if (!nac) {
      issues.push({
        severity: 'warning',
        section,
        row: rowNum,
        field: 'nac',
        message: `Fila ${rowNum}: falta la nacionalidad (Nac) para "${name || nameLabel}".`,
      });
    }

    rows.push({
      no,
      name,
      nac,
      cantidad: parseNumericCell(
        colIndex.cantidad !== undefined ? mapped[colIndex.cantidad] || '' : '',
        section,
        rowNum,
        'cantidad',
        'Cant.',
        issues,
        invalidRawCells
      ),
      frecuencia: parseNumericCell(
        colIndex.frecuencia !== undefined ? mapped[colIndex.frecuencia] || '' : '',
        section,
        rowNum,
        'frecuencia',
        'Frec.',
        issues,
        invalidRawCells
      ),
    });
  });

  if (rows.length === 0) {
    issues.push({
      severity: 'warning',
      section,
      message: `La tabla de ${nameLabel.toLowerCase()} más difundidos no contiene filas de datos.`,
    });
  }

  return rows;
}

export async function parseGeneralStatsDocx(file: File): Promise<ParsedGeneralStatsDocx> {
  if (!file.name.toLowerCase().endsWith('.docx')) {
    throw new Error('Selecciona un archivo válido con extensión .docx.');
  }
  if (file.size === 0) {
    throw new Error('El archivo seleccionado está vacío.');
  }
  if (file.size > MAX_DOCX_BYTES) {
    throw new Error('El archivo DOCX supera el tamaño máximo permitido (15 MB).');
  }

  const buffer = await file.arrayBuffer();
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error(
      'No se pudo abrir el archivo .docx. Verifica que sea un documento de Word válido (no .doc antiguo ni dañado).'
    );
  }

  const docEntry = zip.file('word/document.xml');
  if (!docEntry) {
    throw new Error('El archivo .docx no contiene "word/document.xml".');
  }

  const docXml = await docEntry.async('string');
  if (docXml.length > MAX_UNCOMPRESSED_XML_BYTES) {
    throw new Error('El documento XML interno excede el límite seguro permitido.');
  }

  const doc = parseXmlDocument(docXml);

  const hints: LabelValueHints = {
    stationCandidates: [],
    provinceCandidates: [],
    monthCandidates: [],
    yearCandidates: [],
    periodLines: [],
  };

  // Collect header XML paragraphs (for station/province/month/year detection only)
  const headerFiles = Object.keys(zip.files).filter((k) =>
    /^word\/header\d*\.xml$/i.test(k)
  );
  for (const hName of headerFiles.slice(0, 4)) {
    try {
      const hXml = await zip.file(hName)!.async('string');
      if (hXml.length <= 2 * 1024 * 1024) {
        const hDoc = parseXmlDocument(hXml);
        const paras = hDoc.getElementsByTagName('*');
        for (let i = 0; i < paras.length; i += 1) {
          if (localName(paras[i]) === 'p') {
            const t = extractParagraphText(paras[i]);
            if (t) collectLabelValuesFromCells([t], hints);
          }
        }
      }
    } catch {
      // Ignore unreadable secondary header
    }
  }

  const bodyEl = Array.from(doc.documentElement.childNodes).find(
    (n) => n.nodeType === Node.ELEMENT_NODE && localName(n as Element) === 'body'
  ) as Element | undefined;

  if (!bodyEl) {
    throw new Error('No se encontró el cuerpo principal del documento DOCX.');
  }

  const issues: ImportIssue[] = [];
  const invalidRawCells: RawCellTextMap = {};
  const foundSet = new Set<TableKind>();

  let zones: ZoneRow[] = [];
  let topWorks: TopWorkRow[] = [];
  let topAuthors: TopAuthorRow[] = [];
  let topInterpreters: TopInterpreterRow[] = [];
  let topGenres: TopGenreRow[] = [];

  const recentParagraphs: string[] = [];
  let ignoredTextBlocks = 0;

  const bodyChildren = Array.from(bodyEl.childNodes).filter(
    (n) => n.nodeType === Node.ELEMENT_NODE
  ) as Element[];

  for (const el of bodyChildren) {
    const tag = localName(el);
    if (tag === 'p') {
      const text = extractParagraphText(el);
      if (text) {
        recentParagraphs.push(text);
        if (foundSet.size === 0) {
          collectLabelValuesFromCells([text], hints);
        } else {
          ignoredTextBlocks += 1;
        }
        if (recentParagraphs.length > 6) {
          recentParagraphs.shift();
        }
      }
      continue;
    }

    if (tag === 'tbl') {
      const rows = extractLogicalTableRows(el);
      if (rows.length === 0) continue;

      const precedingWindow = recentParagraphs.slice(-3).join(' ');
      recentParagraphs.length = 0;

      const { blocks, metadataRows, ignoredRows } = splitTableIntoBlocks(
        rows,
        precedingWindow,
        foundSet
      );
      ignoredTextBlocks += ignoredRows;

      // Capture label-value metadata from leading rows (April single-table OR June header table)
      for (const mRow of metadataRows) {
        collectLabelValuesFromCells(mRow.nonEmptyTexts, hints);
      }

      if (blocks.length === 0 && metadataRows.length === 0) {
        ignoredTextBlocks += 1;
        continue;
      }

      for (const block of blocks) {
        foundSet.add(block.kind);
        if (block.kind === 'zones') {
          zones = normalizeZoneRows(block, issues, invalidRawCells);
        } else if (block.kind === 'topWorks') {
          topWorks = normalizeTopWorks(block, issues, invalidRawCells);
        } else if (block.kind === 'topAuthors') {
          topAuthors = normalizeFiveColRanking(
            block,
            'topAuthors',
            'Autores',
            issues,
            invalidRawCells
          ).map((r) => ({
            no: r.no,
            autor: r.name,
            nac: r.nac,
            cantidad: r.cantidad,
            frecuencia: r.frecuencia,
          }));
        } else if (block.kind === 'topInterpreters') {
          topInterpreters = normalizeFiveColRanking(
            block,
            'topInterpreters',
            'Intérpretes',
            issues,
            invalidRawCells
          ).map((r) => ({
            no: r.no,
            interprete: r.name,
            nac: r.nac,
            cantidad: r.cantidad,
            frecuencia: r.frecuencia,
          }));
        } else if (block.kind === 'topGenres') {
          topGenres = normalizeFiveColRanking(
            block,
            'topGenres',
            'Géneros',
            issues,
            invalidRawCells
          ).map((r) => ({
            no: r.no,
            genero: r.name,
            nac: r.nac,
            cantidad: r.cantidad,
            frecuencia: r.frecuencia,
          }));
        }
      }
    }
  }

  const foundTables: Record<TableKind, boolean> = {
    zones: foundSet.has('zones'),
    topWorks: foundSet.has('topWorks'),
    topAuthors: foundSet.has('topAuthors'),
    topInterpreters: foundSet.has('topInterpreters'),
    topGenres: foundSet.has('topGenres'),
  };

  // Flag missing tables clearly without inventing rows
  const missingTableLabels: Array<[TableKind, string]> = [
    ['zones', 'Obras, autores e intérpretes por zonas geográficas'],
    ['topWorks', 'Obras musicales más difundidas'],
    ['topAuthors', 'Autores más difundidos'],
    ['topInterpreters', 'Intérpretes más difundidos'],
    ['topGenres', 'Géneros más difundidos'],
  ];
  for (const [key, label] of missingTableLabels) {
    if (!foundTables[key]) {
      issues.push({
        severity: 'error',
        section: key,
        message: `No se encontró la tabla "${label}" en el documento.`,
      });
    }
  }

  const stationResult = detectStation(hints, file.name);
  const detectedProvince = detectProvince(hints);
  const { month, year } = detectMonthAndYear(hints, file.name);

  if (!stationResult.official) {
    issues.push({
      severity: 'warning',
      section: 'metadata',
      field: 'stationName',
      message:
        'No se identificó el nombre de la emisora en el encabezado del DOCX. Verifica que corresponda a la emisora activa antes de guardar.',
    });
  }
  if (!month) {
    issues.push({
      severity: 'error',
      section: 'metadata',
      field: 'month',
      message: 'No se encontró el mes del informe en el documento. Selecciónalo para continuar.',
    });
  }
  if (!year) {
    issues.push({
      severity: 'error',
      section: 'metadata',
      field: 'year',
      message: 'No se encontró el año del informe en el documento. Indícalo para continuar.',
    });
  }

  return {
    sourceFileName: file.name,
    detectedStationName: stationResult.official,
    detectedStationRaw: stationResult.raw,
    detectedProvince,
    detectedMonth: month,
    detectedYear: year,
    zones,
    topWorks,
    topAuthors,
    topInterpreters,
    topGenres,
    foundTables,
    ignoredTextBlocks,
    issues,
    invalidRawCells,
  };
}
