import { useState, type FormEvent } from 'react';
import { X, Zap } from 'lucide-react';
import type { District, Service } from '../types.ts';

interface UrgentOrderModalProps {
  open: boolean;
  defaultDate: string;
  districts: District[];
  services: Service[];
  onClose: () => void;
  onSubmit: (payload: {
    service_id: number | null;
    custom_name: string;
    district_id: number | null;
    scheduled_date: string;
    notes: string;
    is_urgent: boolean;
    cycle_number: number;
  }) => Promise<void>;
}

export function UrgentOrderModal({
  open,
  defaultDate,
  districts,
  services,
  onClose,
  onSubmit,
}: UrgentOrderModalProps) {
  const [mode, setMode] = useState<'existing' | 'custom'>('existing');
  const [serviceId, setServiceId] = useState<string>(services[0] ? String(services[0].id) : '');
  const [customName, setCustomName] = useState('');
  const [districtId, setDistrictId] = useState<string>(districts[0] ? String(districts[0].id) : '');
  const [scheduledDate, setScheduledDate] = useState(defaultDate);
  const [pickupKind, setPickupKind] = useState<'first' | 'second' | 'emergency'>('emergency');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    if (mode === 'existing' && !serviceId) {
      setError('Selecciona un servicio.');
      return;
    }
    if (mode === 'custom' && !customName.trim()) {
      setError('Escribe el nombre del servicio o destinatario.');
      return;
    }
    if (!scheduledDate) {
      setError('Selecciona una fecha de retiro.');
      return;
    }

    setSaving(true);
    try {
      await onSubmit({
        service_id: mode === 'existing' ? Number(serviceId) : null,
        custom_name: mode === 'custom' ? customName.trim() : '',
        district_id:
          mode === 'custom' && districtId
            ? Number(districtId)
            : mode === 'existing'
            ? services.find((s) => String(s.id) === serviceId)?.district_id ?? null
            : null,
        scheduled_date: scheduledDate,
        notes: notes.trim(),
        is_urgent: pickupKind === 'emergency',
        cycle_number: pickupKind === 'first' ? 1 : 2,
      });
      setCustomName('');
      setNotes('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el pedido.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="urgent-modal-title"
        className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Zap className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <h2 id="urgent-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Agregar retiro o pedido de emergencia
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setMode('existing')}
              className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-md transition-colors ${
                mode === 'existing'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Servicio registrado
            </button>
            <button
              type="button"
              onClick={() => setMode('custom')}
              className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-md transition-colors ${
                mode === 'custom'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Destinatario eventual
            </button>
          </div>

          {mode === 'existing' ? (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Servicio (agrupado por distrito)
              </label>
              <select
                value={serviceId}
                onChange={(e) => setServiceId(e.target.value)}
                className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                {services.length === 0 && <option value="">No hay servicios registrados</option>}
                {districts.map((dist) => {
                  const distServices = services.filter((s) => s.district_id === dist.id);
                  if (distServices.length === 0) return null;
                  return (
                    <optgroup key={dist.id} label={dist.name}>
                      {distServices.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Servicio / Punto de entrega
                </label>
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="Ej. USF Nueva Esperanza"
                  className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Distrito
                </label>
                <select
                  value={districtId}
                  onChange={(e) => setDistrictId(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
                >
                  {districts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Fecha de retiro
              </label>
              <input
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Tipo de retiro
              </label>
              <select
                value={pickupKind}
                onChange={(e) =>
                  setPickupKind(e.target.value as 'first' | 'second' | 'emergency')
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                <option value="first">1er retiro</option>
                <option value="second">2do retiro</option>
                <option value="emergency">Pedido de emergencia (2da fecha)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Detalle del pedido / Observaciones
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Reposición extraordinaria de insumos o vacunas..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          {error && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-600 hover:bg-teal-700 text-white transition-colors disabled:opacity-50"
            >
              {saving ? 'Guardando...' : 'Guardar pedido'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
