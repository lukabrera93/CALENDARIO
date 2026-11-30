import { useMemo, useState } from 'react';
import {
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  FileCheck2,
  FileSpreadsheet,
  FileWarning,
  MessageSquare,
  PackageCheck,
  Sparkles,
  Trash2,
  XCircle,
  Zap,
} from 'lucide-react';
import type { District, Pickup, PickupStatus } from '../types.ts';
import {
  formatLongDateEs,
  getMonthGrid,
  getMonthLabelEs,
  shiftPeriod,
} from '../utils/date.ts';
import { StatusLabel } from './StatusBadge.tsx';

interface CalendarViewProps {
  month: string;
  today: string;
  districts: District[];
  pickups: Pickup[];
  onChangeMonth: (nextMonth: string) => void;
  onGenerateMonth: (period: string) => Promise<void>;
  onUpdateStatus: (pickupId: number, status: PickupStatus) => Promise<void>;
  onUpdateCycle: (pickupId: number, cycleNumber: number, isUrgent: boolean) => Promise<void>;
  onReschedule: (pickupId: number, newDate: string) => Promise<void>;
  onDeletePickup: (pickupId: number) => Promise<void>;
  onToggleReport: (serviceId: number, currentSubmitted: number) => Promise<void>;
  onOpenUrgent: (date: string) => void;
  onShareCalendar: () => void;
  onOpenExcelImport: () => void;
  onClearCalendar: (options: { scope: 'month' | 'all'; month: string; includeReports: boolean }) => Promise<void>;
}

