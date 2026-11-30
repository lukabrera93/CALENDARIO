import initSqlJs, { type Database as SqlJsDatabase, type SqlJsStatic } from 'sql.js';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

export const DATA_DIR = process.env.DISTRICAL_DATA_DIR
  ? path.resolve(process.env.DISTRICAL_DATA_DIR)
  : path.resolve(process.cwd(), 'data');
export const DB_PATH = path.join(DATA_DIR, 'distritos.db');
export const BACKUPS_DIR = path.join(DATA_DIR, 'backups');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(BACKUPS_DIR, { recursive: true });

type SqlBindValue = number | string | Uint8Array | null;

export interface DatabaseHandle {
  prepare: (sql: string) => {
    get: (...args: unknown[]) => unknown;
    all: (...args: unknown[]) => unknown[];
    run: (...args: unknown[]) => { changes: number; lastInsertRowid: number };
  };
  exec: (sql: string) => void;
  pragma: (statement: string) => unknown[];
  transaction: <T>(fn: () => T) => () => T;
  backup: (targetPath: string) => Promise<void>;
  close: () => void;
}

let sqlStatic: SqlJsStatic | null = null;
let rawSqlDb: SqlJsDatabase | null = null;
let dbInstance: DatabaseHandle | null = null;
let txDepth = 0;

function normalizeParams(args: unknown[]): SqlBindValue[] {
  const flat = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
  return flat.map((v) => {
    if (v === undefined || v === null) return null;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'bigint') return Number(v);
    if (typeof v === 'number' || typeof v === 'string' || v instanceof Uint8Array) {
      return v;
    }
    return String(v);
  });
}

function persistRawDb(): void {
  if (!rawSqlDb) return;
  const data = rawSqlDb.export();
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, Buffer.from(data));
  fs.renameSync(tmpPath, DB_PATH);
}

function resolveWasmPath(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(here, 'sql-wasm.wasm'),
    path.join(here, 'sql-wasm.wasm').replace('app.asar', 'app.asar.unpacked'),
    path.resolve(process.cwd(), 'dist-server', 'sql-wasm.wasm'),
    path.resolve(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[candidates.length - 1];
}

function wrapSqlJs(sqlDb: SqlJsDatabase): DatabaseHandle {
  const handle: DatabaseHandle = {
    prepare(sql: string) {
      return {
        get(...args: unknown[]) {
          const stmt = sqlDb.prepare(sql);
          try {
            const bound = normalizeParams(args);
            if (bound.length > 0) stmt.bind(bound);
            if (!stmt.step()) return undefined;
            return stmt.getAsObject();
          } finally {
            stmt.free();
          }
        },
        all(...args: unknown[]) {
          const stmt = sqlDb.prepare(sql);
          try {
            const bound = normalizeParams(args);
            if (bound.length > 0) stmt.bind(bound);
            const rows: unknown[] = [];
            while (stmt.step()) {
              rows.push(stmt.getAsObject());
            }
            return rows;
          } finally {
            stmt.free();
          }
        },
        run(...args: unknown[]) {
          const stmt = sqlDb.prepare(sql);
          try {
            const bound = normalizeParams(args);
            if (bound.length > 0) stmt.bind(bound);
            stmt.step();
          } finally {
            stmt.free();
          }
          const changes = sqlDb.getRowsModified();
          const lastRes = sqlDb.exec('SELECT last_insert_rowid() AS id');
          const lastInsertRowid = Number(lastRes[0]?.values?.[0]?.[0] ?? 0);
          if (txDepth === 0) {
            persistRawDb();
          }
          return { changes, lastInsertRowid };
        },
      };
    },
    exec(sql: string) {
      sqlDb.exec(sql);
      if (txDepth === 0 && /\b(CREATE|DROP|ALTER|INSERT|UPDATE|DELETE)\b/i.test(sql)) {
        persistRawDb();
      }
    },
    pragma(statement: string) {
      const res = sqlDb.exec(`PRAGMA ${statement}`);
      if (!res.length) return [];
      const { columns, values } = res[0];
      return values.map((row) => {
        const obj: Record<string, unknown> = {};
        columns.forEach((col, i) => {
          obj[col] = row[i];
        });
        return obj;
      });
    },
    transaction<T>(fn: () => T): () => T {
      return () => {
        const isRoot = txDepth === 0;
        txDepth += 1;
        if (isRoot) {
          sqlDb.exec('BEGIN IMMEDIATE');
        }
        try {
          const result = fn();
          if (isRoot) {
            sqlDb.exec('COMMIT');
            persistRawDb();
          }
          return result;
        } catch (err) {
          if (isRoot) {
            try {
              sqlDb.exec('ROLLBACK');
            } catch {
              // Ignore rollback failure
            }
          }
          throw err;
        } finally {
          txDepth -= 1;
        }
      };
    },
    async backup(targetPath: string) {
      const bytes = sqlDb.export();
      fs.writeFileSync(targetPath, Buffer.from(bytes));
    },
    close() {
      try {
        persistRawDb();
      } finally {
        sqlDb.close();
      }
    },
  };
  return handle;
}

function openFromFile(): DatabaseHandle {
  if (!sqlStatic) {
    throw new Error('SQL.js no ha sido inicializado.');
  }
  const initialBytes = fs.existsSync(DB_PATH) ? fs.readFileSync(DB_PATH) : undefined;
  rawSqlDb = initialBytes ? new sqlStatic.Database(initialBytes) : new sqlStatic.Database();
  const handle = wrapSqlJs(rawSqlDb);
  handle.pragma('foreign_keys = ON');
  migrateLegacyDemoIfNeeded(handle);
  initSchema(handle);
  persistRawDb();
  return handle;
}

export async function initDatabase(): Promise<DatabaseHandle> {
  if (dbInstance) return dbInstance;
  if (!sqlStatic) {
    const wasmPath = resolveWasmPath();
    const buf = fs.readFileSync(wasmPath);
    const wasmBinary = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    sqlStatic = await initSqlJs({ wasmBinary });
  }
  dbInstance = openFromFile();
  return dbInstance;
}

/**
 * If the database was initialized with the earlier placeholder schema (where districts had pickup_day_1),
 * upgrade cleanly to the real structure: Districts (parent) -> Services (establishments).
 */
function migrateLegacyDemoIfNeeded(db: DatabaseHandle): void {
  const tableExists = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='districts'")
    .get() as { name: string } | undefined;
  if (!tableExists) return;

  const cols = db.prepare('PRAGMA table_info(districts)').all() as Array<{ name: string }>;
  const hasOldPickupDay = cols.some((c) => c.name === 'pickup_day_1');
  if (!hasOldPickupDay) return;

  db.pragma('foreign_keys = OFF');
  db.exec(`
    DROP TABLE IF EXISTS pickups;
    DROP TABLE IF EXISTS monthly_reports;
    DROP TABLE IF EXISTS districts;
    DROP TABLE IF EXISTS services;
  `);
  db.pragma('foreign_keys = ON');
}

export function getDb(): DatabaseHandle {
  if (!dbInstance) {
    throw new Error('Base de datos aún no inicializada.');
  }
  return dbInstance;
}

export function closeDatabase(): void {
  if (backupTimer) {
    clearTimeout(backupTimer);
    backupTimer = null;
  }
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // Ignore already closed DB
    }
    dbInstance = null;
    rawSqlDb = null;
  }
}

