import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { DeliveryRecord } from '../../../core/types';
import {
  computeProgramDeliveryDates,
  enumerateDates,
  formatFullDateEs,
  formatHumanDateEs,
  getDayOfWeek,
  isFixedScheduledDay,
  MONTH_NAMES_ES,
  parseDateKey,
  WEEKDAY_INITIALS_ES,
  type PeriodAnalyticsResult,
} from '../utils/scheduleUtils';

export type PdfReportFilterMode = 'complete' | 'pending_only';

export interface PdfReportOptions {
  stationName: string;
  reportTitle: string;
  periodLabel: string;
  analytics: PeriodAnalyticsResult;
  deliveries: DeliveryRecord[];
  includeMonthlyMatrix: boolean;
  includeSignature: boolean;
  year: number;
  month: number;
  reportFilterMode?: PdfReportFilterMode;
}

export function buildPdfFilename(
  scopeLabel: string,
  filterMode: PdfReportFilterMode = 'complete'
): string {
  const safe = scopeLabel
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const now = new Date();
  const datePart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const prefix = filterMode === 'pending_only' ? 'Pendientes' : 'Reporte';
  return `${prefix}_${safe}_${datePart}.pdf`;
}

export function generateProductionsPdfBlob(options: PdfReportOptions): Blob {
  const {
    stationName,
    reportTitle,
    periodLabel,
    analytics,
    deliveries,
    includeMonthlyMatrix,
    includeSignature,
    year,
    month,
    reportFilterMode = 'complete',
  } = options;

  const isPendingOnly = reportFilterMode === 'pending_only';

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const nowStr = new Date().toLocaleString('es-ES', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  // Top Header Band - Medium-Dark Blue (with deeper red accent for pending-only)
  doc.setFillColor(30, 65, 120);
  doc.rect(0, 0, pageWidth, 30, 'F');
  doc.setFillColor(163, 55, 55);
  doc.rect(0, 29.2, pageWidth, 0.8, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(
    stationName && stationName !== 'SRG Música' ? `${stationName} · SRG Música` : 'SRG Música',
    marginX,
    12
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(219, 234, 254);
  doc.text(
    isPendingOnly ? `${reportTitle} (Solo pendientes)` : reportTitle,
    marginX,
    19
  );
  doc.text(`Período: ${periodLabel}`, marginX, 24.5);

  doc.setFontSize(8.5);
  doc.setTextColor(226, 232, 240);
  doc.text(`Generado: ${nowStr}`, pageWidth - marginX, 12, { align: 'right' });
  doc.text(
    `Último dato: ${
      analytics.latestDataDateInPeriod
        ? formatHumanDateEs(analytics.latestDataDateInPeriod)
        : 'Sin registros'
    }`,
    pageWidth - marginX,
    19,
    { align: 'right' }
  );

  // Cutoff Banner
  doc.setFillColor(isPendingOnly ? 251 : 241, isPendingOnly ? 236 : 245, isPendingOnly ? 236 : 249);
  doc.roundedRect(marginX, 35, pageWidth - marginX * 2, 10, 2, 2, 'F');
  doc.setTextColor(isPendingOnly ? 130 : 51, isPendingOnly ? 40 : 65, isPendingOnly ? 40 : 85);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(
    `Alcance evaluado: ${analytics.cutoffDescription} (${formatHumanDateEs(
      analytics.periodStart,
      false
    )} - ${formatHumanDateEs(analytics.cutoffDate)})`,
    marginX + 4,
    41.3
  );

  // Executive KPI Grid (4 boxes)
  const kpiY = 49;
  const gap = 4;
  const boxW = (pageWidth - marginX * 2 - gap * 3) / 4;
  const boxH = 19;

  const kpis = [
    {
      label: 'PROGRAMADAS AL CORTE',
      value: String(analytics.totals.scheduled),
      sub: `De ${analytics.totals.fullPeriodScheduled} del período`,
      color: [27, 56, 97] as [number, number, number],
    },
    {
      label: 'ENTREGADAS',
      value: String(analytics.totals.delivered),
      sub: `${analytics.totals.compliancePct.toFixed(1)}% cumplimiento`,
      color: [37, 88, 157] as [number, number, number],
    },
    {
      label: 'PENDIENTES',
      value: String(analytics.totals.pending),
      sub:
        analytics.totals.noEmission > 0
          ? `${analytics.totals.noEmission} sin emisión`
          : 'Al corte evaluado',
      color: [163, 55, 55] as [number, number, number],
    },
    {
      label: isPendingOnly ? 'PROGRAMAS CON PEND.' : 'PROGRAMAS AL 100%',
      value: isPendingOnly
        ? `${analytics.totals.programsWithDelayCount}`
        : `${analytics.totals.programs100Count}`,
      sub: isPendingOnly
        ? `De ${analytics.programStats.length} evaluados`
        : `${analytics.totals.programsWithDelayCount} con atrasos`,
      color: isPendingOnly
        ? ([163, 55, 55] as [number, number, number])
        : ([30, 65, 120] as [number, number, number]),
    },
  ];

  kpis.forEach((kpi, idx) => {
    const x = marginX + idx * (boxW + gap);
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(x, kpiY, boxW, boxH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, x + 3, kpiY + 5.2);

    doc.setFontSize(13);
    doc.setTextColor(kpi.color[0], kpi.color[1], kpi.color[2]);
    doc.text(kpi.value, x + 3, kpiY + 12.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.sub, x + 3, kpiY + 16.8);
  });

  if (isPendingOnly) {
    const programDates = computeProgramDeliveryDates({
      programs: analytics.programStats.map((s) => s.program),
      deliveries,
      periodStart: analytics.periodStart,
      cutoffDate: analytics.cutoffDate,
      evaluatedDates: analytics.dailySeries.map((d) => d.date),
    }).filter((item) => item.pending > 0);

    if (programDates.length === 0) {
      doc.setFillColor(236, 242, 251);
      doc.roundedRect(marginX, 75, pageWidth - marginX * 2, 20, 2, 2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(30, 65, 120);
      doc.text('Sin producciones musicales pendientes en el período evaluado.', marginX + 6, 84);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(70, 91, 124);
      doc.text(
        'Todos los programas evaluados cuentan con sus entregas musicales al día.',
        marginX + 6,
        90
      );
      (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable = { finalY: 96 };
    } else {
      const pendingRows = programDates.map((item, index) => [
        String(index + 1),
        item.program.name,
        item.frequencyLabel,
        String(item.pending),
        `${item.delivered}/${item.scheduled}`,
        item.pendingDates.map((dt) => formatHumanDateEs(dt, false)).join(', '),
      ]);

      autoTable(doc, {
        startY: 73,
        margin: { left: marginX, right: marginX, bottom: 22 },
        head: [['Nº', 'Programa', 'Frec.', 'Pend.', 'Entreg.', 'Fechas exactas pendientes']],
        body: pendingRows,
        theme: 'grid',
        styles: {
          fontSize: 8.2,
          cellPadding: 2.3,
          textColor: [30, 41, 59],
          lineColor: [226, 232, 240],
          lineWidth: 0.2,
          valign: 'top',
        },
        headStyles: {
          fillColor: [163, 55, 55],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 8,
        },
        columnStyles: {
          0: { halign: 'center', cellWidth: 10 },
          1: { halign: 'left', cellWidth: 44, fontStyle: 'bold' },
          2: { halign: 'center', cellWidth: 14 },
          3: { halign: 'right', cellWidth: 13, fontStyle: 'bold', textColor: [163, 55, 55] },
          4: { halign: 'right', cellWidth: 16 },
          5: { halign: 'left' },
        },
      });
    }
  } else {
    // Complete Program Table
    const tableRows = analytics.programStats.map((stat, index) => [
      String(index + 1),
      stat.program.name,
      stat.frequencyLabel,
      String(stat.scheduled),
      String(stat.delivered),
      String(stat.pending),
      stat.compliancePct !== null ? `${stat.compliancePct.toFixed(1)}%` : 'N/A',
    ]);

    autoTable(doc, {
      startY: 73,
      margin: { left: marginX, right: marginX, bottom: 22 },
      head: [['Nº', 'Programa', 'Frec.', 'Prog.', 'Entreg.', 'Pend.', '% Cumpl.']],
      body: tableRows,
      theme: 'grid',
      styles: {
        fontSize: 8.2,
        cellPadding: 2.2,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [30, 65, 120],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8,
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 10 },
        1: { halign: 'left' },
        2: { halign: 'center', cellWidth: 16 },
        3: { halign: 'right', cellWidth: 16 },
        4: { halign: 'right', cellWidth: 18 },
        5: { halign: 'right', cellWidth: 16 },
        6: { halign: 'right', cellWidth: 22, fontStyle: 'bold' },
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 6) {
          const text = String(data.cell.raw || '');
          if (text === '100.0%') {
            data.cell.styles.textColor = [37, 88, 157];
          } else if (text !== 'N/A') {
            const val = parseFloat(text);
            if (!Number.isNaN(val) && val < 70) {
              data.cell.styles.textColor = [163, 55, 55];
            }
          }
        }
      },
    });
  }

  // Optional Signature Block on Portrait Summary
  if (includeSignature) {
    const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 180;
    const pageH = doc.internal.pageSize.getHeight();
    let sigY = finalY + 14;
    if (sigY + 20 > pageH - 14) {
      doc.addPage('letter', 'portrait');
      sigY = 30;
    }
    doc.setDrawColor(148, 163, 184);
    doc.line(marginX, sigY + 10, marginX + 68, sigY + 10);
    doc.line(pageWidth - marginX - 68, sigY + 10, pageWidth - marginX, sigY + 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text('Responsable de Control Musical', marginX, sigY + 14.5);
    doc.text('Dirección / Jefatura de Programación', pageWidth - marginX - 68, sigY + 14.5);
  }

  // Optional Monthly Landscape Matrix Page (only for Complete PDF mode)
  if (includeMonthlyMatrix && !isPendingOnly) {
    doc.addPage('letter', 'landscape');
    const landW = doc.internal.pageSize.getWidth();
    const mStart = `${year}-${String(month).padStart(2, '0')}-01`;
    const daysCount = new Date(year, month, 0).getDate();
    const mEnd = `${year}-${String(month).padStart(2, '0')}-${String(daysCount).padStart(2, '0')}`;
    const dates = enumerateDates(mStart, mEnd);

    const delMap = new Map<string, DeliveryRecord>();
    for (const d of deliveries) {
      if (d.date >= mStart && d.date <= mEnd) {
        delMap.set(`${d.programId}_${d.date}`, d);
      }
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(30, 65, 120);
    doc.text(
      `${stationName && stationName !== 'SRG Música' ? `${stationName} · SRG Música` : 'SRG Música'} — Matriz Mensual de Entregas (${MONTH_NAMES_ES[month - 1]} ${year})`,
      10,
      12
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(85, 105, 135);
    doc.text(
      'Leyenda: [OK] Entregada · [P] Pendiente · [N/E] Sin emisión · [ ] No programado',
      10,
      17
    );

    const headRow = [
      'Programa',
      'Frec.',
      ...dates.map((dt) => {
        const { day } = parseDateKey(dt);
        const dow = WEEKDAY_INITIALS_ES[getDayOfWeek(dt)];
        return `${day}\n${dow}`;
      }),
      'E/P',
    ];

    const bodyRows = analytics.programStats.map((stat) => {
      const p = stat.program;
      const cells = dates.map((dt) => {
        const rec = delMap.get(`${p.id}_${dt}`);
        if (rec?.status === 'delivered') return 'OK';
        if (rec?.status === 'no_emission') return 'N/E';
        if (p.isSpecial) return rec?.status === 'pending' ? 'P' : '';
        return isFixedScheduledDay(p, dt) ? 'P' : '';
      });
      return [
        p.name,
        stat.frequencyLabel,
        ...cells,
        `${stat.delivered}/${stat.scheduled}`,
      ];
    });

    const dayColWidth = Math.min(6.3, (landW - 20 - 44 - 11 - 13) / dates.length);
    const colStyles: Record<number, { cellWidth?: number; halign?: 'left' | 'center' | 'right' }> = {
      0: { cellWidth: 44, halign: 'left' },
      1: { cellWidth: 11, halign: 'center' },
      [dates.length + 2]: { cellWidth: 13, halign: 'center' },
    };
    for (let i = 0; i < dates.length; i++) {
      colStyles[i + 2] = { cellWidth: dayColWidth, halign: 'center' };
    }

    autoTable(doc, {
      startY: 21,
      margin: { left: 10, right: 10, bottom: 14 },
      head: [headRow],
      body: bodyRows,
      theme: 'grid',
      styles: {
        fontSize: 6.3,
        cellPadding: 1.0,
        lineColor: [220, 228, 240],
        lineWidth: 0.15,
        textColor: [27, 56, 97],
      },
      headStyles: {
        fillColor: [30, 65, 120],
        textColor: [255, 255, 255],
        fontSize: 6,
        halign: 'center',
      },
      columnStyles: colStyles,
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index >= 2 && data.column.index < dates.length + 2) {
          const val = String(data.cell.raw || '');
          if (val === 'OK') {
            data.cell.styles.fillColor = [230, 238, 249];
            data.cell.styles.textColor = [37, 88, 157];
            data.cell.styles.fontStyle = 'bold';
          } else if (val === 'P') {
            data.cell.styles.fillColor = [251, 236, 236];
            data.cell.styles.textColor = [163, 55, 55];
          } else if (val === 'N/E') {
            data.cell.styles.fillColor = [226, 232, 240];
            data.cell.styles.textColor = [71, 85, 105];
          } else {
            data.cell.styles.fillColor = [248, 250, 252];
          }
        }
      },
    });
  }

  // Page numbering footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    const pw = doc.internal.pageSize.getWidth();
    const ph = doc.internal.pageSize.getHeight();
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${stationName} · Reporte generado el ${formatFullDateEs(
        `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(
          new Date().getDate()
        ).padStart(2, '0')}`
      )}`,
      14,
      ph - 7
    );
    doc.text(`Página ${i} de ${totalPages}`, pw - 14, ph - 7, { align: 'right' });
  }

  return doc.output('blob');
}
