import { Platform } from "react-native";
import type { SQLiteDatabase } from "expo-sqlite";

let _db: SQLiteDatabase | null = null;

export function getDb(): SQLiteDatabase {
  if (!_db) throw new Error("DB not initialized — call initDb() first");
  return _db;
}

export function getMetaValue(key: string): string | null {
  if (!_db) return null;
  const row = _db.getFirstSync<{ value: string }>(`SELECT value FROM meta WHERE key = ?`, [key]);
  return row?.value ?? null;
}

export function setMetaValue(key: string, value: string): void {
  if (!_db) return;
  _db.runSync(`INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)`, [key, value]);
}

export function initDb(): void {
  if (Platform.OS === "web") return;
  if (_db) return;
  const SQLite = require("expo-sqlite");
  _db = SQLite.openDatabaseSync("bridge_field.db");
  _db!.execSync(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS photo_logs (
      id            TEXT PRIMARY KEY,
      server_id     INTEGER,
      title         TEXT,
      state         TEXT,
      structure_id  TEXT,
      team          TEXT,
      date          TEXT,
      synced        INTEGER NOT NULL DEFAULT 0,
      dirty         INTEGER NOT NULL DEFAULT 1,
      created_at    TEXT NOT NULL,
      updated_at    TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS photo_entries (
      id            TEXT PRIMARY KEY,
      server_id     INTEGER,
      log_id        TEXT NOT NULL,
      sort_order    INTEGER NOT NULL DEFAULT 0,
      dso           INTEGER,
      entry_type    TEXT NOT NULL DEFAULT 'inventory',
      photo_number  TEXT,
      category      TEXT,
      location      TEXT,
      looking       TEXT,
      description   TEXT,
      fua           INTEGER,
      is_required   INTEGER,
      photo_url     TEXT,
      local_photo   TEXT,
      synced        INTEGER NOT NULL DEFAULT 0,
      dirty         INTEGER NOT NULL DEFAULT 1,
      created_at    TEXT NOT NULL,
      updated_at    TEXT NOT NULL,
      FOREIGN KEY (log_id) REFERENCES photo_logs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS sync_queue (
      id         TEXT PRIMARY KEY,
      op_type    TEXT NOT NULL,
      payload    TEXT NOT NULL,
      created_at TEXT NOT NULL,
      attempts   INTEGER NOT NULL DEFAULT 0,
      last_error TEXT
    );

    CREATE TABLE IF NOT EXISTS description_shortcuts (
      id         TEXT PRIMARY KEY,
      text       TEXT NOT NULL,
      category   TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS location_shortcuts (
      id         TEXT PRIMARY KEY,
      text       TEXT NOT NULL,
      category   TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS template_categories (
      id          TEXT PRIMARY KEY,
      template_id TEXT NOT NULL,
      category    TEXT NOT NULL,
      entry_type  TEXT NOT NULL,
      sort_order  INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS template_entries (
      id          TEXT PRIMARY KEY,
      template_id TEXT NOT NULL,
      sort_order  INTEGER NOT NULL DEFAULT 0,
      dso         INTEGER,
      entry_type  TEXT NOT NULL,
      category    TEXT,
      description TEXT,
      looking     TEXT,
      location    TEXT,
      fua         INTEGER,
      is_required INTEGER
    );

    CREATE TABLE IF NOT EXISTS custom_categories (
      id         TEXT PRIMARY KEY,
      text       TEXT NOT NULL,
      entry_type TEXT NOT NULL DEFAULT 'defect',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recent_categories (
      id          TEXT PRIMARY KEY,
      template_id TEXT NOT NULL,
      entry_type  TEXT NOT NULL,
      category    TEXT NOT NULL,
      used_at     TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS templates (
      id   TEXT PRIMARY KEY,
      name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS meta (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS camera_locations (
      id         TEXT PRIMARY KEY,
      label      TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
  `);

  // Schema migrations — each is a no-op if the column already exists.
  try { _db!.execSync(`ALTER TABLE camera_locations ADD COLUMN photo_type TEXT NOT NULL DEFAULT 'inventory'`); } catch {}
  try { _db!.execSync(`ALTER TABLE photo_logs ADD COLUMN stations_ahead TEXT`); } catch {}
  try { _db!.execSync(`ALTER TABLE photo_logs ADD COLUMN field_complete INTEGER NOT NULL DEFAULT 0`); } catch {}
  // Templates — store hiddenColumns and fuaLabel synced from server
  try { _db!.execSync(`ALTER TABLE templates ADD COLUMN hidden_columns TEXT`); } catch {}
  try { _db!.execSync(`ALTER TABLE templates ADD COLUMN fua_label TEXT`); } catch {}
  // Template entries — store repair/comment/flag defaults from server
  try { _db!.execSync(`ALTER TABLE template_entries ADD COLUMN repair_category TEXT`); } catch {}
  try { _db!.execSync(`ALTER TABLE template_entries ADD COLUMN comment_status TEXT`); } catch {}
  try { _db!.execSync(`ALTER TABLE template_entries ADD COLUMN report_flag INTEGER`); } catch {}
  // Photo entries — per-entry editable values
  try { _db!.execSync(`ALTER TABLE photo_entries ADD COLUMN repair_category TEXT`); } catch {}
  try { _db!.execSync(`ALTER TABLE photo_entries ADD COLUMN comment_status TEXT`); } catch {}
  try { _db!.execSync(`ALTER TABLE photo_entries ADD COLUMN report_flag INTEGER NOT NULL DEFAULT 0`); } catch {}
  // Photo entries — telemetry captured at shutter time
  try { _db!.execSync(`ALTER TABLE photo_entries ADD COLUMN gps_lat REAL`); } catch {}
  try { _db!.execSync(`ALTER TABLE photo_entries ADD COLUMN gps_lon REAL`); } catch {}
  try { _db!.execSync(`ALTER TABLE photo_entries ADD COLUMN gps_accuracy_ft REAL`); } catch {}
  try { _db!.execSync(`ALTER TABLE photo_entries ADD COLUMN altitude_ft REAL`); } catch {}
  try { _db!.execSync(`ALTER TABLE photo_entries ADD COLUMN heading_deg REAL`); } catch {}

  // If the templates table is empty (newly created for existing users), clear the
  // stored fingerprint so pullTemplates() does a full re-write and populates it.
  const templateCount = _db!.getFirstSync<{ c: number }>(`SELECT COUNT(*) AS c FROM templates`);
  if ((templateCount?.c ?? 0) === 0) {
    _db!.runSync(`DELETE FROM meta WHERE key = 'templates_fingerprint'`);
  }

  // Seed inventory camera location chips if none exist yet.
  const invLocCount = _db!.getFirstSync<{ c: number }>(
    `SELECT COUNT(*) AS c FROM camera_locations WHERE photo_type='inventory'`
  );
  if ((invLocCount?.c ?? 0) === 0) {
    const ts = new Date().toISOString();
    const seeds: Array<[string, string, number]> = [
      ["cam-loc-inv-1", "On Top of Deck", 1],
      ["cam-loc-inv-2", "Joint", 2],
      ["cam-loc-inv-3", "Abutment", 3],
      ["cam-loc-inv-4", "Bent", 4],
    ];
    for (const [id, label, so] of seeds) {
      _db!.runSync(
        `INSERT OR IGNORE INTO camera_locations (id, label, photo_type, sort_order, created_at) VALUES (?, ?, 'inventory', ?, ?)`,
        [id, label, so, ts]
      );
    }
  }

  // Seed defect camera location chips if none exist yet.
  const defLocCount = _db!.getFirstSync<{ c: number }>(
    `SELECT COUNT(*) AS c FROM camera_locations WHERE photo_type='defect'`
  );
  if ((defLocCount?.c ?? 0) === 0) {
    const ts = new Date().toISOString();
    const seeds: Array<[string, string, number]> = [
      ["cam-loc-def-1", "Deck Surface", 1],
      ["cam-loc-def-2", "Soffit", 2],
      ["cam-loc-def-3", "Pier", 3],
      ["cam-loc-def-4", "Abutment", 4],
    ];
    for (const [id, label, so] of seeds) {
      _db!.runSync(
        `INSERT OR IGNORE INTO camera_locations (id, label, photo_type, sort_order, created_at) VALUES (?, ?, 'defect', ?, ?)`,
        [id, label, so, ts]
      );
    }
  }

  const locCount = _db!.getFirstSync<{ c: number }>(
    `SELECT COUNT(*) AS c FROM location_shortcuts`
  );
  if ((locCount?.c ?? 0) === 0) {
    const ts = new Date().toISOString();
    const seeds: Array<[string, string, string, number]> = [
      ["loc-seed-1", "Top of deck", "Deck", 1],
      ["loc-seed-2", "Underside of deck", "Deck", 2],
      ["loc-seed-3", "Top of deck, Span 1", "Deck", 3],
      ["loc-seed-4", "Underside of deck, Span 1", "Deck", 4],
      ["loc-seed-5", "Top of deck, Span 2", "Deck", 5],
      ["loc-seed-6", "Underside of deck, Span 2", "Deck", 6],
    ];
    for (const [id, text, category, so] of seeds) {
      _db!.runSync(
        `INSERT INTO location_shortcuts (id, text, category, sort_order, created_at) VALUES (?, ?, ?, ?, ?)`,
        [id, text, category, so, ts]
      );
    }
  }
}
