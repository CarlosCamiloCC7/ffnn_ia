import initSqlJs, { Database, SqlJsStatic } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';

const STORAGE_KEY = 'ffnn_ai_sqlite_v1';

let sqlPromise: Promise<SqlJsStatic> | null = null;
let dbPromise: Promise<Database> | null = null;

type SqlValue = number | string | Uint8Array | null;
type SqliteParams = SqlValue[];

const loadSql = () => {
  if (!sqlPromise) {
    sqlPromise = initSqlJs({
      locateFile: (file: string) => (file === 'sql-wasm.wasm' ? wasmUrl : file),
    });
  }
  return sqlPromise;
};

const ensureDatabase = async (): Promise<Database> => {
  if (!dbPromise) {
    dbPromise = (async () => {
      const SQL = await loadSql();
      let db: Database;

      if (typeof window !== 'undefined' && window.localStorage) {
        const stored = window.localStorage.getItem(STORAGE_KEY);
        if (stored) {
          const binary = base64ToUint8Array(stored);
          db = new SQL.Database(binary);
        } else {
          db = new SQL.Database();
          ensureSchema(db);
          seedData(db);
          persist(db);
        }
      } else {
        db = new SQL.Database();
        ensureSchema(db);
        seedData(db);
      }

      ensureSchema(db);
      return db;
    })();
  }

  return dbPromise;
};

