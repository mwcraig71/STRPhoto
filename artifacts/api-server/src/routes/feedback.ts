import { Router, type IRouter } from "express";
import { desc, eq } from "drizzle-orm";
import { db, appFeedbackTable } from "@workspace/db";
import {
  CreateFeedbackBody,
  UpdateFeedbackBody,
  UpdateFeedbackParams,
} from "@workspace/api-zod";
import { serializeDates } from "../lib/serialize";

const router: IRouter = Router();

router.get("/feedback", async (req, res): Promise<void> => {
  const rows = await db
    .select()
    .from(appFeedbackTable)
    .orderBy(desc(appFeedbackTable.createdAt));
  res.json(serializeDates(rows));
});

router.post("/feedback", async (req, res): Promise<void> => {
  const parsed = CreateFeedbackBody.safeParse(req.body);
  if (!parsed.success) {
    req.log.warn({ errors: parsed.error.message }, "Invalid feedback body");
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [row] = await db
    .insert(appFeedbackTable)
    .values(parsed.data)
    .returning();
  res.status(201).json(serializeDates(row));
});

router.patch("/feedback/:id", async (req, res): Promise<void> => {
  const paramsParsed = UpdateFeedbackParams.safeParse(req.params);
  if (!paramsParsed.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  const bodyParsed = UpdateFeedbackBody.safeParse(req.body);
  if (!bodyParsed.success) {
    req.log.warn({ errors: bodyParsed.error.message }, "Invalid feedback update body");
    res.status(400).json({ error: bodyParsed.error.message });
    return;
  }

  const [updated] = await db
    .update(appFeedbackTable)
    .set(bodyParsed.data)
    .where(eq(appFeedbackTable.id, paramsParsed.data.id))
    .returning();

  if (!updated) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  res.json(serializeDates(updated));
});

export default router;
