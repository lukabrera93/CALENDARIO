import { useMemo, useState, type FormEvent } from 'react';
import {
  FileCheck2,
  FileWarning,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { District, MonthlyReport, Service } from '../types.ts';
import { getMonthLabelEs } from '../utils/date.ts';

interface DistrictsViewProps {
  month: string;
  districts: District[];
  services: Service[];
  reports: MonthlyReport[];
  onCreateDistrict: (payload: { name: string; color: string; description: string }) => Promise<void>;
  onDeleteDistrict: (id: number) => Promise<void>;
  onSaveService: (
    id: number | null,
    payload: {
      name: string;
      district_id: number;
      contact_name: string;
      phone: string;
      pickup_day_1: number;
      pickup_day_2: number;
      notes: string;
      schedule_month?: string;
    }
  ) => Promise<void>;
  onDeleteService: (id: number) => Promise<void>;
  onToggleReport: (serviceId: number, currentSubmitted: number) => Promise<void>;
}

const DISTRICT_COLORS = [
  '#0D9488',
  '#2563EB',
  '#D97706',
  '#7C3AED',
  '#059669',
  '#E11D48',
  '#0284C7',
  '#9333EA',
  '#EA580C',
];

export function DistrictsView({
  month,
  districts,
  services,
  reports,
  onCreateDistrict,
  onDeleteDistrict,
  onSaveService,
  onDeleteService,
  onToggleReport,
}: DistrictsViewProps) {
  const [search, setSearch] = useState('');
  const [districtFilter, setDistrictFilter] = useState<string>('all');
  const [reportFilter, setReportFilter] = useState<'all' | 'submitted' | 'pending'>('all');

  const [showServiceModal, setShowServiceModal] = useState(false);
  const [editingService, setEditingService] = useState<Service | null>(null);

  const [sName, setSName] = useState('');
  const [sDistrictId, setSDistrictId] = useState('');
  const [sContact, setSContact] = useState('');
  const [sPhone, setSPhone] = useState('');
  const [sDay1, setSDay1] = useState('5');
  const [sDay2, setSDay2] = useState('20');
  const [sNotes, setSNotes] = useState('');
  const [sScheduleNow, setSScheduleNow] = useState(true);
  const [sError, setSError] = useState('');

  const [showDistrictModal, setShowDistrictModal] = useState(false);
  const [dName, setDName] = useState('');
  const [dColor, setDColor] = useState(DISTRICT_COLORS[0]);
  const [dDesc, setDDesc] = useState('');
  const [dError, setDError] = useState('');

  const reportMap = useMemo(() => {
    const m = new Map<number, MonthlyReport>();
    for (const r of reports) {
      m.set(r.service_id, r);
    }
    return m;
  }, [reports]);

  const filteredServices = useMemo(() => {
    return services.filter((s) => {
      if (districtFilter !== 'all' && String(s.district_id) !== districtFilter) return false;
      const rep = reportMap.get(s.id);
      const isSubmitted = rep?.submitted === 1;
      if (reportFilter === 'submitted' && !isSubmitted) return false;
      if (reportFilter === 'pending' && isSubmitted) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          s.name.toLowerCase().includes(q) ||
          s.district_name.toLowerCase().includes(q) ||
          s.contact_name.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [services, districtFilter, reportFilter, reportMap, search]);

  function openNewService() {
    setEditingService(null);
    setSName('');
    setSDistrictId(
      districtFilter !== 'all'
        ? districtFilter
        : districts[0]
        ? String(districts[0].id)
        : ''
    );
    setSContact('');
    setSPhone('');
    setSDay1('5');
    setSDay2('20');
    setSNotes('');
    setSScheduleNow(true);
    setSError('');
    setShowServiceModal(true);
  }

  function openEditService(s: Service) {
    setEditingService(s);
    setSName(s.name);
    setSDistrictId(String(s.district_id));
    setSContact(s.contact_name);
    setSPhone(s.phone);
    setSDay1(String(s.pickup_day_1));
    setSDay2(String(s.pickup_day_2));
    setSNotes(s.notes);
    setSScheduleNow(false);
    setSError('');
    setShowServiceModal(true);
  }

  async function handleSaveService(e: FormEvent) {
    e.preventDefault();
    setSError('');
    const day1 = Number(sDay1);
    const day2 = Number(sDay2);
    if (!sName.trim() || !sDistrictId) {
      setSError('Nombre del servicio y distrito son obligatorios.');
      return;
    }
    if (day1 < 1 || day1 > 31 || day2 < 1 || day2 > 31) {
      setSError('Los días de retiro deben estar entre 1 y 31.');
      return;
    }
    try {
      await onSaveService(editingService ? editingService.id : null, {
        name: sName.trim(),
        district_id: Number(sDistrictId),
        contact_name: sContact.trim(),
        phone: sPhone.trim(),
        pickup_day_1: day1,
        pickup_day_2: day2,
        notes: sNotes.trim(),
        schedule_month: !editingService && sScheduleNow ? month : undefined,
      });
      setShowServiceModal(false);
    } catch (err) {
      setSError(err instanceof Error ? err.message : 'Error al guardar servicio.');
    }
  }

  async function handleSaveDistrict(e: FormEvent) {
    e.preventDefault();
    setDError('');
    if (!dName.trim()) {
      setDError('Escribe un nombre para el distrito.');
      return;
    }
    try {
      await onCreateDistrict({ name: dName.trim(), color: dColor, description: dDesc.trim() });
      setDName('');
      setDDesc('');
      setShowDistrictModal(false);
    } catch (err) {
      setDError(err instanceof Error ? err.message : 'Error al crear distrito.');
    }
  }

  const submittedCount = services.filter((s) => reportMap.get(s.id)?.submitted === 1).length;

  return (
    <div className="space-y-6">
      {/* Districts strip */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Distritos registrados ({districts.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Haz clic en un distrito para filtrar sus servicios en la tabla inferior.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setDError('');
              setShowDistrictModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <MapPin className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
            <span>Nuevo distrito</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
          {districts.map((dist) => {
            const distServices = services.filter((s) => s.district_id === dist.id);
            const distReports = distServices.filter((s) => reportMap.get(s.id)?.submitted === 1).length;
            const isSelected = districtFilter === String(dist.id);

            return (
              <div
                key={dist.id}
                onClick={() =>
                  setDistrictFilter((prev) => (prev === String(dist.id) ? 'all' : String(dist.id)))
                }
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setDistrictFilter((prev) =>
                      prev === String(dist.id) ? 'all' : String(dist.id)
                    );
                  }
                }}
                className={`flex items-start justify-between gap-2 p-3.5 rounded-lg border transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/30 dark:border-teal-500'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 hover:bg-slate-100/70 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: dist.color }}
                      aria-hidden="true"
                    />
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {dist.name}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                    {distServices.length} serv. · {distReports}/{distServices.length} inf.
                  </p>
                </div>
                {distServices.length === 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void onDeleteDistrict(dist.id);
                    }}
                    aria-label={`Eliminar distrito ${dist.name}`}
                    className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Services & Monthly Reports table */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Servicios e informes de {getMonthLabelEs(month)}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              {submittedCount} de {services.length} servicios presentaron su informe este mes
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar servicio o distrito..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 w-52 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>

            <select
              value={districtFilter}
              onChange={(e) => setDistrictFilter(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
            >
              <option value="all">Todos los distritos</option>
              {districts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              {(
                [
                  ['all', 'Todos'],
                  ['submitted', 'Con informe'],
                  ['pending', 'Sin informe'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setReportFilter(key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    reportFilter === key
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={openNewService}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-teal-600 hover:bg-teal-700 text-white transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nuevo servicio</span>
            </button>
          </div>
        </div>

        {filteredServices.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No se encontraron servicios con los filtros seleccionados.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/40 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-5">Servicio</th>
                  <th className="py-3 px-4">Distrito</th>
                  <th className="py-3 px-4">Responsable / WhatsApp</th>
                  <th className="py-3 px-4">Fechas fijas al mes</th>
                  <th className="py-3 px-4">Informe mensual</th>
                  <th className="py-3 px-5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {filteredServices.map((s) => {
                  const rep = reportMap.get(s.id);
                  const submitted = rep?.submitted === 1;

                  return (
                    <tr
                      key={s.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {s.name}
                        </div>
                        {s.notes && (
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate max-w-[220px]">
                            {s.notes}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                          <span
                            className="w-2.5 h-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: s.district_color }}
                            aria-hidden="true"
                          />
                          <span>{s.district_name}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                          {s.contact_name || 'Sin asignar'}
                        </div>
                        {s.phone && (
                          <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {s.phone}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300">
                        Día {s.pickup_day_1} y Día {s.pickup_day_2}
                      </td>
                      <td className="py-3.5 px-4">
                        <button
                          type="button"
                          onClick={() => onToggleReport(s.id, submitted ? 1 : 0)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                            submitted
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-300'
                          }`}
                        >
                          {submitted ? (
                            <FileCheck2 className="w-3.5 h-3.5" />
                          ) : (
                            <FileWarning className="w-3.5 h-3.5" />
                          )}
                          <span>{submitted ? 'Informe recibido' : 'Marcar recibido'}</span>
                        </button>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditService(s)}
                            aria-label={`Editar ${s.name}`}
                            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteService(s.id)}
                            aria-label={`Eliminar ${s.name}`}
                            className="p-2 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Service Modal */}
      {showServiceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
          <div className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingService ? 'Editar servicio' : 'Registrar nuevo servicio'}
              </h3>
              <button
                type="button"
                onClick={() => setShowServiceModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveService} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nombre del servicio
                  </label>
                  <input
                    type="text"
                    value={sName}
                    onChange={(e) => setSName(e.target.value)}
                    placeholder="Ej. USF RIO VERDE"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Distrito
                  </label>
                  <select
                    value={sDistrictId}
                    onChange={(e) => setSDistrictId(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    {districts.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Responsable
                  </label>
                  <input
                    type="text"
                    value={sContact}
                    onChange={(e) => setSContact(e.target.value)}
                    placeholder="Nombre del encargado"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Teléfono WhatsApp
                  </label>
                  <input
                    type="text"
                    value={sPhone}
                    onChange={(e) => setSPhone(e.target.value)}
                    placeholder="Ej. 595981123456"
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    1er día de retiro del mes
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={sDay1}
                    onChange={(e) => setSDay1(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    2do día de retiro del mes
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={sDay2}
                    onChange={(e) => setSDay2(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Notas
                </label>
                <input
                  type="text"
                  value={sNotes}
                  onChange={(e) => setSNotes(e.target.value)}
                  placeholder="Indicaciones especiales de entrega..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              {!editingService && (
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sScheduleNow}
                    onChange={(e) => setSScheduleNow(e.target.checked)}
                    className="w-4 h-4 accent-teal-600"
                  />
                  <span>Programar automáticamente sus 2 retiros en {getMonthLabelEs(month)}</span>
                </label>
              )}

              {sError && <p className="text-xs text-rose-600 dark:text-rose-400">{sError}</p>}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowServiceModal(false)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium rounded-lg bg-teal-600 hover:bg-teal-700 text-white"
                >
                  Guardar servicio
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* District Modal */}
      {showDistrictModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Nuevo distrito
              </h3>
              <button
                type="button"
                onClick={() => setShowDistrictModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveDistrict} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nombre del distrito
                </label>
                <input
                  type="text"
                  value={dName}
                  onChange={(e) => setDName(e.target.value)}
                  placeholder="Ej. PRESIDENTE HAYES"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                  Color identificador en calendario
                </label>
                <div className="flex flex-wrap items-center gap-2.5">
                  {DISTRICT_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setDColor(hex)}
                      aria-label={`Color ${hex}`}
                      className={`w-7 h-7 rounded-lg transition-transform ${
                        dColor === hex ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white scale-105' : ''
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Descripción breve
                </label>
                <input
                  type="text"
                  value={dDesc}
                  onChange={(e) => setDDesc(e.target.value)}
                  placeholder="Opcional"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              {dError && <p className="text-xs text-rose-600 dark:text-rose-400">{dError}</p>}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowDistrictModal(false)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium rounded-lg bg-teal-600 hover:bg-teal-700 text-white"
                >
                  Crear distrito
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
