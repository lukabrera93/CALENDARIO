import { useState, type ChangeEvent } from 'react';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import type { District, Pickup, Service } from '../types.ts';
import { getMonthLabelEs } from '../utils/date.ts';
import {
  downloadScheduleTemplateExcel,
  parseScheduleExcelFile,
  type ParsedExcelImportRow,
} from '../utils/excelSchedule.ts';

interface ExcelImportModalProps {
  open: boolean;
  month: string;
  districts: District[];
  services: Service[];
  pickups: Pickup[];
  onClose: () => void;
  onConfirmImport: (
    rows: ParsedExcelImportRow[],
    replaceExisting: boolean
  ) => Promise<{ created: number; updated: number }>;
}

export function ExcelImportModal({
  open,
  month,
  districts,
  services,
  pickups,
  onClose,
  onConfirmImport,
}: ExcelImportModalProps) {
  const [prefillMode, setPrefillMode] = useState<'suggested' | 'blank'>('suggested');
  const [fileName, setFileName] = useState('');
  const [parsedRows, setParsedRows] = useState<ParsedExcelImportRow[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [replaceExisting, setReplaceExisting] = useState(true);
  const [importing, setImporting] = useState(false);
  const [resultMsg, setResultMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  if (!open) return null;

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    setResultMsg('');
    setErrorMsg('');

    try {
      const parsed = await parseScheduleExcelFile(file, services, districts);
      setParsedRows(parsed.entries);
      setWarnings(parsed.warnings);
      if (parsed.entries.length === 0 && parsed.warnings.length === 0) {
        setErrorMsg('No se encontraron fechas válidas en la planilla.');
      }
    } catch {
      setErrorMsg('No se pudo leer el archivo. Asegúrate de subir un Excel (.xlsx, .xls) o CSV válido.');
    }
  }

  async function handleImport() {
    if (parsedRows.length === 0) return;
    setImporting(true);
    setErrorMsg('');
    try {
      const res = await onConfirmImport(parsedRows, replaceExisting);
      setResultMsg(
        `Calendario actualizado: ${res.created} retiros nuevos y ${res.updated} actualizados.`
      );
      setParsedRows([]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al importar la planilla.');
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="excel-modal-title"
        className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <div>
              <h2 id="excel-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Carga rápida de calendario por Excel
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Descarga la planilla con todos los distritos y servicios, coloca las fechas y vuelve a subirla.
              </p>
            </div>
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

        <div className="p-6 space-y-5 overflow-y-auto flex-1">
          {/* Paso 1: Descargar planilla */}
          <section className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  1. Descargar planilla Excel ({services.length} servicios)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Incluye columnas para Distrito, Servicio, 1er retiro y 2da fecha / Pedido de emergencia.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  downloadScheduleTemplateExcel(month, services, pickups, prefillMode)
                }
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Descargar planilla (.xlsx)</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-300">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="prefillMode"
                  checked={prefillMode === 'suggested'}
                  onChange={() => setPrefillMode('suggested')}
                  className="accent-teal-600"
                />
                <span>Prellenar fechas sugeridas de {getMonthLabelEs(month)}</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="prefillMode"
                  checked={prefillMode === 'blank'}
                  onChange={() => setPrefillMode('blank')}
                  className="accent-teal-600"
                />
                <span>Descargar columnas de fecha en blanco</span>
              </label>
            </div>
          </section>

          {/* Paso 2: Subir planilla */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              2. Alzar planilla editada para actualizar el calendario
            </h3>

            <label className="flex flex-col items-center justify-center p-6 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-teal-500 dark:hover:border-teal-500 bg-white dark:bg-slate-950/30 cursor-pointer transition-colors">
              <Upload className="w-6 h-6 text-teal-600 dark:text-teal-400 mb-2" />
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {fileName ? `Archivo cargado: ${fileName}` : 'Haz clic para seleccionar tu archivo Excel (.xlsx, .xls, .csv)'}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Acepta fechas en formato DD/MM/AAAA o AAAA-MM-DD
              </span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            {warnings.length > 0 && (
              <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-300 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>Observaciones detectadas ({warnings.length})</span>
                </div>
                <ul className="list-disc pl-5 space-y-0.5">
                  {warnings.slice(0, 5).map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {errorMsg && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{errorMsg}</p>
            )}

            {resultMsg && (
              <div className="flex items-center gap-2 p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-xs font-medium text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{resultMsg}</span>
              </div>
            )}

            {parsedRows.length > 0 && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Vista previa lista para importar: {parsedRows.length} fechas detectadas
                  </span>
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={replaceExisting}
                      onChange={(e) => setReplaceExisting(e.target.checked)}
                      className="w-4 h-4 accent-teal-600"
                    />
                    <span>Actualizar fechas pendientes si ya existen ese mes</span>
                  </label>
                </div>

                <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                        <th className="py-2 px-3">Distrito</th>
                        <th className="py-2 px-3">Servicio</th>
                        <th className="py-2 px-3">Fecha</th>
                        <th className="py-2 px-3">Tipo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {parsedRows.slice(0, 50).map((r, i) => (
                        <tr key={`${r.service_name}-${r.scheduled_date}-${i}`}>
                          <td className="py-1.5 px-3 text-slate-600 dark:text-slate-400">
                            {r.district_name}
                          </td>
                          <td className="py-1.5 px-3 font-medium text-slate-900 dark:text-slate-100">
                            {r.service_name}
                          </td>
                          <td className="py-1.5 px-3 font-mono tabular-nums">
                            {r.scheduled_date}
                          </td>
                          <td className="py-1.5 px-3">
                            {r.is_urgent
                              ? 'Pedido de emergencia'
                              : r.cycle_number === 2
                              ? '2do retiro'
                              : '1er retiro'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {parsedRows.length > 50 && (
                    <div className="p-2 text-center text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/40">
                      Mostrando 50 de {parsedRows.length} registros...
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
          >
            Cerrar
          </button>
          <button
            type="button"
            onClick={handleImport}
            disabled={parsedRows.length === 0 || importing}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-teal-600 hover:bg-teal-700 text-white disabled:opacity-50"
          >
            {importing ? 'Cargando al calendario...' : `Actualizar calendario (${parsedRows.length})`}
          </button>
        </div>
      </div>
    </div>
  );
}
