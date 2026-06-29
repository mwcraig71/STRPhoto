import { Router } from "express";
import { db } from "@workspace/db";
import { photoLogTemplatesTable, templateEntriesTable } from "@workspace/db";
import { eq, asc } from "drizzle-orm";
import { z } from "zod";

const router = Router();

// ── Built-in seed data ────────────────────────────────────────────────────────
interface SeedEntry {
  category: string;
  description: string;
  looking?: string;
  location?: string;
  dso?: number;
  entryType: "inventory" | "defect";
  fua?: boolean;
  isRequired?: boolean;
}

interface SeedTemplate {
  id: string;
  name: string;
  sortOrder: number;
  entries: SeedEntry[];
}

const BUILTIN_SEEDS: SeedTemplate[] = [
  {
    id: "NC",
    name: "NC — NCDOT Standard",
    sortOrder: 0,
    entries: [
      { category: "Looking From Deck", description: "SA, LN — South Approach", looking: "Looking North", location: "South Approach", entryType: "inventory" },
      { category: "Looking From Deck", description: "WA, LE — West Approach", looking: "Looking East", location: "West Approach", entryType: "inventory" },
      { category: "Looking From Deck", description: "NA, LS — North Approach", looking: "Looking South", location: "North Approach", entryType: "inventory" },
      { category: "Looking From Deck", description: "EA, LW — East Approach", looking: "Looking West", location: "East Approach", entryType: "inventory" },
      { category: "Misc. & Signs", description: "West/North Bridge Rail — Looking Upstream/North or West from Deck", looking: "Looking Upstream", location: "West/North Bridge Rail", entryType: "inventory" },
      { category: "Misc. & Signs", description: "East/South Bridge Rail — Looking Downstream/South or East from Deck", looking: "Looking Downstream", location: "East/South Bridge Rail", entryType: "inventory" },
      { category: "Misc. & Signs", description: "Bridge Plaque or #", location: "Bridge Plaque", entryType: "inventory" },
      { category: "Misc. & Signs", description: "Posting Sign", location: "Posting Sign", entryType: "inventory" },
      { category: "Misc. & Signs", description: "Snooper / Platform", location: "Snooper/Platform", entryType: "inventory" },
      { category: "Misc. & Signs", description: "Deck Drain", location: "Deck", entryType: "inventory" },
      { category: "Misc. & Signs", description: "Narrow / One Lane BR Sign (West/North)", location: "West/North", entryType: "inventory" },
      { category: "Misc. & Signs", description: "Narrow / One Lane BR Sign (East/South)", location: "East/South", entryType: "inventory" },
      { category: "Deck and Joints", description: "Approach Slab & Joint / End", location: "Approach Slab", entryType: "inventory" },
      { category: "Deck and Joints", description: "Approach Slab & Joint", location: "Approach Slab", entryType: "inventory" },
      { category: "Deck and Joints", description: "Bridge Deck / AWS", location: "Bridge Deck", entryType: "inventory" },
      { category: "Deck and Joints", description: "WS / Joint over EB1", location: "EB1", entryType: "inventory" },
      { category: "Deck and Joints", description: "WS / Joint over B1", location: "B1", entryType: "inventory" },
      { category: "Deck and Joints", description: "WS / Joint over B2", location: "B2", entryType: "inventory" },
      { category: "Deck and Joints", description: "WS / Joint over B3", location: "B3", entryType: "inventory" },
      { category: "Deck and Joints", description: "WS / Joint over B4", location: "B4", entryType: "inventory" },
      { category: "Deck and Joints", description: "WS / Joint over B5", location: "B5", entryType: "inventory" },
      { category: "Deck and Joints", description: "WS / Joint over B6", location: "B6", entryType: "inventory" },
      { category: "Deck and Joints", description: "WS / Joint over EB2", location: "EB2", entryType: "inventory" },
      { category: "Guard Rail", description: "SW Guard Rail ATM", location: "SW Guard Rail", entryType: "inventory" },
      { category: "Guard Rail", description: "SW Guard Rail & Post Spacing", location: "SW Guard Rail", entryType: "inventory" },
      { category: "Guard Rail", description: "SW Guard Rail Term", location: "SW Guard Rail", entryType: "inventory" },
      { category: "Guard Rail", description: "NW Guard Rail ATM", location: "NW Guard Rail", entryType: "inventory" },
      { category: "Guard Rail", description: "NW Guard Rail & Post Spacing", location: "NW Guard Rail", entryType: "inventory" },
      { category: "Guard Rail", description: "NW Guard Rail Term", location: "NW Guard Rail", entryType: "inventory" },
      { category: "Guard Rail", description: "SE Guard Rail ATM", location: "SE Guard Rail", entryType: "inventory" },
      { category: "Guard Rail", description: "SE Guard Rail & Post Spacing", location: "SE Guard Rail", entryType: "inventory" },
      { category: "Guard Rail", description: "SE Guard Rail Term", location: "SE Guard Rail", entryType: "inventory" },
      { category: "Guard Rail", description: "NE Guard Rail ATM", location: "NE Guard Rail", entryType: "inventory" },
      { category: "Guard Rail", description: "NE Guard Rail & Post Spacing", location: "NE Guard Rail", entryType: "inventory" },
      { category: "Guard Rail", description: "NE Guard Rail Term", location: "NE Guard Rail", entryType: "inventory" },
      { category: "Profiles / Lookings Thru", description: "West or North / Upstream Profile", looking: "Looking Upstream", location: "West/North Profile", entryType: "inventory" },
      { category: "Profiles / Lookings Thru", description: "East or South / Downstream Profile", looking: "Looking Downstream", location: "East/South Profile", entryType: "inventory" },
      { category: "Profiles / Lookings Thru", description: "Str Underview — Looking Upstream", looking: "Looking Upstream", location: "Structure Underview", entryType: "inventory" },
      { category: "Profiles / Lookings Thru", description: "Str Underview — Looking Downstream", looking: "Looking Downstream", location: "Structure Underview", entryType: "inventory" },
      { category: "Superstructure", description: "Underside of Deck / Slabs", location: "Deck Underside", entryType: "inventory" },
      { category: "Superstructure", description: "Int Diaphragm (INTD DPHR)", location: "Interior Diaphragm", entryType: "inventory" },
      { category: "Superstructure", description: "End Diaphragm (END DPHR)", location: "End Diaphragm", entryType: "inventory" },
      { category: "Superstructure", description: "End Bearing ASB (EBA)", location: "End Bearing", entryType: "inventory" },
      { category: "Superstructure", description: "Int Bearing ASB (IBA)", location: "Interior Bearing", entryType: "inventory" },
      { category: "Superstructure", description: "Bridge Rail ATM to BM", location: "Bridge Rail", entryType: "inventory" },
      { category: "Superstructure", description: "Splice / Connection", location: "Splice", entryType: "inventory" },
      { category: "Superstructure", description: "BOB 1 (or SOB)", location: "BOB 1", entryType: "inventory" },
      { category: "Superstructure", description: "BOB 2", location: "BOB 2", entryType: "inventory" },
      { category: "Superstructure", description: "BOB 3", location: "BOB 3", entryType: "inventory" },
      { category: "Superstructure", description: "BOB 4", location: "BOB 4", entryType: "inventory" },
      { category: "Superstructure", description: "BOB 5", location: "BOB 5", entryType: "inventory" },
      { category: "Superstructure", description: "BOB 6", location: "BOB 6", entryType: "inventory" },
      { category: "Wings", description: "SW Wingwall (SW WW)", location: "SW Wingwall", entryType: "inventory" },
      { category: "Wings", description: "SE Wingwall (SE WW)", location: "SE Wingwall", entryType: "inventory" },
      { category: "Wings", description: "NW Wingwall (NW WW)", location: "NW Wingwall", entryType: "inventory" },
      { category: "Wings", description: "NE Wingwall (NE WW)", location: "NE Wingwall", entryType: "inventory" },
      { category: "Bents", description: "EB1 (w/ SPR)", location: "EB1", entryType: "inventory" },
      { category: "Bents", description: "B1", location: "B1", entryType: "inventory" },
      { category: "Bents", description: "B2", location: "B2", entryType: "inventory" },
      { category: "Bents", description: "B3", location: "B3", entryType: "inventory" },
      { category: "Bents", description: "B4", location: "B4", entryType: "inventory" },
      { category: "Bents", description: "B5", location: "B5", entryType: "inventory" },
      { category: "Bents", description: "B6", location: "B6", entryType: "inventory" },
      { category: "Bents", description: "EB2 (w/ SPR)", location: "EB2", entryType: "inventory" },
      { category: "Other", description: "Ladder on Bent (LOB)", location: "Bent", entryType: "inventory" },
      { category: "Other", description: "Utilities", location: "Utilities", entryType: "inventory" },
      { category: "Other", description: "Vertical Clearance Sign", location: "Vertical Clearance", entryType: "inventory" },
    ],
  },
  {
    id: "TX",
    name: "TX — Routine",
    sortOrder: 1,
    entries: [
      { category: "Roadway View", description: "Roadway view, looking", dso: 1, entryType: "inventory" },
      { category: "Elevation View", description: "XXXX bridge elevation, looking", dso: 2, entryType: "inventory" },
      { category: "Superstructure", description: "Underside of", dso: 3, entryType: "inventory" },
      { category: "Stream Under View", description: "Channel under view in Span X, looking XXX", dso: 4, entryType: "inventory" },
      { category: "Roadway Underview", description: "Under View", dso: 5, entryType: "inventory" },
      { category: "Upstream View", description: "Upstream channel, looking XXX.", dso: 8, entryType: "inventory" },
      { category: "Downstream View", description: "Downstream channel, looking XXX.", dso: 9, entryType: "inventory" },
      { category: "Load Posting Sign", description: "Load Posting Sign", dso: 16, entryType: "inventory" },
      { category: "Load Posting Sign", description: "Load Posting Sign", dso: 16, entryType: "inventory" },
    ],
  },
  {
    id: "TX - NSTM",
    name: "TX-NSTM — Fracture Critical",
    sortOrder: 2,
    entries: [
      { category: "", description: "Roadway View 1:", dso: 1, entryType: "inventory" },
      { category: "", description: "Roadway View 2:", dso: 2, entryType: "inventory" },
      { category: "", description: "Load Posting Sign 1:", dso: 3, entryType: "inventory" },
      { category: "", description: "Load Posting Sign 2:", dso: 4, entryType: "inventory" },
      { category: "", description: "Advanced Load Posting Sign 1:", dso: 5, entryType: "inventory" },
      { category: "", description: "Advanced Load Posting Sign 2:", dso: 6, entryType: "inventory" },
      { category: "", description: "Elevation View 1:", dso: 7, entryType: "inventory" },
      { category: "", description: "Elevation View 2:", dso: 8, entryType: "inventory" },
      { category: "", description: "Superstructure Underside View (Type 1):", dso: 9, entryType: "inventory" },
      { category: "", description: "Superstructure Underside View (Type 2):", dso: 10, entryType: "inventory" },
      { category: "", description: "Superstructure Underside View (Type 3):", dso: 11, entryType: "inventory" },
      { category: "", description: "Fracture Critical Bent Cap Elevation: Bent #", looking: "North", dso: 12, entryType: "inventory" },
      { category: "", description: "Fracture Critical Bent Cap Elevation: Bent #", looking: "North", dso: 13, entryType: "inventory" },
      { category: "", description: "Fracture Critical Bent Cap Elevation: Bent #", dso: 14, entryType: "inventory" },
      { category: "", description: "", dso: 15, entryType: "inventory" },
      { category: "", description: "", dso: 16, entryType: "inventory" },
      { category: "", description: "", dso: 17, entryType: "inventory" },
      { category: "", description: "", dso: 18, entryType: "inventory" },
      { category: "", description: "", dso: 19, entryType: "inventory" },
      { category: "", description: "", dso: 20, entryType: "inventory" },
    ],
  },
  {
    id: "SC",
    name: "SC — SCDOT",
    sortOrder: 3,
    entries: [
      { category: "Deck",          description: "", entryType: "defect", dso: 10 },
      { category: "Beams",         description: "", entryType: "defect", dso: 15 },
      { category: "Piles/Columns", description: "", entryType: "defect", dso: 20 },
      { category: "Pier Caps",     description: "", entryType: "defect", dso: 23 },
      { category: "Bearings",      description: "", entryType: "defect", dso: 30 },
      { category: "Joints",        description: "", entryType: "defect", dso: 31 },
      { category: "Railings",      description: "", entryType: "defect", dso: 33 },
    ],
  },
];

