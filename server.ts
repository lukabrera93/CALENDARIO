import express from 'express';
import JSZip from 'jszip';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import {
  clampDayToMonth,
  closeDatabase,
  createBackup,
  getDb,
  initDatabase,
  resolveSafeBackupPath,
  restoreBackup,
  scheduleAutoBackup,
  seedIfEmpty,
} from './server/db.ts';

const VALID_STATUSES = new Set(['scheduled', 'arrived', 'delivered', 'missed']);

function isIsoDate(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

function isPeriod(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}$/.test(val);
}

function isHexColor(val: unknown): val is string {
  return typeof val === 'string' && /^#[0-9A-Fa-f]{6}$/.test(val);
}

function currentIsoToday(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function currentPeriod(): string {
  return currentIsoToday().slice(0, 7);
}

function nowLocalStamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function collectFilesSafely(
  rootDir: string,
  subDir: string,
  zip: JSZip,
  zipPrefix: string
): void {
  const baseAbs = path.resolve(rootDir, subDir);
  if (!fs.existsSync(baseAbs)) return;
  const baseWithSep = baseAbs + path.sep;

  const walk = (currentDir: string) => {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const absPath = path.resolve(currentDir, entry.name);
      if (!absPath.startsWith(baseWithSep)) continue;

      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '.git') continue;
        walk(absPath);
      } else if (entry.isFile()) {
        const rel = path.relative(baseAbs, absPath).split(path.sep).join('/');
        zip.file(`${zipPrefix}/${rel}`, fs.readFileSync(absPath));
      }
    }
  };

  walk(baseAbs);
}

