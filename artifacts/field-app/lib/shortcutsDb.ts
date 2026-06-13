import { Platform } from "react-native";
import { getDb } from "./db";
import { localId, now } from "./localId";

export interface DescriptionShortcut {
  id: string;
  text: string;
  category: string | null;
  sort_order: number;
  created_at: string;
}

export interface LocationShortcut {
  id: string;
  text: string;
  category: string | null;
  sort_order: number;
  created_at: string;
}

export function getDescriptionShortcuts(): DescriptionShortcut[] {
  if (Platform.OS === "web") return [];
  return getDb().getAllSync<DescriptionShortcut>(
    `SELECT * FROM description_shortcuts ORDER BY sort_order ASC, created_at ASC`
  );
}

export function createDescriptionShortcut(text: string, category?: string | null): void {
  if (Platform.OS === "web") return;
  const db = getDb();
  const row = db.getFirstSync<{ m: number | null }>(
    `SELECT MAX(sort_order) AS m FROM description_shortcuts`
  );
  db.runSync(
    `INSERT INTO description_shortcuts (id, text, category, sort_order, created_at) VALUES (?, ?, ?, ?, ?)`,
    [localId(), text.trim(), category?.trim() ?? null, (row?.m ?? 0) + 1, now()]
  );
}

export function updateDescriptionShortcut(id: string, text: string, category?: string | null): void {
  if (Platform.OS === "web") return;
  getDb().runSync(
    `UPDATE description_shortcuts SET text=?, category=? WHERE id=?`,
    [text.trim(), category?.trim() ?? null, id]
  );
}

export function deleteDescriptionShortcut(id: string): void {
  if (Platform.OS === "web") return;
  getDb().runSync(`DELETE FROM description_shortcuts WHERE id=?`, [id]);
}

export function getLocationShortcuts(): LocationShortcut[] {
  if (Platform.OS === "web") return [];
  return getDb().getAllSync<LocationShortcut>(
    `SELECT * FROM location_shortcuts ORDER BY sort_order ASC, created_at ASC`
  );
}

export function createLocationShortcut(text: string, category?: string | null): void {
  if (Platform.OS === "web") return;
  const db = getDb();
  const row = db.getFirstSync<{ m: number | null }>(
    `SELECT MAX(sort_order) AS m FROM location_shortcuts`
  );
  db.runSync(
    `INSERT INTO location_shortcuts (id, text, category, sort_order, created_at) VALUES (?, ?, ?, ?, ?)`,
    [localId(), text.trim(), category?.trim() ?? null, (row?.m ?? 0) + 1, now()]
  );
}

export function updateLocationShortcut(id: string, text: string, category?: string | null): void {
  if (Platform.OS === "web") return;
  getDb().runSync(
    `UPDATE location_shortcuts SET text=?, category=? WHERE id=?`,
    [text.trim(), category?.trim() ?? null, id]
  );
}

export function deleteLocationShortcut(id: string): void {
  if (Platform.OS === "web") return;
  getDb().runSync(`DELETE FROM location_shortcuts WHERE id=?`, [id]);
}
