import { Platform } from "react-native";
import { getDb } from "./db";
import { localId, now } from "./localId";
import { enqueue } from "./syncQueue";
import { TEMPLATE_ENTRIES } from "./templateData";

export interface LocalLog {
  id: string;
  server_id: number | null;
  title: string | null;
  state: string | null;
  structure_id: string | null;
  team: string | null;
  date: string | null;
  synced: number;
  dirty: number;
  created_at: string;
  updated_at: string;
}

export interface LocalEntry {
  id: string;
  server_id: number | null;
  log_id: string;
  sort_order: number;
  dso: number | null;
  entry_type: string;
  photo_number: string | null;
  category: string | null;
  location: string | null;
  looking: string | null;
  description: string | null;
  fua: number | null;
  is_required: number | null;
  photo_url: string | null;
  local_photo: string | null;
  synced: number;
  dirty: number;
  created_at: string;
  updated_at: string;
}

export function getLogs(): LocalLog[] {
  if (Platform.OS === "web") return [];
  const db = getDb();
  return db.getAllSync<LocalLog>(`SELECT * FROM photo_logs ORDER BY created_at DESC`);
}

export function getLog(id: string): LocalLog | null {
  if (Platform.OS === "web") return null;
  const db = getDb();
  return db.getFirstSync<LocalLog>(`SELECT * FROM photo_logs WHERE id = ?`, [id]) ?? null;
}

export function getEntries(logId: string): LocalEntry[] {
  if (Platform.OS === "web") return [];
  const db = getDb();
  return db.getAllSync<LocalEntry>(
    `SELECT * FROM photo_entries WHERE log_id = ? ORDER BY sort_order ASC`,
    [logId]
  );
}

export function seedEntriesFromTemplate(logLocalId: string, templateId: string): void {
  if (Platform.OS === "web") return;
  const entries = TEMPLATE_ENTRIES[templateId];
  if (!entries || entries.length === 0) return;
  const db = getDb();
  const ts = now();
  for (const e of entries) {
    const entryId = localId();
    db.runSync(
      `INSERT INTO photo_entries
        (id,server_id,log_id,sort_order,dso,entry_type,photo_number,category,location,looking,description,fua,is_required,photo_url,local_photo,synced,dirty,created_at,updated_at)
       VALUES (?,NULL,?,?,NULL,?,NULL,?,?,?,?,0,0,NULL,NULL,0,1,?,?)`,
      [entryId, logLocalId, e.sortOrder, e.entryType, e.category, e.location ?? null, e.looking ?? null, e.description, ts, ts]
    );
    enqueue("create_entry", {
      localEntryId: entryId,
      localLogId: logLocalId,
      sortOrder: e.sortOrder,
      entryType: e.entryType,
      category: e.category,
      location: e.location ?? null,
      looking: e.looking ?? null,
      description: e.description,
    });
  }
}

export function createLog(data: {
  title?: string;
  state?: string;
  structure_id?: string;
  team?: string;
  date?: string;
}): LocalLog | null {
  if (Platform.OS === "web") return null;
  const db = getDb();
  const id = localId();
  const ts = now();
  db.runSync(
    `INSERT INTO photo_logs (id, server_id, title, state, structure_id, team, date, synced, dirty, created_at, updated_at)
     VALUES (?, NULL, ?, ?, ?, ?, ?, 0, 1, ?, ?)`,
    [id, data.title ?? null, data.state ?? null, data.structure_id ?? null, data.team ?? null, data.date ?? null, ts, ts]
  );
  enqueue("create_log", { localId: id, ...data });
  if (data.state) seedEntriesFromTemplate(id, data.state);
  return getLog(id);
}

export function updateLog(
  id: string,
  data: Partial<Pick<LocalLog, "title" | "state" | "structure_id" | "team" | "date">>
): void {
  if (Platform.OS === "web") return;
  const db = getDb();
  const ts = now();
  const log = getLog(id);
  if (!log) return;
  db.runSync(
    `UPDATE photo_logs SET title=?, state=?, structure_id=?, team=?, date=?, dirty=1, updated_at=? WHERE id=?`,
    [
      data.title ?? log.title,
      data.state ?? log.state,
      data.structure_id ?? log.structure_id,
      data.team ?? log.team,
      data.date ?? log.date,
      ts,
      id,
    ]
  );
  if (log.server_id != null) {
    enqueue("update_log", { serverId: log.server_id, ...data });
  }
}

