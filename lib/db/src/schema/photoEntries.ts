import { pgTable, serial, text, boolean, integer, timestamp, real } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { photoLogsTable } from "./photoLogs";

export const photoEntriesTable = pgTable("photo_entries", {
  id: serial("id").primaryKey(),
  logId: integer("log_id").notNull().references(() => photoLogsTable.id, { onDelete: "cascade" }),
  sortOrder: integer("sort_order").notNull().default(0),
  dso: integer("dso"),
  entryType: text("entry_type").notNull().default("inventory"),
  photoNumber: text("photo_number"),
  photoEndNumber: text("photo_end_number"),
  category: text("category"),
  location: text("location"),
  looking: text("looking_direction"),
  description: text("description"),
  fua: boolean("fua"),
  isRequired: boolean("is_required"),
  repairCategory: text("repair_category"),
  commentStatus: text("comment_status"),
  reportFlag: boolean("report_flag"),
  photoPrefix: text("file_name_prefix"),
  photoUrl: text("photo_url"),
  gpsLat: real("gps_lat"),
  gpsLon: real("gps_lon"),
  gpsAccuracyFt: real("gps_accuracy_ft"),
  altitudeFt: real("altitude_ft"),
  headingDeg: real("heading_deg"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertPhotoEntrySchema = createInsertSchema(photoEntriesTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertPhotoEntry = z.infer<typeof insertPhotoEntrySchema>;
export type PhotoEntry = typeof photoEntriesTable.$inferSelect;