// ── Helpers ───────────────────────────────────────────────────────────────────
async function seedBuiltins(): Promise<void> {
  for (const tpl of BUILTIN_SEEDS) {
    await db.insert(photoLogTemplatesTable).values({
      id: tpl.id,
      name: tpl.name,
      isBuiltin: true,
      sortOrder: tpl.sortOrder,
    }).onConflictDoNothing();

    const existingEntries = await db
      .select({ id: templateEntriesTable.id })
      .from(templateEntriesTable)
      .where(eq(templateEntriesTable.templateId, tpl.id));

    if (existingEntries.length === 0) {
      await db.insert(templateEntriesTable).values(
        tpl.entries.map((e, i) => ({
          templateId: tpl.id,
          sortOrder: i + 1,
          dso: e.dso ?? null,
          entryType: e.entryType,
          category: e.category || null,
          description: e.description || null,
          looking: e.looking ?? null,
          location: e.location ?? null,
          fua: e.fua ?? null,
          isRequired: e.isRequired ?? null,
          repairCategory: null,
          commentStatus: null,
          reportFlag: null,
        }))
      );
    }
  }
}

async function getTemplateWithEntries(id: string) {
  const tpl = await db
    .select()
    .from(photoLogTemplatesTable)
    .where(eq(photoLogTemplatesTable.id, id))
    .then((r) => r[0]);
  if (!tpl) return null;
  const entries = await db
    .select()
    .from(templateEntriesTable)
    .where(eq(templateEntriesTable.templateId, id))
    .orderBy(asc(templateEntriesTable.sortOrder));
  const { wordTemplateBase64, ...rest } = tpl;
  return { ...rest, hasWordTemplate: !!wordTemplateBase64, entries };
}

