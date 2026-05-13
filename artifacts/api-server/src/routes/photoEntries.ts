import { Router, type IRouter } from "express";
import { eq, and, asc } from "drizzle-orm";
import { db, photoEntriesTable, photoLogsTable } from "@workspace/db";
import {
  ListPhotoEntriesParams,
  ListPhotoEntriesResponse,
  CreatePhotoEntryParams,
  CreatePhotoEntryBody,
  UpdatePhotoEntryParams,
  UpdatePhotoEntryBody,
  UpdatePhotoEntryResponse,
  DeletePhotoEntryParams,
  ReorderPhotoEntriesParams,
  ReorderPhotoEntriesBody,
  ReorderPhotoEntriesResponse,
} from "@workspace/api-zod";
import { serializeDates } from "../lib/serialize";

const router: IRouter = Router();

router.get(
  "/photo-logs/:logId/entries",
  async (req, res): Promise<void> => {
    const params = ListPhotoEntriesParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }

    const entries = await db
      .select()
      .from(photoEntriesTable)
      .where(eq(photoEntriesTable.logId, params.data.logId))
      .orderBy(asc(photoEntriesTable.sortOrder));

    res.json(ListPhotoEntriesResponse.parse(serializeDates(entries)));
  },
);

router.post(
  "/photo-logs/:logId/entries/reorder",
  async (req, res): Promise<void> => {
    const params = ReorderPhotoEntriesParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }

    const parsed = ReorderPhotoEntriesBody.safeParse(req.body);
    if (!parsed.success) {
      req.log.warn({ errors: parsed.error.message }, "Invalid reorder body");
      res.status(400).json({ error: parsed.error.message });
      return;
    }

    for (const item of parsed.data.entries) {
      await db
        .update(photoEntriesTable)
        .set({ sortOrder: item.sortOrder, updatedAt: new Date() })
        .where(
          and(
            eq(photoEntriesTable.id, item.id),
            eq(photoEntriesTable.logId, params.data.logId),
          ),
        );
    }

    const allEntries = await db
      .select()
      .from(photoEntriesTable)
      .where(eq(photoEntriesTable.logId, params.data.logId))
      .orderBy(asc(photoEntriesTable.sortOrder));

    res.json(ReorderPhotoEntriesResponse.parse(serializeDates(allEntries)));
  },
);

router.post(
  "/photo-logs/:logId/entries",
  async (req, res): Promise<void> => {
    const params = CreatePhotoEntryParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }

    const parsed = CreatePhotoEntryBody.safeParse(req.body);
    if (!parsed.success) {
      req.log.warn({ errors: parsed.error.message }, "Invalid request body");
      res.status(400).json({ error: parsed.error.message });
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

    const existingEntries = await db
      .select()
      .from(photoEntriesTable)
      .where(eq(photoEntriesTable.logId, params.data.logId));

    const nextSortOrder =
      parsed.data.sortOrder != null
        ? parsed.data.sortOrder
        : existingEntries.length > 0
          ? Math.max(...existingEntries.map((e) => e.sortOrder)) + 1
          : 1;

    const [entry] = await db
      .insert(photoEntriesTable)
      .values({
        ...parsed.data,
        logId: params.data.logId,
        sortOrder: nextSortOrder,
      })
      .returning();

    res.status(201).json(serializeDates(entry));
  },
);

router.patch(
  "/photo-logs/:logId/entries/:id",
  async (req, res): Promise<void> => {
    const params = UpdatePhotoEntryParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }

    const parsed = UpdatePhotoEntryBody.safeParse(req.body);
    if (!parsed.success) {
      req.log.warn({ errors: parsed.error.message }, "Invalid request body");
      res.status(400).json({ error: parsed.error.message });
      return;
    }

    const [entry] = await db
      .update(photoEntriesTable)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(
        and(
          eq(photoEntriesTable.id, params.data.id),
          eq(photoEntriesTable.logId, params.data.logId),
        ),
      )
      .returning();

    if (!entry) {
      res.status(404).json({ error: "Photo entry not found" });
      return;
    }

    res.json(UpdatePhotoEntryResponse.parse(serializeDates(entry)));
  },
);

router.delete(
  "/photo-logs/:logId/entries/:id",
  async (req, res): Promise<void> => {
    const params = DeletePhotoEntryParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }

    const [entry] = await db
      .delete(photoEntriesTable)
      .where(
        and(
          eq(photoEntriesTable.id, params.data.id),
          eq(photoEntriesTable.logId, params.data.logId),
        ),
      )
      .returning();

    if (!entry) {
      res.status(404).json({ error: "Photo entry not found" });
      return;
    }

    res.sendStatus(204);
  },
);

export default router;
