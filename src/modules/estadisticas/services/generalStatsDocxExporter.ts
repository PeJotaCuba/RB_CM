import {
  AlignmentType,
  BorderStyle,
  Document,
  LineRuleType,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import { resolveOfficialStation } from '../../../../convex/lib/stations';
import type {
  ConsolidatedTableMeta,
  TopAuthorRow,
  TopGenreRow,
  TopInterpreterRow,
  TopWorkRow,
  ZoneRow,
} from '../types';

const PROVINCIAL_SCOPE_LABEL = 'Sistema de la Radio en Granma';
const DEFAULT_SPECIALIST_ROLE = 'Especialista en Música';
const DEFAULT_PROGRAMMING_CHIEF_ROLE = 'Jefe de Programación';

export type ReportPeriodTypeLabel = 'Mensual' | 'Trimestral' | 'Semestral' | 'Anual';

export interface GeneralStatsDocxSignatureInput {
  programmingChiefName: string;
  programmingChiefRole: string;
  specialistName: string;
  specialistRole: string;
}

export interface GeneralStatsDocxInput {
  reportTypeLabel: ReportPeriodTypeLabel;
  isProvincial: boolean;
  entityName: string; // Station name or 'Sistema de la Radio en Granma'
  province?: string; // Default 'GRANMA'
  periodLabel: string; // e.g., 'Julio 2026', 'T3 (Jul – Sep) · 2026'
  coverageText: string; // e.g., 'Informes incluidos: 3 de 3 (cobertura completa)'
  missingText?: string; // Optional missing months/stations detail
  zones: ZoneRow[];
  topWorks: TopWorkRow[];
  topAuthors: TopAuthorRow[];
  topInterpreters: TopInterpreterRow[];
  topGenres: TopGenreRow[];
  consolidatedMeta?: ConsolidatedTableMeta | null;
  signatures: GeneralStatsDocxSignatureInput;
  generatedAt?: string;
}

// Page geometry: A4 vertical (210 × 297 mm) with 1.27 cm (0.5 in = 720 twips) margins
const A4_WIDTH_TWIPS = 11906;
const A4_HEIGHT_TWIPS = 16838;
const PAGE_MARGIN_TWIPS = 720; // 1.27 cm = 0.5 in
const CONTENT_WIDTH_TWIPS = A4_WIDTH_TWIPS - PAGE_MARGIN_TWIPS * 2; // 10466 twips

// Typography: Arial everywhere — 16 pt titles (32 half-pt), 12 pt body (24 half-pt)
const FONT_FAMILY = 'Arial';
const TITLE_SIZE_HALF_PT = 32; // 16 pt
const BODY_SIZE_HALF_PT = 24; // 12 pt

// Table spacing & line-height constants
const CELL_PAD_VERTICAL = 70; // 3.5 pt
const CELL_PAD_HORIZONTAL = 90; // 4.5 pt
const TABLE_LINE_SPACING = 220; // ~0.92 line spacing (220 / 240)

// Column widths in twips (exact layout per specification)
const META_COL_WIDTHS = [6489, 3977]; // 62% / 38% (sum = 10466)
const ZONES_COL_WIDTHS = [628, 2930, 1361, 942, 1361, 942, 1360, 942]; // 6/28/13/9/13/9/13/9 % (sum = 10466)
const WORKS_COL_WIDTHS = [628, 2303, 2512, 1047, 1989, 1077, 912]; // Reference CMNL grid twips (sum = 10468)
const RANKING_COL_WIDTHS = [837, 4605, 1675, 1884, 1465]; // 8/44/16/18/14 % (sum = 10466)
const SIGNATURE_COL_WIDTHS = [5233, 5233]; // 50% / 50% (sum = 10466)

// Palette
const COLOR_NAVY = '153057';
const COLOR_BLUE = '25589D';
const COLOR_TEXT = '1F2E45';
const COLOR_MUTED = '5B708F';
const COLOR_BORDER = '9EB4D2';
const COLOR_HEADER_BG = 'EAF0F8';
const COLOR_TOTAL_BG = 'E4ECF7';
const COLOR_SUBTOTAL_BG = 'F3F6FB';
const COLOR_META_BG = 'F4F7FC';
const COLOR_WHITE = 'FFFFFF';

const esIntFormatter = new Intl.NumberFormat('es-ES', {
  useGrouping: 'always',
  maximumFractionDigits: 0,
});

function formatInt(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return esIntFormatter.format(Math.round(value));
}

function formatPctNumberOnly(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return String(Math.round(value));
}

const thinBorder = {
  style: BorderStyle.SINGLE,
  size: 4, // 0.5 pt
  color: COLOR_BORDER,
};

const tableBorders = {
  top: thinBorder,
  bottom: thinBorder,
  left: thinBorder,
  right: thinBorder,
  insideHorizontal: thinBorder,
  insideVertical: thinBorder,
};

const noBorder = {
  style: BorderStyle.NONE,
  size: 0,
  color: COLOR_WHITE,
};

const borderlessTableBorders = {
  top: noBorder,
  bottom: noBorder,
  left: noBorder,
  right: noBorder,
  insideHorizontal: noBorder,
  insideVertical: noBorder,
};

function makeRun(
  text: string,
  opts?: {
    bold?: boolean;
    italics?: boolean;
    color?: string;
    sizeHalfPt?: number;
  }
): TextRun {
  return new TextRun({
    text,
    bold: opts?.bold ?? false,
    italics: opts?.italics ?? false,
    color: opts?.color ?? COLOR_TEXT,
    size: opts?.sizeHalfPt ?? BODY_SIZE_HALF_PT,
    font: FONT_FAMILY,
  });
}

function makeCell(
  content: string | Paragraph[],
  opts: {
    widthTwips: number;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    bold?: boolean;
    color?: string;
    bgColor?: string;
    columnSpan?: number;
    borders?: typeof tableBorders | typeof borderlessTableBorders;
    topPadding?: number;
    bottomPadding?: number;
    lineSpacing?: number;
  }
): TableCell {
  const line = opts.lineSpacing ?? TABLE_LINE_SPACING;
  const children = Array.isArray(content)
    ? content
    : [
        new Paragraph({
          alignment: opts.align ?? AlignmentType.LEFT,
          spacing: {
            before: 0,
            after: 0,
            line,
            lineRule: LineRuleType.AUTO,
          },
          children: [
            makeRun(content, {
              bold: opts.bold,
              color: opts.color,
              sizeHalfPt: BODY_SIZE_HALF_PT,
            }),
          ],
        }),
      ];

  return new TableCell({
    width: { size: opts.widthTwips, type: WidthType.DXA },
    columnSpan: opts.columnSpan,
    verticalAlign: VerticalAlign.CENTER,
    shading: opts.bgColor
      ? { type: ShadingType.CLEAR, color: 'auto', fill: opts.bgColor }
      : { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_WHITE },
    borders: opts.borders,
    margins: {
      top: opts.topPadding ?? CELL_PAD_VERTICAL,
      bottom: opts.bottomPadding ?? CELL_PAD_VERTICAL,
      left: CELL_PAD_HORIZONTAL,
      right: CELL_PAD_HORIZONTAL,
    },
    children,
  });
}

function makeSectionHeading(title: string, subtitle: string): Paragraph[] {
  return [
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { before: 220, after: 40 }, // 11 pt before, 2 pt after
      keepNext: true,
      children: [
        makeRun(title, {
          bold: true,
          color: COLOR_NAVY,
          sizeHalfPt: BODY_SIZE_HALF_PT,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { before: 0, after: 70 }, // 3.5 pt after
      keepNext: true,
      children: [
        makeRun(subtitle, {
          italics: true,
          color: COLOR_MUTED,
          sizeHalfPt: BODY_SIZE_HALF_PT,
        }),
      ],
    }),
  ];
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function classifyZoneOrder(zona: string): number {
  const norm = normalizeText(zona);
  if (norm === 'cuba' || norm.startsWith('cuba ')) return 0;
  if (norm.includes('extranjer')) return 1;
  if (norm.includes('total')) return 2;
  if (norm.includes('latinoam')) return 3;
  if (norm.includes('norteam')) return 4;
  if (norm.includes('europa')) return 5;
  if (norm.includes('asia')) return 6;
  if (norm.includes('africa')) return 7;
  if (norm.includes('otras') || norm.includes('otros')) return 8;
  return 99;
}

function sortZonesForDocx(zones: ZoneRow[]): ZoneRow[] {
  return zones
    .map((row, idx) => ({ row, idx, order: classifyZoneOrder(row.zona) }))
    .sort((a, b) => (a.order !== b.order ? a.order - b.order : a.idx - b.idx))
    .map((item) => item.row);
}

function resolveStationCallsign(entityName: string, isProvincial: boolean): string {
  if (isProvincial) return 'SRG';
  const official = resolveOfficialStation(entityName);
  if (official) {
    const firstToken = official.trim().split(/\s+/)[0];
    if (/^[A-Z]{4}$/.test(firstToken)) return firstToken;
  }
  const match = entityName.trim().toUpperCase().match(/\b(CM[A-Z]{2})\b/);
  if (match) return match[1];
  const fallback = entityName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return fallback || 'EMISORA';
}

function extractFilenamePeriodPart(
  reportTypeLabel: ReportPeriodTypeLabel,
  periodLabel: string
): string {
  const clean = periodLabel
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[·()–—-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const yearMatch = clean.match(/\b(20\d{2})\b/);
  const year = yearMatch ? yearMatch[1] : String(new Date().getFullYear());

  if (reportTypeLabel === 'Anual') {
    return year;
  }

  if (reportTypeLabel === 'Trimestral') {
    const qMatch = clean.match(/\bT([1-4])\b/);
    return qMatch ? `T${qMatch[1]} ${year}` : year;
  }

  if (reportTypeLabel === 'Semestral') {
    const sMatch = clean.match(/\bS([12])\b/);
    return sMatch ? `S${sMatch[1]} ${year}` : year;
  }

  // Mensual: extract month name without repeating year
  const monthNames = [
    'ENERO',
    'FEBRERO',
    'MARZO',
    'ABRIL',
    'MAYO',
    'JUNIO',
    'JULIO',
    'AGOSTO',
    'SEPTIEMBRE',
    'OCTUBRE',
    'NOVIEMBRE',
    'DICIEMBRE',
  ];
  const foundMonth = monthNames.find((m) => clean.includes(m));
  return foundMonth ? `${foundMonth} ${year}` : `${clean.replace(year, '').trim()} ${year}`.trim();
}

export function buildGeneralStatsDocxFilename(input: GeneralStatsDocxInput): string {
  const typeUpper = input.reportTypeLabel.toUpperCase();
  const callsign = resolveStationCallsign(input.entityName, input.isProvincial);
  const periodPart = extractFilenamePeriodPart(input.reportTypeLabel, input.periodLabel);
  return `INFORME ${typeUpper} ${callsign} ${periodPart}.docx`.replace(/\s+/g, ' ').trim();
}

export function buildGeneralStatsDocxDocument(input: GeneralStatsDocxInput): Document {
  const entityDisplay = input.isProvincial
    ? PROVINCIAL_SCOPE_LABEL
    : input.entityName || PROVINCIAL_SCOPE_LABEL;
  const provinceDisplay = (input.province || 'GRANMA').toUpperCase();
  const isConsolidated = Boolean(input.consolidatedMeta?.isConsolidated);
  const isCumulativeQty =
    isConsolidated && input.consolidatedMeta?.quantityBasis === 'reported_cumulative';
  const isZonesCumulative =
    isConsolidated && input.consolidatedMeta?.zonesQuantityBasis === 'reported_cumulative';

  const rankingCantHeader = isConsolidated
    ? isCumulativeQty
      ? 'Cant. acum. reportada'
      : 'Obras distintas'
    : 'Cant.';
  const rankingFrecHeader = isConsolidated ? 'Frec. acum.' : 'Frec.';

  // 1. Two centered bold 16 pt Arial title lines
  const introTitle = new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 0, after: 40 }, // 2 pt after
    children: [
      makeRun('INFORME DE ESTADÍSTICAS MUSICALES · GENERALES', {
        bold: true,
        color: COLOR_NAVY,
        sizeHalfPt: TITLE_SIZE_HALF_PT,
      }),
    ],
  });

  const introSubtitle = new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 0, after: 140 }, // 7 pt after
    children: [
      makeRun(`${input.reportTypeLabel.toUpperCase()} · ${entityDisplay}`, {
        bold: true,
        color: COLOR_BLUE,
        sizeHalfPt: TITLE_SIZE_HALF_PT,
      }),
    ],
  });

  // 2. Identification card (full width, 62% / 38%, left-aligned)
  const metaTable = new Table({
    alignment: AlignmentType.LEFT,
    layout: TableLayoutType.FIXED,
    width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
    columnWidths: META_COL_WIDTHS,
    borders: tableBorders,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          makeCell(
            [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                spacing: { before: 0, after: 0, line: TABLE_LINE_SPACING, lineRule: LineRuleType.AUTO },
                children: [
                  makeRun('Emisora: ', { bold: true, color: COLOR_NAVY }),
                  makeRun(entityDisplay, { bold: true, color: COLOR_TEXT }),
                ],
              }),
            ],
            { widthTwips: META_COL_WIDTHS[0], bgColor: COLOR_META_BG }
          ),
          makeCell(
            [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                spacing: { before: 0, after: 0, line: TABLE_LINE_SPACING, lineRule: LineRuleType.AUTO },
                children: [
                  makeRun('Provincia: ', { bold: true, color: COLOR_NAVY }),
                  makeRun(provinceDisplay, { bold: true, color: COLOR_TEXT }),
                ],
              }),
            ],
            { widthTwips: META_COL_WIDTHS[1], bgColor: COLOR_META_BG }
          ),
        ],
      }),
      new TableRow({
        cantSplit: true,
        children: [
          makeCell(
            [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                spacing: { before: 0, after: 0, line: TABLE_LINE_SPACING, lineRule: LineRuleType.AUTO },
                children: [
                  makeRun('Tipo de informe: ', { bold: true, color: COLOR_NAVY }),
                  makeRun(input.reportTypeLabel, { color: COLOR_TEXT }),
                ],
              }),
            ],
            { widthTwips: META_COL_WIDTHS[0], bgColor: COLOR_WHITE }
          ),
          makeCell(
            [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                spacing: { before: 0, after: 0, line: TABLE_LINE_SPACING, lineRule: LineRuleType.AUTO },
                children: [
                  makeRun('Período: ', { bold: true, color: COLOR_NAVY }),
                  makeRun(input.periodLabel, { bold: true, color: COLOR_BLUE }),
                ],
              }),
            ],
            { widthTwips: META_COL_WIDTHS[1], bgColor: COLOR_WHITE }
          ),
        ],
      }),
      new TableRow({
        cantSplit: true,
        children: [
          makeCell(
            [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                spacing: {
                  before: 0,
                  after: input.missingText ? 40 : 0,
                  line: TABLE_LINE_SPACING,
                  lineRule: LineRuleType.AUTO,
                },
                children: [
                  makeRun('Cobertura: ', { bold: true, color: COLOR_NAVY }),
                  makeRun(input.coverageText, { color: COLOR_TEXT }),
                ],
              }),
              ...(input.missingText
                ? [
                    new Paragraph({
                      alignment: AlignmentType.LEFT,
                      spacing: { before: 0, after: 0, line: TABLE_LINE_SPACING, lineRule: LineRuleType.AUTO },
                      children: [
                        makeRun(input.missingText, {
                          italics: true,
                          color: '822828',
                        }),
                      ],
                    }),
                  ]
                : []),
            ],
            {
              widthTwips: CONTENT_WIDTH_TWIPS,
              columnSpan: 2,
              bgColor: COLOR_WHITE,
            }
          ),
        ],
      }),
    ],
  });

  // 3. Table 1: Zonas geográficas (6/28/13/9/13/9/13/9 %)
  const orderedZones = sortZonesForDocx(input.zones);
  const zoneHeaderRow = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: [
      makeCell('No', { widthTwips: ZONES_COL_WIDTHS[0], align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG }),
      makeCell('Zonas', { widthTwips: ZONES_COL_WIDTHS[1], align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG }),
      makeCell(isZonesCumulative ? 'Obras (acum.)' : 'Cant. obras', { widthTwips: ZONES_COL_WIDTHS[2], align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG }),
      makeCell('%', { widthTwips: ZONES_COL_WIDTHS[3], align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG }),
      makeCell(isZonesCumulative ? 'Autores (acum.)' : 'Cant. autores', { widthTwips: ZONES_COL_WIDTHS[4], align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG }),
      makeCell('%', { widthTwips: ZONES_COL_WIDTHS[5], align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG }),
      makeCell(isZonesCumulative ? 'Intérp. (acum.)' : 'Cant. intérpretes', { widthTwips: ZONES_COL_WIDTHS[6], align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG }),
      makeCell('%', { widthTwips: ZONES_COL_WIDTHS[7], align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG }),
    ],
  });

  const zoneDataRows = orderedZones.map((row) => {
    const low = normalizeText(row.zona);
    const isTotal = low.includes('total');
    const isExtranjera = !isTotal && low.includes('extranjer');
    const bgColor = isTotal ? COLOR_TOTAL_BG : isExtranjera ? COLOR_SUBTOTAL_BG : COLOR_WHITE;
    const isBold = isTotal || isExtranjera;
    const textColor = isBold ? COLOR_NAVY : COLOR_TEXT;

    return new TableRow({
      cantSplit: true,
      children: [
        makeCell(isTotal ? '' : row.no || '', { widthTwips: ZONES_COL_WIDTHS[0], align: AlignmentType.CENTER, bold: isBold, color: textColor, bgColor }),
        makeCell(row.zona || '—', { widthTwips: ZONES_COL_WIDTHS[1], align: AlignmentType.LEFT, bold: isBold, color: textColor, bgColor }),
        makeCell(formatInt(row.cantidadObras), { widthTwips: ZONES_COL_WIDTHS[2], align: AlignmentType.CENTER, bold: isBold, color: textColor, bgColor }),
        makeCell(formatPctNumberOnly(row.porcientoObras), { widthTwips: ZONES_COL_WIDTHS[3], align: AlignmentType.CENTER, bold: isBold, color: textColor, bgColor }),
        makeCell(formatInt(row.cantidadAutores), { widthTwips: ZONES_COL_WIDTHS[4], align: AlignmentType.CENTER, bold: isBold, color: textColor, bgColor }),
        makeCell(formatPctNumberOnly(row.porcientoAutores), { widthTwips: ZONES_COL_WIDTHS[5], align: AlignmentType.CENTER, bold: isBold, color: textColor, bgColor }),
        makeCell(formatInt(row.cantidadInterpretes), { widthTwips: ZONES_COL_WIDTHS[6], align: AlignmentType.CENTER, bold: isBold, color: textColor, bgColor }),
        makeCell(formatPctNumberOnly(row.porcientoInterpretes), { widthTwips: ZONES_COL_WIDTHS[7], align: AlignmentType.CENTER, bold: isBold, color: textColor, bgColor }),
      ],
    });
  });

  const zonesTable = new Table({
    layout: TableLayoutType.FIXED,
    width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
    columnWidths: ZONES_COL_WIDTHS,
    borders: tableBorders,
    rows: [zoneHeaderRow, ...zoneDataRows],
  });

  // 4. Table 2: Obras musicales más difundidas (exact reference grid widths in twips)
  const worksTotalWidth = WORKS_COL_WIDTHS.reduce((sum, w) => sum + w, 0);
  const worksHeaderRow = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: [
      makeCell('No', { widthTwips: WORKS_COL_WIDTHS[0], align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG }),
      makeCell('Título', { widthTwips: WORKS_COL_WIDTHS[1], align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG }),
      makeCell('Intérprete', { widthTwips: WORKS_COL_WIDTHS[2], align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG }),
      makeCell('Nac', { widthTwips: WORKS_COL_WIDTHS[3], align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG }),
      makeCell('Autor', { widthTwips: WORKS_COL_WIDTHS[4], align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG }),
      makeCell('Nac', { widthTwips: WORKS_COL_WIDTHS[5], align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG }),
      makeCell(rankingFrecHeader, { widthTwips: WORKS_COL_WIDTHS[6], align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG }),
    ],
  });

  const worksDataRows =
    input.topWorks.length > 0
      ? input.topWorks.map((row) => {
          const hasVersions = Boolean(row.versions && row.versions.length > 1);
          const interpreterCellContent = hasVersions
            ? row.versions!.map(
                (v) =>
                  new Paragraph({
                    alignment: AlignmentType.LEFT,
                    spacing: { before: 0, after: 0, line: TABLE_LINE_SPACING, lineRule: LineRuleType.AUTO },
                    children: [
                      makeRun(v.interprete || '—', { color: COLOR_TEXT }),
                      makeRun(` (Frec: ${formatInt(v.frecuencia)})`, { color: COLOR_MUTED }),
                    ],
                  })
              )
            : row.interprete || '—';

          const nacInterpreterContent = hasVersions
            ? row.versions!.map(
                (v) =>
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    spacing: { before: 0, after: 0, line: TABLE_LINE_SPACING, lineRule: LineRuleType.AUTO },
                    children: [makeRun(v.nacInterprete || '—', { color: COLOR_TEXT })],
                  })
              )
            : row.nacInterprete || '—';

          return new TableRow({
            cantSplit: true,
            children: [
              makeCell(row.no || '', { widthTwips: WORKS_COL_WIDTHS[0], align: AlignmentType.CENTER, bgColor: COLOR_WHITE }),
              makeCell(row.titulo || '—', { widthTwips: WORKS_COL_WIDTHS[1], align: AlignmentType.LEFT, bold: true, color: COLOR_NAVY, bgColor: COLOR_WHITE }),
              makeCell(interpreterCellContent, { widthTwips: WORKS_COL_WIDTHS[2], align: AlignmentType.LEFT, bgColor: COLOR_WHITE }),
              makeCell(nacInterpreterContent, { widthTwips: WORKS_COL_WIDTHS[3], align: AlignmentType.CENTER, bgColor: COLOR_WHITE }),
              makeCell(row.autor || '—', { widthTwips: WORKS_COL_WIDTHS[4], align: AlignmentType.LEFT, bgColor: COLOR_WHITE }),
              makeCell(row.nacAutor || '—', { widthTwips: WORKS_COL_WIDTHS[5], align: AlignmentType.CENTER, bgColor: COLOR_WHITE }),
              makeCell(formatInt(row.frecuencia), {
                widthTwips: WORKS_COL_WIDTHS[6],
                align: AlignmentType.CENTER,
                bold: true,
                color: COLOR_NAVY,
                bgColor: COLOR_WHITE,
              }),
            ],
          });
        })
      : [
          new TableRow({
            cantSplit: true,
            children: [
              makeCell('Sin datos reportados para esta tabla.', {
                widthTwips: worksTotalWidth,
                columnSpan: 7,
                align: AlignmentType.CENTER,
                color: COLOR_MUTED,
                bgColor: COLOR_WHITE,
              }),
            ],
          }),
        ];

  const worksTable = new Table({
    layout: TableLayoutType.FIXED,
    width: { size: worksTotalWidth, type: WidthType.DXA },
    columnWidths: WORKS_COL_WIDTHS,
    borders: tableBorders,
    rows: [worksHeaderRow, ...worksDataRows],
  });

  // 5. Tables 3, 4, 5: Autores, Intérpretes, Géneros (8/44/16/18/14 %)
  const buildSimpleRankingTable = (
    nameHeader: string,
    rows: Array<{ no: string; name: string; nac: string; cantidad: number | null; frecuencia: number | null }>
  ): Table => {
    const header = new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: [
        makeCell('No', { widthTwips: RANKING_COL_WIDTHS[0], align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG }),
        makeCell(nameHeader, { widthTwips: RANKING_COL_WIDTHS[1], align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG }),
        makeCell('Nac', { widthTwips: RANKING_COL_WIDTHS[2], align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG }),
        makeCell(rankingCantHeader, { widthTwips: RANKING_COL_WIDTHS[3], align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG }),
        makeCell(rankingFrecHeader, { widthTwips: RANKING_COL_WIDTHS[4], align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG }),
      ],
    });

    const dataRows =
      rows.length > 0
        ? rows.map(
            (r) =>
              new TableRow({
                cantSplit: true,
                children: [
                  makeCell(r.no || '', { widthTwips: RANKING_COL_WIDTHS[0], align: AlignmentType.CENTER, bgColor: COLOR_WHITE }),
                  makeCell(r.name || '—', { widthTwips: RANKING_COL_WIDTHS[1], align: AlignmentType.LEFT, bold: true, color: COLOR_NAVY, bgColor: COLOR_WHITE }),
                  makeCell(r.nac && r.nac.trim() ? r.nac.trim() : '—', { widthTwips: RANKING_COL_WIDTHS[2], align: AlignmentType.CENTER, bgColor: COLOR_WHITE }),
                  makeCell(formatInt(r.cantidad), { widthTwips: RANKING_COL_WIDTHS[3], align: AlignmentType.CENTER, bgColor: COLOR_WHITE }),
                  makeCell(formatInt(r.frecuencia), {
                    widthTwips: RANKING_COL_WIDTHS[4],
                    align: AlignmentType.CENTER,
                    bold: true,
                    color: COLOR_NAVY,
                    bgColor: COLOR_WHITE,
                  }),
                ],
              })
          )
        : [
            new TableRow({
              cantSplit: true,
              children: [
                makeCell('Sin datos reportados para esta tabla.', {
                  widthTwips: CONTENT_WIDTH_TWIPS,
                  columnSpan: 5,
                  align: AlignmentType.CENTER,
                  color: COLOR_MUTED,
                  bgColor: COLOR_WHITE,
                }),
              ],
            }),
          ];

    return new Table({
      layout: TableLayoutType.FIXED,
      width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
      columnWidths: RANKING_COL_WIDTHS,
      borders: tableBorders,
      rows: [header, ...dataRows],
    });
  };

  const authorsTable = buildSimpleRankingTable(
    'Autores',
    input.topAuthors.map((r) => ({
      no: r.no,
      name: r.autor,
      nac: r.nac,
      cantidad: r.cantidad,
      frecuencia: r.frecuencia,
    }))
  );

  const interpretersTable = buildSimpleRankingTable(
    'Intérpretes',
    input.topInterpreters.map((r) => ({
      no: r.no,
      name: r.interprete,
      nac: r.nac,
      cantidad: r.cantidad,
      frecuencia: r.frecuencia,
    }))
  );

  const genresTable = buildSimpleRankingTable(
    'Géneros',
    input.topGenres.map((r) => ({
      no: r.no,
      name: r.genero,
      nac: r.nac,
      cantidad: r.cantidad,
      frecuencia: r.frecuencia,
    }))
  );

  // 6. Signature block: borderless 2 equal columns
  // Left: Jefatura de Programación | Right: Especialista en Música
  const chiefName = input.signatures.programmingChiefName.trim() || '______________________';
  const chiefRole = input.signatures.programmingChiefRole.trim() || DEFAULT_PROGRAMMING_CHIEF_ROLE;
  const specName = input.signatures.specialistName.trim() || '______________________';
  const specRole = input.signatures.specialistRole.trim() || DEFAULT_SPECIALIST_ROLE;

  const makeSignatureColumn = (name: string, role: string, widthTwips: number): TableCell =>
    makeCell(
      [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 480, after: 40, line: TABLE_LINE_SPACING, lineRule: LineRuleType.AUTO },
          children: [makeRun('__________________________', { color: COLOR_NAVY })],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 20, line: TABLE_LINE_SPACING, lineRule: LineRuleType.AUTO },
          children: [makeRun(name, { bold: true, color: COLOR_NAVY })],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 20, line: TABLE_LINE_SPACING, lineRule: LineRuleType.AUTO },
          children: [makeRun(role, { color: COLOR_TEXT })],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 0, line: TABLE_LINE_SPACING, lineRule: LineRuleType.AUTO },
          children: [makeRun(entityDisplay, { color: COLOR_MUTED })],
        }),
      ],
      {
        widthTwips,
        borders: borderlessTableBorders,
        topPadding: 100,
        bottomPadding: 40,
      }
    );

  const signatureBlock = new Table({
    layout: TableLayoutType.FIXED,
    width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
    columnWidths: SIGNATURE_COL_WIDTHS,
    borders: borderlessTableBorders,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          makeSignatureColumn(chiefName, chiefRole, SIGNATURE_COL_WIDTHS[0]),
          makeSignatureColumn(specName, specRole, SIGNATURE_COL_WIDTHS[1]),
        ],
      }),
    ],
  });

  const zonesSubtitle = isZonesCumulative
    ? 'Cantidad acumulada reportada por zona · % enteros recalculados sobre el total general (Cuba + Extranjera = 100).'
    : 'Porcentajes enteros calculados sobre el total general (Cuba + Extranjera = 100).';

  const worksSubtitle = isConsolidated
    ? 'Top 5 del período según frecuencia acumulada y presencia en los informes incluidos.'
    : 'Principales obras difundidas en el informe mensual.';

  const rankingSubtitle = isCumulativeQty
    ? 'Top 5 del período según frecuencia acumulada, cantidad acumulada reportada y presencia en los informes incluidos.'
    : 'Principales registros reportados en el informe mensual.';

  const generatedAtText =
    input.generatedAt ||
    new Date().toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });

  const generatedFooter = new Paragraph({
    alignment: AlignmentType.RIGHT,
    spacing: { before: 220, after: 0 }, // 11 pt before
    children: [
      makeRun(`Generado por SRG Música · ${generatedAtText}`, {
        italics: true,
        color: COLOR_MUTED,
        sizeHalfPt: BODY_SIZE_HALF_PT,
      }),
    ],
  });

  return new Document({
    title: `Estadísticas musicales · Generales (${input.reportTypeLabel}) · ${entityDisplay}`,
    description: `Informe ${input.reportTypeLabel.toLowerCase()} de ${entityDisplay} — ${input.periodLabel}`,
    creator: 'SRG Música',
    styles: {
      default: {
        document: {
          run: {
            font: FONT_FAMILY,
            size: BODY_SIZE_HALF_PT,
            color: COLOR_TEXT,
          },
          paragraph: {
            spacing: { before: 0, after: 0 },
          },
        },
      },
      paragraphStyles: [],
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: A4_WIDTH_TWIPS,
              height: A4_HEIGHT_TWIPS,
            },
            margin: {
              top: PAGE_MARGIN_TWIPS,
              right: PAGE_MARGIN_TWIPS,
              bottom: PAGE_MARGIN_TWIPS,
              left: PAGE_MARGIN_TWIPS,
              header: 0,
              footer: 0,
              gutter: 0,
            },
          },
        },
        children: [
          introTitle,
          introSubtitle,
          metaTable,
          ...makeSectionHeading(
            '1. Obras, autores e intérpretes por zonas geográficas',
            zonesSubtitle
          ),
          zonesTable,
          ...makeSectionHeading('2. Obras musicales más difundidas', worksSubtitle),
          worksTable,
          ...makeSectionHeading('3. Autores más difundidos', rankingSubtitle),
          authorsTable,
          ...makeSectionHeading('4. Intérpretes más difundidos', rankingSubtitle),
          interpretersTable,
          ...makeSectionHeading('5. Géneros más difundidos', rankingSubtitle),
          genresTable,
          signatureBlock,
          generatedFooter,
        ],
      },
    ],
  });
}

