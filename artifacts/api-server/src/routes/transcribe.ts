import { Router } from "express";
import { Buffer } from "node:buffer";
import { speechToText, ensureCompatibleFormat } from "@workspace/integrations-openai-ai-server/audio";

const router = Router();

router.post("/transcribe", async (req, res) => {
  const { audio } = req.body as { audio?: string };

  if (!audio || typeof audio !== "string") {
    res.status(400).json({ error: "audio field (base64 string) is required" });
    return;
  }

  try {
    const rawBuffer = Buffer.from(audio, "base64");
    const { buffer, format } = await ensureCompatibleFormat(rawBuffer);
    const transcript = await speechToText(buffer, format);
    res.json({ transcript });
  } catch (err) {
    req.log.error({ err }, "Transcription failed");
    res.status(500).json({ error: "Transcription failed" });
  }
});

export default router;
