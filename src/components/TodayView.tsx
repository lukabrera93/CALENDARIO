import {
  AlertTriangle,
  ArrowRight,
  CalendarPlus,
  Check,
  FileCheck2,
  FileWarning,
  MessageSquare,
  PackageCheck,
  XCircle,
  Zap,
} from 'lucide-react';
import type { NavSection, Pickup, PickupStatus } from '../types.ts';
import { formatLongDateEs, formatShortDateEs } from '../utils/date.ts';
import { StatusLabel } from './StatusBadge.tsx';

interface TodayViewProps {
  today: string;
  month: string;
  pickups: Pickup[];
  totalActiveServices: number;
  reportsSubmittedCount: number;
  onUpdateStatus: (pickupId: number, status: PickupStatus) => Promise<void>;
  onToggleReport: (serviceId: number, currentSubmitted: number) => Promise<void>;
  onOpenUrgent: (date?: string) => void;
  onNavigate: (section: NavSection) => void;
}

export function TodayView({
  today,
  month,
  pickups,
  totalActiveServices,
  reportsSubmittedCount,
  onUpdateStatus,
  onToggleReport,
  onOpenUrgent,
  onNavigate,
}: TodayViewProps) {
  const todayPickups = pickups.filter((p) => p.scheduled_date === today);
  const overduePickups = pickups.filter(
    (p) =>
      p.scheduled_date < today &&
      (p.status === 'missed' || p.status === 'scheduled' || p.status === 'arrived')
  );

  const monthPickups = pickups.filter((p) => p.scheduled_date.startsWith(month));
  const deliveredMonth = monthPickups.filter((p) => p.status === 'delivered').length;
  const deliveredToday = todayPickups.filter((p) => p.status === 'delivered').length;
  const completionPct =
    monthPickups.length > 0 ? Math.round((deliveredMonth / monthPickups.length) * 100) : 0;
  const reportPct =
    totalActiveServices > 0 ? Math.round((reportsSubmittedCount / totalActiveServices) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-teal-700 dark:text-teal-400">
            Resumen operativo del día
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 mt-1 capitalize">
            {formatLongDateEs(today)}
          </h1>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('calendar')}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <span>Ver calendario completo</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Programados para hoy
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50">
              {todayPickups.length}
            </span>
            <span className="text-xs font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
              {deliveredToday} entregados
            </span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Pendientes / No pasaron
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
              {overduePickups.length}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('whatsapp')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
            >
              Avisar por WhatsApp
            </button>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Informes del mes
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50">
              {reportsSubmittedCount}/{totalActiveServices}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {reportPct}% recibido
            </span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Cumplimiento del mes
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50">
              {completionPct}%
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {deliveredMonth}/{monthPickups.length} retiros
            </span>
          </div>
        </div>
      </div>

      {/* Main Focal Section: Retiros de Hoy */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Servicios programados para hoy
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Registra rápidamente quién pasó, a quién ya se le entregó o si no acudió.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenUrgent(today)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <CalendarPlus className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
            <span>Agregar para hoy</span>
          </button>
        </div>

        {todayPickups.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No hay retiros programados para hoy.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Puedes programar los retiros del mes desde el calendario o registrar un pedido urgente.
            </p>
            <button
              type="button"
              onClick={() => onOpenUrgent(today)}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-teal-600 hover:bg-teal-700 text-white transition-colors"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Registrar pedido urgente</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {todayPickups.map((item) => (
              <div
                key={item.id}
                className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: item.district_color }}
                      aria-hidden="true"
                    />
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {item.service_name}
                    </span>
                    {item.is_urgent === 1 && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
                        <Zap className="w-3.5 h-3.5" />
                        <span>Urgente</span>
                      </span>
                    )}
                    <StatusLabel status={item.status} />
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      Distrito: {item.district_name}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {item.is_urgent === 1
                        ? 'Pedido extraordinario'
                        : item.cycle_number === 2
                        ? '2do retiro del mes'
                        : '1er retiro del mes'}
                    </span>
                    {item.contact_name && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{item.contact_name}</span>
                      </>
                    )}
                    {item.notes && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-600 dark:text-slate-300">{item.notes}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {item.service_id && (
                    <button
                      type="button"
                      onClick={() => onToggleReport(item.service_id!, item.report_submitted)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                        item.report_submitted === 1
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-300'
                      }`}
                    >
                      {item.report_submitted === 1 ? (
                        <FileCheck2 className="w-3.5 h-3.5" />
                      ) : (
                        <FileWarning className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {item.report_submitted === 1 ? 'Informe recibido' : 'Sin informe'}
                      </span>
                    </button>
                  )}

                  <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => onUpdateStatus(item.id, 'arrived')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                        item.status === 'arrived'
                          ? 'bg-sky-600 text-white'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Pasó</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onUpdateStatus(item.id, 'delivered')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                        item.status === 'delivered'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
                      }`}
                    >
                      <PackageCheck className="w-3.5 h-3.5" />
                      <span>Entregado</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onUpdateStatus(item.id, 'missed')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                        item.status === 'missed'
                          ? 'bg-rose-600 text-white'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
                      }`}
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>No pasó</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Secondary Section: Pendientes y Atrasados */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Pendientes y servicios que no pasaron
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('whatsapp')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <MessageSquare className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
            <span>Generar aviso WhatsApp</span>
          </button>
        </div>

        {overduePickups.length === 0 ? (
          <div className="p-6 text-sm text-slate-500 dark:text-slate-400">
            Al día: no hay servicios pendientes de fechas anteriores.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {overduePickups.map((item) => (
              <div
                key={item.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: item.district_color }}
                      aria-hidden="true"
                    />
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {item.service_name}
                    </span>
                    <StatusLabel status={item.status} />
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                    {item.district_name} · Fecha original: {formatShortDateEs(item.scheduled_date)}
                    {item.report_submitted === 0 && item.service_id ? ' · Falta informe' : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onUpdateStatus(item.id, 'arrived')}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    Marcar pasó
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateStatus(item.id, 'delivered')}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors whitespace-nowrap"
                  >
                    Marcar entregado
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
