import { Platform } from "react-native";
import { getDb } from "./db";
import { localId, now } from "./localId";
import { enqueue } from "./syncQueue";
import { TEMPLATE_ENTRIES, applyStationsAhead } from "./templateData";
import { getTemplateEntriesFromDb } from "./categoriesDb";

export interface LocalLog {
  id: string;
  server_id: number | null;
  title: string | null;
  state: string | null;
  structure_id: string | null;
  team: string | null;
  date: string | null;
  stations_ahead: string | null;
  field_complete: number;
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
  repair_category: string | null;
  comment_status: string | null;
  report_flag: number;
  photo_url: string | null;
  local_photo: string | null;
  gps_lat: number | null;
  gps_lon: number | null;
  gps_accuracy_ft: number | null;
  altitude_ft: number | null;
  heading_deg: number | null;
  multi_photo_group: string | null;
  multi_photo_seq: number | null;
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

export function getLogCount(): number {
  if (Platform.OS === "web") return 0;
  const db = getDb();
  const row = db.getFirstSync<{ c: number }>(`SELECT COUNT(*) as c FROM photo_logs`);
  return row?.c ?? 0;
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

export function getEntry(id: string): LocalEntry | null {
  if (Platform.OS === "web") return null;
  const db = getDb();
  return db.getFirstSync<LocalEntry>(`SELECT * FROM photo_entries WHERE id = ?`, [id]) ?? null;
}

/**
 * Pre-seed a new log's entries from its template. Prefers the full template
 * entries synced from the server (so inventory + defect tabs are pre-populated
 * exactly like the web), and falls back to the hardcoded defaults only when the
 * template hasn't been synced to this device yet.
 */
export function seedEntriesFromTemplate(logLocalId: string, templateId: string, stationsAhead?: string | null): void {
  if (Platform.OS === "web") return;
  const db = getDb();
  const ts = now();

  const rawSynced = getTemplateEntriesFromDb(templateId).filter(e => e.entry_type === "inventory");
  const synced = rawSynced.length > 0 ? applyStationsAhead(
    rawSynced.map(e => ({
      category: e.category ?? "",
      description: e.description ?? "",
      looking: e.looking ?? undefined,
      location: e.location ?? undefined,
      sortOrder: e.sort_order,
      entryType: e.entry_type as "inventory" | "defect",
    })),
    stationsAhead,
  ).map((e, i) => ({ ...rawSynced[i], description: e.description, looking: e.looking ?? null })) : [];

  if (synced.length > 0) {
    for (const e of synced) {
      const entryId = localId();
      db.runSync(
        `INSERT INTO photo_entries
          (id,server_id,log_id,sort_order,dso,entry_type,photo_number,category,location,looking,description,fua,is_required,repair_category,comment_status,report_flag,photo_url,local_photo,synced,dirty,created_at,updated_at)
         VALUES (?,NULL,?,?,?,?,NULL,?,?,?,?,?,?,?,?,?,NULL,NULL,0,1,?,?)`,
        [
          entryId, logLocalId, e.sort_order, e.dso ?? null, e.entry_type,
          e.category ?? "", e.location ?? null, e.looking ?? null,
          e.description ?? "", e.fua ?? 0, e.is_required ?? 0,
          e.repair_category ?? null, e.comment_status ?? null, e.report_flag ?? 0,
          ts, ts,
        ]
      );
      enqueue("create_entry", { localEntryId: entryId, localLogId: logLocalId });
    }
    return;
  }

  const rawEntries = (TEMPLATE_ENTRIES[templateId] ?? []).filter(e => e.entryType === "inventory");
  if (rawEntries.length === 0) return;
  const entries = applyStationsAhead(rawEntries, stationsAhead);
  for (const e of entries) {
    const entryId = localId();
    db.runSync(
      `INSERT INTO photo_entries
        (id,server_id,log_id,sort_order,dso,entry_type,photo_number,category,location,looking,description,fua,is_required,repair_category,comment_status,report_flag,photo_url,local_photo,synced,dirty,created_at,updated_at)
       VALUES (?,NULL,?,?,NULL,?,NULL,?,?,?,?,0,1,NULL,NULL,0,NULL,NULL,0,1,?,?)`,
      [entryId, logLocalId, e.sortOrder, e.entryType, e.category, e.location ?? null, e.looking ?? null, e.description, ts, ts]
    );
    enqueue("create_entry", { localEntryId: entryId, localLogId: logLocalId });
  }
}

export function createLog(data: {
  title?: string;
  state?: string;
  structure_id?: string;
  team?: string;
  date?: string;
  stations_ahead?: string;
}): LocalLog | null {
  if (Platform.OS === "web") return null;
  const db = getDb();
  const id = localId();
  const ts = now();
  db.runSync(
    `INSERT INTO photo_logs (id, server_id, title, state, structure_id, team, date, stations_ahead, synced, dirty, created_at, updated_at)
     VALUES (?, NULL, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?)`,
    [id, data.title ?? null, data.state ?? null, data.structure_id ?? null, data.team ?? null, data.date ?? null, data.stations_ahead ?? null, ts, ts]
  );
  enqueue("create_log", {
    localId: id,
    title: data.title,
    state: data.state,
    structureId: data.structure_id,
    team: data.team,
    date: data.date,
    stationsAhead: data.stations_ahead,
  });
  if (data.state) seedEntriesFromTemplate(id, data.state, data.stations_ahead);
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

export function setLogComplete(id: string, complete: boolean): void {
  if (Platform.OS === "web") return;
  const db = getDb();
  db.runSync(
    `UPDATE photo_logs SET field_complete=?, dirty=1, updated_at=? WHERE id=?`,
    [complete ? 1 : 0, now(), id]
  );
  const log = getLog(id);
  if (log?.server_id != null) {
    enqueue("update_log", { serverId: log.server_id, fieldComplete: complete });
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
  stationsAhead?: string | null;
  createdAt: string;
  updatedAt: string;
}): LocalLog {
  if (Platform.OS === "web") return { id: "", server_id: log.id, title: log.title ?? null, state: log.state ?? null, structure_id: log.structureId ?? null, team: log.team ?? null, date: log.date ?? null, stations_ahead: log.stationsAhead ?? null, field_complete: 0, synced: 1, dirty: 0, created_at: log.createdAt, updated_at: log.updatedAt };
  const db = getDb();
  const ts = now();
  const existing = db.getFirstSync<LocalLog>(
    `SELECT * FROM photo_logs WHERE server_id = ?`,
    [log.id]
  );
  if (existing) {
    if (!existing.dirty) {
      db.runSync(
        `UPDATE photo_logs SET title=?,state=?,structure_id=?,team=?,date=?,stations_ahead=?,synced=1,dirty=0,updated_at=? WHERE server_id=?`,
        [log.title ?? null, log.state ?? null, log.structureId ?? null, log.team ?? null, log.date ?? null, log.stationsAhead ?? null, log.updatedAt, log.id]
      );
    }
    return getLog(existing.id)!;
  } else {
    const localLogId = localId();
    db.runSync(
      `INSERT INTO photo_logs (id,server_id,title,state,structure_id,team,date,stations_ahead,synced,dirty,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,1,0,?,?)`,
      [localLogId, log.id, log.title ?? null, log.state ?? null, log.structureId ?? null, log.team ?? null, log.date ?? null, log.stationsAhead ?? null, log.createdAt ?? ts, log.updatedAt ?? ts]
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

export function createEntry(
  logId: string,
  entryType: "inventory" | "defect",
  data?: { category?: string; description?: string; location?: string | null; looking?: string | null },
): LocalEntry | null {
  if (Platform.OS === "web") return null;
  const db = getDb();
  const ts = now();
  const entryId = localId();
  const row = db.getFirstSync<{ m: number | null }>(
    `SELECT MAX(sort_order) AS m FROM photo_entries WHERE log_id = ?`,
    [logId]
  );
  const sortOrder = (row?.m ?? 0) + 1;
  db.runSync(
    `INSERT INTO photo_entries
      (id,server_id,log_id,sort_order,dso,entry_type,photo_number,category,location,looking,description,fua,is_required,photo_url,local_photo,synced,dirty,created_at,updated_at)
     VALUES (?,NULL,?,?,NULL,?,NULL,?,?,?,?,0,1,NULL,NULL,0,1,?,?)`,
    [entryId, logId, sortOrder, entryType, data?.category ?? "", data?.location ?? null, data?.looking ?? null, data?.description ?? "", ts, ts]
  );
  enqueue("create_entry", { localEntryId: entryId, localLogId: logId });
  return getEntry(entryId);
}

export function duplicateEntry(entryId: string): LocalEntry | null {
  const src = getEntry(entryId);
  if (!src) return null;
  return createEntry(src.log_id, src.entry_type as "inventory" | "defect", {
    category: src.category ?? "",
    description: src.description ?? "",
    location: src.location,
    looking: src.looking,
  });
}

/** Mark an entry as the Nth photo in a multi-photo defect group. */
export function setMultiPhotoGroup(entryId: string, groupId: string, seq: number): void {
  if (Platform.OS === "web") return;
  const db = getDb();
  db.runSync(
    `UPDATE photo_entries SET multi_photo_group=?, multi_photo_seq=?, dirty=1, updated_at=? WHERE id=?`,
    [groupId, seq, now(), entryId]
  );
}

/**
 * Clone a defect entry for a multi-photo sequence — copies all metadata fields
 * but no photo. The clone is placed at the end of the log and assigned the
 * given group ID and sequence number.
 */
export function createMultiPhotoClone(
  sourceEntryId: string,
  groupId: string,
  seq: number,
): LocalEntry | null {
  if (Platform.OS === "web") return null;
  const db = getDb();
  const src = getEntry(sourceEntryId);
  if (!src) return null;
  const ts = now();
  const cloneId = localId();
  const row = db.getFirstSync<{ m: number | null }>(
    `SELECT MAX(sort_order) AS m FROM photo_entries WHERE log_id = ?`,
    [src.log_id]
  );
  const sortOrder = (row?.m ?? 0) + 1;
  db.runSync(
    `INSERT INTO photo_entries
      (id,server_id,log_id,sort_order,dso,entry_type,photo_number,
       category,location,looking,description,
       fua,is_required,repair_category,comment_status,report_flag,
       photo_url,local_photo,multi_photo_group,multi_photo_seq,
       synced,dirty,created_at,updated_at)
     VALUES (?,NULL,?,?,?,?,NULL,?,?,?,?,?,?,?,?,?,NULL,NULL,?,?,0,1,?,?)`,
    [
      cloneId, src.log_id, sortOrder, src.dso ?? null, src.entry_type,
      src.category ?? "", src.location ?? null, src.looking ?? null, src.description ?? "",
      src.fua ?? 0, src.is_required ?? 0,
      src.repair_category ?? null, src.comment_status ?? null, src.report_flag ?? 0,
      groupId, seq,
      ts, ts,
    ]
  );
  enqueue("create_entry", { localEntryId: cloneId, localLogId: src.log_id });
  return getEntry(cloneId);
}

export function updateEntry(
  entryId: string,
  data: {
    category?: string;
    description?: string;
    location?: string | null;
    looking?: string | null;
    dso?: number | null;
    is_required?: boolean;
    fua?: boolean | null;
    repair_category?: string | null;
    comment_status?: string | null;
    report_flag?: boolean;
    photo_number?: string | null;
  },
): void {
  if (Platform.OS === "web") return;
  const db = getDb();
  const e = getEntry(entryId);
  if (!e) return;
  const next = {
    category: data.category !== undefined ? data.category : e.category ?? "",
    description: data.description !== undefined ? data.description : e.description ?? "",
    location: data.location !== undefined ? (data.location ?? "") : (e.location ?? ""),
    looking: data.looking !== undefined ? (data.looking ?? "") : (e.looking ?? ""),
    dso: data.dso !== undefined ? data.dso : e.dso,
    is_required: data.is_required !== undefined ? (data.is_required ? 1 : 0) : (e.is_required ?? 0),
    fua: data.fua !== undefined ? (data.fua ? 1 : 0) : (e.fua ?? 0),
    repair_category: data.repair_category !== undefined ? (data.repair_category ?? null) : (e.repair_category ?? null),
    comment_status: data.comment_status !== undefined ? (data.comment_status ?? null) : (e.comment_status ?? null),
    report_flag: data.report_flag !== undefined ? (data.report_flag ? 1 : 0) : (e.report_flag ?? 0),
    photo_number: data.photo_number !== undefined ? (data.photo_number?.trim() || null) : (e.photo_number ?? null),
  };
  db.runSync(
    `UPDATE photo_entries SET category=?,description=?,location=?,looking=?,dso=?,is_required=?,fua=?,repair_category=?,comment_status=?,report_flag=?,photo_number=?,dirty=1,updated_at=? WHERE id=?`,
    [next.category, next.description, next.location, next.looking, next.dso, next.is_required, next.fua, next.repair_category, next.comment_status, next.report_flag, next.photo_number, now(), entryId]
  );
  if (e.server_id != null) {
    const body: Record<string, unknown> = {
      serverId: e.server_id,
      category: next.category,
      description: next.description,
      location: next.location,
      looking: next.looking,
      isRequired: !!next.is_required,
      fua: !!next.fua,
      repairCategory: next.repair_category ?? "",
      commentStatus: next.comment_status ?? "",
      reportFlag: !!next.report_flag,
      photoNumber: next.photo_number ?? "",
    };
    if (next.dso != null) body.dso = next.dso;
    enqueue("update_entry", body);
  }
}

/**
 * Delete a log and all its entries from the local device only.
 * Intentionally does NOT enqueue a server-side delete — the web copy is preserved.
 */
export function deleteLog(id: string): void {
  if (Platform.OS === "web") return;
  const db = getDb();
  db.runSync(`DELETE FROM photo_entries WHERE log_id = ?`, [id]);
  db.runSync(`DELETE FROM photo_logs WHERE id = ?`, [id]);
}

export function deleteEntry(entryId: string): void {
  if (Platform.OS === "web") return;
  const db = getDb();
  const e = getEntry(entryId);
  if (!e) return;
  const log = getLog(e.log_id);
  db.runSync(`DELETE FROM photo_entries WHERE id=?`, [entryId]);
  if (e.server_id != null && log?.server_id != null) {
    enqueue("delete_entry", { serverId: e.server_id, logServerId: log.server_id });
  }
}
