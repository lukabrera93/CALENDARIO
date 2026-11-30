import { useCallback, useEffect, useMemo, useState } from 'react';
import { Menu, Moon, Sun, Zap } from 'lucide-react';
import { AnalyticsView } from './components/AnalyticsView.tsx';
import { BackupsView } from './components/BackupsView.tsx';
import { CalendarView } from './components/CalendarView.tsx';
import { DistrictsView } from './components/DistrictsView.tsx';
import { ExcelImportModal } from './components/ExcelImportModal.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { TodayView } from './components/TodayView.tsx';
import { UrgentOrderModal } from './components/UrgentOrderModal.tsx';
import { WhatsAppView } from './components/WhatsAppView.tsx';
import type { ParsedExcelImportRow } from './utils/excelSchedule.ts';
import type {
  AnalyticsPayload,
  AnalyticsScope,
  BootstrapPayload,
  NavSection,
  PickupStatus,
} from './types.ts';
import { getCurrentPeriod, getTodayIso } from './utils/date.ts';

const SECTION_TITLES: Record<NavSection, string> = {
  today: 'Panel de Hoy',
  calendar: 'Calendario de Retiros',
  districts: 'Distritos, Servicios e Informes',
  whatsapp: 'Mensajes para WhatsApp',
  analytics: 'Progreso y Cumplimiento',
  backups: 'Respaldos Automáticos SQLite',
};