// ── Input schemas ─────────────────────────────────────────────────────────────
const templateInputSchema = z.object({
  name: z.string().min(1),
  sourceId: z.string().optional(),
});

const templateUpdateSchema = z.object({
  name: z.string().min(1).optional(),
  fuaLabel: z.string().optional(),
  hiddenColumns: z.object({
    invLooking: z.boolean().optional(),
    invLocation: z.boolean().optional(),
    invRepairCategory: z.boolean().optional(),
    invCommentStatus: z.boolean().optional(),
    invReportFlag: z.boolean().optional(),
    defLooking: z.boolean().optional(),
    defLocation: z.boolean().optional(),
    defFua: z.boolean().optional(),
    defRepairCategory: z.boolean().optional(),
    defCommentStatus: z.boolean().optional(),
    defReportFlag: z.boolean().optional(),
    photoEnd: z.boolean().optional(),
  }).optional(),
  maxPhotoSizeKb: z.number().int().positive().nullable().optional(),
  requiredAspectRatio: z.string().nullable().optional(),
  dateStampRequired: z.boolean().optional(),
});

const templateEntryInputSchema = z.object({
  dso: z.number().int().optional(),
  entryType: z.enum(["inventory", "defect"]).optional(),
  category: z.string().optional(),
  description: z.string().optional(),
  looking: z.string().optional(),
  location: z.string().optional(),
  fua: z.boolean().optional(),
  isRequired: z.boolean().optional(),
  repairCategory: z.string().nullable().optional(),
  commentStatus: z.string().nullable().optional(),
  reportFlag: z.boolean().nullable().optional(),
});

