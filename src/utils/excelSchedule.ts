import * as XLSX from 'xlsx';
import type { District, Pickup, Service } from '../types.ts';
import { pad2 } from './date.ts';

export interface ParsedExcelImportRow {
  service_id: number | null;
  custom_name: string;
  district_id: number | null;
  district_name: string;
  service_name: string;
  scheduled_date: string;
  cycle_number: 1 | 2;
  is_urgent: boolean;
  notes: string;
}

export interface ParsedExcelResult {
  entries: ParsedExcelImportRow[];
  warnings: string[];
}

function clampDay(year: number, month0: number, day: number): string {
  const last = new Date(year, month0 + 1, 0).getDate();
  const safe = Math.max(1, Math.min(day, last));
  return `${year}-${pad2(month0 + 1)}-${pad2(safe)}`;
}

export function downloadScheduleTemplateExcel(
  month: string,
  services: Service[],
  pickups: Pickup[],
  prefillMode: 'suggested' | 'blank' = 'suggested'
): void {
  const [yStr, mStr] = month.split('-');
  const year = Number(yStr);
  const month0 = Number(mStr) - 1;

  const existingByServiceCycle = new Map<string, Pickup>();
  for (const p of pickups) {
    if (p.service_id && p.scheduled_date.startsWith(month)) {
      const key = `${p.service_id}:${p.cycle_number === 2 || p.is_urgent === 1 ? 2 : 1}`;
      if (!existingByServiceCycle.has(key)) {
        existingByServiceCycle.set(key, p);
      }
    }
  }

  const sheetRows = services.map((s) => {
    const p1 = existingByServiceCycle.get(`${s.id}:1`);
    const p2 = existingByServiceCycle.get(`${s.id}:2`);

    let date1 = '';
    let date2 = '';
    let secondType = 'Pedido de emergencia';
    let notes = s.notes || '';

    if (prefillMode === 'suggested') {
      date1 = p1 ? p1.scheduled_date : clampDay(year, month0, s.pickup_day_1);
      date2 = p2 ? p2.scheduled_date : clampDay(year, month0, s.pickup_day_2);
      secondType = p2 && p2.is_urgent === 0 ? '2do retiro' : 'Pedido de emergencia';
      if (p1?.notes) notes = p1.notes;
    } else if (p1 || p2) {
      date1 = p1 ? p1.scheduled_date : '';
      date2 = p2 ? p2.scheduled_date : '';
      secondType = p2 && p2.is_urgent === 0 ? '2do retiro' : 'Pedido de emergencia';
    }

    return {
      DISTRITO: s.district_name,
      SERVICIO: s.name,
      FECHA_1ER_RETIRO: date1,
      FECHA_2DA_EMERGENCIA: date2,
      TIPO_2DA_FECHA: secondType,
      NOTAS: notes,
    };
  });

  const ws = XLSX.utils.json_to_sheet(sheetRows);
  ws['!cols'] = [
    { wch: 22 },
    { wch: 28 },
    { wch: 20 },
    { wch: 22 },
    { wch: 24 },
    { wch: 30 },
  ];

  const instructions = [
    { CAMPO: 'DISTRITO', DESCRIPCION: 'Nombre del distrito (no modificar para mantener la vinculación).' },
    { CAMPO: 'SERVICIO', DESCRIPCION: 'Nombre del servicio registrado.' },
    { CAMPO: 'FECHA_1ER_RETIRO', DESCRIPCION: 'Fecha del 1er retiro en formato AAAA-MM-DD (ej. 2026-12-05) o DD/MM/AAAA (ej. 05/12/2026).' },
    { CAMPO: 'FECHA_2DA_EMERGENCIA', DESCRIPCION: 'Segunda fecha del mes o pedido de emergencia. Déjala vacía si no aplica.' },
    { CAMPO: 'TIPO_2DA_FECHA', DESCRIPCION: 'Escribe "Pedido de emergencia" o "2do retiro".' },
    { CAMPO: 'NOTAS', DESCRIPCION: 'Observaciones opcionales para el calendario.' },
  ];
  const wsHelp = XLSX.utils.json_to_sheet(instructions);
  wsHelp['!cols'] = [{ wch: 24 }, { wch: 76 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Calendario');
  XLSX.utils.book_append_sheet(wb, wsHelp, 'Instrucciones');

  XLSX.writeFile(wb, `planilla-retiros-${month}.xlsx`);
}

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

function parseExcelDateValue(val: unknown): string | null {
  if (val === null || val === undefined || val === '') return null;

  if (typeof val === 'number' && Number.isFinite(val)) {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`;
    }
    return null;
  }

  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return `${val.getFullYear()}-${pad2(val.getMonth() + 1)}-${pad2(val.getDate())}`;
  }

  const str = String(val).trim();
  if (!str) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(str);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/.exec(str);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    let y = Number(dmyMatch[3]);
    if (y < 100) y += 2000;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }

  return null;
}

function getColumnValue(row: Record<string, unknown>, candidates: string[]): unknown {
  const normalizedKeys = new Map<string, unknown>();
  for (const [k, v] of Object.entries(row)) {
    normalizedKeys.set(
      k
        .trim()
        .toUpperCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, '_'),
      v
    );
  }
  for (const c of candidates) {
    if (normalizedKeys.has(c)) {
      return normalizedKeys.get(c);
    }
  }
  return undefined;
}

export async function parseScheduleExcelFile(
  file: File,
  services: Service[],
  districts: District[]
): Promise<ParsedExcelResult> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array', raw: true });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) {
    return { entries: [], warnings: ['El archivo Excel está vacío.'] };
  }

  const ws = wb.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });

  const serviceByName = new Map<string, Service>();
  for (const s of services) {
    serviceByName.set(normalizeText(s.name), s);
  }
  const districtByName = new Map<string, District>();
  for (const d of districts) {
    districtByName.set(normalizeText(d.name), d);
  }

  const entries: ParsedExcelImportRow[] = [];
  const warnings: string[] = [];

  rawRows.forEach((row, index) => {
    const rowNum = index + 2;
    const rawDist = getColumnValue(row, ['DISTRITO']);
    const rawSvc = getColumnValue(row, ['SERVICIO']);
    const rawDate1 = getColumnValue(row, [
      'FECHA_1ER_RETIRO',
      '1ER_RETIRO',
      'FECHA_1',
      'FECHA_RETIRO_1',
      'FECHA',
    ]);
    const rawDate2 = getColumnValue(row, [
      'FECHA_2DA_EMERGENCIA',
      'FECHA_2DO_RETIRO',
      '2DO_RETIRO',
      'FECHA_2',
      'PEDIDO_EMERGENCIA',
    ]);
    const rawType2 = getColumnValue(row, ['TIPO_2DA_FECHA', 'TIPO_2', 'TIPO']);
    const rawNotes = getColumnValue(row, ['NOTAS', 'OBSERVACIONES', 'DETALLE']);

    const svcKey = normalizeText(rawSvc);
    const distKey = normalizeText(rawDist);
    if (!svcKey && !rawDate1 && !rawDate2) return;

    const matchedService = serviceByName.get(svcKey);
    const matchedDistrict = matchedService
      ? districts.find((d) => d.id === matchedService.district_id)
      : districtByName.get(distKey);

    if (!matchedService && !svcKey) {
      warnings.push(`Fila ${rowNum}: falta el nombre del servicio.`);
      return;
    }

    const d1 = parseExcelDateValue(rawDate1);
    const d2 = parseExcelDateValue(rawDate2);

    if (rawDate1 && !d1) {
      warnings.push(`Fila ${rowNum} (${svcKey}): fecha inválida en 1er retiro ("${String(rawDate1)}").`);
    }
    if (rawDate2 && !d2) {
      warnings.push(`Fila ${rowNum} (${svcKey}): fecha inválida en 2da fecha ("${String(rawDate2)}").`);
    }

    const notes = typeof rawNotes === 'string' ? rawNotes.trim() : String(rawNotes ?? '').trim();
    const type2Str = normalizeText(rawType2);
    const secondIsUrgent = !type2Str.includes('2DO') && !type2Str.includes('SEGUNDO');

    if (d1) {
      entries.push({
        service_id: matchedService ? matchedService.id : null,
        custom_name: matchedService ? '' : String(rawSvc).trim(),
        district_id: matchedDistrict ? matchedDistrict.id : null,
        district_name: matchedDistrict ? matchedDistrict.name : String(rawDist || 'Sin distrito').trim(),
        service_name: matchedService ? matchedService.name : String(rawSvc).trim(),
        scheduled_date: d1,
        cycle_number: 1,
        is_urgent: false,
        notes,
      });
    }

    if (d2) {
      entries.push({
        service_id: matchedService ? matchedService.id : null,
        custom_name: matchedService ? '' : String(rawSvc).trim(),
        district_id: matchedDistrict ? matchedDistrict.id : null,
        district_name: matchedDistrict ? matchedDistrict.name : String(rawDist || 'Sin distrito').trim(),
        service_name: matchedService ? matchedService.name : String(rawSvc).trim(),
        scheduled_date: d2,
        cycle_number: 2,
        is_urgent: secondIsUrgent,
        notes,
      });
    }
  });

  return { entries, warnings };
}
