import { pgTable, serial, text, boolean, integer, jsonb, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export interface ColumnVisibilityJson {
  invLooking?: boolean;
  invLocation?: boolean;
  defLooking?: boolean;
  defLocation?: boolean;
  defFua?: boolean;
  defRepairCategory?: boolean;
  defCommentStatus?: boolean;
  defReportFlag?: boolean;
  photoEnd?: boolean;
}

export const photoLogTemplatesTable = pgTable("photo_log_templates", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  fuaLabel: text("fua_label"),
  hiddenColumns: jsonb("hidden_columns").$type<ColumnVisibilityJson>(),
  isBuiltin: boolean("is_builtin").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  maxPhotoSizeKb: integer("max_photo_size_kb"),
  requiredAspectRatio: text("required_aspect_ratio"),
  dateStampRequired: boolean("date_stamp_required").notNull().default(false),
  wordTemplateBase64: text("word_template_base64"),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const templateEntriesTable = pgTable("template_entries", {
  id: serial("id").primaryKey(),
  templateId: text("template_id")
    .notNull()
    .references(() => photoLogTemplatesTable.id, { onDelete: "cascade" }),
  sortOrder: integer("sort_order").notNull().default(0),
  dso: integer("dso"),
  entryType: text("entry_type").notNull().default("inventory"),
  category: text("category"),
  description: text("description"),
  looking: text("looking"),
  location: text("location"),
  fua: boolean("fua"),
  isRequired: boolean("is_required"),
  repairCategory: text("repair_category"),
  commentStatus: text("comment_status"),
  reportFlag: boolean("report_flag"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertTemplateSchema = createInsertSchema(photoLogTemplatesTable).omit({
  createdAt: true,
  updatedAt: true,
});

export const insertTemplateEntrySchema = createInsertSchema(templateEntriesTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertTemplate = z.infer<typeof insertTemplateSchema>;
export type PhotoLogTemplate = typeof photoLogTemplatesTable.$inferSelect;
export type InsertTemplateEntry = z.infer<typeof insertTemplateEntrySchema>;
export type TemplateEntry = typeof templateEntriesTable.$inferSelect;
