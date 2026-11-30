// server.ts
import express from "express";
import JSZip from "jszip";
import fs2 from "node:fs";
import os from "node:os";
import path2 from "node:path";
import process2 from "node:process";

// server/db.ts
import initSqlJs from "sql.js";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
var DATA_DIR = process.env.DISTRICAL_DATA_DIR ? path.resolve(process.env.DISTRICAL_DATA_DIR) : path.resolve(process.cwd(), "data");
var DB_PATH = path.join(DATA_DIR, "distritos.db");
var BACKUPS_DIR = path.join(DATA_DIR, "backups");
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(BACKUPS_DIR, { recursive: true });
var sqlStatic = null;
var rawSqlDb = null;
var dbInstance = null;
var txDepth = 0;
function normalizeParams(args) {
  const flat = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
  return flat.map((v) => {
    if (v === void 0 || v === null) return null;
    if (typeof v === "boolean") return v ? 1 : 0;
    if (typeof v === "bigint") return Number(v);
    if (typeof v === "number" || typeof v === "string" || v instanceof Uint8Array) {
      return v;
    }
    return String(v);
  });
}
function persistRawDb() {
  if (!rawSqlDb) return;
  const data = rawSqlDb.export();
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, Buffer.from(data));
  fs.renameSync(tmpPath, DB_PATH);
}
function resolveWasmPath() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(here, "sql-wasm.wasm"),
    path.join(here, "sql-wasm.wasm").replace("app.asar", "app.asar.unpacked"),
    path.resolve(process.cwd(), "dist-server", "sql-wasm.wasm"),
    path.resolve(process.cwd(), "node_modules", "sql.js", "dist", "sql-wasm.wasm")
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[candidates.length - 1];
}
function wrapSqlJs(sqlDb) {
  const handle = {
    prepare(sql) {
      return {
        get(...args) {
          const stmt = sqlDb.prepare(sql);
          try {
            const bound = normalizeParams(args);
            if (bound.length > 0) stmt.bind(bound);
            if (!stmt.step()) return void 0;
            return stmt.getAsObject();
          } finally {
            stmt.free();
          }
        },
        all(...args) {
          const stmt = sqlDb.prepare(sql);
          try {
            const bound = normalizeParams(args);
            if (bound.length > 0) stmt.bind(bound);
            const rows = [];
            while (stmt.step()) {
              rows.push(stmt.getAsObject());
            }
            return rows;
          } finally {
            stmt.free();
          }
        },
        run(...args) {
          const stmt = sqlDb.prepare(sql);
          try {
            const bound = normalizeParams(args);
            if (bound.length > 0) stmt.bind(bound);
            stmt.step();
          } finally {
            stmt.free();
          }
          const changes = sqlDb.getRowsModified();
          const lastRes = sqlDb.exec("SELECT last_insert_rowid() AS id");
          const lastInsertRowid = Number(lastRes[0]?.values?.[0]?.[0] ?? 0);
          if (txDepth === 0) {
            persistRawDb();
          }
          return { changes, lastInsertRowid };
        }
      };
    },
    exec(sql) {
      sqlDb.exec(sql);
      if (txDepth === 0 && /\b(CREATE|DROP|ALTER|INSERT|UPDATE|DELETE)\b/i.test(sql)) {
        persistRawDb();
      }
    },
    pragma(statement) {
      const res = sqlDb.exec(`PRAGMA ${statement}`);
      if (!res.length) return [];
      const { columns, values } = res[0];
      return values.map((row) => {
        const obj = {};
        columns.forEach((col, i) => {
          obj[col] = row[i];
        });
        return obj;
      });
    },
    transaction(fn) {
      return () => {
        const isRoot = txDepth === 0;
        txDepth += 1;
        if (isRoot) {
          sqlDb.exec("BEGIN IMMEDIATE");
        }
        try {
          const result = fn();
          if (isRoot) {
            sqlDb.exec("COMMIT");
            persistRawDb();
          }
          return result;
        } catch (err) {
          if (isRoot) {
            try {
              sqlDb.exec("ROLLBACK");
            } catch {
            }
          }
          throw err;
        } finally {
          txDepth -= 1;
        }
      };
    },
    async backup(targetPath) {
      const bytes = sqlDb.export();
      fs.writeFileSync(targetPath, Buffer.from(bytes));
    },
    close() {
      try {
        persistRawDb();
      } finally {
        sqlDb.close();
      }
    }
  };
  return handle;
}
function openFromFile() {
  if (!sqlStatic) {
    throw new Error("SQL.js no ha sido inicializado.");
  }
  const initialBytes = fs.existsSync(DB_PATH) ? fs.readFileSync(DB_PATH) : void 0;
  rawSqlDb = initialBytes ? new sqlStatic.Database(initialBytes) : new sqlStatic.Database();
  const handle = wrapSqlJs(rawSqlDb);
  handle.pragma("foreign_keys = ON");
  migrateLegacyDemoIfNeeded(handle);
  initSchema(handle);
  persistRawDb();
  return handle;
}
async function initDatabase() {
  if (dbInstance) return dbInstance;
  if (!sqlStatic) {
    const wasmPath = resolveWasmPath();
    const buf = fs.readFileSync(wasmPath);
    const wasmBinary = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    sqlStatic = await initSqlJs({ wasmBinary });
  }
  dbInstance = openFromFile();
  return dbInstance;
}
function migrateLegacyDemoIfNeeded(db) {
  const tableExists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='districts'").get();
  if (!tableExists) return;
  const cols = db.prepare("PRAGMA table_info(districts)").all();
  const hasOldPickupDay = cols.some((c) => c.name === "pickup_day_1");
  if (!hasOldPickupDay) return;
  db.pragma("foreign_keys = OFF");
  db.exec(`
    DROP TABLE IF EXISTS pickups;
    DROP TABLE IF EXISTS monthly_reports;
    DROP TABLE IF EXISTS districts;
    DROP TABLE IF EXISTS services;
  `);
  db.pragma("foreign_keys = ON");
}
function getDb() {
  if (!dbInstance) {
    throw new Error("Base de datos a\xFAn no inicializada.");
  }
  return dbInstance;
}
function closeDatabase() {
  if (backupTimer) {
    clearTimeout(backupTimer);
    backupTimer = null;
  }
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
    }
    dbInstance = null;
    rawSqlDb = null;
  }
}
function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS districts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      color TEXT NOT NULL DEFAULT '#0D9488',
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      district_id INTEGER NOT NULL REFERENCES districts(id) ON DELETE RESTRICT,
      contact_name TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      pickup_day_1 INTEGER NOT NULL DEFAULT 5,
      pickup_day_2 INTEGER NOT NULL DEFAULT 20,
      active INTEGER NOT NULL DEFAULT 1,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS monthly_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE CASCADE,
      period TEXT NOT NULL,
      submitted INTEGER NOT NULL DEFAULT 0,
      submitted_at TEXT DEFAULT NULL,
      notes TEXT NOT NULL DEFAULT '',
      UNIQUE(service_id, period)
    );

    CREATE TABLE IF NOT EXISTS pickups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      service_id INTEGER REFERENCES services(id) ON DELETE SET NULL,
      custom_name TEXT NOT NULL DEFAULT '',
      district_id INTEGER REFERENCES districts(id) ON DELETE SET NULL,
      scheduled_date TEXT NOT NULL,
      cycle_number INTEGER NOT NULL DEFAULT 1,
      is_urgent INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled', 'arrived', 'delivered', 'missed')),
      arrived_at TEXT DEFAULT NULL,
      delivered_at TEXT DEFAULT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE INDEX IF NOT EXISTS idx_pickups_date ON pickups(scheduled_date);
    CREATE INDEX IF NOT EXISTS idx_pickups_status ON pickups(status);
    CREATE INDEX IF NOT EXISTS idx_reports_period ON monthly_reports(period);

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS backups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL,
      trigger_type TEXT NOT NULL DEFAULT 'auto',
      size_bytes INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );
  `);
  const defaults = [
    ["theme", "light"],
    ["auto_backup", "true"],
    ["whatsapp_greeting", "Estimados encargados, les compartimos las fechas de retiro programadas por servicio y distrito:"],
    ["whatsapp_missed_greeting", "Estimados encargados, les recordamos los servicios que a\xFAn tienen pendiente pasar por su retiro:"]
  ];
  const insertSetting = db.prepare("INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)");
  for (const [key, value] of defaults) {
    insertSetting.run(key, value);
  }
}
function pad2(n) {
  return String(n).padStart(2, "0");
}
function clampDayToMonth(year, monthIndex0, day) {
  const lastDay = new Date(year, monthIndex0 + 1, 0).getDate();
  const safeDay = Math.max(1, Math.min(day, lastDay));
  return `${year}-${pad2(monthIndex0 + 1)}-${pad2(safeDay)}`;
}
var DISTRICT_CATALOG = [
  {
    name: "BENJAMIN ACEVAL",
    color: "#0D9488",
    day1: 3,
    day2: 17,
    services: [
      "CS BENJAMIN ACEVAL",
      "PS LA VICTORIA",
      "PS MONTE LINDO",
      "USF RIO VERDE CERRITO",
      "USF MARIA AUXILIADORA",
      "USF MONTE SOCIEDAD",
      "PS MARIA MEDIANERA"
    ]
  },
  {
    name: "JOSE FALCON",
    color: "#2563EB",
    day1: 4,
    day2: 18,
    services: [
      "HD JOSE FALCON",
      "PS OLIVORIO TALAVERA",
      "USF FALCON SANTA ROSA"
    ]
  },
  {
    name: "NUEVA ASUNCION",
    color: "#D97706",
    day1: 5,
    day2: 19,
    services: ["USF CHACO'I"]
  },
  {
    name: "GRAL BRUGUEZ",
    color: "#7C3AED",
    day1: 6,
    day2: 20,
    services: ["PS CADETE PANDO", "USF GRAL BRUGUEZ"]
  },
  {
    name: "VILLA HAYES",
    color: "#059669",
    day1: 7,
    day2: 21,
    services: [
      "HR VILLA HAYES",
      "USF RIO VERDE 325",
      "PS REMANSITO",
      "USF BOUVIER",
      "USF CIUDAD NUEVA",
      "USF SAN JORGE",
      "USF POZO COLORADO",
      "USF PAI ROBERTO"
    ]
  },
  {
    name: "PINASCO",
    color: "#E11D48",
    day1: 8,
    day2: 22,
    services: ["USF MEMON", "USF PTO PINASCO"]
  },
  {
    name: "NANAWA",
    color: "#0284C7",
    day1: 9,
    day2: 23,
    services: ["CS NANAWA", "PS GASPAR R DE FRANCIA"]
  },
  {
    name: "IRALA FERNANDEZ",
    color: "#9333EA",
    day1: 10,
    day2: 24,
    services: [
      "CS IRALA FERNANDEZ",
      "PROVADO PARATODO",
      "PS NUEVA VIDA",
      "PS SANTA AURELIA",
      "USF 1 PIONEROS",
      "USF 2 EL ESTRIBO",
      "USF 3 CONAMOCTOLOLAC",
      "USF CAMPO ACEVAL",
      "VAC PRIV IND PARATODO",
      "PRIVADO LOLITA",
      "PS 10 LEGUAS"
    ]
  },
  {
    name: "ESTEBAN MARTINEZ",
    color: "#EA580C",
    day1: 11,
    day2: 25,
    services: ["USF ESTEBAN MARTINEZ", "USF LAGUNA ESCALANTE"]
  }
];
function seedIfEmpty() {
  const db = getDb();
  const countRow = db.prepare("SELECT COUNT(*) as total FROM districts").get();
  if (countRow.total > 0) return;
  const insertDistrict = db.prepare(
    "INSERT INTO districts (name, color, description) VALUES (?, ?, ?)"
  );
  const insertService = db.prepare(
    "INSERT INTO services (name, district_id, contact_name, phone, pickup_day_1, pickup_day_2, active, notes) VALUES (?, ?, ?, ?, ?, ?, 1, ?)"
  );
  const runSeed = db.transaction(() => {
    for (const dist of DISTRICT_CATALOG) {
      const districtId = Number(
        insertDistrict.run(dist.name, dist.color, `${dist.services.length} servicios asignados`).lastInsertRowid
      );
      for (const svcName of dist.services) {
        insertService.run(svcName, districtId, "", "", dist.day1, dist.day2, "");
      }
    }
  });
  runSeed();
}
var backupTimer = null;
function scheduleAutoBackup() {
  const db = getDb();
  const setting = db.prepare("SELECT value FROM app_settings WHERE key = 'auto_backup'").get();
  if (setting?.value === "false") return;
  if (backupTimer) {
    clearTimeout(backupTimer);
  }
  backupTimer = setTimeout(() => {
    void createBackup("auto").catch((err) => {
      console.error("Error en respaldo autom\xE1tico SQLite:", err);
    });
  }, 1500);
}
async function createBackup(triggerType = "manual") {
  const db = getDb();
  const now = /* @__PURE__ */ new Date();
  const stamp = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}_${pad2(now.getHours())}-${pad2(now.getMinutes())}-${pad2(now.getSeconds())}`;
  const filename = `respaldo_${stamp}_${triggerType}.db`;
  const targetPath = path.join(BACKUPS_DIR, filename);
  await db.backup(targetPath);
  const stats = fs.statSync(targetPath);
  const info = db.prepare("INSERT INTO backups (filename, trigger_type, size_bytes) VALUES (?, ?, ?)").run(filename, triggerType, stats.size);
  const oldRows = db.prepare("SELECT id, filename FROM backups ORDER BY id DESC LIMIT -1 OFFSET 25").all();
  for (const row of oldRows) {
    const oldPath = resolveSafeBackupPath(row.filename);
    if (oldPath && fs.existsSync(oldPath)) {
      fs.unlinkSync(oldPath);
    }
    db.prepare("DELETE FROM backups WHERE id = ?").run(row.id);
  }
  return db.prepare("SELECT * FROM backups WHERE id = ?").get(info.lastInsertRowid);
}
function resolveSafeBackupPath(filename) {
  if (!/^[a-zA-Z0-9._-]+\.db$/.test(filename)) {
    return null;
  }
  const resolved = path.resolve(BACKUPS_DIR, filename);
  const baseWithSep = path.resolve(BACKUPS_DIR) + path.sep;
  if (!resolved.startsWith(baseWithSep)) {
    return null;
  }
  return resolved;
}
async function restoreBackup(filename) {
  const safePath = resolveSafeBackupPath(filename);
  if (!safePath || !fs.existsSync(safePath)) {
    return false;
  }
  await createBackup("auto");
  closeDatabase();
  fs.copyFileSync(safePath, DB_PATH);
  for (const suffix of ["-wal", "-shm"]) {
    const sidecar = DB_PATH + suffix;
    if (fs.existsSync(sidecar)) {
      fs.unlinkSync(sidecar);
    }
  }
  dbInstance = openFromFile();
  return true;
}