export function upsertEntryFromServer(
  e: {
    id: number;
    logId: number;
    sortOrder: number;
    dso?: number | null;
    entryType: string;
    photoNumber?: string | null;
    category?: string | null;
    location?: string | null;
    looking?: string | null;
    description?: string | null;
    fua?: boolean | null;
    isRequired?: boolean | null;
    photoUrl?: string | null;
    createdAt: string;
    updatedAt: string;
  },
  localLogId: string
): void {
  if (Platform.OS === "web") return;
  const db = getDb();
  const existing = db.getFirstSync<LocalEntry>(
    `SELECT * FROM photo_entries WHERE server_id = ?`,
    [e.id]
  );
  if (existing) {
    if (!existing.dirty) {
      db.runSync(
        `UPDATE photo_entries SET sort_order=?,dso=?,entry_type=?,photo_number=?,category=?,location=?,looking=?,description=?,fua=?,is_required=?,photo_url=?,synced=1,dirty=0,updated_at=? WHERE server_id=?`,
        [
          e.sortOrder, e.dso ?? null, e.entryType, e.photoNumber ?? null,
          e.category ?? null, e.location ?? null, e.looking ?? null,
          e.description ?? null, e.fua ? 1 : 0, e.isRequired ? 1 : 0,
          e.photoUrl ?? null, e.updatedAt, e.id,
        ]
      );
    }
  } else {
    db.runSync(
      `INSERT OR IGNORE INTO photo_entries
        (id,server_id,log_id,sort_order,dso,entry_type,photo_number,category,location,looking,description,fua,is_required,photo_url,local_photo,synced,dirty,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,1,0,?,?)`,
      [
        localId(), e.id, localLogId, e.sortOrder, e.dso ?? null, e.entryType,
        e.photoNumber ?? null, e.category ?? null, e.location ?? null,
        e.looking ?? null, e.description ?? null, e.fua ? 1 : 0,
        e.isRequired ? 1 : 0, e.photoUrl ?? null, e.createdAt, e.updatedAt,
      ]
    );
  }
}

export function upsertLogFromServer(log: {
  id: number;
  title?: string | null;
  state?: string | null;
  structureId?: string | null;
  team?: string | null;
  date?: string | null;
  createdAt: string;
  updatedAt: string;
}): LocalLog {
  if (Platform.OS === "web") return { id: "", server_id: log.id, title: log.title ?? null, state: log.state ?? null, structure_id: log.structureId ?? null, team: log.team ?? null, date: log.date ?? null, synced: 1, dirty: 0, created_at: log.createdAt, updated_at: log.updatedAt };
  const db = getDb();
  const ts = now();
  const existing = db.getFirstSync<LocalLog>(
    `SELECT * FROM photo_logs WHERE server_id = ?`,
    [log.id]
  );
  if (existing) {
    if (!existing.dirty) {
      db.runSync(
        `UPDATE photo_logs SET title=?,state=?,structure_id=?,team=?,date=?,synced=1,dirty=0,updated_at=? WHERE server_id=?`,
        [log.title ?? null, log.state ?? null, log.structureId ?? null, log.team ?? null, log.date ?? null, log.updatedAt, log.id]
      );
    }
    return getLog(existing.id)!;
  } else {
    const localLogId = localId();
    db.runSync(
      `INSERT INTO photo_logs (id,server_id,title,state,structure_id,team,date,synced,dirty,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,1,0,?,?)`,
      [localLogId, log.id, log.title ?? null, log.state ?? null, log.structureId ?? null, log.team ?? null, log.date ?? null, log.createdAt ?? ts, log.updatedAt ?? ts]
    );
    return getLog(localLogId)!;
  }
}

export function updateEntryPhoto(
  entryId: string,
  localPhoto: string | null,
  serverUrl: string | null
): void {
  if (Platform.OS === "web") return;
  const db = getDb();
  const ts = now();
  db.runSync(
    `UPDATE photo_entries SET local_photo=?, photo_url=?, dirty=1, updated_at=? WHERE id=?`,
    [localPhoto, serverUrl, ts, entryId]
  );
  const entry = db.getFirstSync<LocalEntry>(`SELECT * FROM photo_entries WHERE id=?`, [entryId]);
  if (entry?.server_id != null) {
    enqueue("update_entry", { serverId: entry.server_id, logServerId: null, photoUrl: serverUrl });
  }
}

export function markEntryPhotoSynced(entryId: string, serverUrl: string): void {
  if (Platform.OS === "web") return;
  const db = getDb();
  db.runSync(
    `UPDATE photo_entries SET photo_url=?, local_photo=NULL, dirty=0, synced=1, updated_at=? WHERE id=?`,
    [serverUrl, now(), entryId]
  );
}