const WEEKDAY_HEADERS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export function CalendarView({
  month,
  today,
  districts,
  pickups,
  onChangeMonth,
  onGenerateMonth,
  onUpdateStatus,
  onUpdateCycle,
  onReschedule,
  onDeletePickup,
  onToggleReport,
  onOpenUrgent,
  onShareCalendar,
  onOpenExcelImport,
  onClearCalendar,
}: CalendarViewProps) {
  const [selectedDistrictId, setSelectedDistrictId] = useState<string>('all');
  const [selectedDate, setSelectedDate] = useState<string>(today.startsWith(month) ? today : `${month}-01`);
  const [generating, setGenerating] = useState(false);
  const [rescheduleId, setRescheduleId] = useState<number | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState<string>('');
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [clearScope, setClearScope] = useState<'month' | 'all'>('month');
  const [clearReports, setClearReports] = useState(false);
  const [clearing, setClearing] = useState(false);

  const filteredPickups = useMemo(() => {
    if (selectedDistrictId === 'all') return pickups;
    return pickups.filter((p) => String(p.district_id) === selectedDistrictId);
  }, [pickups, selectedDistrictId]);

  const pickupsByDate = useMemo(() => {
    const map = new Map<string, Pickup[]>();
    for (const p of filteredPickups) {
      const list = map.get(p.scheduled_date) || [];
      list.push(p);
      map.set(p.scheduled_date, list);
    }
    return map;
  }, [filteredPickups]);

  const cells = useMemo(() => getMonthGrid(month), [month]);
  const dayPickups = pickupsByDate.get(selectedDate) || [];

  async function handleGenerate() {
    setGenerating(true);
    try {
      await onGenerateMonth(month);
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1">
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

          <button
            type="button"
            onClick={() => {
              const currentMonth = today.slice(0, 7);
              onChangeMonth(currentMonth);
              setSelectedDate(today);
            }}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            Hoy
          </button>

          {/* District filter dropdown + quick all button */}
          <div className="flex items-center gap-2">
            <select
              value={selectedDistrictId}
              onChange={(e) => setSelectedDistrictId(e.target.value)}
              aria-label="Filtrar por distrito"
              className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
            >
              <option value="all">Todos los distritos ({districts.length})</option>
              {districts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenExcelImport}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Carga rápida Excel</span>
          </button>

          <button
            type="button"
            onClick={onShareCalendar}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <MessageSquare className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
            <span>Compartir calendario</span>
          </button>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-teal-600 hover:bg-slate-800 dark:hover:bg-teal-700 text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{generating ? 'Programando...' : 'Programar 2 retiros del mes'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setClearScope('month');
              setClearReports(false);
              setClearModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-rose-200 dark:border-rose-900/70 bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Limpiar</span>
          </button>
        </div>
      </div>

      {/* Main layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40">
            {WEEKDAY_HEADERS.map((wd) => (
              <div
                key={wd}
                className="py-2.5 text-center text-xs font-semibold text-slate-500 dark:text-slate-400"
              >
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-slate-200 dark:divide-slate-800">
            {cells.map((cell) => {
              const list = pickupsByDate.get(cell.isoDate) || [];
              const isToday = cell.isoDate === today;
              const isSelected = cell.isoDate === selectedDate;

              return (
                <button
                  key={cell.isoDate}
                  type="button"
                  onClick={() => setSelectedDate(cell.isoDate)}
                  className={`min-h-[96px] sm:min-h-[110px] p-2 text-left flex flex-col justify-start gap-1.5 transition-colors focus:outline-none ${
                    !cell.inCurrentMonth
                      ? 'bg-slate-50/70 dark:bg-slate-950/40 text-slate-400 dark:text-slate-600'
                      : isSelected
                      ? 'bg-teal-50/60 dark:bg-teal-950/30'
                      : 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span
                      className={`text-xs font-mono tabular-nums px-1.5 py-0.5 rounded ${
                        isToday
                          ? 'bg-teal-600 text-white font-bold'
                          : isSelected
                          ? 'text-teal-700 dark:text-teal-300 font-bold'
                          : 'font-medium'
                      }`}
                    >
                      {cell.dayNumber}
                    </span>
                    {list.length > 0 && (
                      <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                        {list.length}
                      </span>
                    )}
                  </div>

                  <div className="w-full space-y-1 overflow-hidden">
                    {list.slice(0, 3).map((p) => {
                      const statusBg =
                        p.status === 'delivered'
                          ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200'
                          : p.status === 'arrived'
                          ? 'bg-sky-50 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200'
                          : p.status === 'missed'
                          ? 'bg-rose-50 text-rose-900 dark:bg-rose-950/60 dark:text-rose-200'
                          : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200';

                      return (
                        <div
                          key={p.id}
                          className={`flex items-center gap-1.5 px-1.5 py-0.5 rounded text-[11px] leading-tight truncate ${statusBg}`}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-xs shrink-0"
                            style={{ backgroundColor: p.district_color }}
                            aria-hidden="true"
                          />
                          <span className="truncate font-medium">{p.service_name}</span>
                        </div>
                      );
                    })}
                    {list.length > 3 && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 pl-1 font-medium">
                        +{list.length - 3} más
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Day Inspector */}
        <aside className="xl:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-teal-700 dark:text-teal-400">
                Detalle del día seleccionado
              </p>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5 capitalize">
                {formatLongDateEs(selectedDate)}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onOpenUrgent(selectedDate)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-teal-600 hover:bg-teal-700 text-white transition-colors whitespace-nowrap shrink-0"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>Agregar</span>
            </button>
          </div>

          {dayPickups.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Sin retiros programados para esta fecha.
              </p>
              <button
                type="button"
                onClick={() => onOpenUrgent(selectedDate)}
                className="mt-3 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
              >
                + Programar retiro o pedido urgente este día
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[600px] overflow-y-auto">
              {dayPickups.map((item) => (
                <div key={item.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: item.district_color }}
                          aria-hidden="true"
                        />
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {item.service_name}
                        </span>
                        {item.is_urgent === 1 && (
                          <Zap className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-1">
                        <span>{item.district_name}</span>
                        <span aria-hidden="true">·</span>
                        <select
                          value={
                            item.is_urgent === 1
                              ? 'emergency'
                              : item.cycle_number === 2
                              ? 'second'
                              : 'first'
                          }
                          onChange={(e) => {
                            const v = e.target.value;
                            if (v === 'first') void onUpdateCycle(item.id, 1, false);
                            else if (v === 'second') void onUpdateCycle(item.id, 2, false);
                            else void onUpdateCycle(item.id, 2, true);
                          }}
                          aria-label="Tipo de retiro"
                          className="px-2 py-0.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200"
                        >
                          <option value="first">1er retiro</option>
                          <option value="second">2do retiro</option>
                          <option value="emergency">Pedido de emergencia</option>
                        </select>
                      </div>
                    </div>
                    <StatusLabel status={item.status} />
                  </div>

                  {item.notes && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 px-2.5 py-1.5 rounded-md">
                      {item.notes}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onUpdateStatus(item.id, 'arrived')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                        item.status === 'arrived'
                          ? 'bg-sky-600 border-sky-600 text-white'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Check className="w-3 h-3" />
                      <span>Pasó</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateStatus(item.id, 'delivered')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                        item.status === 'delivered'
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <PackageCheck className="w-3 h-3" />
                      <span>Entregado</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateStatus(item.id, 'missed')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                        item.status === 'missed'
                          ? 'bg-rose-600 border-rose-600 text-white'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <XCircle className="w-3 h-3" />
                      <span>No pasó</span>
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                    <div className="flex items-center gap-3">
                      {item.service_id && (
                        <button
                          type="button"
                          onClick={() => onToggleReport(item.service_id!, item.report_submitted)}
                          className={`inline-flex items-center gap-1 font-medium ${
                            item.report_submitted === 1
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {item.report_submitted === 1 ? (
                            <FileCheck2 className="w-3.5 h-3.5" />
                          ) : (
                            <FileWarning className="w-3.5 h-3.5" />
                          )}
                          <span>{item.report_submitted === 1 ? 'Informe OK' : 'Sin informe'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          if (rescheduleId === item.id) {
                            setRescheduleId(null);
                          } else {
                            setRescheduleId(item.id);
                            setRescheduleDate(item.scheduled_date);
                          }
                        }}
                        className="text-slate-600 dark:text-slate-400 hover:text-teal-700 dark:hover:text-teal-400 font-medium"
                      >
                        Cambiar fecha
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onDeletePickup(item.id)}
                      aria-label="Eliminar retiro"
                      className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {rescheduleId === item.id && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="date"
                        value={rescheduleDate}
                        onChange={(e) => setRescheduleDate(e.target.value)}
                        className="flex-1 px-2.5 py-1.5 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          if (rescheduleDate) {
                            await onReschedule(item.id, rescheduleDate);
                            setRescheduleId(null);
                          }
                        }}
                        className="px-2.5 py-1.5 text-xs font-medium rounded-md bg-teal-600 text-white hover:bg-teal-700"
                      >
                        Mover
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>

      {clearModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-calendar-title"
        >
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-5 space-y-4">
            <div className="space-y-1">
              <h3
                id="clear-calendar-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Limpiar calendario de retiros
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Los 9 distritos y sus servicios configurados se mantendrán intactos. Antes de borrar se guardará un respaldo automático en SQLite.
              </p>
            </div>

            <div className="space-y-2">
              <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <input
                  type="radio"
                  name="clearScope"
                  checked={clearScope === 'month'}
                  onChange={() => setClearScope('month')}
                  className="mt-0.5 accent-teal-600"
                />
                <div className="text-xs">
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    Solo {getMonthLabelEs(month)}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">
                    Elimina únicamente los retiros programados en este mes.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <input
                  type="radio"
                  name="clearScope"
                  checked={clearScope === 'all'}
                  onChange={() => setClearScope('all')}
                  className="mt-0.5 accent-rose-600"
                />
                <div className="text-xs">
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    Todo el calendario (todos los meses)
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">
                    Deja la agenda vacía para empezar a cargar desde cero.
                  </div>
                </div>
              </label>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none pt-1">
              <input
                type="checkbox"
                checked={clearReports}
                onChange={(e) => setClearReports(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-700 accent-teal-600"
              />
              <span>También limpiar marcas de informes recibidos</span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={clearing}
                onClick={() => setClearModalOpen(false)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={clearing}
                onClick={async () => {
                  setClearing(true);
                  try {
                    await onClearCalendar({
                      scope: clearScope,
                      month,
                      includeReports: clearReports,
                    });
                    setClearModalOpen(false);
                  } finally {
                    setClearing(false);
                  }
                }}
                className="px-3.5 py-2 text-xs font-medium rounded-lg bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50"
              >
                {clearing ? 'Limpiando...' : 'Confirmar limpieza'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
