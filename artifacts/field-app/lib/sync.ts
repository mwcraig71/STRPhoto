import { Platform } from "react-native";
import { getDb, getMetaValue, setMetaValue } from "./db";
import { getPendingOps, dequeue, markAttempt } from "./syncQueue";
import { upsertLogFromServer, upsertEntryFromServer, getLog, getEntry } from "./logsDb";
import { upsertTemplateCategoriesForType, upsertTemplateEntries, upsertTemplate, getAvailableTemplates } from "./categoriesDb";
import { localId, now } from "./localId";
import { authHeaders } from "./auth";

const TEMPLATES_FINGERPRINT_KEY = "templates_fingerprint";

const BASE = `https://${process.env.EXPO_PUBLIC_DOMAIN}`;

export interface SyncOptions {
  /** When true, photos are compressed to the per-template size target before upload. */
  reduceSize?: boolean;
}

export interface PendingPhotoStats {
  count: number;
  totalBytes: number;
}

/** Normalize a template id so "TX - NSTM" and "TX-NSTM" match. */
function normalizeTemplateId(id: string | null | undefined): string {
  return (id ?? "").toUpperCase().replace(/[\s-]+/g, "");
}

/** Ops that keep failing stop retrying after this many attempts; the user
 *  can clear the counter with "retry from scratch" (resetQueueAttempts). */
const MAX_SYNC_ATTEMPTS = 8;

export class AuthError extends Error {
  constructor() {
    super("Session expired — please sign in again");
    this.name = "AuthError";
  }
}

async function apiFetch(path: string, opts?: RequestInit) {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
      ...(opts?.headers ?? {}),
    },
  });
  if (res.status === 401) throw new AuthError();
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
  repair_category?: string | null;
  comment_status?: string | null;
  report_flag?: number | null;
  photo_number?: string | null;
}): Record<string, unknown> {
  const body: Record<string, unknown> = {
    sortOrder: e.sort_order,
    entryType: e.entry_type,
    category: e.category ?? "",
    description: e.description ?? "",
    fua: !!e.fua,
    isRequired: !!e.is_required,
    repairCategory: e.repair_category ?? "",
    commentStatus: e.comment_status ?? "",
    reportFlag: !!e.report_flag,
  };
  if (e.dso != null) body.dso = e.dso;
  if (e.location != null) body.location = e.location;
  if (e.looking != null) body.looking = e.looking;
  if (e.photo_number?.trim()) body.photoNumber = e.photo_number.trim();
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

/**
 * Compute a change-detection fingerprint for a set of templates returned by the
 * server. Two identical sets of templates (same IDs, same entry counts, same
 * latest updatedAt) produce the same string so we can skip unnecessary DB writes.
 */
function templatesFingerprint(templates: any[]): string {
  const rows = (templates as any[])
    .map((tpl) => {
      const entries: any[] = tpl.entries ?? [];
      const latest = entries.reduce(
        (m: string, e: any) => ((e.updatedAt ?? "") > m ? (e.updatedAt ?? "") : m),
        ""
      );
      // Include template-level fields so changes to hiddenColumns or fuaLabel
      // invalidate the fingerprint and trigger a re-sync on next app open.
      const hc = tpl.hiddenColumns ? JSON.stringify(tpl.hiddenColumns) : "";
      const fua = tpl.fuaLabel ?? "";
      return `${tpl.id}:${entries.length}:${latest}:${hc}:${fua}`;
    })
    .sort()
    .join("|");
  return rows;
}

/**
 * Pull template definitions from the server and cache them locally:
 *  - the full ordered entry rows in `template_entries` (so new logs can be
 *    pre-seeded with the real inventory + defect entries, like the web), and
 *  - their unique ordered categories in `template_categories` (for the picker).
 *
 * Change detection: a fingerprint of the fetched data (entry count + latest
 * updatedAt per template) is stored in the `meta` table. If the fingerprint
 * matches the stored value the local DB is left untouched, avoiding unnecessary
 * writes on every app open.
 *
 * Best-effort — silently skips on network failure so offline mode is unaffected.
 */
export async function pullTemplates(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const templates = await apiFetch("/api/templates");

    const incoming = templatesFingerprint(templates);
    const stored = getMetaValue(TEMPLATES_FINGERPRINT_KEY);

    // Fingerprint match normally means nothing changed, but also verify every
    // template the server returned is actually present in the local DB.
    // A previous sync may have silently failed mid-loop, stored a stale
    // fingerprint, and left some templates (e.g. Oklahoma) missing.
    if (incoming === stored) {
      const serverIds = new Set((templates as any[]).map((t: any) => t.id as string));
      const localIds = new Set(getAvailableTemplates().map((t) => t.id));
      const allPresent = [...serverIds].every((id) => localIds.has(id));
      if (allPresent) return; // truly nothing to do
      // Fall through — at least one template is missing locally.
    }

    // Process each template independently. A failure writing one template's
    // entries (e.g. a constraint violation or DB lock) must not prevent the
    // rest from being written — wrap each in its own transaction + try/catch.
    let anySucceeded = false;
    for (const tpl of templates as any[]) {
      const templateId: string = tpl.id;
      const entries: any[] = tpl.entries ?? [];
      try {
        getDb().withTransactionSync(() => {
          upsertTemplate(templateId, tpl.name ?? templateId, tpl.hiddenColumns, tpl.fuaLabel);
          upsertTemplateEntries(templateId, entries);

          for (const entryType of ["inventory", "defect"] as const) {
            const seen = new Set<string>();
            const ordered: string[] = [];
            for (const e of entries) {
              if (e.entryType !== entryType) continue;
              const cat = (e.category ?? "").trim();
              if (cat && !seen.has(cat)) {
                seen.add(cat);
                ordered.push(cat);
              }
            }
            upsertTemplateCategoriesForType(templateId, entryType, ordered);
          }
        });
        anySucceeded = true;
      } catch (err) {
        // Log so failures are visible in dev; don't surface to the user.
        console.warn(`[pullTemplates] failed to write template "${templateId}":`, err);
      }
    }

    // Only advance the fingerprint if every template was written successfully,
    // so a partial failure forces a re-check on the next sync.
    const allIds = (templates as any[]).map((t: any) => t.id as string);
    const localIds = new Set(getAvailableTemplates().map((t) => t.id));
    const allWritten = allIds.every((id) => localIds.has(id));
    if (anySucceeded && allWritten) {
      setMetaValue(TEMPLATES_FINGERPRINT_KEY, incoming);
    }
  } catch {
    // Best-effort: offline or server error → keep using cached / hardcoded data.
  }
}