// server.ts
var VALID_STATUSES = /* @__PURE__ */ new Set(["scheduled", "arrived", "delivered", "missed"]);
function isIsoDate(val) {
  return typeof val === "string" && /^\d{4}-\d{2}-\d{2}$/.test(val);
}
function isPeriod(val) {
  return typeof val === "string" && /^\d{4}-\d{2}$/.test(val);
}
function isHexColor(val) {
  return typeof val === "string" && /^#[0-9A-Fa-f]{6}$/.test(val);
}
function currentIsoToday() {
  const now = /* @__PURE__ */ new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}
function currentPeriod() {
  return currentIsoToday().slice(0, 7);
}
function nowLocalStamp() {
  const d = /* @__PURE__ */ new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function collectFilesSafely(rootDir, subDir, zip, zipPrefix) {
  const baseAbs = path2.resolve(rootDir, subDir);
  if (!fs2.existsSync(baseAbs)) return;
  const baseWithSep = baseAbs + path2.sep;
  const walk = (currentDir) => {
    const entries = fs2.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const absPath = path2.resolve(currentDir, entry.name);
      if (!absPath.startsWith(baseWithSep)) continue;
      if (entry.isDirectory()) {
        if (entry.name === "node_modules" || entry.name === ".git") continue;
        walk(absPath);
      } else if (entry.isFile()) {
        const rel = path2.relative(baseAbs, absPath).split(path2.sep).join("/");
        zip.file(`${zipPrefix}/${rel}`, fs2.readFileSync(absPath));
      }
    }
  };
  walk(baseAbs);
}
async function startServer() {
  await initDatabase();
  seedIfEmpty();
  const dbInit = getDb();
  const backupCount = dbInit.prepare("SELECT COUNT(*) as total FROM backups").get();
  if (backupCount.total === 0) {
    await createBackup("startup");
  }
  const app = express();
  app.use(express.json({ limit: "1mb" }));
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });
  app.get("/api/bootstrap", (req, res) => {
    const db = getDb();
    const month = isPeriod(req.query.month) ? req.query.month : currentPeriod();
    const today = isIsoDate(req.query.today) ? req.query.today : currentIsoToday();
    const districts = db.prepare("SELECT * FROM districts ORDER BY name ASC").all();
    const services = db.prepare(
      `SELECT s.*, d.name AS district_name, d.color AS district_color
         FROM services s
         JOIN districts d ON d.id = s.district_id
         ORDER BY d.name ASC, s.name ASC`
    ).all();
    const reports = db.prepare("SELECT * FROM monthly_reports WHERE period = ?").all(month);
    const pickups = db.prepare(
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
    ).all(month, today, today);
    const settingsRows = db.prepare("SELECT key, value FROM app_settings").all();
    const settings = {};
    for (const row of settingsRows) {
      settings[row.key] = row.value;
    }
    const backups = db.prepare("SELECT * FROM backups ORDER BY id DESC LIMIT 25").all();
    res.json({
      month,
      today,
      districts,
      services,
      reports,
      pickups,
      settings,
      backups
    });
  });
  app.post("/api/districts", (req, res) => {
    const name = typeof req.body?.name === "string" ? req.body.name.trim().toUpperCase() : "";
    const color = isHexColor(req.body?.color) ? req.body.color : "#0D9488";
    const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
    if (!name || name.length > 80) {
      res.status(400).json({ error: "El nombre del distrito es obligatorio (m\xE1x. 80 caracteres)." });
      return;
    }
    try {
      const db = getDb();
      const result = db.prepare("INSERT INTO districts (name, color, description) VALUES (?, ?, ?)").run(name, color, description);
      const created = db.prepare("SELECT * FROM districts WHERE id = ?").get(result.lastInsertRowid);
      scheduleAutoBackup();
      res.status(201).json(created);
    } catch {
      res.status(409).json({ error: "Ya existe un distrito con ese nombre." });
    }
  });
  app.delete("/api/districts/:id", (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "ID inv\xE1lido." });
      return;
    }
    const db = getDb();
    const inUse = db.prepare("SELECT COUNT(*) as total FROM services WHERE district_id = ?").get(id);
    if (inUse.total > 0) {
      res.status(409).json({ error: "No puedes eliminar un distrito que tiene servicios asignados." });
      return;
    }
    db.prepare("DELETE FROM districts WHERE id = ?").run(id);
    scheduleAutoBackup();
    res.json({ deleted: true });
  });
  app.post("/api/services", (req, res) => {
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const districtId = Number(req.body?.district_id);
    const contactName = typeof req.body?.contact_name === "string" ? req.body.contact_name.trim() : "";
    const phone = typeof req.body?.phone === "string" ? req.body.phone.trim() : "";
    const day1 = Number(req.body?.pickup_day_1 ?? 5);
    const day2 = Number(req.body?.pickup_day_2 ?? 20);
    const notes = typeof req.body?.notes === "string" ? req.body.notes.trim() : "";
    const scheduleForMonth = isPeriod(req.body?.schedule_month) ? req.body.schedule_month : null;
    if (!name || !Number.isInteger(districtId) || districtId <= 0) {
      res.status(400).json({ error: "Nombre del servicio y distrito son obligatorios." });
      return;
    }
    if (!Number.isInteger(day1) || day1 < 1 || day1 > 31 || !Number.isInteger(day2) || day2 < 1 || day2 > 31) {
      res.status(400).json({ error: "Los d\xEDas de retiro deben estar entre 1 y 31." });
      return;
    }
    const db = getDb();
    const dist = db.prepare("SELECT id FROM districts WHERE id = ?").get(districtId);
    if (!dist) {
      res.status(404).json({ error: "El distrito seleccionado no existe." });
      return;
    }
    const tx = db.transaction(() => {
      const result = db.prepare(
        "INSERT INTO services (name, district_id, contact_name, phone, pickup_day_1, pickup_day_2, active, notes) VALUES (?, ?, ?, ?, ?, ?, 1, ?)"
      ).run(name, districtId, contactName, phone, day1, day2, notes);
      const serviceId = Number(result.lastInsertRowid);
      if (scheduleForMonth) {
        const [yStr, mStr] = scheduleForMonth.split("-");
        const y = Number(yStr);
        const m0 = Number(mStr) - 1;
        const d1Date = clampDayToMonth(y, m0, day1);
        const d2Date = clampDayToMonth(y, m0, day2);
        const insPickup = db.prepare(
          "INSERT INTO pickups (service_id, district_id, scheduled_date, cycle_number, is_urgent, status, notes) VALUES (?, ?, ?, ?, 0, ?, ?)"
        );
        insPickup.run(serviceId, districtId, d1Date, 1, "scheduled", "1er retiro mensual");
        if (d2Date !== d1Date) {
          insPickup.run(serviceId, districtId, d2Date, 2, "scheduled", "2do retiro mensual");
        }
      }
      return serviceId;
    });
    const newId = tx();
    const created = db.prepare("SELECT * FROM services WHERE id = ?").get(newId);
    scheduleAutoBackup();
    res.status(201).json(created);
  });
  app.patch("/api/services/:id", (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "ID inv\xE1lido." });
      return;
    }
    const db = getDb();
    const existing = db.prepare("SELECT * FROM services WHERE id = ?").get(id);
    if (!existing) {
      res.status(404).json({ error: "Servicio no encontrado." });
      return;
    }
    const name = typeof req.body?.name === "string" && req.body.name.trim() ? req.body.name.trim() : existing.name;
    const districtId = req.body?.district_id !== void 0 ? Number(req.body.district_id) : existing.district_id;
    const contactName = typeof req.body?.contact_name === "string" ? req.body.contact_name.trim() : existing.contact_name;
    const phone = typeof req.body?.phone === "string" ? req.body.phone.trim() : existing.phone;
    const day1 = req.body?.pickup_day_1 !== void 0 ? Number(req.body.pickup_day_1) : existing.pickup_day_1;
    const day2 = req.body?.pickup_day_2 !== void 0 ? Number(req.body.pickup_day_2) : existing.pickup_day_2;
    const active = req.body?.active !== void 0 ? req.body.active ? 1 : 0 : existing.active;
    const notes = typeof req.body?.notes === "string" ? req.body.notes.trim() : existing.notes;
    if (!Number.isInteger(day1) || day1 < 1 || day1 > 31 || !Number.isInteger(day2) || day2 < 1 || day2 > 31) {
      res.status(400).json({ error: "Los d\xEDas de retiro deben estar entre 1 y 31." });
      return;
    }
    db.prepare(
      "UPDATE services SET name = ?, district_id = ?, contact_name = ?, phone = ?, pickup_day_1 = ?, pickup_day_2 = ?, active = ?, notes = ? WHERE id = ?"
    ).run(name, districtId, contactName, phone, day1, day2, active, notes, id);
    const updated = db.prepare("SELECT * FROM services WHERE id = ?").get(id);
    scheduleAutoBackup();
    res.json(updated);
  });
  app.delete("/api/services/:id", (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "ID inv\xE1lido." });
      return;
    }
    const db = getDb();
    db.prepare("DELETE FROM services WHERE id = ?").run(id);
    scheduleAutoBackup();
    res.json({ deleted: true });
  });
  app.put("/api/reports", (req, res) => {
    const serviceId = Number(req.body?.service_id);
    const period = req.body?.period;
    const submitted = Boolean(req.body?.submitted) ? 1 : 0;
    const notes = typeof req.body?.notes === "string" ? req.body.notes.trim() : "";
    if (!Number.isInteger(serviceId) || serviceId <= 0 || !isPeriod(period)) {
      res.status(400).json({ error: "Servicio y per\xEDodo (YYYY-MM) son obligatorios." });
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
      db.prepare("UPDATE monthly_reports SET submitted_at = NULL WHERE service_id = ? AND period = ?").run(serviceId, period);
    }
    const row = db.prepare("SELECT * FROM monthly_reports WHERE service_id = ? AND period = ?").get(serviceId, period);
    scheduleAutoBackup();
    res.json(row);
  });
  app.post("/api/pickups", (req, res) => {
    const serviceId = req.body?.service_id ? Number(req.body.service_id) : null;
    const customName = typeof req.body?.custom_name === "string" ? req.body.custom_name.trim() : "";
    const districtId = req.body?.district_id ? Number(req.body.district_id) : null;
    const scheduledDate = req.body?.scheduled_date;
    const cycleNumber = Number(req.body?.cycle_number ?? 0);
    const isUrgent = req.body?.is_urgent ? 1 : 0;
    const notes = typeof req.body?.notes === "string" ? req.body.notes.trim() : "";
    if (!isIsoDate(scheduledDate)) {
      res.status(400).json({ error: "La fecha de retiro debe tener formato YYYY-MM-DD." });
      return;
    }
    if (!serviceId && !customName) {
      res.status(400).json({ error: "Debes elegir un servicio o indicar un destinatario." });
      return;
    }
    const db = getDb();
    let resolvedDistrictId = districtId;
    if (serviceId && !resolvedDistrictId) {
      const svc = db.prepare("SELECT district_id FROM services WHERE id = ?").get(serviceId);
      resolvedDistrictId = svc?.district_id ?? null;
    }
    const result = db.prepare(
      "INSERT INTO pickups (service_id, custom_name, district_id, scheduled_date, cycle_number, is_urgent, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(serviceId, customName, resolvedDistrictId, scheduledDate, cycleNumber, isUrgent, "scheduled", notes);
    const created = db.prepare("SELECT * FROM pickups WHERE id = ?").get(result.lastInsertRowid);
    scheduleAutoBackup();
    res.status(201).json(created);
  });
  app.post("/api/pickups/generate-month", (req, res) => {
    const period = req.body?.month;
    if (!isPeriod(period)) {
      res.status(400).json({ error: "Mes inv\xE1lido (formato YYYY-MM)." });
      return;
    }
    const [yStr, mStr] = period.split("-");
    const year = Number(yStr);
    const month0 = Number(mStr) - 1;
    const db = getDb();
    const activeServices = db.prepare("SELECT id, district_id, pickup_day_1, pickup_day_2 FROM services WHERE active = 1").all();
    const checkStmt = db.prepare(
      "SELECT id FROM pickups WHERE service_id = ? AND substr(scheduled_date, 1, 7) = ? AND cycle_number = ?"
    );
    const insertStmt = db.prepare(
      "INSERT INTO pickups (service_id, district_id, scheduled_date, cycle_number, is_urgent, status, notes) VALUES (?, ?, ?, ?, 0, ?, ?)"
    );
    let createdCount = 0;
    const tx = db.transaction(() => {
      for (const s of activeServices) {
        const date1 = clampDayToMonth(year, month0, s.pickup_day_1);
        const date2 = clampDayToMonth(year, month0, s.pickup_day_2);
        if (!checkStmt.get(s.id, period, 1)) {
          insertStmt.run(s.id, s.district_id, date1, 1, "scheduled", "1er retiro quincenal");
          createdCount += 1;
        }
        if (date2 !== date1 && !checkStmt.get(s.id, period, 2)) {
          insertStmt.run(s.id, s.district_id, date2, 2, "scheduled", "2do retiro quincenal");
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
  app.patch("/api/pickups/:id", (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "ID inv\xE1lido." });
      return;
    }
    const db = getDb();
    const existing = db.prepare("SELECT * FROM pickups WHERE id = ?").get(id);
    if (!existing) {
      res.status(404).json({ error: "Retiro no encontrado." });
      return;
    }
    const nextStatus = req.body?.status !== void 0 ? String(req.body.status) : existing.status;
    if (!VALID_STATUSES.has(nextStatus)) {
      res.status(400).json({ error: "Estado de retiro inv\xE1lido." });
      return;
    }
    const nextDate = req.body?.scheduled_date !== void 0 ? req.body.scheduled_date : existing.scheduled_date;
    if (!isIsoDate(nextDate)) {
      res.status(400).json({ error: "Fecha inv\xE1lida." });
      return;
    }
    const nextNotes = typeof req.body?.notes === "string" ? req.body.notes.trim() : existing.notes;
    const nextIsUrgent = req.body?.is_urgent !== void 0 ? req.body.is_urgent ? 1 : 0 : void 0;
    const nextCycle = req.body?.cycle_number !== void 0 && [0, 1, 2].includes(Number(req.body.cycle_number)) ? Number(req.body.cycle_number) : void 0;
    const stamp = nowLocalStamp();
    let arrivedAt = existing.arrived_at;
    let deliveredAt = existing.delivered_at;
    if (nextStatus === "arrived") {
      arrivedAt = arrivedAt || stamp;
      deliveredAt = null;
    } else if (nextStatus === "delivered") {
      arrivedAt = arrivedAt || stamp;
      deliveredAt = stamp;
    } else if (nextStatus === "scheduled" || nextStatus === "missed") {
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
    const updated = db.prepare("SELECT * FROM pickups WHERE id = ?").get(id);
    scheduleAutoBackup();
    res.json(updated);
  });
  app.delete("/api/pickups/:id", (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "ID inv\xE1lido." });
      return;
    }
    const db = getDb();
    db.prepare("DELETE FROM pickups WHERE id = ?").run(id);
    scheduleAutoBackup();
    res.json({ deleted: true });
  });
  app.post("/api/pickups/import-bulk", (req, res) => {
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : null;
    const replaceExisting = req.body?.replace_existing !== false;
    if (!rows || rows.length === 0 || rows.length > 500) {
      res.status(400).json({
        error: "La planilla debe incluir entre 1 y 500 filas v\xE1lidas."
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
        const customName = typeof raw?.custom_name === "string" ? raw.custom_name.trim().slice(0, 120) : "";
        const scheduledDate = raw?.scheduled_date;
        const cycleNumber = [0, 1, 2].includes(Number(raw?.cycle_number)) ? Number(raw.cycle_number) : 1;
        const isUrgent = raw?.is_urgent ? 1 : 0;
        const notes = typeof raw?.notes === "string" ? raw.notes.trim().slice(0, 300) : "";
        if (!isIsoDate(scheduledDate) || !serviceId && !customName) {
          continue;
        }
        const period = scheduledDate.slice(0, 7);
        if (replaceExisting && serviceId) {
          const existing = findExistingStmt.get(serviceId, period, cycleNumber);
          if (existing) {
            if (existing.status === "scheduled" || existing.status === "missed") {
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
  app.post("/api/pickups/clear", async (req, res) => {
    const scope = req.body?.scope === "month" || req.body?.scope === "all" ? req.body.scope : null;
    if (!scope) {
      res.status(400).json({ error: 'El alcance debe ser "month" o "all".' });
      return;
    }
    const includeReports = Boolean(req.body?.include_reports);
    const month = req.body?.month;
    if (scope === "month" && !isPeriod(month)) {
      res.status(400).json({ error: "Formato de mes inv\xE1lido (use YYYY-MM)." });
      return;
    }
    await createBackup("auto");
    const db = getDb();
    let deletedPickups = 0;
    let deletedReports = 0;
    const tx = db.transaction(() => {
      if (scope === "month") {
        const pickupRes = db.prepare("DELETE FROM pickups WHERE substr(scheduled_date, 1, 7) = ?").run(month);
        deletedPickups = pickupRes.changes;
        if (includeReports) {
          const reportRes = db.prepare("DELETE FROM monthly_reports WHERE period = ?").run(month);
          deletedReports = reportRes.changes;
        }
      } else {
        const pickupRes = db.prepare("DELETE FROM pickups").run();
        deletedPickups = pickupRes.changes;
        if (includeReports) {
          const reportRes = db.prepare("DELETE FROM monthly_reports").run();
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
  app.get("/api/analytics", (req, res) => {
    const db = getDb();
    const month = isPeriod(req.query.month) ? req.query.month : currentPeriod();
    const rawScope = typeof req.query.scope === "string" ? req.query.scope : "all";
    const scope = rawScope === "first" || rawScope === "emergency" ? rawScope : "all";
    const scopeWhereP = scope === "first" ? "AND p.cycle_number = 1 AND p.is_urgent = 0" : scope === "emergency" ? "AND (p.cycle_number = 2 OR p.is_urgent = 1)" : "";
    const scopeWherePlain = scope === "first" ? "AND cycle_number = 1 AND is_urgent = 0" : scope === "emergency" ? "AND (cycle_number = 2 OR is_urgent = 1)" : "";
    const byDistrict = db.prepare(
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
    ).all(month, month);
    const weeklyRaw = db.prepare(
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
    ).all(month);
    const weekMap = new Map(weeklyRaw.map((w) => [w.week_label, w]));
    const weeklySeries = ["Sem 1", "Sem 2", "Sem 3", "Sem 4"].map((label) => {
      return weekMap.get(label) ?? {
        week_label: label,
        total: 0,
        delivered: 0,
        arrived: 0,
        scheduled: 0,
        missed: 0
      };
    });
    const serviceSummary = db.prepare(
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
    ).all(month, month);
    res.json({
      month,
      scope,
      byDistrict,
      weeklySeries,
      serviceSummary
    });
  });
  app.put("/api/settings", (req, res) => {
    const allowedKeys = /* @__PURE__ */ new Set(["theme", "auto_backup", "whatsapp_greeting", "whatsapp_missed_greeting"]);
    const db = getDb();
    const stmt = db.prepare(
      "INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    );
    const body = req.body && typeof req.body === "object" ? req.body : {};
    for (const [k, v] of Object.entries(body)) {
      if (allowedKeys.has(k) && typeof v === "string") {
        stmt.run(k, v.slice(0, 500));
      }
    }
    res.json({ saved: true });
  });
  app.get("/api/backups", (_req, res) => {
    const db = getDb();
    const backups = db.prepare("SELECT * FROM backups ORDER BY id DESC LIMIT 25").all();
    res.json(backups);
  });
  app.post("/api/backups", async (_req, res) => {
    try {
      const record = await createBackup("manual");
      res.status(201).json(record);
    } catch {
      res.status(500).json({ error: "No se pudo generar el respaldo SQLite." });
    }
  });
  app.get("/api/backups/:filename/download", (req, res) => {
    const safePath = resolveSafeBackupPath(req.params.filename);
    if (!safePath || !fs2.existsSync(safePath)) {
      res.status(404).json({ error: "Archivo de respaldo no encontrado." });
      return;
    }
    res.download(safePath, path2.basename(safePath));
  });
  app.post("/api/backups/:filename/restore", async (req, res) => {
    try {
      const ok = await restoreBackup(req.params.filename);
      if (!ok) {
        res.status(404).json({ error: "Respaldo no encontrado o inv\xE1lido." });
        return;
      }
      res.json({ restored: true });
    } catch {
      res.status(500).json({ error: "Error al restaurar el respaldo." });
    }
  });
  app.get("/api/export/windows-package", async (req, res) => {
    try {
      const rootDir = process2.cwd();
      const zip = new JSZip();
      const allowedDirs = ["src", "server", "electron", "build", "dist", "dist-server"];
      for (const dir of allowedDirs) {
        collectFilesSafely(rootDir, dir, zip, dir);
      }
      const allowedRootFiles = [
        "tsconfig.json",
        "vite.config.ts",
        "electron-builder.yml",
        "server.ts",
        "index.html",
        "metadata.json",
        ".env.example"
      ];
      for (const file of allowedRootFiles) {
        const absFile = path2.resolve(rootDir, file);
        if (absFile.startsWith(path2.resolve(rootDir) + path2.sep) && fs2.existsSync(absFile)) {
          zip.file(file, fs2.readFileSync(absFile));
        }
      }
      const windowsPackageJson = {
        name: "districal",
        private: true,
        version: "1.0.0",
        description: "DistriCal - Gestion de Distritos, Servicios y Calendario de Retiros",
        author: "Lucio Pastor Cabrera Olmedo",
        main: "electron/main.cjs",
        type: "module",
        scripts: {
          start: "node dist-server/server.mjs",
          "pack:win": "electron-builder --win nsis --config electron-builder.yml"
        },
        dependencies: {
          dotenv: "^17.2.3",
          express: "^4.21.2",
          jszip: "^3.10.2",
          "sql.js": "^1.17.0"
        },
        devDependencies: {
          electron: "^35.7.5",
          "electron-builder": "^26.18.0"
        }
      };
      zip.file("package.json", `${JSON.stringify(windowsPackageJson, null, 2)}
`);
      const windowsDocs = [
        "GENERAR_INSTALADOR_WINDOWS.bat",
        "EJECUTAR_LOCAL_WINDOWS.bat",
        "LEEME_WINDOWS.txt"
      ];
      for (const file of windowsDocs) {
        const absFile = path2.resolve(rootDir, "windows", file);
        if (absFile.startsWith(path2.resolve(rootDir, "windows") + path2.sep) && fs2.existsSync(absFile)) {
          const text = fs2.readFileSync(absFile, "utf8").replace(/\r?\n/g, "\r\n");
          zip.file(file, text);
        }
      }
      if (req.query.includeData === "1") {
        const tempSnap = path2.join(os.tmpdir(), `districal_export_${Date.now()}.db`);
        try {
          await getDb().backup(tempSnap);
          zip.file("data/distritos.db", fs2.readFileSync(tempSnap));
        } finally {
          if (fs2.existsSync(tempSnap)) {
            fs2.unlinkSync(tempSnap);
          }
        }
      }
      const buffer = await zip.generateAsync({
        type: "nodebuffer",
        compression: "DEFLATE",
        compressionOptions: { level: 6 }
      });
      res.setHeader("Content-Type", "application/zip");
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="DistriCal-Windows-Installer-Kit.zip"'
      );
      res.send(buffer);
    } catch (err) {
      console.error("Error al generar paquete Windows:", err);
      res.status(500).json({ error: "No se pudo empaquetar el instalador para Windows." });
    }
  });
  if (process2.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = process2.env.DISTRICAL_DIST_DIR ? path2.resolve(process2.env.DISTRICAL_DIST_DIR) : path2.resolve(process2.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path2.join(distDir, "index.html"));
    });
  }
  const host = process2.env.DISTRICAL_HOST || "0.0.0.0";
  const requestedPort = process2.env.PORT !== void 0 ? Number(process2.env.PORT) : 3e3;
  return await new Promise((resolve) => {
    const server = app.listen(requestedPort, host, () => {
      const addr = server.address();
      const actualPort = typeof addr === "object" && addr ? addr.port : requestedPort;
      if (process2.env.DISTRICAL_ELECTRON !== "1") {
        console.log(`DistriCal ejecut\xE1ndose en http://${host}:${actualPort}`);
      }
      resolve({
        app,
        port: actualPort,
        close: () => {
          server.close();
          closeDatabase();
        }
      });
    });
  });
}
if (process2.env.DISTRICAL_ELECTRON !== "1") {
  startServer().catch((err) => {
    console.error("Error fatal al iniciar el servidor:", err);
    process2.exit(1);
  });
}
export {
  startServer
};
