import { pgTable, serial, text, boolean, integer, timestamp, type AnyPgColumn } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const photoLogsTable = pgTable("photo_logs", {
  id: serial("id").primaryKey(),
  title: text("title"),
  state: text("state"),
  structureId: text("structure_id"),
  team: text("team"),
  date: text("date"),
  camera: text("camera"),
  orientation: text("orientation"),
  flowDirection: text("flow_direction"),
  statusChange: boolean("status_change"),
  upstream: text("upstream"),
  specialInspectionNeeded: boolean("special_inspection_needed"),
  underwaterInspection: boolean("underwater_inspection"),
  fractureCritical: boolean("fracture_critical"),
  criticalFinding: boolean("critical_finding"),
  railHeight: text("rail_height"),
  overlayThickness: text("overlay_thickness"),
  fillDepth: text("fill_depth"),
  latitude: text("latitude"),
  longitude: text("longitude"),
  sheet: integer("sheet"),
  sheetOf: integer("sheet_of"),
  photoPrefix: text("photo_prefix"),
  photoPad: integer("photo_pad").notNull().default(3),
  stationsAhead: text("stations_ahead"),
  fieldComplete: boolean("field_complete").notNull().default(false),
  archived: boolean("archived").notNull().default(false),
  parentLogId: integer("parent_log_id").references((): AnyPgColumn => photoLogsTable.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertPhotoLogSchema = createInsertSchema(photoLogsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertPhotoLog = z.infer<typeof insertPhotoLogSchema>;
export type PhotoLog = typeof photoLogsTable.$inferSelect;
