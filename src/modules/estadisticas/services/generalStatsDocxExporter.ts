import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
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
  periodLabel: string; // e.g., 'Junio 2026', 'T2 (Abr – Jun) · 2026'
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

const COLOR_NAVY = '153057';
const COLOR_BLUE = '25589D';
const COLOR_TEXT = '1F2E45';
const COLOR_MUTED = '5B708F';
const COLOR_BORDER = '9EB4D2';
const COLOR_HEADER_BG = 'EAF0F8';
const COLOR_TOTAL_BG = 'E4ECF7';
const COLOR_SUBTOTAL_BG = 'F3F6FB';
const COLOR_META_LABEL_BG = 'F4F7FC';

const esIntFormatter = new Intl.NumberFormat('es-ES', {
  useGrouping: 'always',
  maximumFractionDigits: 0,
});

function formatNum(value: number | null | undefined, grouped: boolean, forceInt = false): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const n = forceInt ? Math.round(value) : value;
  return grouped ? esIntFormatter.format(n) : String(n);
}

function formatPct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${Math.round(value)}%`;
}

const thinBorder = {
  style: BorderStyle.SINGLE,
  size: 4,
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
  color: 'FFFFFF',
};

const borderlessTableBorders = {
  top: noBorder,
  bottom: noBorder,
  left: noBorder,
  right: noBorder,
  insideHorizontal: noBorder,
  insideVertical: noBorder,
};

function makeCell(
  content: string | Paragraph[],
  opts?: {
    widthPct?: number;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    bold?: boolean;
    color?: string;
    bgColor?: string;
    sizeHalfPt?: number;
    columnSpan?: number;
    borders?: typeof tableBorders | typeof borderlessTableBorders;
    topPadding?: number;
    bottomPadding?: number;
  }
): TableCell {
  const children = Array.isArray(content)
    ? content
    : [
        new Paragraph({
          alignment: opts?.align ?? AlignmentType.LEFT,
          spacing: { before: 0, after: 0, line: 220 },
          children: [
            new TextRun({
              text: content,
              bold: opts?.bold ?? false,
              color: opts?.color ?? COLOR_TEXT,
              size: opts?.sizeHalfPt ?? 18,
              font: 'Calibri',
            }),
          ],
        }),
      ];

  return new TableCell({
    width: opts?.widthPct ? { size: opts.widthPct, type: WidthType.PERCENTAGE } : undefined,
    columnSpan: opts?.columnSpan,
    verticalAlign: VerticalAlign.CENTER,
    shading: opts?.bgColor
      ? { type: ShadingType.CLEAR, color: 'auto', fill: opts.bgColor }
      : undefined,
    borders: opts?.borders,
    margins: {
      top: opts?.topPadding ?? 70,
      bottom: opts?.bottomPadding ?? 70,
      left: 90,
      right: 90,
    },
    children,
  });
}

function makeSectionHeading(text: string, subtitle?: string): Paragraph[] {
  const items: Paragraph[] = [
    new Paragraph({
      spacing: { before: 220, after: subtitle ? 40 : 80 },
      keepNext: true,
      children: [
        new TextRun({
          text,
          bold: true,
          color: COLOR_NAVY,
          size: 21,
          font: 'Calibri',
        }),
      ],
    }),
  ];
  if (subtitle) {
    items.push(
      new Paragraph({
        spacing: { before: 0, after: 70 },
        keepNext: true,
        children: [
          new TextRun({
            text: subtitle,
            italics: true,
            color: COLOR_MUTED,
            size: 16,
            font: 'Calibri',
          }),
        ],
      })
    );
  }
  return items;
}

function buildFileSlug(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}

export function buildGeneralStatsDocxFilename(input: GeneralStatsDocxInput): string {
  const entitySlug = input.isProvincial
    ? 'Sistema_Radio_Granma'
    : buildFileSlug(input.entityName || 'Emisora');
  const periodSlug = buildFileSlug(input.periodLabel || 'Periodo');
  return `Estadisticas_Generales_${input.reportTypeLabel}_${entitySlug}_${periodSlug}.docx`;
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

  // 0. Intro / Header Block matching uploaded Word format
  const introTitle = new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 0, after: 40 },
    children: [
      new TextRun({
        text: 'INFORME DE ESTADÍSTICAS MUSICALES · GENERALES',
        bold: true,
        color: COLOR_NAVY,
        size: 26,
        font: 'Calibri',
      }),
    ],
  });

  const introSubtitle = new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 0, after: 140 },
    children: [
      new TextRun({
        text: `${input.reportTypeLabel.toUpperCase()} · ${entityDisplay}`,
        bold: true,
        color: COLOR_BLUE,
        size: 20,
        font: 'Calibri',
      }),
    ],
  });

  const metaRows: TableRow[] = [
    new TableRow({
      cantSplit: true,
      children: [
        makeCell(
          [
            new Paragraph({
              spacing: { before: 0, after: 0 },
              children: [
                new TextRun({ text: 'Emisora: ', bold: true, color: COLOR_NAVY, size: 19, font: 'Calibri' }),
                new TextRun({ text: entityDisplay, bold: true, color: COLOR_TEXT, size: 19, font: 'Calibri' }),
              ],
            }),
          ],
          { widthPct: 62, bgColor: COLOR_META_LABEL_BG }
        ),
        makeCell(
          [
            new Paragraph({
              spacing: { before: 0, after: 0 },
              children: [
                new TextRun({ text: 'Provincia: ', bold: true, color: COLOR_NAVY, size: 19, font: 'Calibri' }),
                new TextRun({ text: provinceDisplay, bold: true, color: COLOR_TEXT, size: 19, font: 'Calibri' }),
              ],
            }),
          ],
          { widthPct: 38, bgColor: COLOR_META_LABEL_BG }
        ),
      ],
    }),
    new TableRow({
      cantSplit: true,
      children: [
        makeCell(
          [
            new Paragraph({
              spacing: { before: 0, after: 0 },
              children: [
                new TextRun({ text: 'Tipo de informe: ', bold: true, color: COLOR_NAVY, size: 19, font: 'Calibri' }),
                new TextRun({ text: input.reportTypeLabel, color: COLOR_TEXT, size: 19, font: 'Calibri' }),
              ],
            }),
          ],
          { widthPct: 62 }
        ),
        makeCell(
          [
            new Paragraph({
              spacing: { before: 0, after: 0 },
              children: [
                new TextRun({ text: 'Período: ', bold: true, color: COLOR_NAVY, size: 19, font: 'Calibri' }),
                new TextRun({ text: input.periodLabel, bold: true, color: COLOR_BLUE, size: 19, font: 'Calibri' }),
              ],
            }),
          ],
          { widthPct: 38 }
        ),
      ],
    }),
    new TableRow({
      cantSplit: true,
      children: [
        makeCell(
          [
            new Paragraph({
              spacing: { before: 0, after: input.missingText ? 30 : 0 },
              children: [
                new TextRun({ text: 'Cobertura: ', bold: true, color: COLOR_NAVY, size: 18, font: 'Calibri' }),
                new TextRun({ text: input.coverageText, color: COLOR_TEXT, size: 18, font: 'Calibri' }),
              ],
            }),
            ...(input.missingText
              ? [
                  new Paragraph({
                    spacing: { before: 0, after: 0 },
                    children: [
                      new TextRun({
                        text: input.missingText,
                        italics: true,
                        color: '822828',
                        size: 16,
                        font: 'Calibri',
                      }),
                    ],
                  }),
                ]
              : []),
          ],
          { columnSpan: 2, widthPct: 100 }
        ),
      ],
    }),
  ];

  const metaTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: tableBorders,
    rows: metaRows,
  });

  // 1. Zonas geográficas
  const zoneHeaderRow = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: [
      makeCell('No', { widthPct: 6, align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG, sizeHalfPt: 17 }),
      makeCell('Zonas', { widthPct: 28, align: AlignmentType.LEFT, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG, sizeHalfPt: 17 }),
      makeCell(isZonesCumulative ? 'Obras (acum.)' : 'Cant. obras', { widthPct: 13, align: AlignmentType.RIGHT, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG, sizeHalfPt: 17 }),
      makeCell('%', { widthPct: 9, align: AlignmentType.RIGHT, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG, sizeHalfPt: 17 }),
      makeCell(isZonesCumulative ? 'Autores (acum.)' : 'Cant. autores', { widthPct: 13, align: AlignmentType.RIGHT, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG, sizeHalfPt: 17 }),
      makeCell('%', { widthPct: 9, align: AlignmentType.RIGHT, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG, sizeHalfPt: 17 }),
      makeCell(isZonesCumulative ? 'Intérp. (acum.)' : 'Cant. intérpretes', { widthPct: 13, align: AlignmentType.RIGHT, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG, sizeHalfPt: 17 }),
      makeCell('%', { widthPct: 9, align: AlignmentType.RIGHT, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG, sizeHalfPt: 17 }),
    ],
  });

  const zoneDataRows = input.zones.map((row) => {
    const low = row.zona.toLowerCase();
    const isTotal = low.includes('total');
    const isForeignSubtotal = !isTotal && low.includes('extranjer');
    const bgColor = isTotal ? COLOR_TOTAL_BG : isForeignSubtotal ? COLOR_SUBTOTAL_BG : undefined;
    const isBold = isTotal || isForeignSubtotal;

    return new TableRow({
      cantSplit: true,
      children: [
        makeCell(row.no || '', { widthPct: 6, align: AlignmentType.CENTER, bold: isBold, bgColor, sizeHalfPt: 17 }),
        makeCell(row.zona || '—', { widthPct: 28, bold: isBold, color: isBold ? COLOR_NAVY : COLOR_TEXT, bgColor, sizeHalfPt: 17 }),
        makeCell(formatNum(row.cantidadObras, isConsolidated, true), { widthPct: 13, align: AlignmentType.RIGHT, bold: isBold, bgColor, sizeHalfPt: 17 }),
        makeCell(formatPct(row.porcientoObras), { widthPct: 9, align: AlignmentType.RIGHT, bold: isBold, bgColor, sizeHalfPt: 17 }),
        makeCell(formatNum(row.cantidadAutores, isConsolidated, true), { widthPct: 13, align: AlignmentType.RIGHT, bold: isBold, bgColor, sizeHalfPt: 17 }),
        makeCell(formatPct(row.porcientoAutores), { widthPct: 9, align: AlignmentType.RIGHT, bold: isBold, bgColor, sizeHalfPt: 17 }),
        makeCell(formatNum(row.cantidadInterpretes, isConsolidated, true), { widthPct: 13, align: AlignmentType.RIGHT, bold: isBold, bgColor, sizeHalfPt: 17 }),
        makeCell(formatPct(row.porcientoInterpretes), { widthPct: 9, align: AlignmentType.RIGHT, bold: isBold, bgColor, sizeHalfPt: 17 }),
      ],
    });
  });

  const zonesTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: tableBorders,
    rows: [zoneHeaderRow, ...zoneDataRows],
  });

  // 2. Obras musicales más difundidas
  const worksHeaderRow = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: [
      makeCell('No', { widthPct: 6, align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG, sizeHalfPt: 17 }),
      makeCell('Título', { widthPct: 22, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG, sizeHalfPt: 17 }),
      makeCell('Intérprete', { widthPct: 24, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG, sizeHalfPt: 17 }),
      makeCell('Nac', { widthPct: 10, align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG, sizeHalfPt: 17 }),
      makeCell('Autor', { widthPct: 19, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG, sizeHalfPt: 17 }),
      makeCell('Nac', { widthPct: 10, align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG, sizeHalfPt: 17 }),
      makeCell(rankingFrecHeader, { widthPct: 9, align: AlignmentType.RIGHT, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG, sizeHalfPt: 17 }),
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
                    spacing: { before: 10, after: 10, line: 210 },
                    children: [
                      new TextRun({
                        text: v.interprete || '—',
                        size: 16,
                        color: COLOR_TEXT,
                        font: 'Calibri',
                      }),
                      new TextRun({
                        text: ` (Frec: ${formatNum(v.frecuencia, isConsolidated)})`,
                        size: 15,
                        color: COLOR_MUTED,
                        font: 'Calibri',
                      }),
                    ],
                  })
              )
            : row.interprete || '—';

          const nacInterpreterContent = hasVersions
            ? row.versions!.map(
                (v) =>
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    spacing: { before: 10, after: 10, line: 210 },
                    children: [
                      new TextRun({
                        text: v.nacInterprete || '—',
                        size: 16,
                        color: COLOR_TEXT,
                        font: 'Calibri',
                      }),
                    ],
                  })
              )
            : row.nacInterprete || '—';

          return new TableRow({
            cantSplit: true,
            children: [
              makeCell(row.no || '', { widthPct: 6, align: AlignmentType.CENTER, sizeHalfPt: 17 }),
              makeCell(row.titulo || '—', { widthPct: 22, bold: true, color: COLOR_NAVY, sizeHalfPt: 17 }),
              makeCell(interpreterCellContent, { widthPct: 24, sizeHalfPt: 17 }),
              makeCell(nacInterpreterContent, { widthPct: 10, align: AlignmentType.CENTER, sizeHalfPt: 17 }),
              makeCell(row.autor || '—', { widthPct: 19, sizeHalfPt: 17 }),
              makeCell(row.nacAutor || '—', { widthPct: 10, align: AlignmentType.CENTER, sizeHalfPt: 17 }),
              makeCell(formatNum(row.frecuencia, isConsolidated), {
                widthPct: 9,
                align: AlignmentType.RIGHT,
                bold: true,
                color: COLOR_NAVY,
                sizeHalfPt: 17,
              }),
            ],
          });
        })
      : [
          new TableRow({
            children: [
              makeCell('Sin datos reportados para esta tabla.', {
                columnSpan: 7,
                align: AlignmentType.CENTER,
                color: COLOR_MUTED,
                sizeHalfPt: 17,
              }),
            ],
          }),
        ];

  const worksTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: tableBorders,
    rows: [worksHeaderRow, ...worksDataRows],
  });

  // Helper for Tables 3, 4, 5 (identical 5-column layout)
  const buildSimpleRankingTable = (
    nameHeader: string,
    rows: Array<{ no: string; name: string; nac: string; cantidad: number | null; frecuencia: number | null }>
  ): Table => {
    const header = new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: [
        makeCell('No', { widthPct: 8, align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG, sizeHalfPt: 17 }),
        makeCell(nameHeader, { widthPct: 44, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG, sizeHalfPt: 17 }),
        makeCell('Nac', { widthPct: 16, align: AlignmentType.CENTER, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG, sizeHalfPt: 17 }),
        makeCell(rankingCantHeader, { widthPct: 18, align: AlignmentType.RIGHT, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG, sizeHalfPt: 17 }),
        makeCell(rankingFrecHeader, { widthPct: 14, align: AlignmentType.RIGHT, bold: true, color: COLOR_NAVY, bgColor: COLOR_HEADER_BG, sizeHalfPt: 17 }),
      ],
    });

    const dataRows =
      rows.length > 0
        ? rows.map(
            (r) =>
              new TableRow({
                cantSplit: true,
                children: [
                  makeCell(r.no || '', { widthPct: 8, align: AlignmentType.CENTER, sizeHalfPt: 17 }),
                  makeCell(r.name || '—', { widthPct: 44, bold: true, color: COLOR_NAVY, sizeHalfPt: 17 }),
                  makeCell(r.nac || '—', { widthPct: 16, align: AlignmentType.CENTER, sizeHalfPt: 17 }),
                  makeCell(formatNum(r.cantidad, isConsolidated), { widthPct: 18, align: AlignmentType.RIGHT, sizeHalfPt: 17 }),
                  makeCell(formatNum(r.frecuencia, isConsolidated), {
                    widthPct: 14,
                    align: AlignmentType.RIGHT,
                    bold: true,
                    color: COLOR_NAVY,
                    sizeHalfPt: 17,
                  }),
                ],
              })
          )
        : [
            new TableRow({
              children: [
                makeCell('Sin datos reportados para esta tabla.', {
                  columnSpan: 5,
                  align: AlignmentType.CENTER,
                  color: COLOR_MUTED,
                  sizeHalfPt: 17,
                }),
              ],
            }),
          ];

    return new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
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

  // Signature Footer Block BELOW Table 5:
  // Bottom-left: Jefe de Programación | Bottom-right: Especialista en música / Coordinador musical
  const chiefName = input.signatures.programmingChiefName.trim() || '__________________________';
  const chiefRole = input.signatures.programmingChiefRole.trim() || DEFAULT_PROGRAMMING_CHIEF_ROLE;
  const specName = input.signatures.specialistName.trim() || '__________________________';
  const specRole = input.signatures.specialistRole.trim() || DEFAULT_SPECIALIST_ROLE;

  const signatureBlock = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: borderlessTableBorders,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          makeCell(
            [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 480, after: 40 },
                children: [
                  new TextRun({
                    text: '__________________________________',
                    color: COLOR_NAVY,
                    size: 18,
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 20 },
                children: [
                  new TextRun({
                    text: chiefName,
                    bold: true,
                    color: COLOR_NAVY,
                    size: 19,
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 20 },
                children: [
                  new TextRun({
                    text: chiefRole,
                    color: COLOR_TEXT,
                    size: 17,
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 0 },
                children: [
                  new TextRun({
                    text: entityDisplay,
                    color: COLOR_MUTED,
                    size: 16,
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
            { widthPct: 50, borders: borderlessTableBorders, topPadding: 120, bottomPadding: 60 }
          ),
          makeCell(
            [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 480, after: 40 },
                children: [
                  new TextRun({
                    text: '__________________________________',
                    color: COLOR_NAVY,
                    size: 18,
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 20 },
                children: [
                  new TextRun({
                    text: specName,
                    bold: true,
                    color: COLOR_NAVY,
                    size: 19,
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 20 },
                children: [
                  new TextRun({
                    text: specRole,
                    color: COLOR_TEXT,
                    size: 17,
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 0 },
                children: [
                  new TextRun({
                    text: entityDisplay,
                    color: COLOR_MUTED,
                    size: 16,
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
            { widthPct: 50, borders: borderlessTableBorders, topPadding: 120, bottomPadding: 60 }
          ),
        ],
      }),
    ],
  });

  const zonesSubtitle = isZonesCumulative
    ? 'Cantidad acumulada reportada por zona · % enteros recalculados sobre el total general (Cuba + Extranjera = 100%).'
    : 'Porcentajes enteros calculados sobre el total general (Cuba + Extranjera = 100%).';

  const rankingSubtitle = isCumulativeQty
    ? 'Top 5 del período según frecuencia acumulada, cantidad acumulada reportada y presencia en los informes incluidos.'
    : undefined;

  const generatedFooter = new Paragraph({
    alignment: AlignmentType.RIGHT,
    spacing: { before: 220, after: 0 },
    children: [
      new TextRun({
        text: `Generado por SRG Música · ${
          input.generatedAt ||
          new Date().toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })
        }`,
        italics: true,
        color: COLOR_MUTED,
        size: 15,
        font: 'Calibri',
      }),
    ],
  });

  return new Document({
    title: `Estadísticas musicales · Generales (${input.reportTypeLabel}) · ${entityDisplay}`,
    description: `Informe ${input.reportTypeLabel.toLowerCase()} de ${entityDisplay} — ${input.periodLabel}`,
    creator: 'SRG Música',
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 720,
              right: 720,
              bottom: 720,
              left: 720,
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
          ...makeSectionHeading(
            '2. Obras musicales más difundidas',
            isConsolidated ? 'Top 5 del período según los informes incluidos.' : undefined
          ),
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