const templateEntriesInputSchema = z.object({
  entries: z.array(templateEntryInputSchema),
});

// ── Routes ────────────────────────────────────────────────────────────────────

// GET /api/templates
router.get("/templates", async (req, res) => {
  const count = await db
    .select({ id: photoLogTemplatesTable.id })
    .from(photoLogTemplatesTable);

  if (count.length === 0) {
    await seedBuiltins();
  }

  const templates = await db
    .select()
    .from(photoLogTemplatesTable)
    .orderBy(asc(photoLogTemplatesTable.sortOrder));

  const entries = await db
    .select()
    .from(templateEntriesTable)
    .orderBy(asc(templateEntriesTable.templateId), asc(templateEntriesTable.sortOrder));

  const entriesByTemplate = new Map<string, typeof entries>();
  for (const e of entries) {
    const arr = entriesByTemplate.get(e.templateId) ?? [];
    arr.push(e);
    entriesByTemplate.set(e.templateId, arr);
  }

  const result = templates.map((t) => {
    const { wordTemplateBase64, ...rest } = t;
    return {
      ...rest,
      hasWordTemplate: !!wordTemplateBase64,
      entries: entriesByTemplate.get(t.id) ?? [],
    };
  });

  res.json(result);
});

// POST /api/templates
router.post("/templates", async (req, res) => {
  const parsed = templateInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid input" });
    return;
  }
  const { name, sourceId } = parsed.data;

  const id = `tpl-${Date.now()}`;

  const existing = await db
    .select()
    .from(photoLogTemplatesTable)
    .orderBy(asc(photoLogTemplatesTable.sortOrder));
  const maxSort = existing.reduce((m, t) => Math.max(m, t.sortOrder), -1);

  await db.insert(photoLogTemplatesTable).values({
    id,
    name,
    isBuiltin: false,
    sortOrder: maxSort + 1,
  });

  if (sourceId) {
    const sourceEntries = await db
      .select()
      .from(templateEntriesTable)
      .where(eq(templateEntriesTable.templateId, sourceId))
      .orderBy(asc(templateEntriesTable.sortOrder));

    if (sourceEntries.length > 0) {
      await db.insert(templateEntriesTable).values(
        sourceEntries.map((e) => ({
          templateId: id,
          sortOrder: e.sortOrder,
          dso: e.dso,
          entryType: e.entryType,
          category: e.category,
          description: e.description,
          looking: e.looking,
          location: e.location,
          fua: e.fua,
          isRequired: e.isRequired,
          repairCategory: e.repairCategory,
          commentStatus: e.commentStatus,
          reportFlag: e.reportFlag,
        }))
      );
    }
  }

  const tpl = await getTemplateWithEntries(id);
  res.status(201).json(tpl);
});