function initSchema(db: DatabaseHandle): void {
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

  const defaults: Array<[string, string]> = [
    ['theme', 'light'],
    ['auto_backup', 'true'],
    ['whatsapp_greeting', 'Estimados encargados, les compartimos las fechas de retiro programadas por servicio y distrito:'],
    ['whatsapp_missed_greeting', 'Estimados encargados, les recordamos los servicios que aún tienen pendiente pasar por su retiro:'],
  ];
  const insertSetting = db.prepare('INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)');
  for (const [key, value] of defaults) {
    insertSetting.run(key, value);
  }
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function clampDayToMonth(year: number, monthIndex0: number, day: number): string {
  const lastDay = new Date(year, monthIndex0 + 1, 0).getDate();
  const safeDay = Math.max(1, Math.min(day, lastDay));
  return `${year}-${pad2(monthIndex0 + 1)}-${pad2(safeDay)}`;
}

const DISTRICT_CATALOG: Array<{
  name: string;
  color: string;
  day1: number;
  day2: number;
  services: string[];
}> = [
  {
    name: 'BENJAMIN ACEVAL',
    color: '#0D9488',
    day1: 3,
    day2: 17,
    services: [
      'CS BENJAMIN ACEVAL',
      'PS LA VICTORIA',
      'PS MONTE LINDO',
      'USF RIO VERDE CERRITO',
      'USF MARIA AUXILIADORA',
      'USF MONTE SOCIEDAD',
      'PS MARIA MEDIANERA',
    ],
  },
  {
    name: 'JOSE FALCON',
    color: '#2563EB',
    day1: 4,
    day2: 18,
    services: [
      'HD JOSE FALCON',
      'PS OLIVORIO TALAVERA',
      'USF FALCON SANTA ROSA',
    ],
  },
  {
    name: 'NUEVA ASUNCION',
    color: '#D97706',
    day1: 5,
    day2: 19,
    services: ["USF CHACO'I"],
  },
  {
    name: 'GRAL BRUGUEZ',
    color: '#7C3AED',
    day1: 6,
    day2: 20,
    services: ['PS CADETE PANDO', 'USF GRAL BRUGUEZ'],
  },
  {
    name: 'VILLA HAYES',
    color: '#059669',
    day1: 7,
    day2: 21,
    services: [
      'HR VILLA HAYES',
      'USF RIO VERDE 325',
      'PS REMANSITO',
      'USF BOUVIER',
      'USF CIUDAD NUEVA',
      'USF SAN JORGE',
      'USF POZO COLORADO',
      'USF PAI ROBERTO',
    ],
  },
  {
    name: 'PINASCO',
    color: '#E11D48',
    day1: 8,
    day2: 22,
    services: ['USF MEMON', 'USF PTO PINASCO'],
  },
  {
    name: 'NANAWA',
    color: '#0284C7',
    day1: 9,
    day2: 23,
    services: ['CS NANAWA', 'PS GASPAR R DE FRANCIA'],
  },
  {
    name: 'IRALA FERNANDEZ',
    color: '#9333EA',
    day1: 10,
    day2: 24,
    services: [
      'CS IRALA FERNANDEZ',
      'PROVADO PARATODO',
      'PS NUEVA VIDA',
      'PS SANTA AURELIA',
      'USF 1 PIONEROS',
      'USF 2 EL ESTRIBO',
      'USF 3 CONAMOCTOLOLAC',
      'USF CAMPO ACEVAL',
      'VAC PRIV IND PARATODO',
      'PRIVADO LOLITA',
      'PS 10 LEGUAS',
    ],
  },
  {
    name: 'ESTEBAN MARTINEZ',
    color: '#EA580C',
    day1: 11,
    day2: 25,
    services: ['USF ESTEBAN MARTINEZ', 'USF LAGUNA ESCALANTE'],
  },
];

export function seedIfEmpty(): void {
  const db = getDb();
  const countRow = db.prepare('SELECT COUNT(*) as total FROM districts').get() as { total: number };
  if (countRow.total > 0) return;

  const insertDistrict = db.prepare(
    'INSERT INTO districts (name, color, description) VALUES (?, ?, ?)'
  );
  const insertService = db.prepare(
    'INSERT INTO services (name, district_id, contact_name, phone, pickup_day_1, pickup_day_2, active, notes) VALUES (?, ?, ?, ?, ?, ?, 1, ?)'
  );

  const runSeed = db.transaction(() => {
    for (const dist of DISTRICT_CATALOG) {
      const districtId = Number(
        insertDistrict.run(dist.name, dist.color, `${dist.services.length} servicios asignados`).lastInsertRowid
      );
      for (const svcName of dist.services) {
        insertService.run(svcName, districtId, '', '', dist.day1, dist.day2, '');
      }
    }
  });

  runSeed();
}

let backupTimer: ReturnType<typeof setTimeout> | null = null;

export function scheduleAutoBackup(): void {
  const db = getDb();
  const setting = db.prepare("SELECT value FROM app_settings WHERE key = 'auto_backup'").get() as { value: string } | undefined;
  if (setting?.value === 'false') return;

  if (backupTimer) {
    clearTimeout(backupTimer);
  }
  backupTimer = setTimeout(() => {
    void createBackup('auto').catch((err) => {
      console.error('Error en respaldo automático SQLite:', err);
    });
  }, 1500);
}

export async function createBackup(triggerType: 'auto' | 'manual' | 'startup' = 'manual'): Promise<{
  id: number;
  filename: string;
  trigger_type: string;
  size_bytes: number;
  created_at: string;
}> {
  const db = getDb();
  const now = new Date();
  const stamp = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}_${pad2(now.getHours())}-${pad2(now.getMinutes())}-${pad2(now.getSeconds())}`;
  const filename = `respaldo_${stamp}_${triggerType}.db`;
  const targetPath = path.join(BACKUPS_DIR, filename);

  await db.backup(targetPath);
  const stats = fs.statSync(targetPath);

  const info = db
    .prepare('INSERT INTO backups (filename, trigger_type, size_bytes) VALUES (?, ?, ?)')
    .run(filename, triggerType, stats.size);

  const oldRows = db
    .prepare('SELECT id, filename FROM backups ORDER BY id DESC LIMIT -1 OFFSET 25')
    .all() as Array<{ id: number; filename: string }>;

  for (const row of oldRows) {
    const oldPath = resolveSafeBackupPath(row.filename);
    if (oldPath && fs.existsSync(oldPath)) {
      fs.unlinkSync(oldPath);
    }
    db.prepare('DELETE FROM backups WHERE id = ?').run(row.id);
  }

  return db.prepare('SELECT * FROM backups WHERE id = ?').get(info.lastInsertRowid) as {
    id: number;
    filename: string;
    trigger_type: string;
    size_bytes: number;
    created_at: string;
  };
}

export function resolveSafeBackupPath(filename: string): string | null {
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

export async function restoreBackup(filename: string): Promise<boolean> {
  const safePath = resolveSafeBackupPath(filename);
  if (!safePath || !fs.existsSync(safePath)) {
    return false;
  }

  await createBackup('auto');

  closeDatabase();
  fs.copyFileSync(safePath, DB_PATH);
  for (const suffix of ['-wal', '-shm']) {
    const sidecar = DB_PATH + suffix;
    if (fs.existsSync(sidecar)) {
      fs.unlinkSync(sidecar);
    }
  }
  dbInstance = openFromFile();
  return true;
}
