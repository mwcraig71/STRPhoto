import { Platform } from "react-native";
import type { SQLiteDatabase } from "expo-sqlite";

let _db: SQLiteDatabase | null = null;

export function getDb(): SQLiteDatabase {
  if (!_db) throw new Error("DB not initialized — call initDb() first");
  return _db;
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
  `);

  // Remove any previously-seeded default location shortcuts
  _db!.execSync(`
    DELETE FROM location_shortcuts
    WHERE id IN ('loc-seed-1','loc-seed-2','loc-seed-3','loc-seed-4','loc-seed-5','loc-seed-6');
  `);
}