// Export DOCX binary blob and filename for browser downloads
export async function generateGeneralStatsDocxBlob(
  input: GeneralStatsDocxInput
): Promise<{ blob: Blob; filename: string }> {
  const doc = buildGeneralStatsDocxDocument(input);
  const blob = await Packer.toBlob(doc);
  return {
    blob,
    filename: buildGeneralStatsDocxFilename(input),
  };
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function buildWhatsAppSummaryText(input: GeneralStatsDocxInput): string {
  const entityDisplay = input.isProvincial
    ? PROVINCIAL_SCOPE_LABEL
    : input.entityName || PROVINCIAL_SCOPE_LABEL;
  const lines = [
    `*SRG Música · Informe ${input.reportTypeLabel} de Estadísticas Generales*`,
    `Emisora: ${entityDisplay}`,
    `Provincia: ${(input.province || 'GRANMA').toUpperCase()}`,
    `Período: ${input.periodLabel}`,
    `Cobertura: ${input.coverageText}`,
  ];
  if (input.missingText) {
    lines.push(input.missingText);
  }
  lines.push('Se adjunta el informe oficial en formato Word (.docx).');
  return lines.join('\n');
}

export interface WhatsAppShareResult {
  method: 'native' | 'fallback' | 'cancelled';
  filename: string;
  summaryText: string;
  whatsappUrl: string;
  copiedToClipboard: boolean;
}

/**
 * Shares the generated Word (.docx) file via WhatsApp:
 * - Uses Web Share API with files on mobile/supported browsers.
 * - Falls back safely on desktop/iframe (NO window.open / window.alert):
 *   downloads the .docx, copies summary text to clipboard, and returns
 *   an explicit wa.me anchor URL for the user to open directly.
 */
export async function shareGeneralStatsDocxViaWhatsApp(
  input: GeneralStatsDocxInput
): Promise<WhatsAppShareResult> {
  const { blob, filename } = await generateGeneralStatsDocxBlob(input);
  const summaryText = buildWhatsAppSummaryText(input);
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(summaryText)}`;

  const docxMime =
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const file =
    typeof File !== 'undefined'
      ? new File([blob], filename, { type: docxMime })
      : null;

  if (
    file &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function'
  ) {
    try {
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `Estadísticas Generales · ${input.reportTypeLabel}`,
          text: summaryText,
        });
        return {
          method: 'native',
          filename,
          summaryText,
          whatsappUrl,
          copiedToClipboard: false,
        };
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return {
          method: 'cancelled',
          filename,
          summaryText,
          whatsappUrl,
          copiedToClipboard: false,
        };
      }
      // Fall through to desktop download + wa.me link
    }
  }

  triggerBlobDownload(blob, filename);

  let copiedToClipboard = false;
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(summaryText);
      copiedToClipboard = true;
    } catch {
      copiedToClipboard = false;
    }
  }

  return {
    method: 'fallback',
    filename,
    summaryText,
    whatsappUrl,
    copiedToClipboard,
  };
}
