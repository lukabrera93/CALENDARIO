import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { AnalyticsPayload, AnalyticsScope, Pickup } from '../types.ts';
import { formatDayWithWeekdayEs, getMonthLabelEs } from './date.ts';
import { getCycleDisplayLabel, type SecondDateLabel } from './whatsapp.ts';

const SCOPE_LABELS: Record<AnalyticsScope, string> = {
  all: 'Todos los retiros',
  first: 'Solo 1er retiro',
  emergency: '2da fecha / Pedido de emergencia',
};

function addPageFooters(doc: jsPDF): void {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'DistriCal — Desarrollado por Lucio Pastor Cabrera Olmedo',
      14,
      pageHeight - 10
    );
    doc.text(`Página ${i} de ${pageCount}`, pageWidth - 14, pageHeight - 10, {
      align: 'right',
    });
  }
}

export function downloadCompliancePdf(
  month: string,
  scope: AnalyticsScope,
  analytics: AnalyticsPayload
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const monthLabel = getMonthLabelEs(month);
  const scopeLabel = SCOPE_LABELS[scope];

  const totalServices = analytics.byDistrict.reduce((acc, d) => acc + d.active_services, 0);
  const totalReports = analytics.byDistrict.reduce((acc, d) => acc + d.reports_submitted, 0);
  const totalPickups = analytics.byDistrict.reduce((acc, d) => acc + d.total_pickups, 0);
  const totalDelivered = analytics.byDistrict.reduce((acc, d) => acc + d.delivered_count, 0);
  const totalMissed = analytics.byDistrict.reduce((acc, d) => acc + d.missed_count, 0);
  const totalUrgent = analytics.byDistrict.reduce((acc, d) => acc + d.urgent_count, 0);

  const deliveryRate = totalPickups > 0 ? Math.round((totalDelivered / totalPickups) * 100) : 0;
  const reportRate = totalServices > 0 ? Math.round((totalReports / totalServices) * 100) : 0;

  // Title block
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text('Informe de Cumplimiento — DistriCal', 14, 18);

  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`Período: ${monthLabel}  |  Alcance: ${scopeLabel}`, 14, 25);

  // Summary metrics line
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(14, 30, 182, 16, 2, 2, 'F');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Entregas: ${totalDelivered}/${totalPickups} (${deliveryRate}%)    ·    Informes: ${totalReports}/${totalServices} (${reportRate}%)    ·    No pasaron: ${totalMissed}    ·    Emergencia: ${totalUrgent}`,
    18,
    40
  );

  // District summary table
  doc.setFontSize(11);
  doc.text('Resumen por Distrito', 14, 55);

  autoTable(doc, {
    startY: 58,
    head: [['Distrito', 'Servicios', 'Informes', 'Programados', 'Entregados', 'No pasaron', 'Cumplimiento']],
    body: analytics.byDistrict.map((d) => {
      const pct = d.total_pickups > 0 ? Math.round((d.delivered_count / d.total_pickups) * 100) : 0;
      return [
        d.name,
        String(d.active_services),
        `${d.reports_submitted}/${d.active_services}`,
        String(d.total_pickups),
        String(d.delivered_count),
        String(d.missed_count),
        `${pct}%`,
      ];
    }),
    styles: { fontSize: 8, cellPadding: 2.5 },
    headStyles: { fillColor: [13, 148, 136], textColor: 255 },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right', fontStyle: 'bold' },
    },
  });

  const lastY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 120;
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('Detalle por Servicio', 14, lastY + 10);

  autoTable(doc, {
    startY: lastY + 13,
    head: [['Servicio', 'Distrito', 'Informe', 'Programados', 'Entregados', 'No pasaron', 'Cumpl.']],
    body: analytics.serviceSummary.map((s) => {
      const pct = s.total_pickups > 0 ? Math.round((s.delivered_count / s.total_pickups) * 100) : 0;
      return [
        s.name,
        s.district_name,
        s.report_submitted === 1 ? 'Recibido' : 'Pendiente',
        String(s.total_pickups),
        String(s.delivered_count),
        String(s.missed_count),
        `${pct}%`,
      ];
    }),
    styles: { fontSize: 8, cellPadding: 2.2 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
    columnStyles: {
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right', fontStyle: 'bold' },
    },
  });

  addPageFooters(doc);

  const slug =
    scope === 'first'
      ? '1er-retiro'
      : scope === 'emergency'
      ? 'pedido-emergencia'
      : 'cumplimiento-general';
  doc.save(`informe-${slug}-${month}.pdf`);
}

export function downloadSchedulePdf(
  title: string,
  pickups: Pickup[],
  secondDateLabel: SecondDateLabel
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(title, 14, 18);

  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Total de retiros incluidos: ${pickups.length}`, 14, 24);

  const sorted = [...pickups].sort((a, b) => {
    const dCmp = a.district_name.localeCompare(b.district_name, 'es');
    if (dCmp !== 0) return dCmp;
    const dateCmp = a.scheduled_date.localeCompare(b.scheduled_date);
    if (dateCmp !== 0) return dateCmp;
    return a.service_name.localeCompare(b.service_name, 'es');
  });

  const statusText = (s: Pickup['status']) =>
    s === 'delivered'
      ? 'Entregado'
      : s === 'arrived'
      ? 'Pasó'
      : s === 'missed'
      ? 'No pasó'
      : 'Programado';

  autoTable(doc, {
    startY: 29,
    head: [['Distrito', 'Servicio', 'Fecha', 'Tipo de retiro', 'Estado']],
    body: sorted.map((p) => [
      p.district_name,
      p.service_name,
      formatDayWithWeekdayEs(p.scheduled_date),
      getCycleDisplayLabel(p, secondDateLabel),
      statusText(p.status),
    ]),
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [13, 148, 136], textColor: 255 },
  });

  addPageFooters(doc);
  doc.save('calendario-retiros-por-distrito.pdf');
}