/** Build a map of normalized template id -> agency max photo size (KB). */
async function fetchTemplateMaxKbMap(): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  try {
    const templates = await apiFetch("/api/templates");
    for (const tpl of templates as any[]) {
      const kb = tpl?.maxPhotoSizeKb;
      if (typeof kb === "number" && kb > 0) {
        map.set(normalizeTemplateId(tpl.id), kb);
      }
    }
  } catch {
    // Best-effort: a missing map entry means "no agency target" → full quality.
  }
  return map;
}

/**
 * Resolve the compression target (KB) for a photo entry's owning log.
 * Returns undefined when the template has no configured size (blank = full quality).
 */
function targetKbForEntry(entryLocalId: string, maxKbMap: Map<string, number>): number | undefined {
  const db = getDb();
  const row = db.getFirstSync<{ state: string | null }>(
    `SELECT l.state as state FROM photo_entries e JOIN photo_logs l ON e.log_id = l.id WHERE e.id = ?`,
    [entryLocalId]
  );
  const kb = maxKbMap.get(normalizeTemplateId(row?.state));
  return kb && kb > 0 ? kb : undefined;
}

export async function flushQueue(opts?: SyncOptions): Promise<{ flushed: number; errors: number }> {
  if (Platform.OS === "web") return { flushed: 0, errors: 0 };
  const db = getDb();
  const ops = getPendingOps();
  let flushed = 0;
  let errors = 0;

  const maxKbMap = opts?.reduceSize ? await fetchTemplateMaxKbMap() : new Map<string, number>();

  for (const op of ops) {
    // Retry cap: an op that has failed MAX_SYNC_ATTEMPTS times is skipped
    // until the user resets the queue, so one poison op can't burn data
    // and battery on every sync forever.
    if (op.attempts >= MAX_SYNC_ATTEMPTS) {
      errors++;
      continue;
    }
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
        // Snapshot updated_at before the network call so a local edit made
        // while the PATCH is in flight keeps its dirty flag (no lost update).
        const preUpdateRow = db.getFirstSync<{ updated_at: string }>(
          `SELECT updated_at FROM photo_entries WHERE server_id=?`,
          [serverId]
        );
        await apiFetch(`/api/photo-logs/${logServId}/entries/${serverId}`, {
          method: "PATCH",
          body: JSON.stringify(data),
        });
        db.runSync(
          `UPDATE photo_entries SET dirty=0, synced=1 WHERE server_id=? AND updated_at=?`,
          [serverId, preUpdateRow?.updated_at ?? ""]
        );
        dequeue(op.id);
        flushed++;
      } else if (op.op_type === "upload_photo") {
        const { entryLocalId, localUri } = op.payload as any;
        const targetKb = opts?.reduceSize ? targetKbForEntry(entryLocalId, maxKbMap) : undefined;
        const uploadRes = await uploadPhoto(localUri, targetKb);
        if (!uploadRes) {
          // Upload failed (network, presign, or PUT) — keep the op queued and surface it.
          markAttempt(op.id, "photo upload failed");
          errors++;
          continue;
        }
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
          const prePatchUpdatedAt: string = entry.updated_at;
          if (log?.server_id) {
            const patchBody: Record<string, unknown> = { photoUrl: uploadRes };
            if (entry.gps_lat != null) patchBody.gpsLat = entry.gps_lat;
            if (entry.gps_lon != null) patchBody.gpsLon = entry.gps_lon;
            if (entry.gps_accuracy_ft != null) patchBody.gpsAccuracyFt = entry.gps_accuracy_ft;
            if (entry.altitude_ft != null) patchBody.altitudeFt = entry.altitude_ft;
            if (entry.heading_deg != null) patchBody.headingDeg = entry.heading_deg;
            await apiFetch(`/api/photo-logs/${log.server_id}/entries/${entry.server_id}`, {
              method: "PATCH",
              body: JSON.stringify(patchBody),
            });
            // Guarded clear: skip if the inspector edited the entry while
            // the PATCH was in flight, so that edit stays queued as dirty.
            db.runSync(
              `UPDATE photo_entries SET dirty=0, synced=1 WHERE id=? AND updated_at=?`,
              [entryLocalId, prePatchUpdatedAt]
            );
          }
        }
        dequeue(op.id);
        flushed++;
      } else if (op.op_type === "rewrite_description") {
        const { entryLocalId, description, location, looking, prompt } = op.payload as any;
        const entry = getEntry(entryLocalId as string);
        if (!entry) { dequeue(op.id); continue; }
        const res = await apiFetch("/api/rewrite-description", {
          method: "POST",
          body: JSON.stringify({
            description,
            location: location || undefined,
            looking: looking || undefined,
            prompt,
          }),
        });
        const rewritten: string = ((res as any)?.rewritten ?? "").trim();
        if (rewritten) {
          const rewriteStamp = now();
          db.runSync(
            `UPDATE photo_entries SET description=?, dirty=1, updated_at=? WHERE id=?`,
            [rewritten, rewriteStamp, entryLocalId]
          );
          // Patch the server inline (same pass) so no deferred op can be
          // reordered after a later manual edit by the inspector.
          if (entry.server_id != null) {
            const log = getLog(entry.log_id);
            if (log?.server_id) {
              await apiFetch(
                `/api/photo-logs/${log.server_id}/entries/${entry.server_id}`,
                {
                  method: "PATCH",
                  body: JSON.stringify({
                    description: rewritten,
                    category: entry.category ?? "",
                    location: entry.location ?? "",
                    looking: entry.looking ?? "",
                    isRequired: !!entry.is_required,
                  }),
                }
              );
              // Guarded clear: only if no edit landed after our rewrite stamp.
              db.runSync(
                `UPDATE photo_entries SET dirty=0, synced=1 WHERE id=? AND updated_at=?`,
                [entryLocalId, rewriteStamp]
              );
            }
          }
        }
        dequeue(op.id);
        flushed++;
      } else {
        dequeue(op.id);
      }
    } catch (err) {
      // A 401 means the token is dead — every remaining op would fail the
      // same way. Stop the pass and surface it instead of burning attempts.
      if (err instanceof AuthError) throw err;
      markAttempt(op.id, String(err));
      errors++;
    }
  }
  return { flushed, errors };
}

