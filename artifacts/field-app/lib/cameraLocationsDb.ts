import { Platform } from "react-native";
import { getDb } from "./db";
import { localId, now } from "./localId";

export type CameraLocationPhotoType = "inventory" | "defect";

export interface CameraLocation {
  id: string;
  label: string;
  photo_type: CameraLocationPhotoType;
  sort_order: number;
  created_at: string;
}

export function getCameraLocations(photoType: CameraLocationPhotoType = "inventory"): CameraLocation[] {
  if (Platform.OS === "web") return [];
  return getDb().getAllSync<CameraLocation>(
    `SELECT * FROM camera_locations WHERE photo_type=? ORDER BY sort_order ASC, created_at ASC`,
    [photoType]
  );
}

export function createCameraLocation(label: string, photoType: CameraLocationPhotoType = "inventory"): void {
  if (Platform.OS === "web") return;
  const db = getDb();
  const row = db.getFirstSync<{ m: number | null }>(
    `SELECT MAX(sort_order) AS m FROM camera_locations WHERE photo_type=?`,
    [photoType]
  );
  db.runSync(
    `INSERT INTO camera_locations (id, label, photo_type, sort_order, created_at) VALUES (?, ?, ?, ?, ?)`,
    [localId(), label.trim(), photoType, (row?.m ?? 0) + 1, now()]
  );
}

export function updateCameraLocation(id: string, label: string): void {
  if (Platform.OS === "web") return;
  getDb().runSync(
    `UPDATE camera_locations SET label=? WHERE id=?`,
    [label.trim(), id]
  );
}

export function moveCameraLocationUp(id: string): void {
  if (Platform.OS === "web") return;
  const db = getDb();
  const item = db.getFirstSync<CameraLocation>(`SELECT * FROM camera_locations WHERE id=?`, [id]);
  if (!item) return;
  const all = getCameraLocations(item.photo_type);
  const idx = all.findIndex((l) => l.id === id);
  if (idx <= 0) return;
  const prev = all[idx - 1];
  const curr = all[idx];
  db.runSync(`UPDATE camera_locations SET sort_order=? WHERE id=?`, [curr.sort_order, prev.id]);
  db.runSync(`UPDATE camera_locations SET sort_order=? WHERE id=?`, [prev.sort_order, curr.id]);
}

export function moveCameraLocationDown(id: string): void {
  if (Platform.OS === "web") return;
  const db = getDb();
  const item = db.getFirstSync<CameraLocation>(`SELECT * FROM camera_locations WHERE id=?`, [id]);
  if (!item) return;
  const all = getCameraLocations(item.photo_type);
  const idx = all.findIndex((l) => l.id === id);
  if (idx < 0 || idx >= all.length - 1) return;
  const next = all[idx + 1];
  const curr = all[idx];
  db.runSync(`UPDATE camera_locations SET sort_order=? WHERE id=?`, [curr.sort_order, next.id]);
  db.runSync(`UPDATE camera_locations SET sort_order=? WHERE id=?`, [next.sort_order, curr.id]);
}

export function deleteCameraLocation(id: string): void {
  if (Platform.OS === "web") return;
  getDb().runSync(`DELETE FROM camera_locations WHERE id=?`, [id]);
}
