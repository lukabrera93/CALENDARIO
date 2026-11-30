import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, FileText, MessageSquare, Printer, Send, X } from 'lucide-react';
import type { District, Pickup } from '../types.ts';
import { addDaysIso, formatShortDateEs, getMonthLabelEs } from '../utils/date.ts';
import { downloadSchedulePdf } from '../utils/pdfReport.ts';
import {
  buildDistrictGroupedCalendarMessage,
  buildPendingWhatsAppMessage,
  buildSafeWhatsAppUrl,
  buildUpcomingWhatsAppMessage,
  getCycleDisplayLabel,
  type SecondDateLabel,
} from '../utils/whatsapp.ts';
import { StatusLabel } from './StatusBadge.tsx';

interface WhatsAppViewProps {
  today: string;
  month: string;
  pickups: Pickup[];
  districts: District[];
  defaultGreeting: string;
  defaultMissedGreeting: string;
  onSaveGreetings: (upcoming: string, missed: string) => Promise<void>;
}

export function WhatsAppView({
  today,
  month,
  pickups,
  districts,
  defaultGreeting,
  defaultMissedGreeting,
  onSaveGreetings,
}: WhatsAppViewProps) {
  const [tab, setTab] = useState<'by_district' | 'upcoming' | 'pending'>('by_district');
  const [horizon, setHorizon] = useState<'today' | '7d' | '15d' | 'month'>('month');
  const [cycleFilter, setCycleFilter] = useState<'all' | 'first' | 'emergency'>('all');
  const [secondDateLabel, setSecondDateLabel] = useState<SecondDateLabel>('Pedido de emergencia');
  const [districtFilter, setDistrictFilter] = useState<string>('all');
  const [upcomingGreeting, setUpcomingGreeting] = useState(defaultGreeting);
  const [missedGreeting, setMissedGreeting] = useState(defaultMissedGreeting);
  const [deselectedIds, setDeselectedIds] = useState<Set<number>>(new Set());
  const [copied, setCopied] = useState(false);
  const [showPrintModal, setShowPrintModal] = useState(false);

  useEffect(() => {
    setUpcomingGreeting(defaultGreeting);
  }, [defaultGreeting]);

  useEffect(() => {
    setMissedGreeting(defaultMissedGreeting);
  }, [defaultMissedGreeting]);

  const isInIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();

  const calendarShareList = useMemo(() => {
    const end7 = addDaysIso(today, 7);
    const end15 = addDaysIso(today, 15);
    return pickups.filter((p) => {
      if (districtFilter !== 'all' && String(p.district_id) !== districtFilter) return false;
      if (cycleFilter === 'first' && !(p.cycle_number === 1 && p.is_urgent === 0)) return false;
      if (cycleFilter === 'emergency' && !(p.cycle_number === 2 || p.is_urgent === 1)) return false;

      if (horizon === 'today') return p.scheduled_date === today;
      if (horizon === '7d') return p.scheduled_date >= today && p.scheduled_date <= end7;
      if (horizon === '15d') return p.scheduled_date >= today && p.scheduled_date <= end15;
      return p.scheduled_date.startsWith(month);
    });
  }, [pickups, today, month, horizon, cycleFilter, districtFilter]);

  const upcomingList = useMemo(() => {
    const end7 = addDaysIso(today, 7);
    const end15 = addDaysIso(today, 15);
    return pickups.filter((p) => {
      if (p.status === 'delivered' || p.status === 'missed') return false;
      if (districtFilter !== 'all' && String(p.district_id) !== districtFilter) return false;
      if (cycleFilter === 'first' && !(p.cycle_number === 1 && p.is_urgent === 0)) return false;
      if (cycleFilter === 'emergency' && !(p.cycle_number === 2 || p.is_urgent === 1)) return false;

      if (horizon === 'today') return p.scheduled_date === today;
      if (horizon === '7d') return p.scheduled_date >= today && p.scheduled_date <= end7;
      if (horizon === '15d') return p.scheduled_date >= today && p.scheduled_date <= end15;
      return p.scheduled_date.startsWith(month) && p.scheduled_date >= today;
    });
  }, [pickups, today, month, horizon, cycleFilter, districtFilter]);

  const pendingList = useMemo(() => {
    return pickups.filter((p) => {
      if (districtFilter !== 'all' && String(p.district_id) !== districtFilter) return false;
      return (
        p.status === 'missed' ||
        (p.scheduled_date < today && (p.status === 'scheduled' || p.status === 'arrived'))
      );
    });
  }, [pickups, today, districtFilter]);

  const activeList =
    tab === 'by_district'
      ? calendarShareList
      : tab === 'upcoming'
      ? upcomingList
      : pendingList;

  const selectedItems = useMemo(() => {
    return activeList.filter((p) => !deselectedIds.has(p.id));
  }, [activeList, deselectedIds]);

  const groupedForPrint = useMemo(() => {
    const map = new Map<string, Pickup[]>();
    const sorted = [...selectedItems].sort((a, b) => {
      const dCmp = a.district_name.localeCompare(b.district_name, 'es');
      if (dCmp !== 0) return dCmp;
      return a.scheduled_date.localeCompare(b.scheduled_date);
    });
    for (const p of sorted) {
      const arr = map.get(p.district_name) || [];
      arr.push(p);
      map.set(p.district_name, arr);
    }
    return Array.from(map.entries());
  }, [selectedItems]);

  const periodScopeHeading = useMemo(() => {
    const monthName = getMonthLabelEs(month);
    if (cycleFilter === 'first') return `Calendario 1er Retiro — ${monthName}`;
    if (cycleFilter === 'emergency') return `Calendario ${secondDateLabel} — ${monthName}`;
    return `Calendario de Retiros — ${monthName}`;
  }, [month, cycleFilter, secondDateLabel]);

  const generatedMessage = useMemo(() => {
    if (tab === 'by_district') {
      return buildDistrictGroupedCalendarMessage(
        selectedItems,
        upcomingGreeting,
        secondDateLabel,
        periodScopeHeading
      );
    }
    if (tab === 'upcoming') {
      return buildUpcomingWhatsAppMessage(selectedItems, upcomingGreeting, secondDateLabel);
    }
    return buildPendingWhatsAppMessage(selectedItems, missedGreeting);
  }, [
    tab,
    selectedItems,
    upcomingGreeting,
    missedGreeting,
    secondDateLabel,
    periodScopeHeading,
  ]);

  function toggleItem(id: number) {
    setDeselectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(generatedMessage);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  function handleDownloadPdf() {
    const title =
      tab === 'pending'
        ? `Servicios Pendientes — ${getMonthLabelEs(month)}`
        : periodScopeHeading;
    downloadSchedulePdf(title, selectedItems, secondDateLabel);
  }

  return (
    <div className="space-y-5">
      <div className="space-y-3 no-print">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 w-fit">
            <button
              type="button"
              onClick={() => setTab('by_district')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'by_district'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Calendario por distrito ({calendarShareList.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('upcoming')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'upcoming'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Próximos retiros ({upcomingList.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('pending')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'pending'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Pendientes / Faltaron pasar ({pendingList.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={selectedItems.length === 0}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap disabled:opacity-50"
            >
              <FileText className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              <span>Descargar PDF</span>
            </button>
            <button
              type="button"
              onClick={() => setShowPrintModal(true)}
              disabled={selectedItems.length === 0}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-teal-600 hover:bg-slate-800 dark:hover:bg-teal-700 text-white whitespace-nowrap disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimir listado</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {tab !== 'pending' && (
            <>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                {(
                  [
                    ['all', 'Todos'],
                    ['first', 'Solo 1er retiro'],
                    ['emergency', '2da fecha / Emergencia'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCycleFilter(key)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      cycleFilter === key
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <select
                value={secondDateLabel}
                onChange={(e) => setSecondDateLabel(e.target.value as SecondDateLabel)}
                aria-label="Etiqueta de segunda fecha"
                className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
              >
                <option value="Pedido de emergencia">2da fecha como: Pedido de emergencia</option>
                <option value="2do retiro">2da fecha como: 2do retiro</option>
              </select>

              <select
                value={horizon}
                onChange={(e) => setHorizon(e.target.value as 'today' | '7d' | '15d' | 'month')}
                className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
              >
                <option value="month">Todo el mes ({getMonthLabelEs(month)})</option>
                <option value="15d">Próximos 15 días</option>
                <option value="7d">Próximos 7 días</option>
                <option value="today">Solo hoy</option>
              </select>
            </>
          )}

          <select
            value={districtFilter}
            onChange={(e) => setDistrictFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
          >
            <option value="all">Todos los distritos</option>
            {districts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start no-print">
        <section className="lg:col-span-7 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {tab === 'by_district'
                  ? 'Calendario separado por distrito y servicio'
                  : tab === 'upcoming'
                  ? 'Lista de servicios que deben retirar'
                  : 'Servicios pendientes o que no pasaron'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Selecciona qué retiros incluir en el mensaje o envía directo a su encargado.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDeselectedIds(new Set())}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
            >
              Seleccionar todos
            </button>
          </div>

          {activeList.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              {tab === 'pending'
                ? 'Excelente: no hay servicios atrasados ni con retiro pendiente.'
                : 'No hay retiros dentro del filtro seleccionado. Prueba programar los 2 retiros del mes en el Calendario.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[560px] overflow-y-auto">
              {activeList.map((item) => {
                const checked = !deselectedIds.has(item.id);
                const cycleText = getCycleDisplayLabel(item, secondDateLabel);
                const individualMsg =
                  tab === 'pending'
                    ? `Hola${item.contact_name ? ` ${item.contact_name}` : ''}, notamos que *${item.service_name}* (${item.district_name}) tenía retiro el *${formatShortDateEs(item.scheduled_date)}* y quedó pendiente. ¿Nos confirmas cuándo pasarán?`
                    : `Hola${item.contact_name ? ` ${item.contact_name}` : ''}, recordamos el retiro de *${item.service_name}* (${item.district_name}) programado para el *${formatShortDateEs(item.scheduled_date)}* (${cycleText}).`;

                return (
                  <div
                    key={item.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <label className="flex items-start gap-3 min-w-0 cursor-pointer flex-1">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleItem(item.id)}
                        className="mt-1 w-4 h-4 accent-teal-600 rounded shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="w-2 h-2 rounded-xs shrink-0"
                            style={{ backgroundColor: item.district_color }}
                            aria-hidden="true"
                          />
                          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {item.service_name}
                          </span>
                          <StatusLabel status={item.status} compact />
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                          {item.district_name} · {formatShortDateEs(item.scheduled_date)} · {cycleText}
                          {item.contact_name ? ` · ${item.contact_name}` : ''}
                        </p>
                      </div>
                    </label>

                    <a
                      href={buildSafeWhatsAppUrl(individualMsg, item.phone)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:text-emerald-800 dark:hover:text-emerald-300 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Send className="w-3 h-3" />
                      <span>Directo</span>
                    </a>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Mensaje listo para WhatsApp
            </h2>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Encabezado del mensaje
            </label>
            <input
              type="text"
              value={tab === 'pending' ? missedGreeting : upcomingGreeting}
              onChange={(e) =>
                tab === 'pending'
                  ? setMissedGreeting(e.target.value)
                  : setUpcomingGreeting(e.target.value)
              }
              onBlur={() => void onSaveGreetings(upcomingGreeting, missedGreeting)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Vista previa ({selectedItems.length} incluidos)
            </label>
            <textarea
              readOnly
              rows={13}
              value={generatedMessage}
              className="w-full p-3.5 text-xs leading-relaxed font-sans rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopy}
              disabled={selectedItems.length === 0}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Mensaje copiado' : 'Copiar mensaje'}</span>
            </button>

            <a
              href={buildSafeWhatsAppUrl(generatedMessage)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Abrir WhatsApp</span>
            </a>
          </div>
        </section>
      </div>

      {/* Print-only formal District-grouped schedule */}
      <div className="hidden print:block space-y-5">
        <div className="pb-3 border-b border-slate-300">
          <h1 className="text-xl font-bold text-slate-900">
            {tab === 'pending'
              ? `Reporte de Servicios Pendientes — ${getMonthLabelEs(month)}`
              : periodScopeHeading}
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            Total de retiros incluidos: {selectedItems.length}
          </p>
        </div>

        {groupedForPrint.map(([districtName, items]) => (
          <div key={districtName} className="break-inside-avoid space-y-1.5">
            <h2 className="text-sm font-bold text-slate-900 border-b border-slate-200 pb-1">
              DISTRITO: {districtName}
            </h2>
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="text-slate-500 border-b border-slate-200">
                  <th className="py-1.5 pr-3">Servicio</th>
                  <th className="py-1.5 px-3">Fecha</th>
                  <th className="py-1.5 px-3">Tipo de retiro</th>
                  <th className="py-1.5 pl-3">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((p) => (
                  <tr key={p.id}>
                    <td className="py-1.5 pr-3 font-medium text-slate-900">{p.service_name}</td>
                    <td className="py-1.5 px-3 font-mono tabular-nums">{p.scheduled_date}</td>
                    <td className="py-1.5 px-3">{getCycleDisplayLabel(p, secondDateLabel)}</td>
                    <td className="py-1.5 pl-3">
                      {p.status === 'delivered'
                        ? 'Entregado'
                        : p.status === 'arrived'
                        ? 'Pasó'
                        : p.status === 'missed'
                        ? 'No pasó'
                        : 'Programado'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>

      {/* Print Preview & PDF Modal */}
      {showPrintModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 no-print">
          <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Vista previa de programación por distrito
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {selectedItems.length} retiros seleccionados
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
              <div className="bg-white text-slate-900 p-6 rounded-lg border border-slate-200 shadow-sm space-y-4">
                <div className="border-b border-slate-200 pb-3">
                  <h4 className="text-lg font-bold">
                    {tab === 'pending'
                      ? `Servicios Pendientes — ${getMonthLabelEs(month)}`
                      : periodScopeHeading}
                  </h4>
                </div>
                {groupedForPrint.map(([districtName, items]) => (
                  <div key={districtName} className="space-y-1">
                    <h5 className="text-xs font-bold text-slate-900 border-b border-slate-200 pb-1">
                      DISTRITO: {districtName}
                    </h5>
                    <table className="w-full text-xs text-left border-collapse">
                      <tbody className="divide-y divide-slate-100">
                        {items.map((p) => (
                          <tr key={p.id}>
                            <td className="py-1.5 pr-3 font-medium">{p.service_name}</td>
                            <td className="py-1.5 px-3 font-mono tabular-nums">{p.scheduled_date}</td>
                            <td className="py-1.5 pl-3 text-right">
                              {getCycleDisplayLabel(p, secondDateLabel)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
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
                  Listo para imprimir o guardar como PDF.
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