/**
 * Compress an image down toward a target size in KB by stepping quality and
 * dimensions. Returns a new local file URI (or the original on failure).
 */
async function compressToTarget(uri: string, targetKb: number): Promise<string> {
  try {
    const ImageManipulator = await import("expo-image-manipulator" as any);
    const FileSystem = await import("expo-file-system/legacy" as any);
    const targetBytes = targetKb * 1024;

    // Probe original dimensions (no-op manipulation) so we never upscale.
    const probe = await ImageManipulator.manipulateAsync(uri, [], {});
    const origWidth = probe.width || 2400;
    // Never request a width larger than the original.
    const minDim = Math.min(640, origWidth);
    let maxDim = Math.min(2400, origWidth);
    let quality = 0.8;
    let lastUri = uri;

    for (let i = 0; i < 5; i++) {
      const result = await ImageManipulator.manipulateAsync(
        uri,
        [{ resize: { width: maxDim } }],
        { compress: quality, format: ImageManipulator.SaveFormat.JPEG }
      );
      lastUri = result.uri;
      const info = await FileSystem.getInfoAsync(result.uri, { size: true });
      const size = typeof info.size === "number" ? info.size : 0;
      if (size > 0 && size <= targetBytes) return result.uri;
      quality = Math.max(0.2, quality - 0.15);
      maxDim = Math.max(minDim, Math.round(maxDim * 0.8));
    }
    return lastUri;
  } catch {
    return uri;
  }
}

