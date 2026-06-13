import { Platform } from "react-native";
import { getDb } from "./db";
import { localId, now } from "./localId";

export interface TemplateCategory {
  id: string;
  template_id: string;
  category: string;
  entry_type: string;
  sort_order: number;
}

export interface CustomCategory {
  id: string;
  text: string;
  entry_type: string;
  sort_order: number;
  created_at: string;
}

export function getTemplateCategoriesFromDb(
  templateId: string,
  entryType: string
): string[] {
  if (Platform.OS === "web") return [];
  const rows = getDb().getAllSync<{ category: string }>(
    `SELECT category FROM template_categories
     WHERE template_id = ? AND entry_type = ?
     ORDER BY sort_order ASC`,
    [templateId, entryType]
  );
  return rows.map((r) => r.category);
}

/**
 * Upsert the synced categories for one template+entryType combination.
 * Deletes stale rows for that combo before inserting fresh ones.
 */
export function upsertTemplateCategoriesForType(
  templateId: string,
  entryType: string,
  categories: string[]
): void {
  if (Platform.OS === "web") return;
  const db = getDb();
  db.runSync(
    `DELETE FROM template_categories WHERE template_id = ? AND entry_type = ?`,
    [templateId, entryType]
  );
  categories.forEach((cat, idx) => {
    db.runSync(
      `INSERT INTO template_categories (id, template_id, category, entry_type, sort_order)
       VALUES (?, ?, ?, ?, ?)`,
      [`${templateId}-${entryType}-${idx}`, templateId, cat, entryType, idx]
    );
  });
}

export function getCustomCategories(entryType: string): CustomCategory[] {
  if (Platform.OS === "web") return [];
  return getDb().getAllSync<CustomCategory>(
    `SELECT * FROM custom_categories WHERE entry_type = ? ORDER BY sort_order ASC, created_at ASC`,
    [entryType]
  );
}

export function getAllCustomCategories(): CustomCategory[] {
  if (Platform.OS === "web") return [];
  return getDb().getAllSync<CustomCategory>(
    `SELECT * FROM custom_categories ORDER BY entry_type ASC, sort_order ASC, created_at ASC`
  );
}

export function createCustomCategory(text: string, entryType: string): void {
  if (Platform.OS === "web") return;
  const db = getDb();
  const row = db.getFirstSync<{ m: number | null }>(
    `SELECT MAX(sort_order) AS m FROM custom_categories WHERE entry_type = ?`,
    [entryType]
  );
  db.runSync(
    `INSERT INTO custom_categories (id, text, entry_type, sort_order, created_at) VALUES (?, ?, ?, ?, ?)`,
    [localId(), text.trim(), entryType, (row?.m ?? 0) + 1, now()]
  );
}

export function updateCustomCategory(
  id: string,
  text: string,
  entryType: string
): void {
  if (Platform.OS === "web") return;
  getDb().runSync(
    `UPDATE custom_categories SET text = ?, entry_type = ? WHERE id = ?`,
    [text.trim(), entryType, id]
  );
}

export function deleteCustomCategory(id: string): void {
  if (Platform.OS === "web") return;
  getDb().runSync(`DELETE FROM custom_categories WHERE id = ?`, [id]);
}

const RECENT_LIMIT = 5;

/**
 * Record a category selection in the recents list for the given template + entry type.
 * Keeps only the most recent RECENT_LIMIT entries per template+entryType.
 */
export function recordRecentCategory(
  templateId: string,
  entryType: string,
  category: string
): void {
  if (Platform.OS === "web" || !templateId || !category) return;
  const db = getDb();
  const id = `${templateId}:${entryType}:${category}`;
  db.runSync(
    `INSERT OR REPLACE INTO recent_categories (id, template_id, entry_type, category, used_at)
     VALUES (?, ?, ?, ?, ?)`,
    [id, templateId, entryType, category, new Date().toISOString()]
  );
  db.runSync(
    `DELETE FROM recent_categories
     WHERE template_id = ? AND entry_type = ?
       AND id NOT IN (
         SELECT id FROM recent_categories
         WHERE template_id = ? AND entry_type = ?
         ORDER BY used_at DESC
         LIMIT ?
       )`,
    [templateId, entryType, templateId, entryType, RECENT_LIMIT]
  );
}

/**
 * Delete all recent_categories rows for a specific template + entry type.
 */
export function clearRecentCategories(
  templateId: string,
  entryType: string
): void {
  if (Platform.OS === "web" || !templateId) return;
  getDb().runSync(
    `DELETE FROM recent_categories WHERE template_id = ? AND entry_type = ?`,
    [templateId, entryType]
  );
}

/**
 * Delete all rows from recent_categories regardless of template or entry type.
 */
export function clearAllRecentCategories(): void {
  if (Platform.OS === "web") return;
  getDb().runSync(`DELETE FROM recent_categories`);
}

/**
 * Get the most recently used categories for a template + entry type,
 * ordered most-recent first.
 */
export function getRecentCategories(
  templateId: string | null | undefined,
  entryType: string
): string[] {
  if (Platform.OS === "web" || !templateId) return [];
  const rows = getDb().getAllSync<{ category: string }>(
    `SELECT category FROM recent_categories
     WHERE template_id = ? AND entry_type = ?
     ORDER BY used_at DESC
     LIMIT ?`,
    [templateId, entryType, RECENT_LIMIT]
  );
  return rows.map((r) => r.category);
}
