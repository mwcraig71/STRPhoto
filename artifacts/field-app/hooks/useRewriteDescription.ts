import { useCallback, useState } from "react";
import { getRewritePrompt } from "@/lib/rewritePrompt";

const BASE = `https://${process.env.EXPO_PUBLIC_DOMAIN}`;

/**
 * Hook that sends the current description (+ optional location/direction) to the
 * server's /api/rewrite-description endpoint and calls onResult with the rewritten text.
 *
 * Usage:
 *   const rewriter = useRewriteDescription((text) => setDescription(text));
 *   <Button disabled={!description || rewriter.isLoading} onPress={() => rewriter.rewrite(description, location, looking)} />
 */
export function useRewriteDescription(onResult: (text: string) => void) {
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const rewrite = useCallback(
    async (description: string, location?: string, looking?: string) => {
      if (!description.trim()) return;
      setIsLoading(true);
      setErrorMsg(null);

      try {
        const prompt = await getRewritePrompt();

        const res = await fetch(`${BASE}/api/rewrite-description`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ description, location: location || undefined, looking: looking || undefined, prompt }),
        });

        if (!res.ok) throw new Error(`Server error ${res.status}`);

        const data = (await res.json()) as { rewritten?: string };
        const text = data.rewritten?.trim() ?? "";
        if (text) onResult(text);
      } catch {
        setErrorMsg("Rewrite failed — please try again.");
      } finally {
        setIsLoading(false);
      }
    },
    [onResult]
  );

  return { isLoading, errorMsg, rewrite };
}