export default function App() {
  const [section, setSection] = useState<NavSection>('today');
  const [month, setMonth] = useState<string>(() => getCurrentPeriod());
  const [analyticsScope, setAnalyticsScope] = useState<AnalyticsScope>('all');
  const [today] = useState<string>(() => getTodayIso());
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [urgentOpen, setUrgentOpen] = useState(false);
  const [urgentDefaultDate, setUrgentDefaultDate] = useState(today);
  const [excelOpen, setExcelOpen] = useState(false);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('districal_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('districal_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const fetchBootstrap = useCallback(
    async (targetMonth: string) => {
      try {
        const res = await fetch(
          `/api/bootstrap?month=${encodeURIComponent(targetMonth)}&today=${encodeURIComponent(today)}`
        );
        if (!res.ok) throw new Error('Error al cargar los datos.');
        const payload = (await res.json()) as BootstrapPayload;
        setData(payload);
        setErrorMsg('');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Error de conexión.');
      } finally {
        setLoading(false);
      }
    },
    [today]
  );

  const fetchAnalytics = useCallback(
    async (targetMonth: string, targetScope: AnalyticsScope) => {
      const res = await fetch(
        `/api/analytics?month=${encodeURIComponent(targetMonth)}&scope=${encodeURIComponent(targetScope)}`
      );
      if (res.ok) {
        const payload = (await res.json()) as AnalyticsPayload;
        setAnalytics(payload);
      }
    },
    []
  );

  useEffect(() => {
    void fetchBootstrap(month);
  }, [month, fetchBootstrap]);

  useEffect(() => {
    if (section === 'analytics') {
      void fetchAnalytics(month, analyticsScope);
    }
  }, [section, month, analyticsScope, fetchAnalytics]);

  async function refreshAll() {
    await fetchBootstrap(month);
    if (section === 'analytics') {
      await fetchAnalytics(month, analyticsScope);
    }
  }

  async function handleToggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ theme: next }),
    }).catch(() => {});
  }

  async function handleUpdatePickupStatus(pickupId: number, status: PickupStatus) {
    await fetch(`/api/pickups/${pickupId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    await refreshAll();
  }

  async function handleReschedulePickup(pickupId: number, newDate: string) {
    await fetch(`/api/pickups/${pickupId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scheduled_date: newDate }),
    });
    await refreshAll();
  }

  async function handleDeletePickup(pickupId: number) {
    await fetch(`/api/pickups/${pickupId}`, { method: 'DELETE' });
    await refreshAll();
  }

  async function handleToggleReport(serviceId: number, currentSubmitted: number) {
    await fetch('/api/reports', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: serviceId,
        period: month,
        submitted: currentSubmitted === 1 ? 0 : 1,
      }),
    });
    await refreshAll();
  }

  async function handleUpdatePickupCycle(
    pickupId: number,
    cycleNumber: number,
    isUrgent: boolean
  ) {
    await fetch(`/api/pickups/${pickupId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cycle_number: cycleNumber, is_urgent: isUrgent }),
    });
    await refreshAll();
  }

  async function handleCreatePickup(payload: {
    service_id: number | null;
    custom_name: string;
    district_id: number | null;
    scheduled_date: string;
    notes: string;
    is_urgent: boolean;
    cycle_number?: number;
  }) {
    const res = await fetch('/api/pickups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        cycle_number: payload.cycle_number ?? (payload.is_urgent ? 2 : 1),
      }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || 'No se pudo guardar el pedido.');
    }
    await refreshAll();
  }

  async function handleGenerateMonth(period: string) {
    await fetch('/api/pickups/generate-month', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ month: period }),
    });
    await refreshAll();
  }

  async function handleClearCalendar(options: {
    scope: 'month' | 'all';
    month: string;
    includeReports: boolean;
  }) {
    const res = await fetch('/api/pickups/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scope: options.scope,
        month: options.month,
        include_reports: options.includeReports,
      }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || 'No se pudo limpiar el calendario.');
    }
    await refreshAll();
  }

  async function handleBulkExcelImport(
    rows: ParsedExcelImportRow[],
    replaceExisting: boolean
  ): Promise<{ created: number; updated: number }> {
    const res = await fetch('/api/pickups/import-bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rows, replace_existing: replaceExisting }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || 'No se pudo importar el archivo.');
    }
    const result = (await res.json()) as { created: number; updated: number };
    await refreshAll();
    return result;
  }

  async function handleCreateDistrict(payload: {
    name: string;
    color: string;
    description: string;
  }) {
    const res = await fetch('/api/districts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || 'Error al crear distrito.');
    }
    await refreshAll();
  }

  async function handleDeleteDistrict(id: number) {
    await fetch(`/api/districts/${id}`, { method: 'DELETE' });
    await refreshAll();
  }

  async function handleSaveService(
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
  ) {
    const res = await fetch(id ? `/api/services/${id}` : '/api/services', {
      method: id ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || 'Error al guardar servicio.');
    }
    await refreshAll();
  }

  async function handleDeleteService(id: number) {
    await fetch(`/api/services/${id}`, { method: 'DELETE' });
    await refreshAll();
  }

  async function handleSaveGreetings(upcoming: string, missed: string) {
    await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        whatsapp_greeting: upcoming,
        whatsapp_missed_greeting: missed,
      }),
    });
  }

  async function handleToggleAutoBackup(enabled: boolean) {
    await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ auto_backup: enabled ? 'true' : 'false' }),
    });
    await refreshAll();
  }

  async function handleCreateBackup() {
    await fetch('/api/backups', { method: 'POST' });
    await refreshAll();
  }

  async function handleRestoreBackup(filename: string) {
    await fetch(`/api/backups/${encodeURIComponent(filename)}/restore`, {
      method: 'POST',
    });
    await refreshAll();
  }

  const todayCount = useMemo(() => {
    if (!data) return 0;
    return data.pickups.filter((p) => p.scheduled_date === today && p.status !== 'delivered').length;
  }, [data, today]);

  const missedCount = useMemo(() => {
    if (!data) return 0;
    return data.pickups.filter(
      (p) =>
        p.status === 'missed' ||
        (p.scheduled_date < today && (p.status === 'scheduled' || p.status === 'arrived'))
    ).length;
  }, [data, today]);

  const reportsSubmittedCount = useMemo(() => {
    if (!data) return 0;
    const submittedIds = new Set(
      data.reports.filter((r) => r.submitted === 1).map((r) => r.service_id)
    );
    return data.services.filter((s) => s.active === 1 && submittedIds.has(s.id)).length;
  }, [data]);

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Sidebar
        activeSection={section}
        onSelectSection={setSection}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        todayCount={todayCount}
        missedCount={missedCount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 px-4 sm:px-6 lg:px-8 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-4 shrink-0 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menú"
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 dark:text-slate-500 hidden sm:inline">DistriCal</span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {SECTION_TITLES[section]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label="Cambiar tema claro u oscuro"
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setUrgentDefaultDate(today);
                setUrgentOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-teal-600 hover:bg-teal-700 text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Pedido urgente</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-7xl w-full mx-auto">
          {loading ? (
            <div className="space-y-4">
              <div className="h-8 w-64 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-24 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse"
                  />
                ))}
              </div>
              <div className="h-64 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
            </div>
          ) : errorMsg || !data ? (
            <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900 text-sm text-rose-700 dark:text-rose-300">
              {errorMsg || 'No se pudieron cargar los datos.'}
            </div>
          ) : (
            <>
              {section === 'today' && (
                <TodayView
                  today={today}
                  month={month}
                  pickups={data.pickups}
                  totalActiveServices={data.services.filter((s) => s.active === 1).length}
                  reportsSubmittedCount={reportsSubmittedCount}
                  onUpdateStatus={handleUpdatePickupStatus}
                  onToggleReport={handleToggleReport}
                  onOpenUrgent={(date) => {
                    setUrgentDefaultDate(date || today);
                    setUrgentOpen(true);
                  }}
                  onNavigate={setSection}
                />
              )}

              {section === 'calendar' && (
                <CalendarView
                  month={month}
                  today={today}
                  districts={data.districts}
                  pickups={data.pickups}
                  onChangeMonth={setMonth}
                  onGenerateMonth={handleGenerateMonth}
                  onUpdateStatus={handleUpdatePickupStatus}
                  onUpdateCycle={handleUpdatePickupCycle}
                  onReschedule={handleReschedulePickup}
                  onDeletePickup={handleDeletePickup}
                  onToggleReport={handleToggleReport}
                  onOpenUrgent={(date) => {
                    setUrgentDefaultDate(date);
                    setUrgentOpen(true);
                  }}
                  onShareCalendar={() => setSection('whatsapp')}
                  onOpenExcelImport={() => setExcelOpen(true)}
                  onClearCalendar={handleClearCalendar}
                />
              )}

              {section === 'districts' && (
                <DistrictsView
                  month={month}
                  districts={data.districts}
                  services={data.services}
                  reports={data.reports}
                  onCreateDistrict={handleCreateDistrict}
                  onDeleteDistrict={handleDeleteDistrict}
                  onSaveService={handleSaveService}
                  onDeleteService={handleDeleteService}
                  onToggleReport={handleToggleReport}
                />
              )}

              {section === 'whatsapp' && (
                <WhatsAppView
                  today={today}
                  month={month}
                  pickups={data.pickups}
                  districts={data.districts}
                  defaultGreeting={
                    data.settings.whatsapp_greeting ||
                    'Estimados encargados, les compartimos las fechas de retiro programadas por servicio y distrito:'
                  }
                  defaultMissedGreeting={
                    data.settings.whatsapp_missed_greeting ||
                    'Estimados encargados, les recordamos los servicios que aún tienen pendiente pasar por su retiro:'
                  }
                  onSaveGreetings={handleSaveGreetings}
                />
              )}

              {section === 'analytics' && (
                <AnalyticsView
                  month={month}
                  scope={analyticsScope}
                  analytics={analytics}
                  onChangeMonth={setMonth}
                  onChangeScope={setAnalyticsScope}
                />
              )}

              {section === 'backups' && (
                <BackupsView
                  backups={data.backups}
                  autoBackupEnabled={data.settings.auto_backup !== 'false'}
                  onToggleAutoBackup={handleToggleAutoBackup}
                  onCreateBackup={handleCreateBackup}
                  onRestoreBackup={handleRestoreBackup}
                />
              )}
            </>
          )}
        </main>

        <footer className="px-4 sm:px-6 lg:px-8 py-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2 max-w-7xl w-full mx-auto">
          <span>DistriCal — Gestión de Distritos y Servicios</span>
          <span>Desarrollado por Lucio Pastor Cabrera Olmedo</span>
        </footer>
      </div>

      {data && (
        <>
          <UrgentOrderModal
            key={`${urgentDefaultDate}-${urgentOpen ? 'open' : 'closed'}`}
            open={urgentOpen}
            defaultDate={urgentDefaultDate}
            districts={data.districts}
            services={data.services}
            onClose={() => setUrgentOpen(false)}
            onSubmit={handleCreatePickup}
          />
          <ExcelImportModal
            open={excelOpen}
            month={month}
            districts={data.districts}
            services={data.services}
            pickups={data.pickups}
            onClose={() => setExcelOpen(false)}
            onConfirmImport={handleBulkExcelImport}
          />
        </>
      )}
    </div>
  );
}