const ensureSchema = (db: Database) => {
  db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS leads (
      id TEXT PRIMARY KEY,
      phone TEXT UNIQUE NOT NULL,
      name TEXT,
      segment TEXT,
      bank_relation TEXT NOT NULL,
      estimated_income REAL,
      activity_level TEXT,
      profitability_level TEXT,
      notes TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      lead_id TEXT,
      state TEXT NOT NULL,
      slots TEXT DEFAULT '{}',
      offer TEXT,
      risk_score REAL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      closed_at TEXT,
      FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      role TEXT NOT NULL,
      text TEXT NOT NULL,
      tags TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      metadata TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_conversations_lead_id ON conversations(lead_id);
    CREATE INDEX IF NOT EXISTS idx_conversations_state ON conversations(state);
    CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages(conversation_id);
    CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages(created_at);
    CREATE INDEX IF NOT EXISTS idx_events_conversation_id ON events(conversation_id);
    CREATE INDEX IF NOT EXISTS idx_events_type ON events(event_type);
  `);

  try {
    db.exec('ALTER TABLE leads ADD COLUMN activity_level TEXT;');
  } catch (error) {
    // ignore duplicate column errors
  }

  try {
    db.exec('ALTER TABLE leads ADD COLUMN profitability_level TEXT;');
  } catch (error) {
    // ignore duplicate column errors
  }

  db.exec(`
    UPDATE leads SET activity_level = COALESCE(activity_level, 'media');
    UPDATE leads SET profitability_level = COALESCE(profitability_level, 'media');
  `);
};

const seedData = (db: Database) => {
  const result = db.exec('SELECT COUNT(*) as count FROM leads');
  const rawCount = result?.[0]?.values?.[0]?.[0];
  const count = typeof rawCount === 'number' ? rawCount : Number(rawCount ?? 0);

  if (Number.isFinite(count) && count > 0) return;

  const now = new Date().toISOString();
  const insert = db.prepare(
    `INSERT INTO leads (id, phone, name, segment, bank_relation, estimated_income, activity_level, profitability_level, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const existsStmt = db.prepare('SELECT COUNT(*) as count FROM leads WHERE phone = ?');

  const demoLeads = [
    {
      id: generateId(),
      phone: '+59170000001',
      name: 'Ana Rodríguez',
      segment: 'VIP',
      bank_relation: 'cliente',
      estimated_income: 8500,
      activity_level: 'alta',
      profitability_level: 'alta',
      notes: 'Campaña digital - formulario web',
    },
    {
      id: generateId(),
      phone: '+59170000002',
      name: 'Luis Fernández',
      segment: 'Masivo',
      bank_relation: 'prospecto',
      estimated_income: 4500,
      activity_level: 'media',
      profitability_level: 'media',
      notes: 'Lista fría - feria inmobiliaria',
    },
    {
      id: generateId(),
      phone: '+59170000003',
      name: 'María Pérez',
      segment: 'Premium',
      bank_relation: 'cliente',
      estimated_income: 6200,
      activity_level: 'alta',
      profitability_level: 'media',
      notes: 'Referido por ejecutivo',
    },
    {
      id: generateId(),
      phone: '+59170000004',
      name: 'Carlos Gutiérrez',
      segment: 'Pyme',
      bank_relation: 'cliente',
      estimated_income: 10500,
      activity_level: 'alta',
      profitability_level: 'alta',
      notes: 'Renovación de línea con buen historial',
    },
    {
      id: generateId(),
      phone: '+59170000005',
      name: 'Verónica Salinas',
      segment: 'Joven',
      bank_relation: 'prospecto',
      estimated_income: 3800,
      activity_level: 'media',
      profitability_level: 'baja',
      notes: 'Reciente campaña en redes sociales',
    },
    {
      id: generateId(),
      phone: '+59170000006',
      name: 'Mauricio Paredes',
      segment: 'Masivo',
      bank_relation: 'cliente',
      estimated_income: 5400,
      activity_level: 'baja',
      profitability_level: 'media',
      notes: 'Cuenta sueldo activa, pocas transacciones',
    },
  ];

  demoLeads.forEach((lead) => {
    existsStmt.bind([lead.phone]);
    let exists = false;
    if (existsStmt.step()) {
      const row = existsStmt.getAsObject() as { count?: number };
      exists = Number(row.count ?? 0) > 0;
    }
    existsStmt.reset();

    if (exists) return;

    insert.run([
      lead.id,
      lead.phone,
      lead.name,
      lead.segment,
      lead.bank_relation,
      lead.estimated_income,
      lead.activity_level,
      lead.profitability_level,
      lead.notes,
      now,
    ]);
  });

  insert.free();
  existsStmt.free();
};

const persist = (db: Database) => {
  if (typeof window === 'undefined' || !window.localStorage) return;

  const data = db.export();
  window.localStorage.setItem(STORAGE_KEY, uint8ArrayToBase64(data));
};

const uint8ArrayToBase64 = (data: Uint8Array): string => {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < data.length; i += chunkSize) {
    const chunk = data.subarray(i, Math.min(i + chunkSize, data.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
};

const base64ToUint8Array = (base64: string): Uint8Array => {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
};

export const withDatabase = async <T>(fn: (db: Database) => T | Promise<T>, options?: { persist?: boolean }) => {
  const db = await ensureDatabase();
  const result = await fn(db);

  if (options?.persist !== false) {
    persist(db);
  }

  return result;
};

export const query = async <T = Record<string, unknown>>(sql: string, params: SqliteParams = []): Promise<T[]> => {
  return withDatabase<T[]>(
    (db) => {
      const statement = db.prepare(sql);
      statement.bind(params);

      const rows: T[] = [];
      while (statement.step()) {
        rows.push(statement.getAsObject() as T);
      }

      statement.free();
      return rows;
    },
    { persist: false },
  );
};

export const querySingle = async <T = Record<string, unknown>>(sql: string, params: SqliteParams = []): Promise<T | null> => {
  const rows = await query<T>(sql, params);
  return rows[0] ?? null;
};

export const execute = async (sql: string, params: SqliteParams = []): Promise<void> => {
  await withDatabase((db) => {
    const statement = db.prepare(sql);
    statement.bind(params);
    statement.step();
    statement.free();
  });
};

export const runInTransaction = async (fn: (db: Database) => void | Promise<void>) => {
  const db = await ensureDatabase();
  db.exec('BEGIN');
  try {
    await fn(db);
    db.exec('COMMIT');
    persist(db);
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
};

export const generateId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  const template = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx';
  return template.replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16);
    const value = char === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
};

export const resetDatabase = async (): Promise<void> => {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(STORAGE_KEY);
  }
  dbPromise = null;
};
