import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { AdminRealtimeAuditEntry, AuditCategory } from '../types';

export const AUDIT_CATEGORY_LABELS: Record<AuditCategory, string> = {
  auth: 'Sesiones',
  sync: 'Sincronización',
  device: 'Dispositivos',
  user: 'Usuarios',
  permissions: 'Permisos',
  security: 'Seguridad',
  activity: 'Actividad',
};

export interface AuditReportOptions {
  entries: AdminRealtimeAuditEntry[];
  periodLabel: string;
  categoryLabel: string;
  generatedByUsername: string;
  activeDevicesCount?: number;
}

function formatDateTimeEs(iso: string): string {
  try {
    return new Date(iso).toLocaleString('es-ES', {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  } catch {
    return iso;
  }
}

export function buildAdminAuditPdfFilename(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `Informe_Auditoria_SRG_Musica_${y}-${m}-${d}.pdf`;
}

export function generateAdminAuditPdfBlob(options: AuditReportOptions): Blob {
  const { entries, periodLabel, categoryLabel, generatedByUsername, activeDevicesCount } = options;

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

  // Top Header Band - SRG Música Medium-Dark Blue
  doc.setFillColor(30, 65, 120);
  doc.rect(0, 0, pageWidth, 29, 'F');
  doc.setFillColor(163, 55, 55);
  doc.rect(0, 29, pageWidth, 2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('SRG Música · Informe de Auditoría y Actividad', marginX, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    `Periodo: ${periodLabel}  ·  Categoría: ${categoryLabel}  ·  Generado por: @${generatedByUsername}`,
    marginX,
    20.5
  );
  doc.setFontSize(8.5);
  doc.text(`Fecha de emisión: ${nowStr}`, marginX, 25.5);

  // Summary Metrics Row
  const authCount = entries.filter((e) => e.category === 'auth').length;
  const syncCount = entries.filter((e) => e.category === 'sync').length;
  const adminChanges = entries.filter((e) => e.source === 'admin').length;

  const cardY = 37;
  const cardGap = 3.5;
  const cardW = (pageWidth - marginX * 2 - cardGap * 3) / 4;
  const summaryCards = [
    { label: 'Total eventos', value: String(entries.length), color: [21, 48, 87] as const },
    { label: 'Sesiones', value: String(authCount), color: [37, 88, 157] as const },
    { label: 'Sincronizaciones', value: String(syncCount), color: [30, 107, 75] as const },
    {
      label: activeDevicesCount !== undefined ? 'Equipos activos' : 'Cambios admin.',
      value: String(activeDevicesCount !== undefined ? activeDevicesCount : adminChanges),
      color: [163, 55, 55] as const,
    },
  ];

  summaryCards.forEach((card, idx) => {
    const x = marginX + idx * (cardW + cardGap);
    doc.setFillColor(246, 249, 253);
    doc.setDrawColor(220, 228, 240);
    doc.roundedRect(x, cardY, cardW, 16, 2, 2, 'FD');

    doc.setTextColor(91, 112, 143);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text(card.label.toUpperCase(), x + 3.5, cardY + 6);

    doc.setTextColor(card.color[0], card.color[1], card.color[2]);
    doc.setFontSize(13);
    doc.text(card.value, x + 3.5, cardY + 13);
  });

  // Table of Events
  const tableRows = entries.map((e) => {
    const roleTag = e.actorRole === 'admin' ? 'Admin' : e.isSpecialist ? 'Especialista' : 'Usuario';
    return [
      formatDateTimeEs(e.timestamp),
      `${e.actorDisplayName}\n@${e.actorUsername} (${roleTag})`,
      AUDIT_CATEGORY_LABELS[e.category] || e.category,
      e.actionLabel,
      e.details,
    ];
  });

  autoTable(doc, {
    startY: 59,
    head: [['Fecha y hora', 'Usuario / Rol', 'Categoría', 'Acción', 'Detalle']],
    body: tableRows.length > 0 ? tableRows : [['—', '—', '—', 'Sin eventos', 'No hay registros en este filtro.']],
    theme: 'striped',
    margin: { left: marginX, right: marginX },
    styles: {
      fontSize: 7.5,
      cellPadding: 2.5,
      textColor: [27, 56, 97],
      valign: 'top',
    },
    headStyles: {
      fillColor: [30, 65, 120],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    alternateRowStyles: {
      fillColor: [247, 250, 254],
    },
    columnStyles: {
      0: { cellWidth: 27 },
      1: { cellWidth: 36 },
      2: { cellWidth: 23 },
      3: { cellWidth: 30 },
      4: { cellWidth: 'auto' },
    },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      doc.setFontSize(7.5);
      doc.setTextColor(125, 144, 173);
      doc.text(
        'Registro operativo sin contenido de producciones musicales · SRG Música',
        marginX,
        doc.internal.pageSize.getHeight() - 8
      );
      doc.text(
        `Página ${data.pageNumber} de ${pageCount}`,
        pageWidth - marginX,
        doc.internal.pageSize.getHeight() - 8,
        { align: 'right' }
      );
    },
  });

  return doc.output('blob');
}

export function buildAuditWhatsAppText(options: AuditReportOptions): string {
  const { entries, periodLabel, categoryLabel, generatedByUsername, activeDevicesCount } = options;
  const authCount = entries.filter((e) => e.category === 'auth').length;
  const syncCount = entries.filter((e) => e.category === 'sync').length;
  const adminChanges = entries.filter((e) => e.source === 'admin').length;

  const lines: string[] = [
    '*SRG Música · Informe de Auditoría*',
    `Periodo: ${periodLabel} | Categoría: ${categoryLabel}`,
    `Generado por: @${generatedByUsername}`,
    '',
    `Total de eventos: ${entries.length}`,
    `• Sesiones: ${authCount}`,
    `• Sincronizaciones: ${syncCount}`,
    `• Cambios administrativos: ${adminChanges}`,
  ];

  if (activeDevicesCount !== undefined) {
    lines.push(`• Equipos activos: ${activeDevicesCount}`);
  }

  const recent = entries.slice(0, 8);
  if (recent.length > 0) {
    lines.push('', '*Últimos movimientos:*');
    for (const e of recent) {
      lines.push(
        `- [${formatDateTimeEs(e.timestamp)}] @${e.actorUsername} · ${e.actionLabel}: ${e.details.slice(0, 90)}`
      );
    }
    if (entries.length > recent.length) {
      lines.push(`...y ${entries.length - recent.length} evento(s) más en el informe PDF.`);
    }
  }

  return lines.join('\n');
}

export function buildWhatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