async function uploadPhoto(localUri: string, targetKb?: number): Promise<string | null> {
  try {
    const FileSystem = await import("expo-file-system/legacy" as any);

    // Optionally shrink to the agency-required size before uploading.
    const uploadUri = targetKb && targetKb > 0 ? await compressToTarget(localUri, targetKb) : localUri;
    const fileName = uploadUri.split("/").pop() ?? "photo.jpg";

    // 1. Get file size so the server can issue a correctly-sized presigned URL
    const info = await FileSystem.getInfoAsync(uploadUri, { size: true });
    if (!info?.exists) return null;
    const fileSize = typeof info.size === "number" ? info.size : 0;

    // 2. Request a presigned upload URL from our API
    const urlRes = await fetch(`${BASE}/api/storage/uploads/request-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await authHeaders()) },
      body: JSON.stringify({ name: fileName, size: fileSize, contentType: "image/jpeg" }),
    });
    if (!urlRes.ok) return null;
    const { uploadURL, objectPath } = await urlRes.json() as { uploadURL: string; objectPath: string };

    // 3. PUT the actual file bytes directly to the presigned URL
    const result = await FileSystem.uploadAsync(uploadURL, uploadUri, {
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

/**
 * Compute how many photos are queued for upload and their total on-disk size.
 * Used to warn the user before a (potentially large) manual sync.
 */
export async function getPendingPhotoStats(): Promise<PendingPhotoStats> {
  if (Platform.OS === "web") return { count: 0, totalBytes: 0 };
  const FileSystem = await import("expo-file-system/legacy" as any);
  const ops = getPendingOps().filter((op) => op.op_type === "upload_photo");
  let totalBytes = 0;
  for (const op of ops) {
    const uri = (op.payload as any)?.localUri as string | undefined;
    if (!uri) continue;
    try {
      const info = await FileSystem.getInfoAsync(uri, { size: true });
      if (info?.exists && typeof info.size === "number") totalBytes += info.size;
    } catch {
      // ignore unreadable files
    }
  }
  return { count: ops.length, totalBytes };
}
