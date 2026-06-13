import { Platform } from "react-native";
import { getDb } from "./db";
import { localId, now } from "./localId";

export interface Category {
  id: string;
  name: string;
  sort_order: number;
  created_at: string;
}

export function getCategories(): Category[] {
  if (Platform.OS === "web") return [];
  return getDb().getAllSync<Category>(
    `SELECT * FROM categories ORDER BY sort_order ASC, created_at ASC`
  );
}

export function createCategory(name: string): void {
  if (Platform.OS === "web") return;
  const db = getDb();
  const row = db.getFirstSync<{ m: number | null }>(
    `SELECT MAX(sort_order) AS m FROM categories`
  );
  db.runSync(
    `INSERT INTO categories (id, name, sort_order, created_at) VALUES (?, ?, ?, ?)`,
    [localId(), name.trim(), (row?.m ?? 0) + 1, now()]
  );
}

export function updateCategory(id: string, name: string): void {
  if (Platform.OS === "web") return;
  getDb().runSync(`UPDATE categories SET name=? WHERE id=?`, [name.trim(), id]);
}

export function deleteCategory(id: string): void {
  if (Platform.OS === "web") return;
  getDb().runSync(`DELETE FROM categories WHERE id=?`, [id]);
}