export async function startServer() {
  await initDatabase();
  seedIfEmpty();

  const dbInit = getDb();
  const backupCount = dbInit.prepare('SELECT COUNT(*) as total FROM backups').get() as { total: number };
  if (backupCount.total === 0) {
    await createBackup('startup');
  }

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/bootstrap', (req, res) => {
    const db = getDb();
    const month = isPeriod(req.query.month) ? req.query.month : currentPeriod();
    const today = isIsoDate(req.query.today) ? req.query.today : currentIsoToday();

    const districts = db.prepare('SELECT * FROM districts ORDER BY name ASC').all();
    const services = db
      .prepare(
        `SELECT s.*, d.name AS district_name, d.color AS district_color
         FROM services s
         JOIN districts d ON d.id = s.district_id
         ORDER BY d.name ASC, s.name ASC`
      )
      .all();

    const reports = db
      .prepare('SELECT * FROM monthly_reports WHERE period = ?')
      .all(month);

    const pickups = db
      .prepare(
        `SELECT p.*,
                COALESCE(s.name, p.custom_name) AS service_name,
                s.contact_name AS contact_name,
                s.phone AS phone,
                COALESCE(d.name, sd.name, 'Sin distrito') AS district_name,
                COALESCE(d.color, sd.color, '#64748B') AS district_color,
                COALESCE(mr.submitted, 0) AS report_submitted
         FROM pickups p
         LEFT JOIN services s ON s.id = p.service_id
         LEFT JOIN districts d ON d.id = p.district_id
         LEFT JOIN districts sd ON sd.id = s.district_id
         LEFT JOIN monthly_reports mr ON mr.service_id = p.service_id AND mr.period = substr(p.scheduled_date, 1, 7)
         WHERE substr(p.scheduled_date, 1, 7) = ?
            OR p.scheduled_date = ?
            OR (p.status IN ('missed', 'scheduled', 'arrived') AND p.scheduled_date < ?)
         ORDER BY p.scheduled_date ASC, p.is_urgent DESC, district_name ASC, service_name ASC`
      )
      .all(month, today, today);

    const settingsRows = db.prepare('SELECT key, value FROM app_settings').all() as Array<{
      key: string;
      value: string;
    }>;
    const settings: Record<string, string> = {};
    for (const row of settingsRows) {
      settings[row.key] = row.value;
    }

    const backups = db.prepare('SELECT * FROM backups ORDER BY id DESC LIMIT 25').all();

    res.json({
      month,
      today,
      districts,
      services,
      reports,
      pickups,
      settings,
      backups,
    });
  });

  // --- DISTRICTS (Parent geographical groups) ---
  app.post('/api/districts', (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().toUpperCase() : '';
    const color = isHexColor(req.body?.color) ? req.body.color : '#0D9488';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';

    if (!name || name.length > 80) {
      res.status(400).json({ error: 'El nombre del distrito es obligatorio (máx. 80 caracteres).' });
      return;
    }

    try {
      const db = getDb();
      const result = db
        .prepare('INSERT INTO districts (name, color, description) VALUES (?, ?, ?)')
        .run(name, color, description);
      const created = db.prepare('SELECT * FROM districts WHERE id = ?').get(result.lastInsertRowid);
      scheduleAutoBackup();
      res.status(201).json(created);
    } catch {
      res.status(409).json({ error: 'Ya existe un distrito con ese nombre.' });
    }
  });

  app.delete('/api/districts/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const db = getDb();
    const inUse = db.prepare('SELECT COUNT(*) as total FROM services WHERE district_id = ?').get(id) as { total: number };
    if (inUse.total > 0) {
      res.status(409).json({ error: 'No puedes eliminar un distrito que tiene servicios asignados.' });
      return;
    }
    db.prepare('DELETE FROM districts WHERE id = ?').run(id);
    scheduleAutoBackup();
    res.json({ deleted: true });
  });

  // --- SERVICES (Health units / facilities within each District) ---
  app.post('/api/services', (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const districtId = Number(req.body?.district_id);
    const contactName = typeof req.body?.contact_name === 'string' ? req.body.contact_name.trim() : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const day1 = Number(req.body?.pickup_day_1 ?? 5);
    const day2 = Number(req.body?.pickup_day_2 ?? 20);
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';
    const scheduleForMonth = isPeriod(req.body?.schedule_month) ? req.body.schedule_month : null;

    if (!name || !Number.isInteger(districtId) || districtId <= 0) {
      res.status(400).json({ error: 'Nombre del servicio y distrito son obligatorios.' });
      return;
    }
    if (!Number.isInteger(day1) || day1 < 1 || day1 > 31 || !Number.isInteger(day2) || day2 < 1 || day2 > 31) {
      res.status(400).json({ error: 'Los días de retiro deben estar entre 1 y 31.' });
      return;
    }

    const db = getDb();
    const dist = db.prepare('SELECT id FROM districts WHERE id = ?').get(districtId);
    if (!dist) {
      res.status(404).json({ error: 'El distrito seleccionado no existe.' });
      return;
    }

    const tx = db.transaction(() => {
      const result = db
        .prepare(
          'INSERT INTO services (name, district_id, contact_name, phone, pickup_day_1, pickup_day_2, active, notes) VALUES (?, ?, ?, ?, ?, ?, 1, ?)'
        )
        .run(name, districtId, contactName, phone, day1, day2, notes);
      const serviceId = Number(result.lastInsertRowid);

      if (scheduleForMonth) {
        const [yStr, mStr] = scheduleForMonth.split('-');
        const y = Number(yStr);
        const m0 = Number(mStr) - 1;
        const d1Date = clampDayToMonth(y, m0, day1);
        const d2Date = clampDayToMonth(y, m0, day2);

        const insPickup = db.prepare(
          'INSERT INTO pickups (service_id, district_id, scheduled_date, cycle_number, is_urgent, status, notes) VALUES (?, ?, ?, ?, 0, ?, ?)'
        );
        insPickup.run(serviceId, districtId, d1Date, 1, 'scheduled', '1er retiro mensual');
        if (d2Date !== d1Date) {
          insPickup.run(serviceId, districtId, d2Date, 2, 'scheduled', '2do retiro mensual');
        }
      }
      return serviceId;
    });

    const newId = tx();
    const created = db.prepare('SELECT * FROM services WHERE id = ?').get(newId);
    scheduleAutoBackup();
    res.status(201).json(created);
  });

  app.patch('/api/services/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const db = getDb();
    const existing = db.prepare('SELECT * FROM services WHERE id = ?').get(id) as
      | {
          id: number;
          name: string;
          district_id: number;
          contact_name: string;
          phone: string;
          pickup_day_1: number;
          pickup_day_2: number;
          active: number;
          notes: string;
        }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Servicio no encontrado.' });
      return;
    }

    const name = typeof req.body?.name === 'string' && req.body.name.trim() ? req.body.name.trim() : existing.name;
    const districtId = req.body?.district_id !== undefined ? Number(req.body.district_id) : existing.district_id;
    const contactName = typeof req.body?.contact_name === 'string' ? req.body.contact_name.trim() : existing.contact_name;
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : existing.phone;
    const day1 = req.body?.pickup_day_1 !== undefined ? Number(req.body.pickup_day_1) : existing.pickup_day_1;
    const day2 = req.body?.pickup_day_2 !== undefined ? Number(req.body.pickup_day_2) : existing.pickup_day_2;
    const active = req.body?.active !== undefined ? (req.body.active ? 1 : 0) : existing.active;
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : existing.notes;

    if (!Number.isInteger(day1) || day1 < 1 || day1 > 31 || !Number.isInteger(day2) || day2 < 1 || day2 > 31) {
      res.status(400).json({ error: 'Los días de retiro deben estar entre 1 y 31.' });
      return;
    }

    db.prepare(
      'UPDATE services SET name = ?, district_id = ?, contact_name = ?, phone = ?, pickup_day_1 = ?, pickup_day_2 = ?, active = ?, notes = ? WHERE id = ?'
    ).run(name, districtId, contactName, phone, day1, day2, active, notes, id);

    const updated = db.prepare('SELECT * FROM services WHERE id = ?').get(id);
    scheduleAutoBackup();
    res.json(updated);
  });

  app.delete('/api/services/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const db = getDb();
    db.prepare('DELETE FROM services WHERE id = ?').run(id);
    scheduleAutoBackup();
    res.json({ deleted: true });
  });

  // --- MONTHLY REPORTS (per Service & Period) ---
  app.put('/api/reports', (req, res) => {
    const serviceId = Number(req.body?.service_id);
    const period = req.body?.period;
    const submitted = Boolean(req.body?.submitted) ? 1 : 0;
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';

    if (!Number.isInteger(serviceId) || serviceId <= 0 || !isPeriod(period)) {
      res.status(400).json({ error: 'Servicio y período (YYYY-MM) son obligatorios.' });
      return;
    }

    const db = getDb();
    const submittedAt = submitted ? nowLocalStamp() : null;
    db.prepare(
      `INSERT INTO monthly_reports (service_id, period, submitted, submitted_at, notes)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(service_id, period)
       DO UPDATE SET submitted = excluded.submitted,
                     submitted_at = COALESCE(excluded.submitted_at, monthly_reports.submitted_at),
                     notes = excluded.notes`
    ).run(serviceId, period, submitted, submittedAt, notes);

    if (!submitted) {
      db.prepare('UPDATE monthly_reports SET submitted_at = NULL WHERE service_id = ? AND period = ?').run(serviceId, period);
    }

    const row = db
      .prepare('SELECT * FROM monthly_reports WHERE service_id = ? AND period = ?')
      .get(serviceId, period);
    scheduleAutoBackup();
    res.json(row);
  });

  // --- PICKUPS ---
  app.post('/api/pickups', (req, res) => {
    const serviceId = req.body?.service_id ? Number(req.body.service_id) : null;
    const customName = typeof req.body?.custom_name === 'string' ? req.body.custom_name.trim() : '';
    const districtId = req.body?.district_id ? Number(req.body.district_id) : null;
    const scheduledDate = req.body?.scheduled_date;
    const cycleNumber = Number(req.body?.cycle_number ?? 0);
    const isUrgent = req.body?.is_urgent ? 1 : 0;
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';

    if (!isIsoDate(scheduledDate)) {
      res.status(400).json({ error: 'La fecha de retiro debe tener formato YYYY-MM-DD.' });
      return;
    }
    if (!serviceId && !customName) {
      res.status(400).json({ error: 'Debes elegir un servicio o indicar un destinatario.' });
      return;
    }

    const db = getDb();
    let resolvedDistrictId = districtId;
    if (serviceId && !resolvedDistrictId) {
      const svc = db.prepare('SELECT district_id FROM services WHERE id = ?').get(serviceId) as { district_id: number } | undefined;
      resolvedDistrictId = svc?.district_id ?? null;
    }

    const result = db
      .prepare(
        'INSERT INTO pickups (service_id, custom_name, district_id, scheduled_date, cycle_number, is_urgent, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(serviceId, customName, resolvedDistrictId, scheduledDate, cycleNumber, isUrgent, 'scheduled', notes);

    const created = db.prepare('SELECT * FROM pickups WHERE id = ?').get(result.lastInsertRowid);
    scheduleAutoBackup();
    res.status(201).json(created);
  });

  app.post('/api/pickups/generate-month', (req, res) => {
    const period = req.body?.month;
    if (!isPeriod(period)) {
      res.status(400).json({ error: 'Mes inválido (formato YYYY-MM).' });
      return;
    }
    const [yStr, mStr] = period.split('-');
    const year = Number(yStr);
    const month0 = Number(mStr) - 1;

    const db = getDb();
    const activeServices = db
      .prepare('SELECT id, district_id, pickup_day_1, pickup_day_2 FROM services WHERE active = 1')
      .all() as Array<{ id: number; district_id: number; pickup_day_1: number; pickup_day_2: number }>;

    const checkStmt = db.prepare(
      'SELECT id FROM pickups WHERE service_id = ? AND substr(scheduled_date, 1, 7) = ? AND cycle_number = ?'
    );
    const insertStmt = db.prepare(
      'INSERT INTO pickups (service_id, district_id, scheduled_date, cycle_number, is_urgent, status, notes) VALUES (?, ?, ?, ?, 0, ?, ?)'
    );

    let createdCount = 0;
    const tx = db.transaction(() => {
      for (const s of activeServices) {
        const date1 = clampDayToMonth(year, month0, s.pickup_day_1);
        const date2 = clampDayToMonth(year, month0, s.pickup_day_2);

        if (!checkStmt.get(s.id, period, 1)) {
          insertStmt.run(s.id, s.district_id, date1, 1, 'scheduled', '1er retiro quincenal');
          createdCount += 1;
        }
        if (date2 !== date1 && !checkStmt.get(s.id, period, 2)) {
          insertStmt.run(s.id, s.district_id, date2, 2, 'scheduled', '2do retiro quincenal');
          createdCount += 1;
        }
      }
    });

    tx();
    if (createdCount > 0) {
      scheduleAutoBackup();
    }
    res.json({ created: createdCount, period });
  });

  app.patch('/api/pickups/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const db = getDb();
    const existing = db.prepare('SELECT * FROM pickups WHERE id = ?').get(id) as
      | {
          id: number;
          scheduled_date: string;
          status: string;
          arrived_at: string | null;
          delivered_at: string | null;
          notes: string;
        }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Retiro no encontrado.' });
      return;
    }

    const nextStatus = req.body?.status !== undefined ? String(req.body.status) : existing.status;
    if (!VALID_STATUSES.has(nextStatus)) {
      res.status(400).json({ error: 'Estado de retiro inválido.' });
      return;
    }

    const nextDate = req.body?.scheduled_date !== undefined ? req.body.scheduled_date : existing.scheduled_date;
    if (!isIsoDate(nextDate)) {
      res.status(400).json({ error: 'Fecha inválida.' });
      return;
    }

    const nextNotes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : existing.notes;
    const nextIsUrgent =
      req.body?.is_urgent !== undefined ? (req.body.is_urgent ? 1 : 0) : undefined;
    const nextCycle =
      req.body?.cycle_number !== undefined && [0, 1, 2].includes(Number(req.body.cycle_number))
        ? Number(req.body.cycle_number)
        : undefined;
    const stamp = nowLocalStamp();

    let arrivedAt = existing.arrived_at;
    let deliveredAt = existing.delivered_at;

    if (nextStatus === 'arrived') {
      arrivedAt = arrivedAt || stamp;
      deliveredAt = null;
    } else if (nextStatus === 'delivered') {
      arrivedAt = arrivedAt || stamp;
      deliveredAt = stamp;
    } else if (nextStatus === 'scheduled' || nextStatus === 'missed') {
      arrivedAt = null;
      deliveredAt = null;
    }

    db.prepare(
      `UPDATE pickups
       SET status = ?,
           scheduled_date = ?,
           notes = ?,
           arrived_at = ?,
           delivered_at = ?,
           is_urgent = COALESCE(?, is_urgent),
           cycle_number = COALESCE(?, cycle_number),
           updated_at = datetime('now', 'localtime')
       WHERE id = ?`
    ).run(
      nextStatus,
      nextDate,
      nextNotes,
      arrivedAt,
      deliveredAt,
      nextIsUrgent ?? null,
      nextCycle ?? null,
      id
    );

    const updated = db.prepare('SELECT * FROM pickups WHERE id = ?').get(id);
    scheduleAutoBackup();
    res.json(updated);
  });

  app.delete('/api/pickups/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const db = getDb();
    db.prepare('DELETE FROM pickups WHERE id = ?').run(id);
    scheduleAutoBackup();
    res.json({ deleted: true });
  });

  app.post('/api/pickups/import-bulk', (req, res) => {
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : null;
    const replaceExisting = req.body?.replace_existing !== false;

    if (!rows || rows.length === 0 || rows.length > 500) {
      res.status(400).json({
        error: 'La planilla debe incluir entre 1 y 500 filas válidas.',
      });
      return;
    }

    const db = getDb();
    const findExistingStmt = db.prepare(
      `SELECT id, status FROM pickups
       WHERE service_id = ? AND substr(scheduled_date, 1, 7) = ? AND cycle_number = ?
       ORDER BY id ASC LIMIT 1`
    );
    const updateExistingStmt = db.prepare(
      `UPDATE pickups
       SET scheduled_date = ?, is_urgent = ?, notes = ?, updated_at = datetime('now', 'localtime')
       WHERE id = ?`
    );
    const insertStmt = db.prepare(
      `INSERT INTO pickups (service_id, custom_name, district_id, scheduled_date, cycle_number, is_urgent, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, 'scheduled', ?)`
    );

    let created = 0;
    let updated = 0;

    const tx = db.transaction(() => {
      for (const raw of rows) {
        const serviceId = raw?.service_id ? Number(raw.service_id) : null;
        const districtId = raw?.district_id ? Number(raw.district_id) : null;
        const customName =
          typeof raw?.custom_name === 'string' ? raw.custom_name.trim().slice(0, 120) : '';
        const scheduledDate = raw?.scheduled_date;
        const cycleNumber = [0, 1, 2].includes(Number(raw?.cycle_number))
          ? Number(raw.cycle_number)
          : 1;
        const isUrgent = raw?.is_urgent ? 1 : 0;
        const notes = typeof raw?.notes === 'string' ? raw.notes.trim().slice(0, 300) : '';

        if (!isIsoDate(scheduledDate) || (!serviceId && !customName)) {
          continue;
        }

        const period = scheduledDate.slice(0, 7);
        if (replaceExisting && serviceId) {
          const existing = findExistingStmt.get(serviceId, period, cycleNumber) as
            | { id: number; status: string }
            | undefined;
          if (existing) {
            if (existing.status === 'scheduled' || existing.status === 'missed') {
              updateExistingStmt.run(scheduledDate, isUrgent, notes, existing.id);
              updated += 1;
            }
            continue;
          }
        }

        insertStmt.run(
          serviceId,
          customName,
          districtId,
          scheduledDate,
          cycleNumber,
          isUrgent,
          notes
        );
        created += 1;
      }
    });

    tx();
    if (created > 0 || updated > 0) {
      scheduleAutoBackup();
    }
    res.json({ created, updated });
  });

  app.post('/api/pickups/clear', async (req, res) => {
    const scope = req.body?.scope === 'month' || req.body?.scope === 'all' ? req.body.scope : null;
    if (!scope) {
      res.status(400).json({ error: 'El alcance debe ser "month" o "all".' });
      return;
    }

    const includeReports = Boolean(req.body?.include_reports);
    const month = req.body?.month;

    if (scope === 'month' && !isPeriod(month)) {
      res.status(400).json({ error: 'Formato de mes inválido (use YYYY-MM).' });
      return;
    }

    await createBackup('auto');

    const db = getDb();
    let deletedPickups = 0;
    let deletedReports = 0;

    const tx = db.transaction(() => {
      if (scope === 'month') {
        const pickupRes = db
          .prepare('DELETE FROM pickups WHERE substr(scheduled_date, 1, 7) = ?')
          .run(month);
        deletedPickups = pickupRes.changes;
        if (includeReports) {
          const reportRes = db.prepare('DELETE FROM monthly_reports WHERE period = ?').run(month);
          deletedReports = reportRes.changes;
        }
      } else {
        const pickupRes = db.prepare('DELETE FROM pickups').run();
        deletedPickups = pickupRes.changes;
        if (includeReports) {
          const reportRes = db.prepare('DELETE FROM monthly_reports').run();
          deletedReports = reportRes.changes;
        }
      }
    });

    tx();
    if (deletedPickups > 0 || deletedReports > 0) {
      scheduleAutoBackup();
    }

    res.json({ deletedPickups, deletedReports });
  });

  // --- ANALYTICS / COMPLIANCE ---
  app.get('/api/analytics', (req, res) => {
    const db = getDb();
    const month = isPeriod(req.query.month) ? req.query.month : currentPeriod();
    const rawScope = typeof req.query.scope === 'string' ? req.query.scope : 'all';
    const scope: 'all' | 'first' | 'emergency' =
      rawScope === 'first' || rawScope === 'emergency' ? rawScope : 'all';

    // Scope clause uses only static validated SQL fragments (zero user input interpolation)
    const scopeWhereP =
      scope === 'first'
        ? 'AND p.cycle_number = 1 AND p.is_urgent = 0'
        : scope === 'emergency'
        ? 'AND (p.cycle_number = 2 OR p.is_urgent = 1)'
        : '';

    const scopeWherePlain =
      scope === 'first'
        ? 'AND cycle_number = 1 AND is_urgent = 0'
        : scope === 'emergency'
        ? 'AND (cycle_number = 2 OR is_urgent = 1)'
        : '';

    const byDistrict = db
      .prepare(
        `SELECT d.id,
                d.name,
                d.color,
                (SELECT COUNT(*) FROM services s2 WHERE s2.district_id = d.id AND s2.active = 1) AS active_services,
                (SELECT COUNT(*) FROM services s3 JOIN monthly_reports mr3 ON mr3.service_id = s3.id WHERE s3.district_id = d.id AND s3.active = 1 AND mr3.period = ? AND mr3.submitted = 1) AS reports_submitted,
                COUNT(p.id) AS total_pickups,
                SUM(CASE WHEN p.status = 'delivered' THEN 1 ELSE 0 END) AS delivered_count,
                SUM(CASE WHEN p.status = 'arrived' THEN 1 ELSE 0 END) AS arrived_count,
                SUM(CASE WHEN p.status = 'scheduled' THEN 1 ELSE 0 END) AS scheduled_count,
                SUM(CASE WHEN p.status = 'missed' THEN 1 ELSE 0 END) AS missed_count,
                SUM(CASE WHEN p.is_urgent = 1 THEN 1 ELSE 0 END) AS urgent_count
         FROM districts d
         LEFT JOIN pickups p ON p.district_id = d.id AND substr(p.scheduled_date, 1, 7) = ? ${scopeWhereP}
         GROUP BY d.id
         ORDER BY d.name ASC`
      )
      .all(month, month);

    const weeklyRaw = db
      .prepare(
        `SELECT
           CASE
             WHEN CAST(substr(scheduled_date, 9, 2) AS INTEGER) <= 7 THEN 'Sem 1'
             WHEN CAST(substr(scheduled_date, 9, 2) AS INTEGER) <= 14 THEN 'Sem 2'
             WHEN CAST(substr(scheduled_date, 9, 2) AS INTEGER) <= 21 THEN 'Sem 3'
             ELSE 'Sem 4'
           END AS week_label,
           COUNT(*) AS total,
           SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) AS delivered,
           SUM(CASE WHEN status = 'arrived' THEN 1 ELSE 0 END) AS arrived,
           SUM(CASE WHEN status = 'scheduled' THEN 1 ELSE 0 END) AS scheduled,
           SUM(CASE WHEN status = 'missed' THEN 1 ELSE 0 END) AS missed
         FROM pickups
         WHERE substr(scheduled_date, 1, 7) = ? ${scopeWherePlain}
         GROUP BY week_label`
      )
      .all(month) as Array<{
      week_label: string;
      total: number;
      delivered: number;
      arrived: number;
      scheduled: number;
      missed: number;
    }>;

    const weekMap = new Map(weeklyRaw.map((w) => [w.week_label, w]));
    const weeklySeries = ['Sem 1', 'Sem 2', 'Sem 3', 'Sem 4'].map((label) => {
      return (
        weekMap.get(label) ?? {
          week_label: label,
          total: 0,
          delivered: 0,
          arrived: 0,
          scheduled: 0,
          missed: 0,
        }
      );
    });

    const serviceSummary = db
      .prepare(
        `SELECT s.id,
                s.name,
                d.name AS district_name,
                d.color AS district_color,
                s.contact_name,
                COALESCE(mr.submitted, 0) AS report_submitted,
                mr.submitted_at,
                COUNT(p.id) AS total_pickups,
                SUM(CASE WHEN p.status = 'delivered' THEN 1 ELSE 0 END) AS delivered_count,
                SUM(CASE WHEN p.status = 'missed' THEN 1 ELSE 0 END) AS missed_count
         FROM services s
         JOIN districts d ON d.id = s.district_id
         LEFT JOIN monthly_reports mr ON mr.service_id = s.id AND mr.period = ?
         LEFT JOIN pickups p ON p.service_id = s.id AND substr(p.scheduled_date, 1, 7) = ? ${scopeWhereP}
         WHERE s.active = 1
         GROUP BY s.id
         ORDER BY d.name ASC, s.name ASC`
      )
      .all(month, month);

    res.json({
      month,
      scope,
      byDistrict,
      weeklySeries,
      serviceSummary,
    });
  });

  // --- SETTINGS ---
  app.put('/api/settings', (req, res) => {
    const allowedKeys = new Set(['theme', 'auto_backup', 'whatsapp_greeting', 'whatsapp_missed_greeting']);
    const db = getDb();
    const stmt = db.prepare(
      'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    );

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    for (const [k, v] of Object.entries(body)) {
      if (allowedKeys.has(k) && typeof v === 'string') {
        stmt.run(k, v.slice(0, 500));
      }
    }
    res.json({ saved: true });
  });

  // --- SQLITE BACKUPS ---
  app.get('/api/backups', (_req, res) => {
    const db = getDb();
    const backups = db.prepare('SELECT * FROM backups ORDER BY id DESC LIMIT 25').all();
    res.json(backups);
  });

  app.post('/api/backups', async (_req, res) => {
    try {
      const record = await createBackup('manual');
      res.status(201).json(record);
    } catch {
      res.status(500).json({ error: 'No se pudo generar el respaldo SQLite.' });
    }
  });

  app.get('/api/backups/:filename/download', (req, res) => {
    const safePath = resolveSafeBackupPath(req.params.filename);
    if (!safePath || !fs.existsSync(safePath)) {
      res.status(404).json({ error: 'Archivo de respaldo no encontrado.' });
      return;
    }
    res.download(safePath, path.basename(safePath));
  });

  app.post('/api/backups/:filename/restore', async (req, res) => {
    try {
      const ok = await restoreBackup(req.params.filename);
      if (!ok) {
        res.status(404).json({ error: 'Respaldo no encontrado o inválido.' });
        return;
      }
      res.json({ restored: true });
    } catch {
      res.status(500).json({ error: 'Error al restaurar el respaldo.' });
    }
  });

  // --- WINDOWS INSTALLER PACKAGE EXPORT ---
  app.get('/api/export/windows-package', async (req, res) => {
    try {
      const rootDir = process.cwd();
      const zip = new JSZip();

      const allowedDirs = ['src', 'server', 'electron', 'build', 'dist', 'dist-server'];
      for (const dir of allowedDirs) {
        collectFilesSafely(rootDir, dir, zip, dir);
      }

      const allowedRootFiles = [
        'tsconfig.json',
        'vite.config.ts',
        'electron-builder.yml',
        'server.ts',
        'index.html',
        'metadata.json',
        '.env.example',
      ];
      for (const file of allowedRootFiles) {
        const absFile = path.resolve(rootDir, file);
        if (absFile.startsWith(path.resolve(rootDir) + path.sep) && fs.existsSync(absFile)) {
          zip.file(file, fs.readFileSync(absFile));
        }
      }

      // Write a clean Windows-only package.json with zero C++ native modules and pinned Electron versions
      const windowsPackageJson = {
        name: 'districal',
        private: true,
        version: '1.0.0',
        description: 'DistriCal - Gestion de Distritos, Servicios y Calendario de Retiros',
        author: 'Lucio Pastor Cabrera Olmedo',
        main: 'electron/main.cjs',
        type: 'module',
        scripts: {
          start: 'node dist-server/server.mjs',
          'pack:win': 'electron-builder --win nsis --config electron-builder.yml',
        },
        dependencies: {
          dotenv: '^17.2.3',
          express: '^4.21.2',
          jszip: '^3.10.2',
          'sql.js': '^1.17.0',
        },
        devDependencies: {
          electron: '^35.7.5',
          'electron-builder': '^26.18.0',
        },
      };
      zip.file('package.json', `${JSON.stringify(windowsPackageJson, null, 2)}\n`);

      // Put Windows launchers and instructions directly at ZIP root with CRLF line endings
      const windowsDocs = [
        'GENERAR_INSTALADOR_WINDOWS.bat',
        'EJECUTAR_LOCAL_WINDOWS.bat',
        'LEEME_WINDOWS.txt',
      ];
      for (const file of windowsDocs) {
        const absFile = path.resolve(rootDir, 'windows', file);
        if (
          absFile.startsWith(path.resolve(rootDir, 'windows') + path.sep) &&
          fs.existsSync(absFile)
        ) {
          const text = fs.readFileSync(absFile, 'utf8').replace(/\r?\n/g, '\r\n');
          zip.file(file, text);
        }
      }

      if (req.query.includeData === '1') {
        const tempSnap = path.join(os.tmpdir(), `districal_export_${Date.now()}.db`);
        try {
          await getDb().backup(tempSnap);
          zip.file('data/distritos.db', fs.readFileSync(tempSnap));
        } finally {
          if (fs.existsSync(tempSnap)) {
            fs.unlinkSync(tempSnap);
          }
        }
      }

      const buffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="DistriCal-Windows-Installer-Kit.zip"'
      );
      res.send(buffer);
    } catch (err) {
      console.error('Error al generar paquete Windows:', err);
      res.status(500).json({ error: 'No se pudo empaquetar el instalador para Windows.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = process.env.DISTRICAL_DIST_DIR
      ? path.resolve(process.env.DISTRICAL_DIST_DIR)
      : path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const host = process.env.DISTRICAL_HOST || '0.0.0.0';
  const requestedPort = process.env.PORT !== undefined ? Number(process.env.PORT) : 3000;

  return await new Promise<{
    app: express.Express;
    port: number;
    close: () => void;
  }>((resolve) => {
    const server = app.listen(requestedPort, host, () => {
      const addr = server.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : requestedPort;
      if (process.env.DISTRICAL_ELECTRON !== '1') {
        console.log(`DistriCal ejecutándose en http://${host}:${actualPort}`);
      }
      resolve({
        app,
        port: actualPort,
        close: () => {
          server.close();
          closeDatabase();
        },
      });
    });
  });
}

if (process.env.DISTRICAL_ELECTRON !== '1') {
  startServer().catch((err) => {
    console.error('Error fatal al iniciar el servidor:', err);
    process.exit(1);
  });
}
