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
 * Returns the number of distinct bridges (unique structure_id values) that
 * have at least one pending sync operation. Logs without a structure_id each
 * count as their own item so nothing is silently collapsed.
 */
export function getPendingBridgeCount(): number {
  if (Platform.OS === "web") return 0;
  const db = getDb();
  const row = db.getFirstSync<{ n: number }>(`
    WITH log_ids AS (
      SELECT json_extract(payload, '$.localId') AS lid
      FROM sync_queue WHERE op_type = 'create_log'
      UNION
      SELECT json_extract(payload, '$.localLogId')
      FROM sync_queue WHERE op_type IN ('create_entry', 'update_entry')
      UNION
      SELECT l.id FROM sync_queue sq
      JOIN photo_logs l ON l.server_id = CAST(json_extract(sq.payload, '$.serverId') AS INTEGER)
      WHERE sq.op_type = 'update_log'
      UNION
      SELECT e.log_id FROM sync_queue sq
      JOIN photo_entries e ON e.id = json_extract(sq.payload, '$.entryLocalId')
      WHERE sq.op_type IN ('upload_photo', 'rewrite_description')
      UNION
      SELECT e.log_id FROM sync_queue sq
      JOIN photo_entries e ON e.server_id = CAST(json_extract(sq.payload, '$.serverId') AS INTEGER)
      WHERE sq.op_type = 'delete_entry'
    )
    SELECT COUNT(DISTINCT COALESCE(NULLIF(l.structure_id, ''), l.id)) AS n
    FROM log_ids li
    JOIN photo_logs l ON l.id = li.lid
  `);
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