// PUT /api/templates/:id
router.put("/templates/:id", async (req, res) => {
  const { id } = req.params;
  const parsed = templateUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid input" });
    return;
  }

  const existing = await db
    .select()
    .from(photoLogTemplatesTable)
    .where(eq(photoLogTemplatesTable.id, id))
    .then((r) => r[0]);

  if (!existing) {
    res.status(404).json({ error: "Template not found" });
    return;
  }

  const updates: Partial<typeof photoLogTemplatesTable.$inferInsert> = {
    updatedAt: new Date(),
    version: existing.version + 1,
  };
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.fuaLabel !== undefined) updates.fuaLabel = parsed.data.fuaLabel;
  if (parsed.data.hiddenColumns !== undefined) updates.hiddenColumns = parsed.data.hiddenColumns;
  if (parsed.data.maxPhotoSizeKb !== undefined) updates.maxPhotoSizeKb = parsed.data.maxPhotoSizeKb;
  if (parsed.data.requiredAspectRatio !== undefined) updates.requiredAspectRatio = parsed.data.requiredAspectRatio;
  if (parsed.data.dateStampRequired !== undefined) updates.dateStampRequired = parsed.data.dateStampRequired;

  await db
    .update(photoLogTemplatesTable)
    .set(updates)
    .where(eq(photoLogTemplatesTable.id, id));

  const tpl = await getTemplateWithEntries(id);
  res.json(tpl);
});

