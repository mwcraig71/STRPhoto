import { Platform } from "react-native";
import { getDb } from "./db";
import { localId, now } from "./localId";

export type OpType =
  | "create_log"
  | "update_log"
  | "create_entry"
  | "update_entry"
  | "delete_entry"
  | "upload_photo"
  | "rewrite_description";

export interface SyncOp {
  id: string;
  op_type: OpType;
  payload: Record<string, unknown>;
  created_at: string;
  attempts: number;
  last_error: string | null;
}

export function enqueue(opType: OpType, payload: Record<string, unknown>): string {
  if (Platform.OS === "web") return "";
  const db = getDb();
  const id = localId();
  db.runSync(
    `INSERT INTO sync_queue (id, op_type, payload, created_at, attempts, last_error)
     VALUES (?, ?, ?, ?, 0, NULL)`,
    [id, opType, JSON.stringify(payload), now()]
  );
  return id;
}

export function getPendingOps(): SyncOp[] {
  if (Platform.OS === "web") return [];
  const db = getDb();
  const rows = db.getAllSync<{
    id: string;
    op_type: string;
    payload: string;
    created_at: string;
    attempts: number;
    last_error: string | null;
  }>(`SELECT * FROM sync_queue ORDER BY created_at ASC`);
  return rows.map((r) => ({
    ...r,
    op_type: r.op_type as OpType,
    payload: JSON.parse(r.payload) as Record<string, unknown>,
  }));
}

export function dequeue(id: string): void {
  if (Platform.OS === "web") return;
  const db = getDb();
  db.runSync(`DELETE FROM sync_queue WHERE id = ?`, [id]);
}

export function markAttempt(id: string, error: string): void {
  if (Platform.OS === "web") return;
  const db = getDb();
  db.runSync(
    `UPDATE sync_queue SET attempts = attempts + 1, last_error = ? WHERE id = ?`,
    [error, id]
  );
}

export function getPendingCount(): number {
  if (Platform.OS === "web") return 0;
  const db = getDb();
  const row = db.getFirstSync<{ n: number }>(`SELECT COUNT(*) as n FROM sync_queue`);
  return row?.n ?? 0;
}

/**
 * Reset all queued ops to 0 attempts / no error so the next sync retries them
 * from scratch without the accumulated failure count.
 */
export function resetQueueAttempts(): void {
  if (Platform.OS === "web") return;
  const db = getDb();
  db.runSync(`UPDATE sync_queue SET attempts = 0, last_error = NULL`);
}

/**
 * Discard all pending operations and mark every local record as dirty=0 so
 * the pending count drops to zero. Use this only as a last resort when
 * operations are permanently stuck and the user wants a clean slate.
 * Records that already have a server_id are safe — they exist on the server.
 * Records that were never pushed (no server_id) will remain local-only.
 */
export function discardQueue(): void {
  if (Platform.OS === "web") return;
  const db = getDb();
  db.runSync(`DELETE FROM sync_queue`);
  db.runSync(`UPDATE photo_logs SET dirty = 0 WHERE dirty = 1`);
  db.runSync(`UPDATE photo_entries SET dirty = 0 WHERE dirty = 1`);
}

/** Returns true if there is a queued rewrite_description op for the given local entry id. */
export function hasPendingRewrite(entryLocalId: string): boolean {
  if (Platform.OS === "web") return false;
  const db = getDb();
  const row = db.getFirstSync<{ n: number }>(
    `SELECT COUNT(*) as n FROM sync_queue WHERE op_type = 'rewrite_description' AND json_extract(payload, '$.entryLocalId') = ?`,
    [entryLocalId]
  );
  return (row?.n ?? 0) > 0;
}
