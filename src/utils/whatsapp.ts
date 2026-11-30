import type { Pickup } from '../types.ts';
import { formatDayWithWeekdayEs } from './date.ts';

export type SecondDateLabel = 'Pedido de emergencia' | '2do retiro';

export function getCycleDisplayLabel(
  pickup: Pickup,
  secondDateLabel: SecondDateLabel = 'Pedido de emergencia'
): string {
  if (pickup.is_urgent === 1) return 'Pedido de emergencia';
  if (pickup.cycle_number === 2) return secondDateLabel;
  return '1er retiro';
}

export function buildDistrictGroupedCalendarMessage(
  pickups: Pickup[],
  greeting: string,
  secondDateLabel: SecondDateLabel = 'Pedido de emergencia',
  periodTitle?: string
): string {
  if (pickups.length === 0) {
    return 'No hay retiros programados seleccionados en este momento.';
  }

  const header =
    greeting.trim() ||
    'Estimados encargados, les compartimos el calendario de retiros separado por distrito:';

  // Group pickups by district_name preserving alphabetical district order
  const groups = new Map<string, Pickup[]>();
  const sorted = [...pickups].sort((a, b) => {
    const dCmp = a.district_name.localeCompare(b.district_name, 'es');
    if (dCmp !== 0) return dCmp;
    const dateCmp = a.scheduled_date.localeCompare(b.scheduled_date);
    if (dateCmp !== 0) return dateCmp;
    return a.service_name.localeCompare(b.service_name, 'es');
  });

  for (const p of sorted) {
    const list = groups.get(p.district_name) || [];
    list.push(p);
    groups.set(p.district_name, list);
  }

  const blocks: string[] = [];
  for (const [districtName, items] of groups.entries()) {
    const itemLines = items.map((p) => {
      const dateLabel = formatDayWithWeekdayEs(p.scheduled_date);
      const cycleText = getCycleDisplayLabel(p, secondDateLabel);
      return `  • ${p.service_name} — *${dateLabel}* (${cycleText})`;
    });
    blocks.push(`*DISTRITO: ${districtName}*\n${itemLines.join('\n')}`);
  }

  const titlePrefix = periodTitle ? `*${periodTitle.toUpperCase()}*\n\n` : '';
  return `${titlePrefix}${header}\n\n${blocks.join('\n\n')}\n\nPor favor confirmar recepción y asistencia en la fecha correspondiente.`;
}

export function buildUpcomingWhatsAppMessage(
  pickups: Pickup[],
  greeting: string,
  secondDateLabel: SecondDateLabel = 'Pedido de emergencia'
): string {
  if (pickups.length === 0) {
    return 'No hay retiros programados seleccionados en este momento.';
  }

  const header =
    greeting.trim() ||
    'Estimados encargados, les compartimos las fechas de retiro programadas por servicio y distrito:';
  const lines = pickups.map((p, idx) => {
    const dateLabel = formatDayWithWeekdayEs(p.scheduled_date);
    const cycleText = getCycleDisplayLabel(p, secondDateLabel);
    return `${idx + 1}. *${p.service_name}* (${p.district_name}) — ${dateLabel} · ${cycleText}`;
  });

  return `${header}\n\n${lines.join('\n')}\n\nPor favor confirmar recepción y asistencia en la fecha indicada.`;
}

export function buildPendingWhatsAppMessage(
  pickups: Pickup[],
  greeting: string
): string {
  if (pickups.length === 0) {
    return 'No hay servicios pendientes por pasar en este momento.';
  }

  const header =
    greeting.trim() ||
    'Estimados encargados, les recordamos los servicios que aún tienen pendiente pasar por su retiro:';

  const lines = pickups.map((p, idx) => {
    const dateLabel = formatDayWithWeekdayEs(p.scheduled_date);
    const statusLabel = p.status === 'missed' ? 'No pasó en fecha' : 'Pendiente de retiro';
    const reportNote = p.report_submitted === 0 && p.service_id ? ' · Falta informe' : '';
    return `${idx + 1}. *${p.service_name}* (${p.district_name}) — Programado: ${dateLabel} [${statusLabel}${reportNote}]`;
  });

  return `${header}\n\n${lines.join('\n')}\n\nAgradecemos nos indiquen cuándo pasarán a retirar o si requieren reprogramar fecha.`;
}

export function buildSafeWhatsAppUrl(message: string, phone?: string | null): string {
  const digits = (phone || '').replace(/\D/g, '');
  const encoded = encodeURIComponent(message);
  if (digits.length >= 8) {
    return `https://wa.me/${digits}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}