// DELETE /api/templates/:id
router.delete("/templates/:id", async (req, res) => {
  const { id } = req.params;
  const existing = await db
    .select()
    .from(photoLogTemplatesTable)
    .where(eq(photoLogTemplatesTable.id, id))
    .then((r) => r[0]);

  if (!existing) {
    res.status(404).json({ error: "Template not found" });
    return;
  }

  await db.delete(photoLogTemplatesTable).where(eq(photoLogTemplatesTable.id, id));
  res.status(204).send();
});

// GET /api/templates/:id/word-template
router.get("/templates/:id/word-template", async (req, res) => {
  const { id } = req.params;
  const row = await db
    .select({ wordTemplateBase64: photoLogTemplatesTable.wordTemplateBase64, name: photoLogTemplatesTable.name })
    .from(photoLogTemplatesTable)
    .where(eq(photoLogTemplatesTable.id, id))
    .then((r) => r[0]);
  if (!row) { res.status(404).json({ error: "Template not found" }); return; }
  if (!row.wordTemplateBase64) { res.status(404).json({ error: "No word template uploaded" }); return; }
  const safeName = row.name.replace(/[^a-z0-9_-]/gi, "-").toLowerCase();
  res.json({ base64: row.wordTemplateBase64, filename: `${safeName}-word-template.docx` });
});

// PUT /api/templates/:id/word-template
router.put("/templates/:id/word-template", async (req, res) => {
  const { id } = req.params;
  const parsed = z.object({ base64: z.string().min(1) }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid input" }); return; }
  const existing = await db
    .select({ id: photoLogTemplatesTable.id })
    .from(photoLogTemplatesTable)
    .where(eq(photoLogTemplatesTable.id, id))
    .then((r) => r[0]);
  if (!existing) { res.status(404).json({ error: "Template not found" }); return; }
  await db
    .update(photoLogTemplatesTable)
    .set({ wordTemplateBase64: parsed.data.base64, updatedAt: new Date() })
    .where(eq(photoLogTemplatesTable.id, id));
  res.json({ hasWordTemplate: true });
});

// DELETE /api/templates/:id/word-template
router.delete("/templates/:id/word-template", async (req, res) => {
  const { id } = req.params;
  const existing = await db
    .select({ id: photoLogTemplatesTable.id })
    .from(photoLogTemplatesTable)
    .where(eq(photoLogTemplatesTable.id, id))
    .then((r) => r[0]);
  if (!existing) { res.status(404).json({ error: "Template not found" }); return; }
  await db
    .update(photoLogTemplatesTable)
    .set({ wordTemplateBase64: null, updatedAt: new Date() })
    .where(eq(photoLogTemplatesTable.id, id));
  res.status(204).send();
});

// PUT /api/templates/:id/entries
router.put("/templates/:id/entries", async (req, res) => {
  const { id } = req.params;
  const parsed = templateEntriesInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid input" });
    return;
  }

  const existing = await db
    .select()
    .from(photoLogTemplatesTable)
    .where(eq(photoLogTemplatesTable.id, id))
    .then((r) => r[0]);

  if (!existing) {
    res.status(404).json({ error: "Template not found" });
    return;
  }

  await db
    .delete(templateEntriesTable)
    .where(eq(templateEntriesTable.templateId, id));

  if (parsed.data.entries.length > 0) {
    type EntryIn = (typeof parsed.data.entries)[number];
    await db.insert(templateEntriesTable).values(
      parsed.data.entries.map((e: EntryIn, i: number) => ({
        templateId: id,
        sortOrder: i + 1,
        dso: e.dso ?? null,
        entryType: e.entryType ?? "inventory",
        category: e.category ?? null,
        description: e.description ?? null,
        looking: e.looking ?? null,
        location: e.location ?? null,
        fua: e.fua ?? null,
        isRequired: e.isRequired ?? null,
        repairCategory: e.repairCategory ?? null,
        commentStatus: e.commentStatus ?? null,
        reportFlag: e.reportFlag ?? null,
      }))
    );
  }

  await db
    .update(photoLogTemplatesTable)
    .set({ updatedAt: new Date(), version: existing.version + 1 })
    .where(eq(photoLogTemplatesTable.id, id));

  const tpl = await getTemplateWithEntries(id);
  res.json(tpl);
});

export default router;
