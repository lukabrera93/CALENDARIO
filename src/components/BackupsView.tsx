import { useState } from 'react';
import { CheckCircle2, Database, Download, Monitor, RotateCcw, ShieldCheck } from 'lucide-react';
import type { BackupRecord } from '../types.ts';

interface BackupsViewProps {
  backups: BackupRecord[];
  autoBackupEnabled: boolean;
  onToggleAutoBackup: (enabled: boolean) => Promise<void>;
  onCreateBackup: () => Promise<void>;
  onRestoreBackup: (filename: string) => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function BackupsView({
  backups,
  autoBackupEnabled,
  onToggleAutoBackup,
  onCreateBackup,
  onRestoreBackup,
}: BackupsViewProps) {
  const [creating, setCreating] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [includeCurrentData, setIncludeCurrentData] = useState(false);
  const [downloadingPkg, setDownloadingPkg] = useState(false);
  const [pkgError, setPkgError] = useState('');

  async function handleDownloadWindowsPackage() {
    setDownloadingPkg(true);
    setPkgError('');
    try {
      const qs = includeCurrentData ? '?includeData=1' : '';
      const res = await fetch(`/api/export/windows-package${qs}`);
      if (!res.ok) {
        throw new Error('No se pudo generar el archivo comprimido.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'DistriCal-Windows-Installer-Kit.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setPkgError(err instanceof Error ? err.message : 'Error al descargar el paquete.');
    } finally {
      setDownloadingPkg(false);
    }
  }

  async function handleManualBackup() {
    setCreating(true);
    setFeedback('');
    try {
      await onCreateBackup();
      setFeedback('Respaldo SQLite creado correctamente en el almacenamiento local.');
    } finally {
      setCreating(false);
    }
  }

  async function handleConfirmRestore() {
    if (!confirmRestore) return;
    setRestoring(true);
    try {
      await onRestoreBackup(confirmRestore);
      setConfirmRestore(null);
      setFeedback('Base de datos restaurada correctamente desde el respaldo seleccionado.');
    } finally {
      setRestoring(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Paquete instalador para Windows (.exe) */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Monitor className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Instalador de escritorio para Windows (.exe)
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Descarga el proyecto completo con la configuración de Electron y el generador automático del instalador <span className="font-mono">DistriCal-Setup-1.0.0.exe</span>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={includeCurrentData}
                onChange={(e) => setIncludeCurrentData(e.target.checked)}
                className="w-4 h-4 accent-teal-600"
              />
              <span>Incluir datos actuales</span>
            </label>

            <button
              type="button"
              onClick={handleDownloadWindowsPackage}
              disabled={downloadingPkg}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-teal-600 hover:bg-slate-800 dark:hover:bg-teal-700 text-white transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {downloadingPkg ? 'Empaquetando .zip...' : 'Descargar paquete Windows (.zip)'}
              </span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
          <div>
            <span className="font-semibold text-slate-800 dark:text-slate-200">1. Descomprimir:</span>{' '}
            Extrae el archivo <span className="font-mono">.zip</span> en una carpeta de tu PC Windows (ej. <span className="font-mono">C:\DistriCal</span>).
          </div>
          <div>
            <span className="font-semibold text-slate-800 dark:text-slate-200">2. Generar el .exe:</span>{' '}
            Haz doble clic en <span className="font-mono">GENERAR_INSTALADOR_WINDOWS.bat</span> (requiere Node.js LTS).
          </div>
          <div>
            <span className="font-semibold text-slate-800 dark:text-slate-200">3. Instalar:</span>{' '}
            Ejecuta <span className="font-mono">release\DistriCal-Setup-1.0.0.exe</span> para instalarlo con acceso directo.
          </div>
        </div>

        {pkgError && (
          <div className="text-xs text-rose-700 dark:text-rose-400 font-medium">{pkgError}</div>
        )}
      </section>

      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Respaldos automáticos en SQLite local
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Cada modificación guarda automáticamente una copia de seguridad en la base local SQLite (últimos 25 respaldos).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={autoBackupEnabled}
              onChange={(e) => onToggleAutoBackup(e.target.checked)}
              className="w-4 h-4 accent-teal-600"
            />
            <span>Respaldo automático</span>
          </label>

          <button
            type="button"
            onClick={handleManualBackup}
            disabled={creating}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-teal-600 hover:bg-teal-700 text-white transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <Database className="w-3.5 h-3.5" />
            <span>{creating ? 'Creando...' : 'Crear respaldo ahora'}</span>
          </button>
        </div>
      </section>

      {feedback && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-xs font-medium text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Historial de copias de seguridad ({backups.length})
          </h3>
        </div>

        {backups.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Aún no hay respaldos registrados.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/40 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-5">Archivo SQLite</th>
                  <th className="py-3 px-4">Origen</th>
                  <th className="py-3 px-4">Fecha y hora</th>
                  <th className="py-3 px-4 text-right">Tamaño</th>
                  <th className="py-3 px-5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {backups.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-5 font-mono text-slate-900 dark:text-slate-100">
                      {b.filename}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                      {b.trigger_type === 'manual'
                        ? 'Manual'
                        : b.trigger_type === 'startup'
                        ? 'Inicio del sistema'
                        : 'Automático'}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {b.created_at}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatBytes(b.size_bytes)}
                    </td>
                    <td className="py-3 px-5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <a
                          href={`/api/backups/${encodeURIComponent(b.filename)}/download`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Download className="w-3 h-3" />
                          <span>Descargar</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => setConfirmRestore(b.filename)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Restaurar</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {confirmRestore && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Confirmar restauración de base de datos
            </h3>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Se restaurará la base de datos SQLite desde <span className="font-mono">{confirmRestore}</span>. Antes de reemplazarla se guardará un respaldo automático de seguridad del estado actual.
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmRestore(null)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmRestore}
                disabled={restoring}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-50"
              >
                {restoring ? 'Restaurando...' : 'Sí, restaurar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
