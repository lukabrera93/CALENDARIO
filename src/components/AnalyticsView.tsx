import { useState } from 'react';
import { ChevronLeft, ChevronRight, Download, FileText, Printer, X } from 'lucide-react';
import type { AnalyticsPayload, AnalyticsScope } from '../types.ts';
import { getMonthLabelEs, shiftPeriod } from '../utils/date.ts';
import { downloadCompliancePdf } from '../utils/pdfReport.ts';

interface AnalyticsViewProps {
  month: string;
  scope: AnalyticsScope;
  analytics: AnalyticsPayload | null;
  onChangeMonth: (nextMonth: string) => void;
  onChangeScope: (nextScope: AnalyticsScope) => void;
}

const SCOPE_LABELS: Record<AnalyticsScope, string> = {
  all: 'Todos los retiros',
  first: 'Solo 1er retiro',
  emergency: '2da fecha / Pedido de emergencia',
};

export function AnalyticsView({
  month,
  scope,
  analytics,
  onChangeMonth,
  onChangeScope,
}: AnalyticsViewProps) {
  const [hoveredWeek, setHoveredWeek] = useState<string | null>(null);
  const [showPrintModal, setShowPrintModal] = useState(false);

  if (!analytics) {
    return (
      <div className="p-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-slate-500 dark:text-slate-400">
        Cargando estadísticas de cumplimiento...
      </div>
    );
  }

  const totalServices = analytics.byDistrict.reduce((acc, d) => acc + d.active_services, 0);
  const totalReports = analytics.byDistrict.reduce((acc, d) => acc + d.reports_submitted, 0);
  const totalPickups = analytics.byDistrict.reduce((acc, d) => acc + d.total_pickups, 0);
  const totalDelivered = analytics.byDistrict.reduce((acc, d) => acc + d.delivered_count, 0);
  const totalMissed = analytics.byDistrict.reduce((acc, d) => acc + d.missed_count, 0);
  const totalUrgent = analytics.byDistrict.reduce((acc, d) => acc + d.urgent_count, 0);

  const deliveryRate = totalPickups > 0 ? Math.round((totalDelivered / totalPickups) * 100) : 0;
  const reportRate = totalServices > 0 ? Math.round((totalReports / totalServices) * 100) : 0;

  const maxWeekTotal = Math.max(1, ...analytics.weeklySeries.map((w) => w.total));

  const isInIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();

  function handleExportCsv() {
    if (!analytics) return;
    const headers = [
      'Tipo de Informe',
      'Distrito',
      'Servicio',
      'Responsable',
      'Informe Mensual',
      'Fecha Informe',
      'Retiros Programados',
      'Entregados',
      'No Pasaron',
      'Cumplimiento %',
    ];
    const rows = analytics.serviceSummary.map((s) => {
      const pct = s.total_pickups > 0 ? Math.round((s.delivered_count / s.total_pickups) * 100) : 0;
      return [
        SCOPE_LABELS[scope],
        s.district_name,
        s.name,
        s.contact_name || '-',
        s.report_submitted ? 'Recibido' : 'Pendiente',
        s.submitted_at || '-',
        String(s.total_pickups),
        String(s.delivered_count),
        String(s.missed_count),
        `${pct}%`,
      ];
    });

    const csvLines = [headers, ...rows]
      .map((row) =>
        row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')
      )
      .join('\r\n');

    const slug =
      scope === 'first'
        ? '1er-retiro'
        : scope === 'emergency'
        ? 'pedido-emergencia'
        : 'cumplimiento-general';
    const blob = new Blob(['\uFEFF' + csvLines], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `informe-${slug}-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleDownloadPdf() {
    if (!analytics) return;
    downloadCompliancePdf(month, scope, analytics);
  }

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const deliveryOffset = circumference - (deliveryRate / 100) * circumference;

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 no-print">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1 w-fit">
            <button
              type="button"
              onClick={() => onChangeMonth(shiftPeriod(month, -1))}
              aria-label="Mes anterior"
              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 text-sm font-semibold text-slate-900 dark:text-slate-100 min-w-[140px] text-center">
              {getMonthLabelEs(month)}
            </span>
            <button
              type="button"
              onClick={() => onChangeMonth(shiftPeriod(month, 1))}
              aria-label="Mes siguiente"
              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
            {(
              [
                ['all', 'Todos los retiros'],
                ['first', 'Solo 1er retiro'],
                ['emergency', '2da fecha / Emergencia'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => onChangeScope(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  scope === key
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar CSV</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
            <span>Descargar PDF</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPrintModal(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-teal-600 hover:bg-slate-800 dark:hover:bg-teal-700 text-white whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimir informe</span>
          </button>
        </div>
      </div>

      {/* Print Header */}
      <div className="hidden print:block pb-3 border-b border-slate-300">
        <h1 className="text-xl font-bold text-slate-900">
          Informe de Cumplimiento ({SCOPE_LABELS[scope]}) — {getMonthLabelEs(month)}
        </h1>
        <p className="text-xs text-slate-600 mt-1">
          Entregas completadas: {totalDelivered}/{totalPickups} ({deliveryRate}%) · Informes recibidos:{' '}
          {totalReports}/{totalServices} ({reportRate}%)
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex items-center gap-5">
          <div className="relative w-28 h-28 shrink-0">
            <svg className="w-28 h-28 -rotate-90" viewBox="0 0 104 104">
              <circle
                cx="52"
                cy="52"
                r={radius}
                fill="none"
                strokeWidth="10"
                className="stroke-slate-100 dark:stroke-slate-800"
              />
              <circle
                cx="52"
                cy="52"
                r={radius}
                fill="none"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={deliveryOffset}
                className="stroke-teal-600 dark:stroke-teal-400 transition-all duration-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50">
                {deliveryRate}%
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Entregas</span>
            </div>
          </div>

          <div className="space-y-2 min-w-0 flex-1">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {SCOPE_LABELS[scope]}
            </h2>
            <div className="space-y-1 text-xs font-mono tabular-nums">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400 font-sans">Retiros entregados</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {totalDelivered}/{totalPickups}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400 font-sans">Informes recibidos</span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  {totalReports}/{totalServices} ({reportRate}%)
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400 font-sans">No pasaron</span>
                <span className="font-semibold text-rose-600 dark:text-rose-400">{totalMissed}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400 font-sans">Pedidos emergencia</span>
                <span className="font-semibold text-amber-600 dark:text-amber-400">{totalUrgent}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Gráfico de progreso semanal — {SCOPE_LABELS[scope]}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Distribución de retiros por semana en {getMonthLabelEs(month)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" />
                Entregado
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-sky-500" />
                Pasó
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 dark:bg-slate-600" />
                Programado
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-500" />
                No pasó
              </span>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-4 items-end h-44 pt-4">
            {analytics.weeklySeries.map((week) => {
              const barHeightPct = (week.total / maxWeekTotal) * 100;
              const delH = week.total > 0 ? (week.delivered / week.total) * 100 : 0;
              const arrH = week.total > 0 ? (week.arrived / week.total) * 100 : 0;
              const schH = week.total > 0 ? (week.scheduled / week.total) * 100 : 0;
              const misH = week.total > 0 ? (week.missed / week.total) * 100 : 0;

              return (
                <div
                  key={week.week_label}
                  onMouseEnter={() => setHoveredWeek(week.week_label)}
                  onMouseLeave={() => setHoveredWeek(null)}
                  className="relative flex flex-col items-center h-full justify-end gap-2"
                >
                  {hoveredWeek === week.week_label && (
                    <div className="absolute -top-2 z-10 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-[11px] font-mono tabular-nums whitespace-nowrap shadow-lg">
                      {week.delivered} entreg. · {week.arrived} pasó · {week.missed} no pasó
                    </div>
                  )}

                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {week.total}
                  </span>

                  <div className="w-full max-w-[56px] h-28 bg-slate-100 dark:bg-slate-800/70 rounded-lg overflow-hidden flex flex-col justify-end">
                    <div
                      className="w-full flex flex-col-reverse transition-all duration-300"
                      style={{ height: `${Math.max(week.total > 0 ? 12 : 0, barHeightPct)}%` }}
                    >
                      {delH > 0 && (
                        <div className="w-full bg-emerald-500" style={{ height: `${delH}%` }} />
                      )}
                      {arrH > 0 && (
                        <div className="w-full bg-sky-500" style={{ height: `${arrH}%` }} />
                      )}
                      {schH > 0 && (
                        <div
                          className="w-full bg-slate-300 dark:bg-slate-600"
                          style={{ height: `${schH}%` }}
                        />
                      )}
                      {misH > 0 && (
                        <div className="w-full bg-rose-500" style={{ height: `${misH}%` }} />
                      )}
                    </div>
                  </div>

                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {week.week_label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Compliance by District */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
          Cumplimiento por distrito ({SCOPE_LABELS[scope]})
        </h2>
        <div className="space-y-4">
          {analytics.byDistrict.map((dist) => {
            const pct =
              dist.total_pickups > 0
                ? Math.round((dist.delivered_count / dist.total_pickups) * 100)
                : 0;
            const repPct =
              dist.active_services > 0
                ? Math.round((dist.reports_submitted / dist.active_services) * 100)
                : 0;

            return (
              <div key={dist.id} className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: dist.color }}
                      aria-hidden="true"
                    />
                    <span>{dist.name}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    <span>
                      Informes: {dist.reports_submitted}/{dist.active_services} ({repPct}%)
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      Retiros: {dist.delivered_count}/{dist.total_pickups} ({pct}%)
                    </span>
                  </div>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${pct}%`, backgroundColor: dist.color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Service Compliance Detail Table */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Detalle de cumplimiento por servicio ({analytics.serviceSummary.length}) — {SCOPE_LABELS[scope]}
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/40 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <th className="py-3 px-5">Servicio</th>
                <th className="py-3 px-4">Distrito</th>
                <th className="py-3 px-4">Informe mensual</th>
                <th className="py-3 px-4 text-right">Programados</th>
                <th className="py-3 px-4 text-right">Entregados</th>
                <th className="py-3 px-4 text-right">No pasaron</th>
                <th className="py-3 px-5 text-right">Cumplimiento</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {analytics.serviceSummary.map((row) => {
                const pct =
                  row.total_pickups > 0
                    ? Math.round((row.delivered_count / row.total_pickups) * 100)
                    : 0;
                return (
                  <tr key={row.id}>
                    <td className="py-3 px-5 font-semibold text-slate-900 dark:text-slate-100">
                      {row.name}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                      {row.district_name}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={
                          row.report_submitted === 1
                            ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                            : 'text-amber-700 dark:text-amber-400 font-medium'
                        }
                      >
                        {row.report_submitted === 1 ? 'Recibido' : 'Pendiente'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {row.total_pickups}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                      {row.delivered_count}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                      {row.missed_count}
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {pct}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Print Preview & PDF Modal */}
      {showPrintModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 no-print">
          <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Vista previa para imprimir / PDF
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {SCOPE_LABELS[scope]} · {getMonthLabelEs(month)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPrintModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto bg-slate-100 dark:bg-slate-950 flex-1">
              <div className="bg-white text-slate-900 p-6 rounded-lg border border-slate-200 shadow-sm space-y-5">
                <div className="border-b border-slate-200 pb-3">
                  <h4 className="text-lg font-bold">
                    Informe de Cumplimiento — {SCOPE_LABELS[scope]}
                  </h4>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Período: {getMonthLabelEs(month)} · Entregas: {totalDelivered}/{totalPickups} ({deliveryRate}%) · Informes: {totalReports}/{totalServices} ({reportRate}%)
                  </p>
                </div>

                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-300 text-slate-600">
                      <th className="py-2 pr-3">Distrito</th>
                      <th className="py-2 px-3 text-right">Informes</th>
                      <th className="py-2 px-3 text-right">Programados</th>
                      <th className="py-2 px-3 text-right">Entregados</th>
                      <th className="py-2 pl-3 text-right">Cumpl.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {analytics.byDistrict.map((d) => {
                      const pct =
                        d.total_pickups > 0
                          ? Math.round((d.delivered_count / d.total_pickups) * 100)
                          : 0;
                      return (
                        <tr key={d.id}>
                          <td className="py-1.5 pr-3 font-semibold">{d.name}</td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                            {d.reports_submitted}/{d.active_services}
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                            {d.total_pickups}
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                            {d.delivered_count}
                          </td>
                          <td className="py-1.5 pl-3 text-right font-mono tabular-nums font-bold">
                            {pct}%
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                <div className="pt-3 border-t border-slate-200 text-[11px] text-slate-500 flex justify-between">
                  <span>DistriCal</span>
                  <span>Desarrollado por Lucio Pastor Cabrera Olmedo</span>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              {isInIframe ? (
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  En esta vista previa integrada el navegador bloquea la impresora directa; descarga el PDF para imprimirlo.
                </p>
              ) : (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Listo para enviar a impresora o guardar en PDF.
                </span>
              )}
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Imprimir directo</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-teal-600 hover:bg-teal-700 text-white"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Descargar PDF</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
