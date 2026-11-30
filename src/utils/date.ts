const MONTHS_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const MONTHS_SHORT_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

const WEEKDAYS_ES = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
];

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function getTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

export function getCurrentPeriod(): string {
  return getTodayIso().slice(0, 7);
}

export function shiftPeriod(period: string, deltaMonths: number): string {
  const [yStr, mStr] = period.split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

export function getMonthLabelEs(period: string): string {
  const [yStr, mStr] = period.split('-');
  const mIdx = Math.max(0, Math.min(11, Number(mStr) - 1));
  return `${MONTHS_ES[mIdx]} ${yStr}`;
}

export function formatLongDateEs(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const weekday = WEEKDAYS_ES[dt.getDay()];
  return `${weekday}, ${d} de ${MONTHS_ES[m - 1].toLowerCase()} de ${y}`;
}

export function formatShortDateEs(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return `${pad2(d)} ${MONTHS_SHORT_ES[m - 1]}`;
}

export function formatDayWithWeekdayEs(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const weekday = WEEKDAYS_ES[dt.getDay()].slice(0, 3);
  return `${weekday} ${pad2(d)} ${MONTHS_SHORT_ES[m - 1]}`;
}

export interface CalendarCell {
  isoDate: string;
  dayNumber: number;
  inCurrentMonth: boolean;
}

export function getMonthGrid(period: string): CalendarCell[] {
  const [yStr, mStr] = period.split('-');
  const year = Number(yStr);
  const month0 = Number(mStr) - 1;
  const firstDay = new Date(year, month0, 1);
  // Monday = 0 ... Sunday = 6
  const startOffset = (firstDay.getDay() + 6) % 7;
  const startDate = new Date(year, month0, 1 - startOffset);

  const cells: CalendarCell[] = [];
  for (let i = 0; i < 42; i++) {
    const dt = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
    const isoDate = `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
    cells.push({
      isoDate,
      dayNumber: dt.getDate(),
      inCurrentMonth: dt.getMonth() === month0,
    });
  }
  return cells;
}

export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
}
