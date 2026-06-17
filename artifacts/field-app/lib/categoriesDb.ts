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

export interface AvailableTemplate {
  id: string;
  name: string;
  hidden_columns: string | null;
  fua_label: string | null;
}

/**
 * Persist a template's id, display name, hiddenColumns, and fuaLabel so the
 * field app can honour the web-app column visibility settings per template.
 */
export function upsertTemplate(
  id: string,
  name: string,
  hiddenColumns?: object | null,
  fuaLabel?: string | null
): void {
  if (Platform.OS === "web") return;
  getDb().runSync(
    `INSERT OR REPLACE INTO templates (id, name, hidden_columns, fua_label) VALUES (?, ?, ?, ?)`,
    [
      id,
      name,
      hiddenColumns ? JSON.stringify(hiddenColumns) : null,
      fuaLabel ?? null,
    ]
  );
}

/**
 * Return the parsed hiddenColumns object for a template, keyed by column name.
 * Returns {} if the template is unknown or has no visibility settings.
 */
export function getTemplateHiddenColumns(
  templateId: string | null | undefined
): Record<string, boolean> {
  if (Platform.OS === "web" || !templateId) return {};
  const row = getDb().getFirstSync<{ hidden_columns: string | null }>(
    `SELECT hidden_columns FROM templates WHERE id = ?`,
    [templateId]
  );
  if (!row?.hidden_columns) return {};
  try {
    return JSON.parse(row.hidden_columns) as Record<string, boolean>;
  } catch {
    return {};
  }
}

/**
 * Return the display name for a template ID, falling back to the ID itself
 * if the template hasn't been synced yet.
 */
export function getTemplateName(templateId: string | null | undefined): string {
  if (!templateId) return "";
  if (Platform.OS === "web") return templateId;
  const row = getDb().getFirstSync<{ name: string }>(
    `SELECT name FROM templates WHERE id = ?`,
    [templateId]
  );
  return row?.name ?? templateId;
}

/**
 * Return the FUA column label for a template (e.g. "FUA?" or "Follow-Up Action").
 */
export function getTemplateFuaLabel(
  templateId: string | null | undefined
): string {
  if (Platform.OS === "web" || !templateId) return "FUA?";
  const row = getDb().getFirstSync<{ fua_label: string | null }>(
    `SELECT fua_label FROM templates WHERE id = ?`,
    [templateId]
  );
  return row?.fua_label ?? "FUA?";
}

/**
 * Return all templates cached from the server, in insertion order.
 * Returns an empty array before the first successful sync.
 */
export function getAvailableTemplates(): AvailableTemplate[] {
  if (Platform.OS === "web") return [];
  return getDb().getAllSync<AvailableTemplate>(
    `SELECT id, name, hidden_columns, fua_label FROM templates ORDER BY rowid ASC`
  );
}

export interface TemplateEntryRow {
  id: string;
  template_id: string;
  sort_order: number;
  dso: number | null;
  entry_type: string;
  category: string | null;
  description: string | null;
  looking: string | null;
  location: string | null;
  fua: number | null;
  is_required: number | null;
  repair_category: string | null;
  comment_status: string | null;
  report_flag: number | null;
}

export interface IncomingTemplateEntry {
  sortOrder?: number;
  dso?: number | null;
  entryType: string;
  category?: string | null;
  description?: string | null;
  looking?: string | null;
  location?: string | null;
  fua?: boolean | null;
  isRequired?: boolean | null;
  repairCategory?: string | null;
  commentStatus?: string | null;
  reportFlag?: boolean | null;
}

/** Return the full synced template entries for a template, ordered by sort order. */
export function getTemplateEntriesFromDb(templateId: string): TemplateEntryRow[] {
  if (Platform.OS === "web") return [];
  return getDb().getAllSync<TemplateEntryRow>(
    `SELECT * FROM template_entries WHERE template_id = ? ORDER BY sort_order ASC`,
    [templateId]
  );
}

/**
 * Replace the cached full template entries for one template with a fresh set
 * pulled from the server.
 */
export function upsertTemplateEntries(
  templateId: string,
  entries: IncomingTemplateEntry[]
): void {
  if (Platform.OS === "web") return;
  const db = getDb();
  db.runSync(`DELETE FROM template_entries WHERE template_id = ?`, [templateId]);
  entries.forEach((e, idx) => {
    db.runSync(
      `INSERT INTO template_entries
        (id, template_id, sort_order, dso, entry_type, category, description, looking, location, fua, is_required, repair_category, comment_status, report_flag)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        `${templateId}-entry-${idx}`,
        templateId,
        e.sortOrder ?? idx,
        e.dso ?? null,
        e.entryType,
        e.category ?? null,
        e.description ?? null,
        e.looking ?? null,
        e.location ?? null,
        e.fua ? 1 : 0,
        e.isRequired ? 1 : 0,
        e.repairCategory ?? null,
        e.commentStatus ?? null,
        e.reportFlag ? 1 : 0,
      ]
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
