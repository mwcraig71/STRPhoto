import { Router, type IRouter, type Request, type Response } from "express";
import { z } from "zod/v4";
import { ReplitConnectors } from "@replit/connectors-sdk";
import { ObjectStorageService } from "../lib/objectStorage";
import { uploadToOneDrive, getOneDriveFolderUrl, DEFAULT_ONEDRIVE_ROOT } from "../lib/onedrive";

const router: IRouter = Router();
const objectStorageService = new ObjectStorageService();

const ExportRequestSchema = z.object({
  /** Microsoft OAuth access token from the user's sign-in.
   *  When present, files upload to that user's own OneDrive.
   *  When absent, falls back to the Replit-connector account. */
  msAccessToken: z.string().optional(),
  rootFolder: z.string().optional(),
  folderName: z.string().min(1),
  photos: z.array(
    z.object({
      objectPath: z.string(),
      filename: z.string(),
      contentType: z.string().default("image/jpeg"),
    })
  ),
  excel: z
    .object({
      base64: z.string(),
      filename: z.string(),
    })
    .optional(),
});

/**
 * POST /api/onedrive/export
 *
 * Streams progress as SSE (text/event-stream, newline-delimited JSON).
 * Event shapes:
 *   { type:"start",    total, folderName }
 *   { type:"progress", done, total, filename }
 *   { type:"file-error", done, total, filename, error }
 *   { type:"done",     uploaded, failed, folderUrl }
 *   { type:"fatal",    error }
 */
router.post("/onedrive/export", async (req: Request, res: Response): Promise<void> => {
  const parsed = ExportRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  const { msAccessToken, rootFolder, folderName, photos, excel } = parsed.data;
  const effectiveRoot = rootFolder?.trim() || DEFAULT_ONEDRIVE_ROOT;

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const send = (data: object) => res.write(`data: ${JSON.stringify(data)}\n\n`);

  try {
    // When the user signed in via Microsoft OAuth, use their token directly
    // so files land in their own OneDrive. Otherwise fall back to the
    // Replit connector (developer account).
    const auth = msAccessToken ?? new ReplitConnectors();
    const total = photos.length + (excel ? 1 : 0);
    let done = 0;
    let failed = 0;

    send({ type: "start", total, folderName });

    for (const photo of photos) {
      try {
        const objectFile = await objectStorageService.getObjectEntityFile(photo.objectPath);
        const [buffer] = await objectFile.download();
        await uploadToOneDrive(auth, effectiveRoot, folderName, photo.filename, Buffer.from(buffer), photo.contentType);
        done++;
        send({ type: "progress", done, total, filename: photo.filename });
      } catch (e) {
        req.log.error({ err: e }, `OneDrive: failed to upload photo ${photo.filename}`);
        failed++;
        done++;
        send({ type: "file-error", done, total, filename: photo.filename, error: String(e) });
      }
    }

    if (excel) {
      try {
        const excelBuffer = Buffer.from(excel.base64, "base64");
        await uploadToOneDrive(
          auth,
          effectiveRoot,
          folderName,
          excel.filename,
          excelBuffer,
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        );
        done++;
        send({ type: "progress", done, total, filename: excel.filename });
      } catch (e) {
        req.log.error({ err: e }, "OneDrive: failed to upload Excel");
        failed++;
        done++;
        send({ type: "file-error", done, total, filename: excel.filename, error: String(e) });
      }
    }

    const folderUrl = await getOneDriveFolderUrl(auth, effectiveRoot, folderName);
    send({ type: "done", folderUrl, uploaded: done - failed, failed });
  } catch (e) {
    req.log.error({ err: e }, "OneDrive export fatal error");
    send({ type: "fatal", error: String(e) });
  } finally {
    res.end();
  }
});

export default router;
