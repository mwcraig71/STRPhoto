import { useCallback, useEffect, useState } from "react";
import { getRewritePrompt, setRewritePrompt, DEFAULT_REWRITE_PROMPT } from "@/lib/rewritePrompt";

/**
 * Manages the AI rewrite prompt stored in AsyncStorage.
 * Returns the current prompt text, a setter, and a save function.
 */
export function useRewritePrompt() {
  const [prompt, setPrompt] = useState(DEFAULT_REWRITE_PROMPT);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    getRewritePrompt().then(setPrompt);
  }, []);

  const save = useCallback(async (text: string) => {
    await setRewritePrompt(text);
    setPrompt(text);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }, []);

  return { prompt, setPrompt, save, saved };
}
