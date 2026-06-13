import { Router } from "express";
import { openai } from "@workspace/integrations-openai-ai-server";

const DEFAULT_PROMPT =
  "Rewrite the following bridge inspection note to be concise and technically accurate. Use standard bridge inspection terminology. Return only the rewritten text, no commentary.";

const router = Router();

router.post("/rewrite-description", async (req, res) => {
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

  const systemPrompt = (prompt && prompt.trim()) ? prompt.trim() : DEFAULT_PROMPT;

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
