import { Router } from "express";
import rateLimit from "express-rate-limit";
import { Buffer } from "node:buffer";

// Transcription spends real OpenAI money — cap per-IP request rate.
const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many AI requests, slow down" },
});
import { speechToText, ensureCompatibleFormat } from "@workspace/integrations-openai-ai-server/audio";

const router = Router();

router.post("/transcribe", aiLimiter, async (req, res) => {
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
