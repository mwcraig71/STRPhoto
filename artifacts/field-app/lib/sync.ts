import { Platform } from "react-native";
import { getDb } from "./db";
import { getPendingOps, dequeue, markAttempt } from "./syncQueue";
import { upsertLogFromServer, upsertEntryFromServer, getLog, getEntry } from "./logsDb";
import { localId, now } from "./localId";

const BASE = `https://${process.env.EXPO_PUBLIC_DOMAIN}`;

async function apiFetch(path: string, opts?: RequestInit) {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: { "Content-Type": "application/json", ...(opts?.headers ?? {}) },
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  if (res.status === 204) return null;
  return res.json();
}

function entryToInput(e: {
  sort_order: number;
  entry_type: string;
  dso: number | null;
  category: string | null;
  location: string | null;
  looking: string | null;
  description: string | null;
  fua: number | null;
  is_required: number | null;
}): Record<string, unknown> {
  const body: Record<string, unknown> = {
    sortOrder: e.sort_order,
    entryType: e.entry_type,
    category: e.category ?? "",
    description: e.description ?? "",
    fua: !!e.fua,
    isRequired: !!e.is_required,
  };
  if (e.dso != null) body.dso = e.dso;
  if (e.location != null) body.location = e.location;
  if (e.looking != null) body.looking = e.looking;
  return body;
}

export async function pullLogs(): Promise<void> {
  if (Platform.OS === "web") return;
  const logs = await apiFetch("/api/photo-logs");
  for (const log of logs as any[]) {
    const localLog = upsertLogFromServer(log);
    try {
      const entries = await apiFetch(`/api/photo-logs/${log.id}/entries`);
      for (const entry of entries as any[]) {
        upsertEntryFromServer(entry, localLog.id);
      }
    } catch {
      // entries pull is best-effort
    }
  }
}

export async function flushQueue(): Promise<{ flushed: number; errors: number }> {
  if (Platform.OS === "web") return { flushed: 0, errors: 0 };
  const db = getDb();
  const ops = getPendingOps();
  let flushed = 0;
  let errors = 0;

  for (const op of ops) {
    try {
      if (op.op_type === "create_log") {
        const { localId: lId, ...data } = op.payload as any;
        const created = await apiFetch("/api/photo-logs", {
          method: "POST",
          body: JSON.stringify(data),
        });
        db.runSync(
          `UPDATE photo_logs SET server_id=?, synced=1, dirty=0 WHERE id=?`,
          [created.id, lId]
        );
        dequeue(op.id);
        flushed++;
      } else if (op.op_type === "update_log") {
        const { serverId, ...data } = op.payload as any;
        if (!serverId) { dequeue(op.id); continue; }
        await apiFetch(`/api/photo-logs/${serverId}`, {
          method: "PATCH",
          body: JSON.stringify(data),
        });
        dequeue(op.id);
        flushed++;
      } else if (op.op_type === "create_entry") {
        const { localEntryId, localLogId } = op.payload as any;
        const log = getLog(localLogId);
        if (!log?.server_id) { continue; }
        const entry = getEntry(localEntryId);
        if (!entry) { dequeue(op.id); continue; }
        if (entry.server_id != null) { dequeue(op.id); continue; }
        const created = await apiFetch(`/api/photo-logs/${log.server_id}/entries`, {
          method: "POST",
          body: JSON.stringify(entryToInput(entry)),
        });
        db.runSync(
          `UPDATE photo_entries SET server_id=?, synced=1, dirty=0 WHERE id=?`,
          [created.id, localEntryId]
        );
        dequeue(op.id);
        flushed++;
      } else if (op.op_type === "delete_entry") {
        const { serverId, logServerId } = op.payload as any;
        if (!serverId || !logServerId) { dequeue(op.id); continue; }
        await apiFetch(`/api/photo-logs/${logServerId}/entries/${serverId}`, {
          method: "DELETE",
        });
        dequeue(op.id);
        flushed++;
      } else if (op.op_type === "update_entry") {
        const { serverId, ...data } = op.payload as any;
        if (!serverId) { dequeue(op.id); continue; }
        const logRow = db.getFirstSync<{ log_id: string }>(
          `SELECT log_id FROM photo_entries WHERE server_id=?`,
          [serverId]
        );
        if (!logRow) { dequeue(op.id); continue; }
        const log = getLog(logRow.log_id);
        const logServId = log?.server_id;
        if (!logServId) { continue; }
        await apiFetch(`/api/photo-logs/${logServId}/entries/${serverId}`, {
          method: "PATCH",
          body: JSON.stringify(data),
        });
        db.runSync(
          `UPDATE photo_entries SET dirty=0, synced=1 WHERE server_id=?`,
          [serverId]
        );
        dequeue(op.id);
        flushed++;
      } else if (op.op_type === "upload_photo") {
        const { entryLocalId, localUri } = op.payload as any;
        const uploadRes = await uploadPhoto(localUri);
        if (uploadRes) {
          db.runSync(
            `UPDATE photo_entries SET photo_url=?, local_photo=NULL, dirty=1, updated_at=? WHERE id=?`,
            [uploadRes, now(), entryLocalId]
          );
          const entry = db.getFirstSync<any>(
            `SELECT * FROM photo_entries WHERE id=?`,
            [entryLocalId]
          );
          if (entry?.server_id && entry?.log_id) {
            const log = getLog(entry.log_id);
            if (log?.server_id) {
              await apiFetch(`/api/photo-logs/${log.server_id}/entries/${entry.server_id}`, {
                method: "PATCH",
                body: JSON.stringify({ photoUrl: uploadRes }),
              });
              db.runSync(
                `UPDATE photo_entries SET dirty=0, synced=1 WHERE id=?`,
                [entryLocalId]
              );
            }
          }
          dequeue(op.id);
          flushed++;
        }
      } else {
        dequeue(op.id);
      }
    } catch (err) {
      markAttempt(op.id, String(err));
      errors++;
    }
  }
  return { flushed, errors };
}

async function uploadPhoto(localUri: string): Promise<string | null> {
  try {
    const FileSystem = await import("expo-file-system" as any);
    const fileName = localUri.split("/").pop() ?? "photo.jpg";

    // 1. Get file size so the server can issue a correctly-sized presigned URL
    const info = await FileSystem.getInfoAsync(localUri, { size: true });
    if (!info?.exists) return null;
    const fileSize = typeof info.size === "number" ? info.size : 0;

    // 2. Request a presigned upload URL from our API
    const urlRes = await fetch(`${BASE}/api/storage/uploads/request-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: fileName, size: fileSize, contentType: "image/jpeg" }),
    });
    if (!urlRes.ok) return null;
    const { uploadURL, objectPath } = await urlRes.json() as { uploadURL: string; objectPath: string };

    // 3. PUT the actual file bytes directly to the presigned URL
    const result = await FileSystem.uploadAsync(uploadURL, localUri, {
      httpMethod: "PUT",
      uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
      headers: { "Content-Type": "image/jpeg" },
    });
    if (result.status < 200 || result.status >= 300) return null;

    return objectPath;
  } catch {
    return null;
  }
}
