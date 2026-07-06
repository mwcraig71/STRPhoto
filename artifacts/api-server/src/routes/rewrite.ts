import { Router } from "express";
import rateLimit from "express-rate-limit";
import { openai } from "@workspace/integrations-openai-ai-server";

// These routes spend real OpenAI money — keep a per-IP lid on them even
// though they already sit behind auth.
const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many AI requests, slow down" },
});

const MAX_PROMPT_LENGTH = 1000;

const DEFAULT_PROMPT =
  "Rewrite the following bridge inspection note to be concise and technically accurate. Use standard bridge inspection terminology. Return only the rewritten text, no commentary.";

const router = Router();

router.post("/rewrite-description", aiLimiter, async (req, res) => {
  const { description, location, looking, prompt } = req.body as {
    description?: string;
    location?: string;
    looking?: string;
    prompt?: string;
  };

  if (!description || typeof description !== "string" || !description.trim()) {
    res.status(400).json({ error: "description is required" });
    return;
  }

  // Custom prompts are a supported feature (configurable in app settings),
  // but authenticated users only and capped in length.
  const systemPrompt =
    prompt && prompt.trim()
      ? prompt.trim().slice(0, MAX_PROMPT_LENGTH)
      : DEFAULT_PROMPT;

  const contextLines: string[] = [`Description: ${description.trim()}`];
  if (location?.trim()) contextLines.push(`Location: ${location.trim()}`);
  if (looking?.trim()) contextLines.push(`Looking direction: ${looking.trim()}`);

  try {
    const response = await openai.chat.completions.create({
      model: "gpt-5-mini",
      max_completion_tokens: 1024,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: contextLines.join("\n") },
      ],
    });

    const rewritten = response.choices[0]?.message?.content?.trim() ?? "";
    res.json({ rewritten });
  } catch (err) {
    req.log.error({ err }, "Description rewrite failed");
    res.status(500).json({ error: "Rewrite failed" });
  }
});

export default router;
