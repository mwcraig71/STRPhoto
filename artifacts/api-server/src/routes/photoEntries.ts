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
import { ObjectStorageService } from "../lib/objectStorage";
import { teamSharedAclPolicy } from "../lib/objectAcl";

const objectStorageService = new ObjectStorageService();

/**
 * Stamp the team-shared ACL policy (owner = uploading user) onto a photo
 * object the moment its path is attached to an entry. Best-effort: an ACL
 * write failure must not fail the entry save, but it is logged.
 */
async function trySetPhotoAcl(
  photoUrl: string | null | undefined,
  userId: number | undefined,
  log: { warn: (obj: unknown, msg: string) => void },
): Promise<void> {
  if (!photoUrl || !userId) return;
  try {
    await objectStorageService.trySetObjectEntityAclPolicy(
      photoUrl,
      teamSharedAclPolicy(userId),
    );
  } catch (err) {
    log.warn({ err, photoUrl }, "Failed to set ACL policy on photo");
  }
}

const router: IRouter = Router();

router.get(
  "/photo-logs/:logId/entries",
  async (req, res): Promise<void> => {
    const params = ListPhotoEntriesParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }

    const [log] = await db
      .select()
      .from(photoLogsTable)
      .where(eq(photoLogsTable.id, params.data.logId));

    const entries = await db
      .select()
      .from(photoEntriesTable)
      .where(eq(photoEntriesTable.logId, params.data.logId))
      .orderBy(asc(photoEntriesTable.sortOrder));

    // Build sequential photo names: {structureId}_{inventory|defect}_{0001}.jpg
    // Numbers restart at 0001 for each entry type, ordered by sortOrder.
    const rawStructId = (log?.structureId ?? "").trim();
    const structId = rawStructId
      ? rawStructId.replace(/[^a-zA-Z0-9\-_]/g, "_").replace(/^_+|_+$/g, "")
      : "UNKNOWN";
    const counters: Record<string, number> = {};
    const withNames = entries.map((e) => {
      const type = e.entryType ?? "inventory";
      counters[type] = (counters[type] ?? 0) + 1;
      const photoName = `${structId}_${type}_${String(counters[type]).padStart(4, "0")}.jpg`;
      return { ...serializeDates(e), photoName };
    });

    res.json(ListPhotoEntriesResponse.parse(withNames));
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

    // All-or-nothing: a failure mid-loop must not leave the log half-reordered.
    await db.transaction(async (tx) => {
      for (const item of parsed.data.entries) {
        await tx
          .update(photoEntriesTable)
          .set({ sortOrder: item.sortOrder, updatedAt: new Date() })
          .where(
            and(
              eq(photoEntriesTable.id, item.id),
              eq(photoEntriesTable.logId, params.data.logId),
            ),
          );
      }
    });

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

    await trySetPhotoAcl(parsed.data.photoUrl, req.user?.id, req.log);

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

    await trySetPhotoAcl(parsed.data.photoUrl, req.user?.id, req.log);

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
