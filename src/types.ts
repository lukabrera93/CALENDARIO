export type PickupStatus = 'scheduled' | 'arrived' | 'delivered' | 'missed';

export type NavSection =
  | 'today'
  | 'calendar'
  | 'districts'
  | 'whatsapp'
  | 'analytics'
  | 'backups';

export interface District {
  id: number;
  name: string;
  color: string;
  description: string;
  created_at: string;
}

export interface Service {
  id: number;
  name: string;
  district_id: number;
  district_name: string;
  district_color: string;
  contact_name: string;
  phone: string;
  pickup_day_1: number;
  pickup_day_2: number;
  active: number;
  notes: string;
  created_at: string;
}

export interface MonthlyReport {
  id: number;
  service_id: number;
  period: string;
  submitted: number;
  submitted_at: string | null;
  notes: string;
}

export interface Pickup {
  id: number;
  service_id: number | null;
  custom_name: string;
  service_name: string;
  contact_name: string | null;
  phone: string | null;
  district_id: number | null;
  district_name: string;
  district_color: string;
  scheduled_date: string;
  cycle_number: number;
  is_urgent: number;
  status: PickupStatus;
  arrived_at: string | null;
  delivered_at: string | null;
  notes: string;
  report_submitted: number;
  created_at: string;
  updated_at: string;
}

export interface BackupRecord {
  id: number;
  filename: string;
  trigger_type: 'auto' | 'manual' | 'startup' | string;
  size_bytes: number;
  created_at: string;
}

export interface AppSettings {
  theme?: 'light' | 'dark';
  auto_backup?: string;
  whatsapp_greeting?: string;
  whatsapp_missed_greeting?: string;
  [key: string]: string | undefined;
}

export interface BootstrapPayload {
  month: string;
  today: string;
  districts: District[];
  services: Service[];
  reports: MonthlyReport[];
  pickups: Pickup[];
  settings: AppSettings;
  backups: BackupRecord[];
}

export interface DistrictAnalyticsRow {
  id: number;
  name: string;
  color: string;
  active_services: number;
  reports_submitted: number;
  total_pickups: number;
  delivered_count: number;
  arrived_count: number;
  scheduled_count: number;
  missed_count: number;
  urgent_count: number;
}

export interface WeeklySeriesRow {
  week_label: string;
  total: number;
  delivered: number;
  arrived: number;
  scheduled: number;
  missed: number;
}

export interface ServiceComplianceRow {
  id: number;
  name: string;
  district_name: string;
  district_color: string;
  contact_name: string;
  report_submitted: number;
  submitted_at: string | null;
  total_pickups: number;
  delivered_count: number;
  missed_count: number;
}

export type AnalyticsScope = 'all' | 'first' | 'emergency';

export interface AnalyticsPayload {
  month: string;
  scope?: AnalyticsScope;
  byDistrict: DistrictAnalyticsRow[];
  weeklySeries: WeeklySeriesRow[];
  serviceSummary: ServiceComplianceRow[];
}
