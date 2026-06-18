import { Router, type IRouter } from "express";
import { eq, asc, isNotNull, sql, and } from "drizzle-orm";
import { db, photoLogsTable, photoEntriesTable } from "@workspace/db";
import {
  ListPhotoLogsResponse,
  CreatePhotoLogBody,
  GetPhotoLogParams,
  GetPhotoLogResponse,
  UpdatePhotoLogParams,
  UpdatePhotoLogBody,
  UpdatePhotoLogResponse,
  DeletePhotoLogParams,
  GetPhotoLogSummaryParams,
  GetPhotoLogSummaryResponse,
} from "@workspace/api-zod";
import { serializeDates } from "../lib/serialize";

const router: IRouter = Router();

// Must come before /photo-logs/:id to avoid "by-structure" being treated as an id
router.get("/photo-logs/structure-ids", async (req, res): Promise<void> => {
  const rows = await db
    .selectDistinct({ structureId: photoLogsTable.structureId })
    .from(photoLogsTable)
    .where(isNotNull(photoLogsTable.structureId))
    .orderBy(asc(photoLogsTable.structureId));
  const ids = rows.map((r) => r.structureId).filter(Boolean) as string[];
  res.json(ids);
});

router.get("/photo-logs/by-structure/:structureId", async (req, res): Promise<void> => {
  const { structureId } = req.params;
  const logs = await db
    .select()
    .from(photoLogsTable)
    .where(eq(photoLogsTable.structureId, structureId))
    .orderBy(asc(photoLogsTable.createdAt));
  res.json(ListPhotoLogsResponse.parse(serializeDates(logs)));
});

router.get("/photo-logs", async (req, res): Promise<void> => {
  // ?archived=true → archived logs; anything else (including omitted) → active logs
  const wantArchived = req.query.archived === "true";
  const logs = await db
    .select()
    .from(photoLogsTable)
    .where(eq(photoLogsTable.archived, wantArchived))
    .orderBy(asc(photoLogsTable.createdAt));
  res.json(ListPhotoLogsResponse.parse(serializeDates(logs)));
});

router.post("/photo-logs", async (req, res): Promise<void> => {
  const parsed = CreatePhotoLogBody.safeParse(req.body);
  if (!parsed.success) {
    req.log.warn({ errors: parsed.error.message }, "Invalid request body");
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [log] = await db
    .insert(photoLogsTable)
    .values(parsed.data)
    .returning();

  res.status(201).json(GetPhotoLogResponse.parse(serializeDates({ ...log, entries: [] })));
});

router.get("/photo-logs/:id", async (req, res): Promise<void> => {
  const params = GetPhotoLogParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [log] = await db
    .select()
    .from(photoLogsTable)
    .where(eq(photoLogsTable.id, params.data.id));

  if (!log) {
    res.status(404).json({ error: "Photo log not found" });
    return;
  }

  const entries = await db
    .select()
    .from(photoEntriesTable)
    .where(eq(photoEntriesTable.logId, params.data.id))
    .orderBy(asc(photoEntriesTable.sortOrder));

  res.json(GetPhotoLogResponse.parse(serializeDates({ ...log, entries })));
});

router.patch("/photo-logs/:id", async (req, res): Promise<void> => {
  const params = UpdatePhotoLogParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = UpdatePhotoLogBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [log] = await db
    .update(photoLogsTable)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(eq(photoLogsTable.id, params.data.id))
    .returning();

  if (!log) {
    res.status(404).json({ error: "Photo log not found" });
    return;
  }

  res.json(UpdatePhotoLogResponse.parse(serializeDates(log)));
});

router.delete("/photo-logs/:id", async (req, res): Promise<void> => {
  const params = DeletePhotoLogParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [log] = await db
    .delete(photoLogsTable)
    .where(eq(photoLogsTable.id, params.data.id))
    .returning();

  if (!log) {
    res.status(404).json({ error: "Photo log not found" });
    return;
  }

  res.sendStatus(204);
});

router.get("/photo-logs/:logId/summary", async (req, res): Promise<void> => {
  const params = GetPhotoLogSummaryParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [log] = await db
    .select()
    .from(photoLogsTable)
    .where(eq(photoLogsTable.id, params.data.logId));

  if (!log) {
    res.status(404).json({ error: "Photo log not found" });
    return;
  }

  const entries = await db
    .select()
    .from(photoEntriesTable)
    .where(eq(photoEntriesTable.logId, params.data.logId));

  const totalEntries = entries.length;
  const requiredCount = entries.filter((e) => e.isRequired).length;
  const optionalCount = totalEntries - requiredCount;
  const hasPhotos = totalEntries > 0;

  const photoNumbers = entries
    .map((e) => e.photoNumber)
    .filter((n): n is string => n != null && n.trim() !== "")
    .map((n) => parseInt(n, 10))
    .filter((n) => !isNaN(n))
    .sort((a, b) => a - b);

  const photoNumberRange =
    photoNumbers.length > 0
      ? photoNumbers.length === 1
        ? String(photoNumbers[0])
        : `${photoNumbers[0]}–${photoNumbers[photoNumbers.length - 1]}`
      : null;

  res.json(
    GetPhotoLogSummaryResponse.parse({
      totalEntries,
      requiredCount,
      optionalCount,
      hasPhotos,
      photoNumberRange,
    }),
  );
});

export default router;
